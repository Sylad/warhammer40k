// @vitest-environment node
// L30 — générateur des données publiques de la page « Plan de travail » (modèle
// ol-companion L23 / finance-tracker L48) et preuve qu'aucun texte privé du plan
// (notes, verdicts UX, raisons d'abandon, titres bruts, titres de sous-tâches)
// n'atteint le JSON publié ni l'application construite.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  CLOS_AVANT_LA_REGLE,
  buildPlan,
  checkPublicTitle,
  closSansNouveaute,
  findLeaks,
  hiddenVisibleLots,
  isDenied,
  isProcessLot,
  privateTexts,
  readNewsTitles,
  readPlan,
  renderPlan,
  scanDir,
} from './plan-data.mjs';
import './sans-git-herite.mjs';
import { groupPlan } from '../src/app/features/plan/plan.utils.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const RAF = `${root}/.cadence/raf.yaml`;
const NEWS = `${root}/frontend/public/nouveautes-data/nouveautes.json`;
const PLAN_JSON = `${root}/frontend/public/plan-data/plan.json`;
const DIST = `${root}/frontend/dist/frontend/browser`;

const raf = {
  version: 1,
  project: 'demo',
  prefix: 'L',
  lots: [
    {
      id: 'L1',
      title: 'Page publique (route /x, localStorage)',
      public: 'Une page publique',
      status: 'done',
      visible: true,
      estimate: 0.5,
      quickwin: true,
      created: '2026-09-01',
      started: '2026-09-02',
      finished: '2026-09-03',
      ux: { date: '2026-09-03', verdict: 'conforme après reprise du contraste' },
      notes: [{ date: '2026-09-02', text: 'note privée : réglage du serveur maison' }],
      tasks: [
        { id: 't1', title: 'Contraste du texte secondaire', public: 'Textes plus contrastés', status: 'done', notes: [{ date: '2026-09-02', text: 'sous-tâche : remarque privée' }] },
        { id: 't2', title: 'Clavier (tabindex) du panneau', status: 'todo', sha: 'abc1234' },
        { id: 't3', title: 'Étape abandonnée en route', status: 'dropped', reason: 'raison privée de la sous-tâche' },
      ],
    },
    { id: 'L2', title: 'Correctif interne', public: 'Interne', status: 'done', started: '2026-09-02', finished: '2026-09-02' },
    { id: 'L3', title: 'Lot visible: false', status: 'todo', visible: false },
    { id: 'L4', title: 'Nouvelle page (titre brut)', status: 'doing', visible: true, started: '2026-09-04' },
    { id: 'L5', title: 'Prévu sans titre public ni Nouveauté', status: 'todo', visible: true },
    { id: 'L6', title: 'Abandonné', public: 'Abandonné', status: 'dropped', visible: true, finished: '2026-09-04', reason: 'raison privée de l’abandon' },
    { id: 'L7', title: 'État inconnu', public: 'Inconnu', status: 'blocked', visible: true },
    { id: 'L8', title: 'Corriger une faille de sécurité', public: 'Plus robuste', status: 'done', visible: true },
    { id: 'L9', title: 'Écran X', public: 'Écran X', status: 'todo', visible: true, tasks: [{ id: 't1', title: 'Le PIN se lit en clair', status: 'todo' }] },
    { id: 'L10', title: 'Revue UX — Écran Y', status: 'done', visible: true, finished: '2026-09-05' },
    { id: 'L11', title: 'Revue UX — Écran Z', public: 'Un écran Z plus lisible', status: 'todo', visible: true },
  ],
};
// L4 et L10 ont une entrée Nouveautés ; L10 est un lot de processus (revue UX) sans `public:`.
const news = new Map([['L4', 'Une nouvelle page'], ['L10', 'Écran Y revu']]);

