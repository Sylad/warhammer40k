// L276 — fichier de mise en place des e2e et des acceptations (setupFiles) : chaque navigateur lancé par
// `chromium.launch` a des pages dont `goto` recharge la page quand le réseau de la machine a coupé une ressource
// locale (`net::ERR_NETWORK_CHANGED`, voir reseau-change.ts).
import { poserSurPrototype } from './reseau-change';

type Lanceur = { launch: (...a: unknown[]) => Promise<{ newPage(): Promise<object & { close(): Promise<void> }> }> };
const LANCEUR_POSE = Symbol.for('wh40k.e2e.lanceurPose');

let chromium: (Lanceur & { [LANCEUR_POSE]?: true }) | null = null;
try {
  chromium = (await import('playwright-core')).chromium as unknown as Lanceur;
} catch {
  chromium = null;
}

if (chromium && !chromium[LANCEUR_POSE]) {
  const lancer = chromium.launch.bind(chromium);
  chromium.launch = async (...a: unknown[]) => {
    const navigateur = await lancer(...a);
    // Le prototype des pages n'est pas exporté par playwright-core : lu sur une page jetable.
    const page = await navigateur.newPage();
    poserSurPrototype(Object.getPrototypeOf(page));
    await page.close();
    return navigateur;
  };
  chromium[LANCEUR_POSE] = true;
}
