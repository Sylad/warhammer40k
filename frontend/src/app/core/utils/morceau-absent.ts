/**
 * L52 — un visiteur resté sur un ancien index.html demande, après une livraison, des morceaux
 * (chunk-XXXX.js) qui n'existent plus : nginx répond 404 (L51). La navigation échoue alors sur
 * « Failed to fetch dynamically imported module » ; recharger la page récupère le nouvel index.html.
 *
 * Le navigateur donne le MÊME message quand le réseau est coupé ou quand le serveur répond 502 :
 * recharger alors quitterait la page lue pour la page d'erreur du navigateur. Le rechargement ne part
 * donc que hors mode hors ligne, et après qu'une requête HEAD a confirmé le 404 du morceau (Safari ne
 * donne pas son adresse : c'est la page visée qui est interrogée, elle doit répondre).
 */
import { Injectable, inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';

/** L291 — chemin (sans « / ») de la page « Page indisponible », chargée avec l'application. */
export const PAGE_INDISPONIBLE = 'page-indisponible';

const MESSAGES = [
  /Failed to fetch dynamically imported module/i, // Chromium, Edge
  /error loading dynamically imported module/i, // Firefox
  /Importing a module script failed/i, // Safari
];

/** Un seul rechargement par minute : si le morceau manque encore après, l'erreur reste visible. */
export const RECHARGEMENT_CLE = 'wh40k.morceau-absent';
const DELAI_MS = 60_000;

function messageDe(err: unknown): string {
  return err instanceof Error ? err.message : typeof err === 'string' ? err : '';
}

export function estMorceauAbsent(err: unknown): boolean {
  const message = messageDe(err);
  return MESSAGES.some((re) => re.test(message));
}

/** Adresse du morceau, quand le navigateur la met dans le message (Chromium, Firefox) ; `null` sinon (Safari). */
export function adresseDuMorceau(err: unknown): string | null {
  if (!estMorceauAbsent(err)) return null;
  const m = /:\s*(https?:\/\/\S+)\s*$/.exec(messageDe(err));
  return m ? m[1] : null;
}

/** Requête HEAD sur `url` : son statut HTTP ; rejette si la requête n'aboutit pas (réseau coupé). */
export type Verifier = (url: string) => Promise<number>;

const headReel: Verifier = (url) =>
  fetch(url, { method: 'HEAD', cache: 'no-store', credentials: 'same-origin' }).then((r) => r.status);

export interface OptionsRechargement {
  maintenant?: number;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  verifier?: Verifier;
  /** `navigator.onLine` ; `undefined` (inconnu) vaut en ligne. */
  enLigne?: boolean;
}

/**
 * Recharge sur `url` si `err` est un morceau absent, que le navigateur est en ligne, qu'aucun
 * rechargement n'a eu lieu depuis une minute, et que le serveur confirme : le morceau répond 404 ou,
 * sans son adresse, la page visée répond 2xx. Renvoie vrai si la page a été rechargée.
 */
export async function rechargerSiMorceauAbsent(
  err: unknown,
  url: string,
  recharger: (url: string) => void,
  {
    maintenant = Date.now(),
    storage = stockage(),
    verifier = headReel,
    enLigne = globalThis.navigator?.onLine,
  }: OptionsRechargement = {},
): Promise<boolean> {
  if (!estMorceauAbsent(err) || enLigne === false || !storage) return false;
  try {
    if (dansLaMinute(storage, maintenant)) return false;
  } catch {
    return false; // stockage refusé : pas de garde possible, donc pas de rechargement (risque de boucle)
  }
  const morceau = adresseDuMorceau(err);
  let confirme: boolean;
  try {
    const statut = await verifier(morceau ?? url);
    confirme = morceau ? statut === 404 : statut >= 200 && statut < 300;
  } catch {
    return false; // la requête n'aboutit pas : réseau coupé, recharger mènerait à la page d'erreur du navigateur
  }
  if (!confirme) return false;
  try {
    if (dansLaMinute(storage, maintenant)) return false; // un autre échec a rechargé pendant la vérification
    storage.setItem(RECHARGEMENT_CLE, String(maintenant));
  } catch {
    return false;
  }
  recharger(url);
  return true;
}

function dansLaMinute(storage: Pick<Storage, 'getItem'>, maintenant: number): boolean {
  const dernier = Number(storage.getItem(RECHARGEMENT_CLE));
  return Number.isFinite(dernier) && dernier > 0 && maintenant - dernier < DELAI_MS;
}

function stockage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Gestionnaire d'échec de navigation du routeur (`withNavigationErrorHandler`, appelé dans le contexte
 * d'injection) : recharge sur la page visée, une fois le 404 confirmé.
 *
 * L291 : quand c'est la PREMIÈRE navigation qui échoue sur un morceau absent (page rechargée dont le
 * morceau manque encore : le rechargement n'a lieu qu'une fois par minute), il n'y a aucune page à
 * garder ; Angular 22 remettait l'adresse à « / » sans rien afficher. On mène à « Page indisponible »
 * sans toucher à l'adresse visée dans la barre (`skipLocationChange` ; pas `browserUrl`, qui range l'adresse
 * interne dans `history.state`, restaurée par le routeur au rechargement), d'où « Recharger la page » la redemande.
 * Une navigation suivante qui échoue laisse le visiteur sur la page qu'il lisait (R7, 502).
 */
