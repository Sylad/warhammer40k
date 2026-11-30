import { Observable, catchError, defer, from, map, of, switchMap } from 'rxjs';

/** Nature d'une image locale d'unité : scan de fiche technique, ou portrait / insigne (L120). */
export type LocalUnitImageKind = 'fiche' | 'portrait';

export interface LocalUnitImage { url: string; kind: LocalUnitImageKind }

/** Identifiants des images locales présentes côté serveur (`GET /api/images/unit-images`, L222). */
export interface UnitImageIndex { datasheets: string[]; portraits: string[] }

const headOk = (url: string): Promise<boolean> =>
  fetch(url, { method: 'HEAD' }).then(r => r.ok, () => false);

/**
 * Image locale d'une unité : sa fiche technique d'abord (`/api/images/datasheets/:id`, scan 898×596), sinon son
 * portrait local (`/api/images/portraits/:id`), sinon `null` (l'appelant se rabat sur le wiki). Un échec réseau ou un
 * 5xx vaut une absence. Avec `index` (L222), seule une image listée est sondée : une absence connue n'envoie aucun HEAD,
 * donc aucun 404 dans la console ; sans index (`null`, l'API de l'index a échoué) on sonde comme avant. Le type suit l'URL qui a répondu : un portrait n'est jamais présenté comme fiche technique.
 * L134 : ne sert plus que de repli quand l'unité ne porte pas `imageLocale` (API antérieure à L134) — voir `resoudreImageUnite`.
 */
export async function localUnitImage(
  urls: { datasheet: string; portrait: string },
  known?: { index: UnitImageIndex | null; unitId: string },
): Promise<LocalUnitImage | null> {
  const index = known?.index ?? null;
  if ((!index || index.datasheets.includes(known!.unitId)) && await headOk(urls.datasheet)) return { url: urls.datasheet, kind: 'fiche' };
  if ((!index || index.portraits.includes(known!.unitId)) && await headOk(urls.portrait)) return { url: urls.portrait, kind: 'portrait' };
  return null;
}

/** Ce que `resoudreImageUnite` lit d'une unité. */
export interface UniteImageable { id: string; nom: string; wikiQuery?: string; imageLocale?: LocalUnitImageKind | null }

export interface ImageUniteDeps {
  datasheetUrl(unitId: string): string;
  portraitUrl(unitId: string): string;
  getWikiImage(query: string): Observable<{ imageUrl: string | null; erreur?: boolean }>;
  unitImageIndex(): Observable<UnitImageIndex | null>;
}

/** Image résolue ; `definitif: false` = le wiki a échoué (réseau, 429…) : à ne pas garder, une autre visite réessaiera. */
export interface ImageUniteResolue { image: LocalUnitImage | null; definitif: boolean }

/**
 * L134 — image d'une carte ou du héros d'une unité, sans aucune sonde quand l'API dit ce qui existe :
 * `imageLocale` (`/api/units`) vaut `fiche` → la fiche technique, `portrait` → le portrait local, `null` → le portrait du
 * wiki (`wikiQuery`, sinon le nom ; présenté comme portrait). Champ absent (API antérieure) : index L222 puis HEAD des
 * seules images listées, puis le wiki. Une erreur n'est jamais propagée : pas d'image.
 */
export function resoudreImageUnite(u: UniteImageable, deps: ImageUniteDeps): Observable<ImageUniteResolue> {
  const wiki = (): Observable<ImageUniteResolue> => deps.getWikiImage(u.wikiQuery ?? u.nom).pipe(
    map(r => ({ image: r.imageUrl ? { url: r.imageUrl, kind: 'portrait' as const } : null, definitif: !r.erreur })),
    catchError(() => of({ image: null, definitif: false })),
  );
  if (u.imageLocale === 'fiche') return of({ image: { url: deps.datasheetUrl(u.id), kind: 'fiche' }, definitif: true });
  if (u.imageLocale === 'portrait') return of({ image: { url: deps.portraitUrl(u.id), kind: 'portrait' }, definitif: true });
  if (u.imageLocale === null) return wiki();
  return defer(() => deps.unitImageIndex()).pipe(
    catchError(() => of(null)),
    switchMap(index => from(localUnitImage(
      { datasheet: deps.datasheetUrl(u.id), portrait: deps.portraitUrl(u.id) },
      { index: indexValide(index), unitId: u.id },
    )).pipe(catchError(() => of(null)))),
    switchMap(local => local ? of({ image: local, definitif: true }) : wiki()),
  );
}

/** Un index qui n'a pas la forme `{ datasheets: [], portraits: [] }` (réponse inattendue, `[]`) vaut un index absent. */
function indexValide(index: unknown): UnitImageIndex | null {
  const i = index as Partial<UnitImageIndex> | null | undefined;
  return i && Array.isArray(i.datasheets) && Array.isArray(i.portraits) ? i as UnitImageIndex : null;
}
