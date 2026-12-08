// @vitest-environment node
// L285 (QA de L234 du 04-12) : les fiches /subfactions/:id, /lore/primarchs/:id, /lore/timeline/:id et
// les fiches vaisseau, saint, titan, équipement n'avaient pas d'attentes parcourables dans
// docs/qa/expectations.md (lu par qa-reviewer) : pas d'id à visiter, un titre seul, ou une section
// commune sans adresse. Chaque fiche a désormais sa section `## <route>/:id` avec un id réel et son
// adresse. Chaque nom, compte, titre de panneau, lien et appel d'API écrit est comparé ici à sa source
// (seed servi par l'API, gabarit du composant, service) : une attente qui dérive échoue ici, pas en QA.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const racine = resolve(__dirname, '../../../..');
const lire = (p: string) => readFileSync(resolve(racine, p), 'utf8');
type Fiche = Record<string, unknown> & { id: string; name: string };
const seed = <T = Fiche>(f: string): T[] => JSON.parse(lire(`backend/seed/${f}.json`));
const composant = (d: string) => lire(`frontend/src/app/features/${d}/${d}.component.ts`);
const md = lire('docs/qa/expectations.md');
const service = lire('frontend/src/app/core/services/warhammer.service.ts');

function section(titre: string): string {
  const start = md.indexOf(`\n## ${titre}\n`);
  if (start < 0) return '';
  const fin = md.indexOf('\n## ', start + 1);
  return md.slice(start, fin < 0 ? undefined : fin);
}
const position = (titre: string) => md.indexOf(`\n## ${titre}\n`);
const lignes = (s: string, prefixe: string) => s.split('\n').filter((l) => l.startsWith(`- ${prefixe}`));
const ligne = (s: string, prefixe: string, re: RegExp) => lignes(s, prefixe).find((l) => re.test(l)) ?? '';
/** Id à visiter : « Visiter <id> (`<adresse>`) », l'adresse étant la route de la section avec cet id. */
function visite(s: string, route: string): string {
  const m = /^Visiter ([a-z0-9-]+) \(`([^`]+)`\)/m.exec(s);
  expect(m, 'ligne « Visiter <id> (`<adresse>`) »').not.toBeNull();
  expect(m![2]).toBe(route.replace(':id', m![1]));
  return m![1];
}
/** Les titres de panneau écrits existent dans le gabarit, en h2. */
function h2DuGabarit(src: string, titres: string[]) {
  for (const t of titres) expect(src, `<h2>${t}</h2>`).toContain(`<h2>${t}</h2>`);
}

interface Cas {
  route: string;
  liste: string;
  fichier: string;
  dossier: string;
  api: string;
  type: string;
  introuvable: string;
  retour: string;
}
const LORE: Cas[] = [
  { route: '/lore/ships/:id', liste: '/lore/ships', fichier: 'legendary-ships', dossier: 'ship-detail', api: '/api/lore/ships', type: 'Vaisseau', introuvable: 'Vaisseau', retour: 'Tous les vaisseaux' },
  { route: '/lore/saints/:id', liste: '/lore/saints', fichier: 'living-saints', dossier: 'saint-detail', api: '/api/lore/saints', type: 'Saint', introuvable: 'Saint', retour: 'Tous les saints' },
  { route: '/lore/titans/:id', liste: '/lore/titans', fichier: 'god-machines', dossier: 'titan-detail', api: '/api/lore/god-machines', type: 'Machine', introuvable: 'Machine', retour: 'Toutes les machines' },
  { route: '/lore/equipment/:id', liste: '/lore/equipment', fichier: 'equipment', dossier: 'equipment-detail', api: '/api/lore/equipment', type: 'Équipement', introuvable: 'Équipement', retour: 'Tout l’équipement' },
  { route: '/lore/primarchs/:id', liste: '/lore/primarchs', fichier: 'primarchs', dossier: 'primarch-detail', api: '/api/lore/primarchs', type: 'Primarque', introuvable: 'Primarque', retour: 'Tous les Primarques' },
];

describe('L285 — chaque fiche a sa section, un id réel et son adresse', () => {
  it('R1 — plus de section commune sans adresse', () => {
    expect(md).not.toMatch(/\n## Fiches de lore/);
  });

  for (const c of LORE) {
    describe(c.route, () => {
      const s = section(c.route);
      const src = composant(c.dossier);
      const routes = lire('frontend/src/app/app.routes.ts');

      it('section après la liste, id du seed, h1 = nom du seed (et titre d\'onglet), titre de route nommé', () => {
        expect(s).not.toBe('');
        expect(position(c.route)).toBeGreaterThan(position(c.liste));
        const id = visite(s, c.route);
        const e = seed(c.fichier).find((x) => x.id === id);
        expect(e, id).toBeDefined();
        const h1 = ligne(s, 'shows:', /h1/);
        expect(h1).toContain(`h1 « ${e!.name} »`);
        expect(h1).toContain(`« ${e!.name} — Warhammer 40 000 »`);
        expect(h1).toContain(`« ${c.type} »`);
        expect(routes).toMatch(new RegExp(`path: '${c.route.slice(1)}',[\\s\\S]{0,200}?title: '${c.type}'`));
      });

      it('404 et 500 : libellés et lien de retour du gabarit', () => {
        expect(src).toContain(`'${c.introuvable} introuvable'`);
        expect(src).toContain(`'${c.introuvable} indisponible'`);
        expect(src).toContain(`backLabel="${c.retour}"`);
        expect(src).toContain(`backLink="${c.liste}"`);
        const l404 = ligne(s, '404', /introuvable/);
        expect(l404).toContain(`${c.liste}/n-existe-pas`);
        expect(l404).toContain(`h1 « ${c.introuvable} introuvable »`);
        expect(l404).toContain(`« ${c.retour} » vers ${c.liste}`);
        expect(l404).toContain(`${c.api}/n-existe-pas`);
        expect(ligne(s, '500', /indisponible/)).toContain(`h1 « ${c.introuvable} indisponible »`);
      });

      it('api : l\'objet demandé par le service à l\'adresse écrite', () => {
        const id = visite(s, c.route);
        expect(service).toContain(`\${this.base}${c.api.slice(4)}/\${id}`);
        expect(lignes(s, 'api:').join(' ')).toContain(`${c.api}/${id} (un objet)`);
      });

      it('barre d\'ancres collée (attentes de L103)', () => {
        expect(src).toContain('class="anchor-nav"');
        expect(ligne(s, 'shows:', /barre d'ancres \(`\.anchor-nav`\)/)).toMatch(/à 1 px près/);
        expect(ligne(s, 'never:', /barre d'ancres à top 0/)).not.toBe('');
      });
    });
  }
});

describe('L285 — panneaux des fiches du lore comptés depuis le seed', () => {
  const fiche = (f: string, id: string) => seed<Record<string, unknown[] | string>>(f).find((x) => x['id'] === id)!;
  const n = (v: unknown) => (Array.isArray(v) ? v.length : -1);

  it('vaisseau phalanx', () => {
    const s = section('/lore/ships/:id');
    const e = fiche('legendary-ships', 'phalanx');
    const l = ligne(s, 'shows:', /panneaux h2/);
    h2DuGabarit(composant('ship-detail'), ['Description', 'Histoire Complète', 'Spécifications', 'Batailles Notables']);
    expect(l).toContain(`Spécifications (${n(e['specs'])})`);
    expect(l).toContain(`Batailles Notables (${n(e['notableBattles'])})`);
  });

  it('saint saint-celestine', () => {
    const s = section('/lore/saints/:id');
    const e = fiche('living-saints', 'saint-celestine');
    const l = ligne(s, 'shows:', /panneaux h2/);
    h2DuGabarit(composant('saint-detail'), ['Description', 'Histoire & Hagiographie', 'Miracles & Pouvoirs', 'Batailles & Apparitions', 'Citations']);
    expect(l).toContain(`Miracles & Pouvoirs (${n(e['miracles'])})`);
    expect(l).toContain(`Batailles & Apparitions (${n(e['notableBattles'])})`);
    expect(l).toContain(`Citations (${n(e['quotes'])})`);
    expect(ligne(s, 'shows:', /galleryPages/)).toContain(`${n(e['galleryPages'])} pages`);
  });

  it('titan warhound-titan', () => {
    const s = section('/lore/titans/:id');
    const e = fiche('god-machines', 'warhound-titan');
    const l = ligne(s, 'shows:', /panneaux h2/);
    h2DuGabarit(composant('titan-detail'), ['Description', 'Histoire & Doctrine', 'Spécifications', 'Exemples Notables']);
    expect(l).toContain(`Spécifications (${n(e['specs'])})`);
    expect(l).toContain(`Exemples Notables (${n(e['notableExamples'])})`);
  });

  it('équipement boltgun-astartes', () => {
    const s = section('/lore/equipment/:id');
    const e = fiche('equipment', 'boltgun-astartes');
    const l = ligne(s, 'shows:', /panneaux h2/);
    h2DuGabarit(composant('equipment-detail'), ['Description', 'Histoire & Lore', 'Spécifications', 'Porteurs / Variantes Notables', 'Citation']);
    expect(e['loreLong'] && e['specs'] && e['citation']).toBeTruthy();
    expect(l).toContain(`Porteurs / Variantes Notables (${n(e['notable'])})`);
    expect(n(e['factionIds'])).toBeGreaterThan(0);
    expect(l).toContain('« Factions liées »');
  });

  it('primarque lion-eljonson : panneaux, batailles, citations restantes, primarques liés, légion', () => {
    const s = section('/lore/primarchs/:id');
    const tous = seed<Fiche & { relatedPrimarchIds: string[]; quotes: string[]; notableBattles: unknown[]; subFactionId: string; legion: string }>('primarchs');
    const p = tous.find((x) => x.id === 'lion-eljonson')!;
    const src = composant('primarch-detail');
    h2DuGabarit(src, ['Description', 'Personnalité', 'Origines & Monde Natal', 'Grande Croisade', "Hérésie d'Horus", 'Destin', 'Héritage', 'Chronologie · Batailles Notables']);
    for (const champ of ['personality', 'earlyLife', 'greatCrusade', 'heresy', 'finalFate', 'legacy']) expect(p[champ], champ).toBeTruthy();
    const l = ligne(s, 'shows:', /panneaux h2/);
    expect(l).toContain(`Chronologie · Batailles Notables (${p.notableBattles.length} batailles)`);
    // otherQuotes : les citations 0, 1 et 2 sont dans Personnalité, Hérésie et Destin.
    const restantes = p.quotes.length - 3;
    expect(l).toContain(`Autres citations (${restantes} citation`);
    expect(src).toContain("'Autres citations' : 'Citations Canon'");
    expect(src).toContain('aria-label="Sommaire de la page"');
    const lies = ligne(s, 'shows:', /Primarques liés/);
    for (const id of p.relatedPrimarchIds) {
      expect(lies).toContain(tous.find((x) => x.id === id)!.name);
      expect(lignes(s, 'api:').join(' ')).toContain(`/api/lore/primarchs/${id}`);
    }
    expect(lies).toContain(`Légion « ${p.legion} »`);
    expect(lies).toContain(`/subfactions/${p.subFactionId}`);
    expect(lignes(s, 'api:').join(' ')).toContain(`/api/subfactions/${p.subFactionId}`);
  });
});

describe('L285 — liens latéraux des fiches = seed', () => {
  const factions = seed<{ id: string; nom: string }>('factions');
  const nom = (id: string) => factions.find((f) => f.id === id)!.nom;
  const un = <T>(f: string, id: string) => seed<T & { id: string }>(f).find((x) => x.id === id)!;

  it('vaisseau : faction et primarque associé', () => {
    const e = un<{ factionId: string; relatedPrimarchId: string }>('legendary-ships', 'phalanx');
    const l = ligne(section('/lore/ships/:id'), 'shows:', /« Liens »/);
    expect(l).toContain(`« Faction · ${nom(e.factionId)} » vers /factions/${e.factionId}`);
    expect(l).toContain(`« Primarque associé » vers /lore/primarchs/${e.relatedPrimarchId}`);
  });
  it('titan : faction', () => {
    const e = un<{ factionId: string }>('god-machines', 'warhound-titan');
    expect(ligne(section('/lore/titans/:id'), 'shows:', /« Liens »/)).toContain(`« Faction · ${nom(e.factionId)} » vers /factions/${e.factionId}`);
  });
  it('équipement : factions liées', () => {
    const e = un<{ factionIds: string[] }>('equipment', 'boltgun-astartes');
    const l = ligne(section('/lore/equipment/:id'), 'shows:', /Factions liées/);
    for (const f of e.factionIds) expect(l).toContain(`${nom(f)} vers /factions/${f}`);
  });
});

describe('L285 — /subfactions/:id', () => {
  const s = section('/subfactions/:id');
  type Sub = Fiche & { factionId: string; type: string; parentSubFactionId?: string; primarch?: string; primarchId?: string; homeworld?: string; notableBattles?: { name: string }[] };
  const subs = seed<Sub>('subfactions');
  const src = composant('subfaction-detail');

  it('id réel, h1 = nom du seed, titre d\'onglet', () => {
    const id = visite(s, '/subfactions/:id');
    const sub = subs.find((x) => x.id === id)!;
    expect(sub).toBeDefined();
    expect(ligne(s, 'shows:', /h1/)).toContain(`h1 « ${sub.name} »`);
    expect(ligne(s, 'shows:', /h1/)).toContain(`« ${sub.name} — Warhammer 40 000 »`);
  });

  it('panneaux, batailles et successeurs comptés depuis le seed', () => {
    const sub = subs.find((x) => x.id === 'ultramarines')!;
    h2DuGabarit(src, ['Histoire & Lore', 'État Actuel · M42', 'Batailles Notables', 'Unités notables']);
    expect(src).toContain("'Chapitres successeurs' : 'Successeurs'");
    const l = ligne(s, 'shows:', /panneaux h2/);
    expect(l).toContain(`Batailles Notables (${sub.notableBattles!.length} : ${sub.notableBattles!.map((b) => b.name).join(', ')})`);
    const succ = subs.filter((x) => x.parentSubFactionId === 'ultramarines');
    expect(l).toContain(`Chapitres successeurs (${succ.length} liens`);
    expect(l).toContain(`« ${succ[0].name} »`);
    expect(lignes(s, 'api:').join(' ')).toContain(`/api/subfactions/ultramarines/successors (${succ.length} sous-factions)`);
  });

  it('colonne Informations clés = seed (type, primarque, monde-mère, faction parente)', () => {
    const sub = subs.find((x) => x.id === 'ultramarines')!;
    const faction = seed<{ id: string; nom: string }>('factions').find((f) => f.id === sub.factionId)!;
    const l = ligne(s, 'shows:', /Informations clés/);
    expect(src).toContain(`${sub.type}: 'Chapitre'`);
    expect(l).toContain('Type « Chapitre »');
    expect(l).toContain(`« ${sub.primarch} → » vers /lore/primarchs/${sub.primarchId}`);
    expect(l).toContain(`Monde-mère « ${sub.homeworld} »`);
    expect(l).toContain(`« ${faction.nom} » vers /factions/${faction.id}`);
    expect(src).toContain('← Toutes les sous-factions de {{ d.faction?.nom }}');
    expect(l).toContain(`« ← Toutes les sous-factions de ${faction.nom} »`);
    expect(lignes(s, 'api:').join(' ')).toContain(`/api/factions/${faction.id}`);
  });

  it('un successeur sans successeur : « Successeur de » et aucun panneau de successeurs', () => {
    const l = ligne(s, 'shows:', /Successeur de/);
    const id = /sur ([a-z0-9-]+) \(sans successeur\)/.exec(l)?.[1] ?? '';
    const sub = subs.find((x) => x.id === id);
    expect(sub, id).toBeDefined();
    expect(subs.some((x) => x.parentSubFactionId === id)).toBe(false);
    const parent = subs.find((x) => x.id === sub!.parentSubFactionId)!;
    expect(l).toContain(`« ${parent.name} » vers /subfactions/${parent.id}`);
    expect(s).toContain(`Visiter ultramarines (\`/subfactions/ultramarines\`), puis ${id} (\`/subfactions/${id}\`)`);
    expect(src).toContain('<dt>Successeur de</dt>');
  });

  it('404 et 500 : libellés du gabarit', () => {
    expect(src).toContain('heading="Sous-faction introuvable" backLink="/factions" backLabel="Toutes les factions"');
    expect(src).toContain('heading="Sous-faction indisponible"');
    expect(ligne(s, '404', /Sous-faction introuvable/)).toContain('« Toutes les factions » vers /factions');
    expect(ligne(s, '500', /Sous-faction indisponible/)).toMatch(/Réessayer/);
  });
});

describe('L285 — /lore/timeline/:id donne aussi son adresse', () => {
  it('« Visiter <id> (`/lore/timeline/<id>`) »', () => {
    const s = section('/lore/timeline/:id');
    const id = visite(s, '/lore/timeline/:id');
    expect(seed<{ id: string }>('timeline-events').some((x) => x.id === id)).toBe(true);
  });
});