export function surEchecDeNavigation(echec: { error: unknown; url: string }): RedirectCommand | void {
  const router = inject(Router);
  const premiere = !router.navigated;
  const decision = rechargerSiMorceauAbsent(echec.error, echec.url, (url) => globalThis.location.assign(url))
    .catch(() => false);
  inject(RechargementEnCours).decision = decision;
  const redirection = pageIndisponible(echec, premiere);
  if (redirection) return new RedirectCommand(router.parseUrl(redirection.vers), { skipLocationChange: true });
}

/** Décision pure de L291 : vers « Page indisponible » (adresse visée gardée) seulement à la première navigation sur un morceau absent. */
export function pageIndisponible(
  echec: { error: unknown; url: string },
  premiereNavigation: boolean,
): { vers: string; adresse: string } | null {
  if (!premiereNavigation || !estMorceauAbsent(echec.error)) return null;
  return { vers: '/' + PAGE_INDISPONIBLE, adresse: echec.url };
}

/**
 * L291 r1 — la décision de rechargement de la dernière navigation échouée (requête HEAD en cours) :
 * vrai si la page part se recharger. Lue par la garde de « Page indisponible ».
 */
@Injectable({ providedIn: 'root' })
export class RechargementEnCours {
  decision: Promise<boolean> | null = null;
}

/** Au-delà, la requête HEAD qui ne répond pas ne retient plus la page : on dit qu'elle est indisponible. */
export const ATTENTE_RECHARGEMENT_MS = 4_000;

/**
 * L291 r1 — garde de « Page indisponible » : tant que le rechargement est en train d'être décidé, la page
 * n'est pas activée (ni titre, ni annonce, ni alerte) ; si la page part se recharger, elle ne l'est jamais
 * (la promesse ne se résout pas, le navigateur quitte la page). Sans rechargement, ou au bout de
 * `ATTENTE_RECHARGEMENT_MS`, elle s'affiche. Visite directe : aucune décision, elle s'affiche tout de suite.
 */
export const attendreLeRechargement: CanActivateFn = () => {
  const decision = inject(RechargementEnCours).decision;
  if (!decision) return true;
  const delai = new Promise<boolean>((r) => setTimeout(() => r(false), ATTENTE_RECHARGEMENT_MS));
  return Promise.race([decision, delai]).then((recharge) => (recharge ? new Promise<boolean>(() => undefined) : true));
};
