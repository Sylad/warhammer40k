/**
 * L276 — `net::ERR_NETWORK_CHANGED` pendant une navigation de test : la page est rechargée.
 *
 * Chromium abandonne ses requêtes en cours, même vers 127.0.0.1, quand une adresse d'interface change sur la machine
 * (pod k3s créé ou détruit : `veth…` sur `cni0`, adresse IPv6 réannoncée ; relevés du 30-11 et du 02-12 du CLAUDE.md).
 * Si cela tombe sur `main-*.js`, `polyfills-*.js` ou un morceau préchargé, l'application ne démarre pas : `<app-root>`
 * reste vide et le test expire sur sa première attente (`main h1`), sans rapport avec le code. Porte du 02-12 :
 * densite-pilotes-l40 rouge, rejoué seul rouge aussi (main, polyfills et un morceau en ERR_NETWORK_CHANGED).
 *
 * `page.goto` est donc rejoué (au plus ESSAIS_MAX fois en tout) quand, pendant la navigation, une requête vers le
 * serveur local a échoué avec cette erreur et elle seule. Rien d'autre ne change : délais, attentes et assertions
 * du test sont les mêmes, sur une page enfin chargée entière. Une autre erreur (404, hors ligne, avortée par une
 * route du test, requête externe) ne relance rien. Branché sur chaque navigateur lancé par les e2e et les
 * acceptations (`e2e-setup.ts`, `setupFiles` de vitest.e2e.config.ts et vitest.acceptation.config.ts).
 */

export const RESEAU_CHANGE = 'net::ERR_NETWORK_CHANGED';
export const ESSAIS_MAX = 3;

interface RequeteEchouee {
  url(): string;
  failure(): { errorText: string } | null;
}

export interface PageNavigable {
  on(evenement: 'requestfailed', f: (r: RequeteEchouee) => void): unknown;
  off(evenement: 'requestfailed', f: (r: RequeteEchouee) => void): unknown;
}

type Goto<R> = (this: PageNavigable, url: string, options?: unknown) => Promise<R>;

const locale = (url: string): boolean => {
  try {
    const h = new URL(url).hostname;
    return h === '127.0.0.1' || h === 'localhost' || h === '[::1]';
  } catch {
    return false;
  }
};

/** `goto` qui recharge la page quand une ressource locale a été coupée par un changement de réseau de la machine. */
export function gotoSansCoupureReseau<R>(original: Goto<R>, journal: (m: string) => void = (m) => console.warn(m)): Goto<R> {
  return async function (this: PageNavigable, url: string, options?: unknown): Promise<R> {
    for (let essai = 1; ; essai++) {
      const coupees: string[] = [];
      const suivre = (r: RequeteEchouee) => {
        if (r.failure()?.errorText === RESEAU_CHANGE && locale(r.url())) coupees.push(r.url());
      };
      this.on('requestfailed', suivre);
      let reponse: R | undefined;
      let erreur: unknown;
      try {
        reponse = await original.call(this, url, options);
      } catch (e) {
        erreur = e;
      } finally {
        this.off('requestfailed', suivre);
      }
      const coupe = coupees.length > 0 || (erreur !== undefined && String(erreur).includes(RESEAU_CHANGE));
      if (!coupe || essai >= ESSAIS_MAX) {
        if (erreur !== undefined) throw erreur;
        return reponse as R;
      }
      journal(`[e2e] ${RESEAU_CHANGE} pendant goto ${url} (${coupees.slice(0, 3).join(', ') || 'document'}) : rechargement ${essai}/${ESSAIS_MAX - 1}`);
    }
  };
}

const POSE = Symbol.for('wh40k.e2e.gotoSansCoupureReseau');

/** Remplace `goto` sur le prototype des pages Playwright (une seule fois). */
export function poserSurPrototype(proto: { goto: Goto<unknown>; [POSE]?: true }): void {
  if (proto[POSE]) return;
  proto.goto = gotoSansCoupureReseau(proto.goto);
  proto[POSE] = true;
}