describe('buildPlan', () => {
  const plan = buildPlan(raf, { newsTitles: news });

  it('publie les lots visibles ayant un titre public (public: puis Nouveauté), hors abandonnés, processus sans public:, liste noire et états inconnus', () => {
    expect(plan.lots.map((l) => l.id)).toEqual(['L1', 'L4', 'L9', 'L11']);
  });

  it('ne garde que id, titre public, état, dates et l’avancement n/m (jamais les titres des sous-tâches)', () => {
    expect(plan).toEqual({
      version: 1,
      project: 'demo',
      lots: [
        {
          id: 'L1',
          title: 'Une page publique',
          status: 'done',
          started: '2026-09-02',
          finished: '2026-09-03',
          tasks: { done: 1, total: 2 },
        },
        { id: 'L4', title: 'Une nouvelle page', status: 'doing', started: '2026-09-04' },
        // Seule sous-tâche de L9 sur la liste noire sécurité : retirée du décompte.
        { id: 'L9', title: 'Écran X', status: 'todo' },
        { id: 'L11', title: 'Un écran Z plus lisible', status: 'todo' },
      ],
    });
  });

  it('écarte les sous-tâches abandonnées (dropped) des deux nombres ; aucune restante = pas d’avancement', () => {
    const p = buildPlan({
      project: 'x',
      lots: [{
        id: 'L1', title: 'A', public: 'A', status: 'doing', visible: true,
        tasks: [
          { id: 't1', title: 'Abandonnée', status: 'dropped' },
          { id: 't2', title: 'Faite', status: 'done' },
          { id: 't3', title: 'À faire', status: 'todo' },
          { id: 't4', title: 'Abandonnée aussi', status: 'dropped' },
        ],
      }, {
        id: 'L2', title: 'B', public: 'B', status: 'todo', visible: true,
        tasks: [{ id: 't1', title: 'Seule, abandonnée', status: 'dropped' }],
      }],
    });
    expect(p.lots[0].tasks).toEqual({ done: 1, total: 2 });
    expect(p.lots[1].tasks).toBeUndefined();
  });

  it('ne publie pas la date de fin d’un lot non livré', () => {
    const p = buildPlan({ project: 'x', lots: [{ id: 'L1', title: 'A', public: 'A', status: 'doing', visible: true, started: '2026-09-01', finished: '2026-09-02' }] });
    expect(p.lots[0]).toEqual({ id: 'L1', title: 'A', status: 'doing', started: '2026-09-01' });
  });

  it('refuse un titre public non conforme (chemin, fichier, technique, identifiant, sécurité, > 80 caractères)', () => {
    const one = (pub) => ({ project: 'x', lots: [{ id: 'L1', title: 'A', public: pub, status: 'todo', visible: true }] });
    for (const bad of ['Route /plan', 'Plan depuis raf.yaml', 'Lu depuis plan.json', 'Pastille en localStorage', 'Suite de L12', 'Le PIN renforcé', 'x'.repeat(81), '   ']) {
      expect(() => buildPlan(one(bad)), bad).toThrow(/titre public/);
    }
    expect(() => buildPlan(one('y'.repeat(80)))).not.toThrow();
  });

  it('refuse aussi un titre de Nouveauté non conforme repris comme titre public', () => {
    const p = { project: 'x', lots: [{ id: 'L1', title: 'A', status: 'todo', visible: true }] };
    expect(() => buildPlan(p, { newsTitles: new Map([['L1', 'Voir docs/specs']]) })).toThrow(/titre public/);
  });

  it('accepte les dates déjà converties en Date par un autre lecteur YAML', () => {
    const p = buildPlan({ project: 'x', lots: [{ id: 'L1', title: 'A', public: 'A', status: 'doing', visible: true, started: new Date('2026-09-04T00:00:00Z') }] });
    expect(p.lots[0].started).toBe('2026-09-04');
  });

  it('refuse un plan sans liste de lots', () => {
    expect(() => buildPlan({ project: 'x' })).toThrow(/lots/);
  });
});

describe('hiddenVisibleLots', () => {
  it('liste les lots visibles non abandonnés masqués faute de titre public (ou par la liste noire)', () => {
    expect(hiddenVisibleLots(raf, { newsTitles: news })).toEqual([
      { id: 'L5', status: 'todo', why: 'sans titre public' },
      { id: 'L7', status: 'blocked', why: 'état non publié' },
      { id: 'L8', status: 'done', why: 'liste noire sécurité' },
      { id: 'L10', status: 'done', why: 'sans titre public' },
    ]);
  });
});

