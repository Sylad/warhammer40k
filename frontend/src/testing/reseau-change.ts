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
/** Navigation détournée vers la page d'erreur de Chromium (document coupé : le message ne dit pas pourquoi). */
export const PAGE_ERREUR = 'chrome-error://chromewebdata/';
/** Attente de l'échec du document après un détournement vers PAGE_ERREUR (l'événement peut suivre le rejet de goto). */
export const ATTENTE_ECHEC_MS = 1000;
/** Pause avant de recharger après une coupure (la navigation vers la page d'erreur doit d'abord s'engager). */
export const PAUSE_AVANT_RECHARGEMENT_MS = 250;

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
      let detourne = false;
      try {
        reponse = await original.call(this, url, options);
      } catch (e) {
        erreur = e;
        // Porte de L281 : 1er essai, document coupé (rechargé) ; 2e essai « interrupted by another navigation to
        // chrome-error://chromewebdata/ » — la page d'erreur du 1er essai, engagée en retard, a interrompu le
        // rechargement. Détournement après une coupure déjà relevée = suite de cette coupure : rejoué. Sinon, l'échec
        // du document peut suivre le rejet de goto : on l'attend (ERR_NETWORK_CHANGED seul fait rejouer).
        if (String(e).includes(PAGE_ERREUR)) {
          detourne = essai > 1;
          const fin = Date.now() + ATTENTE_ECHEC_MS;
          while (!detourne && coupees.length === 0 && Date.now() < fin) await new Promise((r) => setTimeout(r, 50));
        }
      } finally {
        this.off('requestfailed', suivre);
      }
      const coupe = coupees.length > 0 || detourne || (erreur !== undefined && String(erreur).includes(RESEAU_CHANGE));
      if (!coupe || essai >= ESSAIS_MAX) {
        if (erreur !== undefined) throw erreur;
        return reponse as R;
      }
      journal(`[e2e] ${RESEAU_CHANGE} pendant goto ${url} (${coupees.slice(0, 3).join(', ') || (detourne ? 'page d’erreur de l’essai précédent' : 'document')}) : rechargement ${essai}/${ESSAIS_MAX - 1}`);
      // La page d'erreur de cet essai s'engage après le rejet de goto : la laisser aboutir avant de recharger.
      await new Promise((r) => setTimeout(r, PAUSE_AVANT_RECHARGEMENT_MS));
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