describe('textes privés et fuites', () => {
  const plan = buildPlan(raf, { newsTitles: news });
  const json = renderPlan(plan);

  it('privateTexts : notes (lots et sous-tâches), verdicts UX, raisons, titres bruts et titres de sous-tâches — jamais un titre publié', () => {
    const texts = privateTexts(raf, plan);
    for (const t of [
      'note privée : réglage du serveur maison',
      'sous-tâche : remarque privée',
      'conforme après reprise du contraste',
      'raison privée de l’abandon',
      'raison privée de la sous-tâche',
      'Page publique (route /x, localStorage)',
      'Nouvelle page (titre brut)',
      'Le PIN se lit en clair',
      'Contraste du texte secondaire',
      'Textes plus contrastés', // `public:` d'une sous-tâche : jamais publié non plus
    ]) {
      expect(texts).toContain(t);
    }
    // « Écran X » est à la fois titre brut et titre public de L9 : publié, donc pas privé.
    expect(texts).not.toContain('Écran X');
  });

  it('le JSON publié ne contient aucun texte privé', () => {
    expect(findLeaks(raf, json, plan)).toEqual([]);
    for (const leak of ['PIN', 'Textes plus', 'Contraste', 'note', 'privé', 'abc1234', 'estimate', 'quickwin', 'conforme', 'created', 'Revue UX', 'reason', 'verdict']) {
      expect(json).not.toContain(leak);
    }
  });

  it('findLeaks repère une note recopiée telle quelle ou échappée façon JSON / JS (\\uXXXX)', () => {
    const note = 'note privée : réglage du serveur maison';
    expect(findLeaks(raf, `bundle ${note} fin`, plan)).toEqual([note]);
    const ascii = JSON.stringify(note).replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
    expect(ascii).toContain('\\u00e9');
    expect(findLeaks(raf, `x=${ascii}`, plan)).toEqual([note]);
    const upper = ascii.replace(/\\u00e9/g, '\\u00E9');
    expect(findLeaks(raf, `x=${upper}`, plan)).toEqual([note]);
  });

  it('findLeaks repère une note accentuée écrite par esbuild en \\xHH (≤ 0xFF) et \\uHHHH au-delà', () => {
    const note = 'note privée : réglage du serveur maison';
    expect(findLeaks(raf, 'x="note priv\\xE9e : r\\xE9glage du serveur maison"', plan)).toEqual([note]);
    expect(findLeaks(raf, 'x="note priv\\xe9e : r\\xe9glage du serveur maison"', plan)).toEqual([note]);
    const reason = 'raison privée de l’abandon'; // é ≤ 0xFF, ’ = U+2019
    expect(findLeaks(raf, 'x="raison priv\\xE9e de l\\u2019abandon"', plan)).toEqual([reason]);
  });

  it('scanDir trouve une note accentuée plantée en \\xHH dans un bundle JS construit', () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-dist-xhh-'));
    writeFileSync(join(dir, 'main-ABC.js'), 'var e="note priv\\xE9e : r\\xE9glage du serveur maison";');
    expect(scanDir(raf, plan, dir)).toEqual([{ file: 'main-ABC.js', text: 'note privée : réglage du serveur maison' }]);
  });

  it('findLeaks repère un texte privé dont les guillemets ou apostrophes ont été échappés en entités HTML', () => {
    const reason = 'raison privée de l’abandon';
    expect(findLeaks(raf, `<p>raison priv&#233;e de l&#8217;abandon</p>`, plan)).toEqual([reason]);
    expect(findLeaks(raf, `<p>raison priv&eacute;e de l&rsquo;abandon</p>`, plan)).toEqual([]); // entités nommées : hors portée, documenté
  });

  it('faux positif évité : un titre brut ou de sous-tâche générique (« Plan de travail ») présent dans l’interface n’est pas une fuite', () => {
    const r = {
      project: 'x',
      lots: [{
        id: 'L1', title: 'Page Plan de travail', public: 'Une page Plan de travail : ce qui se prépare', status: 'doing', visible: true,
        notes: [{ text: 'court mais privé' }], // 16 caractères : une note reste cherchée
        tasks: [
          { id: 't1', title: 'Plan de travail', status: 'done' },
          { id: 't2', title: 'Une page Plan de travail', status: 'todo' }, // contenu dans le titre publié
          { id: 't3', title: 'Lien Plan de travail dans le tiroir du téléphone', status: 'todo' },
        ],
      }],
    };
    const p = buildPlan(r);
    const ui = '<h1>Plan de travail</h1><p>Une page Plan de travail : ce qui se prépare</p>';
    expect(findLeaks(r, ui, p)).toEqual([]);
    // Vraies fuites, toujours vues : titre de sous-tâche long et note, même courte.
    expect(findLeaks(r, `${ui} "Lien Plan de travail dans le tiroir du téléphone"`, p)).toEqual(['Lien Plan de travail dans le tiroir du téléphone']);
    expect(findLeaks(r, `${ui} court mais privé`, p)).toEqual(['court mais privé']);
  });

  // Recherche en un passage (porte rouge du 20-11 : 64 s de balayage de dist/ sous charge, délai RPC du worker
  // dépassé) : textes au même préfixe de 12 caractères, chevauchés, en fin de texte, chacun vu à part.
  it('findLeaks : textes au même préfixe, chevauchés ou en toute fin du fichier, chacun trouvé, dans l’ordre du plan', () => {
    const r = {
      project: 'x',
      lots: [{
        id: 'L1', title: 'Lot', status: 'doing', visible: true,
        notes: [{ text: 'note privée : réglage A du serveur' }, { text: 'note privée : réglage B du serveur' }, { text: 'serveur maison caché' }],
      }],
    };
    const p = buildPlan(r);
    expect(findLeaks(r, 'x note privée : réglage B du serveur', p)).toEqual(['note privée : réglage B du serveur']);
    expect(findLeaks(r, 'note priv\\u00e9e : r\\u00e9glage B du serveur maison caché', p)).toEqual(['note privée : réglage B du serveur', 'serveur maison caché']);
    expect(findLeaks(r, 'note privée : réglage A du serveu', p)).toEqual([]);
    expect(findLeaks(r, 'serveur maison caché note privée : réglage A du serveur', p)).toEqual(['note privée : réglage A du serveur', 'serveur maison caché']);
  });

  it('un titre brut long est toujours une fuite ; notes, verdicts et raisons restent cherchés dès 12 caractères', () => {
    const texts = privateTexts(raf, buildPlan(raf, { newsTitles: news }));
    expect(texts).toContain('Page publique (route /x, localStorage)');
    expect(texts).not.toContain('Correctif interne'); // titre brut de 17 caractères : trop générique pour être cherché
    expect(findLeaks(raf, 'x="Page publique (route /x, localStorage)"', buildPlan(raf, { newsTitles: news }))).toEqual(['Page publique (route /x, localStorage)']);
  });

  it('scanDir parcourt un dossier construit et nomme le fichier fautif', () => {
    const dir = mkdtempSync(join(tmpdir(), 'plan-dist-'));
    mkdirSync(join(dir, 'media'));
    writeFileSync(join(dir, 'index.html'), '<html></html>');
    writeFileSync(join(dir, 'media', 'app.js'), 'const a = "rien";');
    expect(scanDir(raf, plan, dir)).toEqual([]);
    writeFileSync(join(dir, 'media', 'plan.js'), 'const n = "sous-tâche : remarque privée";');
    expect(scanDir(raf, plan, dir)).toEqual([{ file: join('media', 'plan.js'), text: 'sous-tâche : remarque privée' }]);
  });
});

describe('checkPublicTitle', () => {
  it.each(['a/b', 'raf.yaml', 'plan.json', 'localStorage', 'voir L48', 'z'.repeat(81), '', 'Mot de passe oublié'])('rejette « %s »', (t) => {
    expect(() => checkPublicTitle(t, 'L1')).toThrow(/titre public/);
  });
  it.each(['Ligne 1\nligne 2', 'Retour\r chariot', 'Séparateur\u2028de ligne'])('rejette un retour à la ligne (%j)', (t) => {
    expect(() => checkPublicTitle(t, 'L1')).toThrow(/titre public.*ligne/);
  });
  it.each([2026, true, { a: 1 }, ['x'], null, undefined])('rejette une valeur qui n’est pas du texte (%j)', (t) => {
    expect(() => checkPublicTitle(t, 'L1')).toThrow(/titre public/);
  });
  it('YAML « public: 2026 » (nombre) refusé à la génération', () => {
    expect(() => buildPlan({ project: 'x', lots: [{ id: 'L1', title: 'A', public: 2026, status: 'todo', visible: true }] })).toThrow(/pas du texte/);
  });
  it('accepte « Une page Plan de travail : ce qui se prépare »', () => {
    expect(checkPublicTitle('  Une page Plan de travail : ce qui se prépare ', 'L30')).toBe('Une page Plan de travail : ce qui se prépare');
  });
});

describe('isProcessLot', () => {
  it('reconnaît les revues UX', () => {
    expect(isProcessLot({ title: 'Revue UX — Accueil' })).toBe(true);
    expect(isProcessLot({ title: 'Page Nouveautés' })).toBe(false);
  });
});

describe('readNewsTitles', () => {
  it('lit nouveautes.json (ordre de cadence, celui de la page) : titre de la PREMIÈRE entrée de chaque lot', () => {
    const dir = mkdtempSync(join(tmpdir(), 'news-'));
    const file = join(dir, 'nouveautes.json');
    // Deux entrées le même jour pour L1 : cadence a départagé par `created`, la page lie la première.
    writeFileSync(file, JSON.stringify({ entries: [
      { slug: '2026-09-10-b', title: 'Créée en dernier', date: '2026-09-10', lots: ['L1'] },
      { slug: '2026-09-10-a', title: 'Créée en premier', date: '2026-09-10', lots: ['L1', 'L2'] },
      { slug: '2026-09-01-c', title: 'Ancienne', date: '2026-09-01', lots: ['L2', 'L3'] },
    ] }));
    const m = readNewsTitles(file);
    expect(m.get('L1')).toBe('Créée en dernier');
    expect(m.get('L2')).toBe('Créée en premier');
    expect(m.get('L3')).toBe('Ancienne');
  });
  // L306 — entrées du vrai nouveautes.json ; le brouillon est le corps que pose `cadence news new` (joué plus bas par la vraie commande).
  describe('une entrée non rédigée n’annonce pas son lot (L306)', () => {
    const BROUILLON = "<p>Ce qui change pour l'utilisateur.</p>";
    const [recente, ancienne] = JSON.parse(readFileSync(NEWS, 'utf8')).entries;
    const titres = (...entries) => {
      const file = join(mkdtempSync(join(tmpdir(), 'news-')), 'nouveautes.json');
      writeFileSync(file, JSON.stringify({ entries: entries.map((e) => ({ ...e, lots: ['L302'] })) }));
      return readNewsTitles(file).get('L302');
    };
    it('gabarit intact ou effacé sans rien écrire : pas annoncé ; texte écrit sous le gabarit : annoncé', () => {
      expect(titres({ ...recente, html: BROUILLON })).toBeUndefined();
      expect(titres({ ...recente, html: '' })).toBeUndefined();
      expect(titres({ ...recente, html: `${BROUILLON}\n${recente.html}` })).toBe(recente.title);
    });
    it('second brouillon d’un lot déjà annoncé : toujours annoncé, titre et lien de la même entrée (la première)', () => {
      expect(titres({ ...recente, html: BROUILLON }, ancienne)).toBe(recente.title);
    });
  });
  it('fichier absent ou illisible = aucune Nouveauté', () => {
    expect(readNewsTitles(join(tmpdir(), 'n-existe-pas-l30.json')).size).toBe(0);
  });
});

describe('isDenied (filet de sécurité)', () => {
  it.each([
    'Sécurité : PIN absent en prod',
    'démo décidée sur X-Forwarded-Host forgeable',
    'Corriger une faille',
    'Injection SQL',
    'Renouveler le token',
    'Secret Kubernetes',
    'CVE-2026-1234',
    'Guard : bypass du quota',
  ])('écarte « %s »', (title) => {
    expect(isDenied(title)).toBe(true);
  });

  it.each(['Page Nouveautés', 'Revue UX — Galerie', 'Primarques', 'Saints & Saintes', 'Opinion'])('laisse passer « %s »', (title) => {
    expect(isDenied(title)).toBe(false);
  });
});

// ── Le vrai plan du dépôt ─────────────────────────────────────────────────────
describe('plan publié (.cadence/raf.yaml → public/plan-data/plan.json)', () => {
  it('titre d’un lot et lien « Voir la nouveauté » viennent de la même entrée (première du lot dans nouveautes.json)', () => {
    const { entries } = JSON.parse(readFileSync(NEWS, 'utf8'));
    const titles = readNewsTitles(NEWS);
    for (const [lot, title] of titles) expect(entries.find((e) => e.lots.includes(lot)).title).toBe(title);
  });

  const realRaf = readPlan(RAF);
  const committedText = () => readFileSync(PLAN_JSON, 'utf8');
  const committed = () => JSON.parse(committedText());

  it('plan.json est à jour avec .cadence/raf.yaml et docs/nouveautes (sinon : npm run plan)', () => {
    expect(committedText()).toBe(renderPlan(buildPlan(realRaf, { newsTitles: readNewsTitles(NEWS) })));
  });

  it('le plan réel a bien des textes privés à protéger, et AUCUN n’apparaît dans plan.json', () => {
    const notes = realRaf.lots.flatMap((l) => (l.notes ?? []).map((n) => String(n.text)));
    expect(notes.length).toBeGreaterThan(5);
    expect(privateTexts(realRaf, committed()).length).toBeGreaterThan(30);
    expect(findLeaks(realRaf, committedText(), committed())).toEqual([]);
  });

  // L304 (revue de VERSION, 31-12) — L302 (Iconographie) et L303 (Vidéos à 390 px) corrigent un écran mais avaient été
  // ajoutés au plan sans `visible: true` ni `public:`. Données : ces deux lots tels qu'ils sont dans .cadence/raf.yaml ;
  // seuls leur état et leur avis UX sont posés ici, pour que le cas tienne une fois les lots commencés, livrés ou abandonnés.
  describe('L302 et L303, corrections d’écran (L304)', () => {
    const lots = (etat) => ['L302', 'L303'].map((id) => ({ ...realRaf.lots.find((l) => l.id === id), ux: undefined, ...etat }));
    /** Lots visibles clos sans avis d'écran : `visible` et `ux` sont les champs du plan, rien n'est lu dans les titres. */
    const closSansAvis = (l) => l.filter((x) => x.visible === true && x.status === 'done' && !x.ux?.verdict).map((x) => x.id);

    it('prévus, /plan les montre par leur titre public au lieu de « Rien de prévu pour l’instant »', () => {
      const prevus = lots({ status: 'todo' });
      const page = groupPlan(buildPlan({ project: 'x', lots: prevus }).lots, new Date());
      expect(page.todo.map((l) => [l.id, l.title])).toEqual(prevus.map((l) => [l.id, l.public]));
    });

    it('clos sans avis UX, ils rougissent la porte ; avec un avis, non', () => {
      expect(closSansAvis(lots({ status: 'done' }))).toEqual(['L302', 'L303']);
      expect(closSansAvis(lots({ status: 'done', ux: { verdict: 'conforme' } }))).toEqual([]);
      expect(closSansAvis(lots({ status: 'todo' }))).toEqual([]);
    });

    // Relecture de L304 : le titre public disait « titans » ; 4 des 10 fiches de backend/seed/god-machines.json seulement en sont.
    it('le titre public de L302 couvre les dieux-machines, comme son titre', () => {
      const l302 = realRaf.lots.find((l) => l.id === 'L302');
      expect(l302.title).toContain('dieux-machines');
      expect(l302.public).toContain('dieux-machines');
    });

    // Relecture de L304 : un avis UX ne suffit pas, le visiteur doit aussi trouver la correction dans les Nouveautés.
    it('L302 et L303 ne sont pas clos sans Nouveauté', () => {
      const annonces = new Set(JSON.parse(readFileSync(NEWS, 'utf8')).entries.flatMap((e) => e.lots ?? []));
      const closSansNouveaute = (l) => l.filter((x) => x.status === 'done' && !annonces.has(x.id)).map((x) => x.id);
      expect(annonces.has('L293')).toBe(true); // lot réel, annoncé : le champ `lots` est bien lu
      expect(closSansNouveaute(realRaf.lots.filter((l) => ['L302', 'L303'].includes(l.id)))).toEqual([]);
    });

    it('un lot à écran déclaré (`screen:`) est visible', () => {
      const aEcran = realRaf.lots.filter((l) => l.screen);
      expect(aEcran.length).toBeGreaterThan(10);
      expect(aEcran.filter((l) => l.visible !== true).map((l) => l.id)).toEqual([]);
    });

    it('aucun lot visible du plan réel n’est clos sans avis UX', () => {
      expect(realRaf.lots.filter((l) => l.visible === true && l.status === 'done').length).toBeGreaterThan(100);
      expect(closSansAvis(realRaf.lots)).toEqual([]);
    });
  });

  // L305 (revue de VERSION, second avis, 31-12) — « le responsable enregistre l'avis UX puis clôture chaque lot sans avoir rédigé
  // sa Nouveauté ». La clôture écrit le plan, donc joue `npm run plan` (cadence.yaml, plan.onWrite) : la commande refuse, et /plan
  // garde le lot ouvert. Données : raf.yaml et nouveautes.json du dépôt ; L302 et L303 recopiés de raf.yaml au commit 2338023983,
  // pour que le cas tienne une fois ces lots livrés ou archivés. Seuls leur état, leur avis UX et leur Nouveauté sont posés ici.
  describe('clôture sans Nouveauté (L305)', () => {
    const LOTS = [
      { id: 'L302', title: 'Iconographie (dieux-machines, vaisseaux, saints) : la vignette coupe le haut et les jambes (53 à 76 % visibles) et n\'ouvre pas l\'image entière', public: "Vaisseaux, dieux-machines et saints : l'image entière, à agrandir d'un clic", status: 'todo', estimate: 1, visible: true, created: '2026-12-31' },
      { id: 'L303', title: 'Vidéos à 390 px : choisir un filtre fait sauter la page de 160 px quand la liste raccourcit', public: 'Vidéos au téléphone : la page ne saute plus quand on choisit un filtre', status: 'todo', estimate: 1, visible: true, created: '2026-12-31' },
    ];
    const ids = LOTS.map((l) => l.id);
    const sansCesLots = (entries) => entries.map((e) => ({ ...e, lots: e.lots.filter((id) => !ids.includes(id)) }));
    const news = sansCesLots(JSON.parse(readFileSync(NEWS, 'utf8')).entries);
    const clos = { status: 'done', finished: '2026-12-31', ux: { date: '2026-12-31', verdict: 'conforme' } };

    /** Plan réel où `id` prend `etat`, joué par la vraie commande sur un dossier temporaire qui publie déjà les deux lots « prévus ». */
    const jouer = (id, etat, { annonce = false, options = [] } = {}) => {
      const dir = mkdtempSync(join(tmpdir(), 'plan-l305-'));
      const [entree, nouveautes, sortie] = ['raf.yaml', 'nouveautes.json', 'plan.json'].map((f) => join(dir, f));
      const plan = (lots) => ({ ...realRaf, lots: [...realRaf.lots.filter((l) => !ids.includes(l.id)), ...lots] });
      const entries = annonce ? [{ slug: 'essai', title: 'Essai', date: '2026-12-31', lots: [id] }, ...news] : news;
      writeFileSync(nouveautes, JSON.stringify({ entries }));
      writeFileSync(sortie, renderPlan(buildPlan(plan(LOTS), { newsTitles: readNewsTitles(nouveautes) })));
      writeFileSync(entree, JSON.stringify(plan(LOTS.map((l) => (l.id === id ? { ...l, ...etat } : l))))); // JSON : du YAML valable
      const r = spawnSync(process.execPath, [`${root}/frontend/scripts/plan-data.mjs`, '--in', entree, '--news', nouveautes, '--out', sortie, ...options], { encoding: 'utf8' });
      return { code: r.status, err: r.stderr, publie: JSON.parse(readFileSync(sortie, 'utf8')).lots.find((l) => l.id === id).status };
    };

    it.each(ids)('%s : avis UX sans Nouveauté = refus qui le nomme, /plan le garde ouvert ; avec sa Nouveauté, il passe', (id) => {
      const refus = jouer(id, clos);
      expect(refus).toMatchObject({ code: 1, publie: 'todo' });
      expect(refus.err).toContain(`${id} : pas de Nouveauté rédigée`);
      expect(jouer(id, clos, { annonce: true })).toMatchObject({ code: 0, err: '', publie: 'done' });
    });

    // Relecture de L305 : une entrée peut annoncer plusieurs lots (celle de L31, L32, L33, L36 et L42) ; les autres restent annoncés.
    it('retirer L302 et L303 des Nouveautés n’en retire pas le lot annoncé avec eux', () => {
      expect(sansCesLots([{ lots: ['L302', 'L42'] }, { lots: ['L303'] }]).flatMap((e) => e.lots)).toEqual(['L42']);
    });

    it('--check (début de la porte et CI) refuse pour la même raison, pas pour un plan.json en retard', () => {
      const refus = jouer('L302', clos, { options: ['--check'] });
      expect(refus.code).toBe(1);
      expect(refus.err).toContain('L302 : pas de Nouveauté rédigée');
    });

    it('un lot visible encore ouvert ne demande pas de Nouveauté', () => {
      expect(jouer('L302', { status: 'doing' })).toMatchObject({ code: 0, publie: 'doing' });
    });

    it('seul un lot visible et clos est refusé ; L43 (clos le 30-10, avant la règle) est la seule exception', () => {
      const [l] = LOTS;
      const refuses = (...lots) => closSansNouveaute({ lots }, new Map([['L293', 'Annoncé']]));
      expect(refuses({ ...l, ...clos }, { ...l, ...clos, id: 'L293' })).toEqual(['L302']);
      expect(refuses({ ...l, ...clos, visible: false }, { ...l, status: 'dropped' }, { ...l, status: 'todo' })).toEqual([]);
      expect(CLOS_AVANT_LA_REGLE).toEqual(['L43']);
      expect(refuses({ ...l, ...clos, id: 'L43' })).toEqual([]);
      expect(closSansNouveaute(realRaf, readNewsTitles(NEWS))).toEqual([]);
    });

    // L306 (revue de VERSION, 31-12) — le refus dit la vraie cause. Projet jetable : les commandes de package.json, les deux dernières
    // Nouveautés du dépôt et leurs lots, plus L302 et L303 ; la cause est provoquée, puis la commande conseillée est jouée telle quelle.
    // Sauté là où cadence n'est pas installé (controles-complets.yml) ; la porte de livraison, elle, l'a.
    const cadenceInstalle = spawnSync('cadence', ['--version'], { stdio: 'ignore' }).status === 0;
    describe.skipIf(!cadenceInstalle)('le refus dit la vraie cause (L306)', () => {
      let projet;
      const json = () => join(projet, 'frontend/public/nouveautes-data/nouveautes.json');
      const publie = () => JSON.parse(readFileSync(join(projet, 'frontend/public/plan-data/plan.json'), 'utf8')).lots;
      const etats = () => publie().filter((l) => ids.includes(l.id)).map((l) => l.status);
      const sh = (commande, cwd = projet) => spawnSync('sh', ['-c', commande], { cwd, encoding: 'utf8' });
      const reussir = (commande) => {
        const r = sh(commande);
        expect(r.status, `${commande}\n${r.stdout}${r.stderr}`).toBe(0);
        return r.stdout;
      };
      /** Clôture de L302 et L303, avis UX posé, puis la commande de `plan.onWrite` : tout ce que cadence relaie est la première ligne d'erreur. */
      const clore = () => {
        ecrirePlan(clos);
        const r = sh(parse(readFileSync(`${root}/cadence.yaml`, 'utf8')).plan.onWrite.command);
        return { code: r.status, relaye: r.stderr.trim().split('\n')[0] };
      };
      const ecrirePlan = (etat) => {
        const lotsGardes = deuxDernieres.flatMap((e) => e.lots);
        const lots = [...realRaf.lots.filter((l) => lotsGardes.includes(l.id)), ...LOTS.map((l) => ({ ...l, ...etat }))];
        writeFileSync(join(projet, '.cadence/raf.yaml'), JSON.stringify({ ...realRaf, lots }));
      };
      const deuxDernieres = news.filter((e) => e.lots.some((id) => realRaf.lots.some((l) => l.id === id && l.visible && l.status === 'done'))).slice(0, 2);
      /** Brouillon officiel de L302 et L303 ; rend son chemin. */
      const brouillon = () => {
        reussir('cadence news new L302 L303 --title "Iconographie et vidéos"');
        const [f] = readdirSync(join(projet, 'docs/nouveautes')).filter((n) => n.endsWith('iconographie-et-videos.md'));
        return join(projet, 'docs/nouveautes', f);
      };
      const rediger = (f) => writeFileSync(f, readFileSync(f, 'utf8').replace(/---\n[^\n]*\n$/, "---\nL'image entière s'agrandit d'un clic.\n"));
      const conseillee = (message) => /« (cd frontend [^»]*) »/.exec(message)?.[1];

      beforeEach(() => {
        projet = mkdtempSync(join(tmpdir(), 'plan-l306-'));
        const copier = (f) => {
          mkdirSync(dirname(join(projet, f)), { recursive: true });
          copyFileSync(join(root, f), join(projet, f));
        };
        for (const f of ['package.json', 'scripts/plan-data.mjs', 'scripts/nouveautes-tailles.mjs']) copier(`frontend/${f}`);
        symlinkSync(`${root}/frontend/node_modules`, join(projet, 'frontend/node_modules'));
        for (const e of deuxDernieres) {
          for (const f of [`${e.slug}.md`, ...e.captures]) copier(`docs/nouveautes/${f}`);
          const md = join(projet, `docs/nouveautes/${e.slug}.md`); // L302 ou L303 annoncé avec un autre lot : retiré, comme dans `news`
          writeFileSync(md, readFileSync(md, 'utf8').replace(/^lots:.*$/m, `lots: [${e.lots.join(', ')}]`));
        }
        mkdirSync(join(projet, '.cadence'));
        ecrirePlan({});
        spawnSync('git', ['init', '-q'], { cwd: projet });
        reussir('cd frontend && npm run news && npm run plan');
        expect(etats()).toEqual(['todo', 'todo']);
      });
      afterEach(() => rmSync(projet, { recursive: true, force: true }));

      it('entrée rédigée, `npm run news` oublié : la ligne relayée nomme les deux lots et la commande qui débloque', () => {
        rediger(brouillon());
        const refus = clore();
        expect(refus.code).toBe(1);
        expect(refus.relaye).toMatch(/^L302, L303 : pas de Nouveauté rédigée dans public\/nouveautes-data\/nouveautes\.json/);
        expect(refus.relaye).not.toMatch(/clos/);
        expect(etats()).toEqual(['todo', 'todo']);
        reussir(conseillee(refus.relaye));
        expect(clore()).toEqual({ code: 0, relaye: '' });
        expect(etats()).toEqual(['done', 'done']);
      });

      it('brouillon de `cadence news new` compilé sans être rédigé : clôture refusée, puis acceptée une fois le texte écrit', () => {
        const f = brouillon();
        reussir('cd frontend && npm run news');
        expect(JSON.parse(readFileSync(json(), 'utf8')).entries[0].lots).toEqual(ids);
        const refus = clore();
        expect(refus.code).toBe(1);
        expect(refus.relaye).toMatch(/^L302, L303 : pas de Nouveauté rédigée/);
        expect(etats()).toEqual(['todo', 'todo']);
        rediger(f);
        reussir(conseillee(refus.relaye));
        expect(clore()).toEqual({ code: 0, relaye: '' });
      });

      it.each([
        ['absent', () => rmSync(json())],
        ['coupé en cours d’écriture', () => writeFileSync(json(), readFileSync(json(), 'utf8').slice(0, 200))],
        ['sans liste d’entrées', () => writeFileSync(json(), '{}')],
      ])('nouveautes.json %s : le message le dit et n’accuse aucun lot', (_, abimer) => {
        rediger(brouillon());
        abimer();
        const refus = clore();
        expect(refus.code).toBe(1);
        expect(refus.relaye).toMatch(/^public\/nouveautes-data\/nouveautes\.json est absent ou illisible/);
        expect(refus.relaye).not.toMatch(/L\d/);
        expect(etats()).toEqual(['todo', 'todo']);
        reussir(conseillee(refus.relaye));
        expect(clore()).toEqual({ code: 0, relaye: '' });
      });
    });
  });

  it('plan.json ne porte que les clés autorisées', () => {
    const p = committed();
    expect(Object.keys(p).sort()).toEqual(['lots', 'project', 'version']);
    for (const l of p.lots) {
      for (const k of Object.keys(l)) expect(['id', 'title', 'status', 'started', 'finished', 'tasks']).toContain(k);
      if (l.tasks) expect(Object.keys(l.tasks).sort()).toEqual(['done', 'total']);
    }
  });

  it('aucun titre publié ne contient de chemin, de fichier, de technique, d’identifiant de lot, ni ne dépasse 80 caractères', () => {
    const titles = committed().lots.map((l) => l.title);
    expect(titles.length).toBeGreaterThan(0);
    for (const t of titles) {
      expect(t).not.toMatch(/\/|\.ya?ml|\.json|localStorage|\bL\d+\b/i);
      expect(t.length).toBeLessThanOrEqual(80);
      expect(isDenied(t)).toBe(false);
    }
  });

  it('aucun module de l’application n’importe le plan brut (raf.yaml)', () => {
    const walk = (d) =>
      readdirSync(d).flatMap((f) => {
        const p = join(d, f);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
    // Une chaîne (import, fetch, ?raw…) qui vise le plan brut ; les commentaires peuvent le citer.
    const offenders = walk(`${root}/frontend/src`).filter(
      (f) => /['"`][^'"`\n]*(raf\.ya?ml|docs\/plan)[^'"`\n]*['"`]/.test(readFileSync(f, 'utf8')) && !/\.spec\.ts$/.test(f),
    );
    expect(offenders).toEqual([]);
  });

  // L'application construite (npm run build, qui relance aussi cette vérification) :
  // aucune note, aucun verdict UX, aucun titre brut du plan dans les fichiers servis.
  // Le balayage lit ~63 Mo (25 s à vide) : délai de 120 s, sinon les 30 s par défaut
  // sautent dès que la suite tourne en parallèle.
  it.skipIf(!existsSync(DIST))('dist/ (application construite) ne contient aucun texte privé du plan', () => {
    expect(scanDir(realRaf, committed(), DIST)).toEqual([]);
  }, 120_000);
});
