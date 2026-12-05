/**
 * Split V2 personnel (lb, 3:00 de repos, 1 RIR visé), avec les performances
 * de la dernière semaine comme point de départ du moteur.
 */
import { PPL_ID, UL_ID, db, getSettings, saveSettings } from '../db';
import type { Exercise, ExerciseType, LoadMode, Program, ProgramDay, ProgramItem, Session, SetLog, Unit } from '../types';
import { parseLoad } from './plates';
import { DAY_MS, uid } from './util';

interface PastSet {
  /** Charge totale, ou notation en plates (« 2 plates + 25 »). */
  w: number | string;
  /** Notation affichée si `w` est un nombre (ex. « 2×10 + 7.5 »). */
  n?: string;
  r: number;
  rir: number;
  note?: string;
}

interface Def {
  name: string;
  muscle: string;
  sec?: string[];
  type?: ExerciseType;
  sets: number;
  min: number;
  max: number;
  setup?: string;
  notes?: string;
  loadMode?: LoadMode;
  /** Chargé avec des plates (par défaut : oui si les plates comptent par côté). */
  plates?: boolean;
  unit?: Unit;
  inc?: number;
  last?: PastSet[];
}

interface DayDef {
  name: string;
  weekday: number;
  items: Def[];
}

const iso = (d: Omit<Def, 'type'>): Def => ({ ...d, type: 'isolation' });

export const SPLIT_V2: DayDef[] = [
  {
    name: 'Push (middle chest)',
    weekday: 1,
    items: [
      {
        name: 'Chest press machine', muscle: 'Pectoraux', sec: ['Triceps', 'Épaules avant'], sets: 3, min: 6, max: 8,
        loadMode: 'perSide', setup: 'Poignée niveau 3, hauteur 9e trou du banc',
        last: [
          { w: '2 plates + 5', r: 10, rir: 1 },
          { w: '2 plates + 25', r: 6, rir: 0 },
          { w: '2 plates + 25', r: 5, rir: 0 }
        ]
      },
      {
        name: 'Shoulder press machine (prise neutre)', muscle: 'Épaules avant', sec: ['Triceps', 'Épaules latérales'], sets: 3, min: 8, max: 10,
        last: [
          { w: 215, r: 8, rir: 0 },
          { w: 215, r: 6, rir: 1 },
          { w: 215, r: 7, rir: 0 }
        ]
      },
      iso({ name: 'JM press', muscle: 'Triceps', sets: 2, min: 8, max: 10, notes: 'À déplacer au 2e push ?' }),
      iso({
        name: 'Seated lateral raises', muscle: 'Épaules latérales', sets: 3, min: 10, max: 12, inc: 2.5,
        last: [
          { w: 27.5, n: '2×10 + 7.5', r: 8, rir: 0 },
          { w: 27.5, n: '2×10 + 7.5', r: 6, rir: 0 },
          { w: 25, n: '2×10 + 5', r: 9, rir: 0 }
        ]
      }),
      iso({
        name: 'Low to high pec fly', muscle: 'Pectoraux', sec: ['Épaules avant'], sets: 3, min: 10, max: 12, inc: 2.5,
        setup: 'Hauteur 11, largeur 7',
        last: [
          { w: 32.5, r: 10, rir: 0 },
          { w: 32.5, r: 9, rir: 0 },
          { w: 27.5, r: 9, rir: 0 }
        ]
      }),
      iso({
        name: 'Single arm cable extension', muscle: 'Triceps', sets: 2, min: 8, max: 10, inc: 2.5,
        last: [
          { w: 80, r: 7, rir: 0 },
          { w: 70, r: 8, rir: 1 }
        ]
      })
    ]
  },
  {
    name: 'Pull (upper back)',
    weekday: 2,
    items: [
      {
        name: 'T-bar row', muscle: 'Dos (épaisseur)', sec: ['Dos (largeur)', 'Biceps', 'Épaules arrière'], sets: 3, min: 6, max: 8,
        loadMode: 'total', plates: true, inc: 2.5,
        last: [
          { w: '3 plates + 25', r: 8, rir: 0 },
          { w: '3 plates + 17.5', r: 7, rir: 0 },
          { w: '3 plates + 17.5', r: 5, rir: 1 }
        ]
      },
      {
        name: 'High to low row', muscle: 'Dos (largeur)', sec: ['Dos (épaisseur)', 'Biceps'], sets: 3, min: 8, max: 10,
        last: [
          { w: 215, r: 6, rir: 0 },
          { w: 215, r: 6, rir: 0 },
          { w: 200, r: 8, rir: 0 }
        ]
      },
      iso({
        name: 'Seated curl 1 bras (machine)', muscle: 'Biceps', sets: 3, min: 8, max: 10,
        last: [
          { w: 150, r: 10, rir: 0 },
          { w: 150, r: 8, rir: 0 },
          { w: 150, r: 7, rir: 0 }
        ]
      }),
      {
        name: '45° seated row', muscle: 'Dos (épaisseur)', sec: ['Dos (largeur)', 'Biceps', 'Épaules arrière'], sets: 2, min: 10, max: 12,
        last: [
          { w: 195, r: 8, rir: 0 },
          { w: 195, r: 6, rir: 0 }
        ]
      },
      iso({
        name: 'Cable hammer curl', muscle: 'Biceps', sec: ['Avant-bras'], sets: 2, min: 10, max: 12, setup: 'Bloc 🔺',
        last: [{ w: 170, r: 7, rir: 0 }]
      })
    ]
  },
  {
    name: 'Legs (ischios/fessiers)',
    weekday: 3,
    items: [
      {
        name: 'RDL Smith machine', muscle: 'Ischio-jambiers', sec: ['Fessiers', 'Lombaires'], sets: 3, min: 8, max: 10,
        loadMode: 'perSide', notes: 'Départ prévu : 2 plates + 25'
      },
      { name: 'Panetta hip thrust', muscle: 'Fessiers', sec: ['Ischio-jambiers'], sets: 3, min: 10, max: 12 },
      iso({
        name: 'Mollets debout (machine)', muscle: 'Mollets', sets: 3, min: 12, max: 15,
        last: [
          { w: 190, r: 9, rir: 0 },
          { w: 190, r: 9, rir: 1 }
        ]
      }),
      iso({
        name: 'Leg extension (machine)', muscle: 'Quadriceps', sets: 3, min: 8, max: 10,
        last: [{ w: 90, r: 13, rir: 0, note: 'Trop léger (13+)' }]
      }),
      iso({
        name: 'Sus machine (#6)', muscle: 'Adducteurs', sets: 3, min: 10, max: 12, setup: '#6',
        last: [
          { w: 120, r: 8, rir: 0 },
          { w: 120, r: 7, rir: 0 },
          { w: 120, r: 6, rir: 0 }
        ]
      }),
      iso({ name: 'Sus machine fessiers', muscle: 'Fessiers', sets: 3, min: 10, max: 12, notes: 'Max + 45' }),
      iso({
        name: 'Crunch machine', muscle: 'Abdominaux', sets: 3, min: 10, max: 12, unit: 'kg',
        last: [{ w: 57, r: 8, rir: 0 }]
      })
    ]
  },
  {
    name: 'Push (upper chest)',
    weekday: 4,
    items: [
      {
        name: 'Incline Smith bench (30°)', muscle: 'Pectoraux', sec: ['Épaules avant', 'Triceps'], sets: 3, min: 6, max: 8,
        loadMode: 'perSide',
        last: [
          { w: 'plate + 30', r: 7, rir: 1 },
          { w: 'plate + 30', r: 7, rir: 0 },
          { w: 'plate + 25', r: 7, rir: 0 }
        ]
      },
      {
        name: 'Shoulder press machine (prise large)', muscle: 'Épaules avant', sec: ['Épaules latérales', 'Triceps'], sets: 3, min: 8, max: 10,
        last: [
          { w: 200, r: 8, rir: 0 },
          { w: 200, r: 7, rir: 0 },
          { w: 200, r: 6, rir: 1 }
        ]
      },
      iso({
        name: 'High to low fly', muscle: 'Pectoraux', sets: 2, min: 8, max: 10, inc: 2.5,
        setup: 'Machine élévations latérales, bras niveau 3',
        last: [{ w: 59.5, r: 10, rir: 2 }]
      }),
      iso({ name: 'Standing lateral raises (machine)', muscle: 'Épaules latérales', sets: 3, min: 10, max: 12, inc: 2.5 }),
      iso({
        name: 'EZ bar cable extension', muscle: 'Triceps', sets: 2, min: 8, max: 10,
        last: [
          { w: 170, r: 10, rir: 0 },
          { w: 170, r: 9, rir: 0 }
        ]
      }),
      iso({ name: 'Pec deck', muscle: 'Pectoraux', sets: 3, min: 10, max: 12, notes: 'Départ prévu : 140' })
    ]
  },
  {
    name: 'Pull (lats)',
    weekday: 5,
    items: [
      {
        name: 'Lat pulldown (machine)', muscle: 'Dos (largeur)', sec: ['Biceps'], sets: 3, min: 6, max: 8,
        last: [
          { w: 225, r: 6, rir: 0 },
          { w: 225, r: 6.5, rir: 0 },
          { w: 210, r: 8, rir: 0 }
        ]
      },
      {
        name: 'Low to high row', muscle: 'Dos (largeur)', sec: ['Dos (épaisseur)', 'Biceps'], sets: 3, min: 8, max: 10,
        loadMode: 'perSide',
        last: [
          { w: '3 plates', r: 10, rir: 0 },
          { w: '3 plates', r: 9, rir: 0 },
          { w: '3 plates', r: 9, rir: 0 }
        ]
      },
      iso({
        name: 'Preacher curl', muscle: 'Biceps', sets: 2, min: 8, max: 10, setup: 'Poitrine #3',
        last: [
          { w: 100, r: 7, rir: 0 },
          { w: 100, r: 6, rir: 0 }
        ]
      }),
      iso({
        name: 'Cable curl (assis)', muscle: 'Biceps', sets: 1, min: 10, max: 12, inc: 2.5,
        last: [{ w: 75, r: 6, rir: 0 }]
      }),
      iso({
        name: 'Pullover machine', muscle: 'Dos (largeur)', sets: 3, min: 10, max: 12, setup: 'Avec straps',
        last: [
          { w: 140, r: 11, rir: 0 },
          { w: 140, r: 6, rir: 0 },
          { w: 140, r: 8, rir: 0 }
        ]
      }),
      iso({
        name: 'Reverse curl', muscle: 'Avant-bras', sec: ['Biceps'], sets: 2, min: 8, max: 10, setup: 'Vulken + bloc 🔺 + barre EZ',
        last: [
          { w: 160, r: 9, rir: 0 },
          { w: 155, r: 8, rir: 0 }
        ]
      })
    ]
  },
  {
    name: 'Legs (quads)',
    weekday: 6,
    items: [
      iso({
        name: 'Seated leg curl', muscle: 'Ischio-jambiers', sets: 3, min: 8, max: 10, setup: 'Avant-dernier trou',
        last: [
          { w: 175, r: 9, rir: 1 },
          { w: 175, r: 8, rir: 1 },
          { w: 190, r: 5, rir: 1 }
        ]
      }),
      {
        name: 'Hack squat (machine)', muscle: 'Quadriceps', sec: ['Fessiers', 'Adducteurs'], sets: 3, min: 10, max: 12,
        loadMode: 'perSide',
        last: [
          { w: '2 plates', r: 9, rir: 0, note: '0-1 RIR' },
          { w: '2 plates + 10', r: 7, rir: 0 },
          { w: '2 plates + 10', r: 7, rir: 0 }
        ]
      },
      iso({
        name: 'Mollets debout (machine)', muscle: 'Mollets', sets: 3, min: 12, max: 15,
        last: [
          { w: 170, r: 11, rir: 0 },
          { w: 200, r: 8, rir: 0 }
        ]
      }),
      iso({ name: 'Leg extension (machine)', muscle: 'Quadriceps', sets: 3, min: 8, max: 10 }),
      iso({ name: 'Back extension', muscle: 'Lombaires', sec: ['Fessiers', 'Ischio-jambiers'], sets: 3, min: 10, max: 12 }),
      iso({
        name: 'Crunch machine', muscle: 'Abdominaux', sets: 3, min: 10, max: 12, unit: 'kg',
        last: [{ w: 50, r: 6, rir: 0 }]
      })
    ]
  }
];

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

/** Date du dernier `weekday` strictement avant aujourd'hui, à 18 h. */
function lastWeekday(weekday: number, now = new Date()): number {
  const d = new Date(now);
  d.setHours(18, 0, 0, 0);
  let back = (d.getDay() - weekday + 7) % 7;
  if (back === 0) back = 7;
  return d.getTime() - back * DAY_MS;
}

/**
 * Remplace le programme par le split V2 et enregistre la dernière semaine comme historique.
 * Relancer remet le programme et les exercices à leur définition, sans toucher à l'historique déjà importé.
 */
export async function loadSplitV2(opts: { plateLb: number; plateKg: number }) {
  const existing = await db.exercises.toArray();
  const byName = new Map(existing.map((e) => [norm(e.name), e]));
  const exercises = new Map<string, Exercise>();

  for (const day of SPLIT_V2)
    for (const d of day.items) {
      const key = norm(d.name);
      if (exercises.has(key)) continue;
      exercises.set(key, exerciseFromDef(d, byName.get(key)));
    }

  const days: ProgramDay[] = SPLIT_V2.map((day, i) => ({
    id: `split-v2-${day.weekday}`,
    programId: PPL_ID,
    name: day.name,
    order: i,
    weekdays: [day.weekday],
    items: day.items.map((d) => ({
      id: uid(),
      exerciseId: exercises.get(norm(d.name))!.id,
      sets: d.sets,
      repMin: d.min,
      repMax: d.max,
      rirTarget: 1,
      restSec: null,
      notes: d.notes ?? ''
    }))
  }));

  const sessions: Session[] = SPLIT_V2.map((day) => {
    const date = lastWeekday(day.weekday);
    const programDay = days.find((d) => d.weekdays.includes(day.weekday))!;
    return {
      id: `split-v2-hist-${day.weekday}`,
      dayId: programDay.id,
      dayName: day.name,
      startedAt: date,
      endedAt: date + 3600e3,
      note: 'Importé (Split V2)',
      exercises: day.items
        .filter((d) => d.last?.length)
        .map((d, k) => {
          const ex = exercises.get(norm(d.name))!;
          const item = programDay.items.find((it) => it.exerciseId === ex.id)!;
          const plate = ex.unit === 'kg' ? opts.plateKg : opts.plateLb;
          const sets: SetLog[] = d.last!.map((s, j) => {
            const parsed = typeof s.w === 'string' ? parseLoad(s.w, { plate, loadMode: ex.loadMode, baseWeight: ex.baseWeight }) : null;
            return {
              id: uid(),
              weight: parsed ? parsed.total : (s.w as number),
              notation: typeof s.w === 'string' ? s.w : (s.n ?? ''),
              reps: s.r,
              rir: s.rir,
              done: true,
              completedAt: date + (k * 4 + j) * 180e3,
              restTakenSec: null,
              note: s.note ?? '',
              target: null
            };
          });
          return {
            id: uid(),
            exerciseId: ex.id,
            swappedFromId: null,
            programItemId: item.id,
            repMin: d.min,
            repMax: d.max,
            rirTarget: 1,
            restSec: null,
            skipped: false,
            note: '',
            sets
          };
        })
    };
  });

  await db.transaction('rw', [db.exercises, db.days, db.sessions, db.programs], async () => {
    await db.exercises.bulkPut([...exercises.values()]);
    // Seul le split PPL est remplacé : les autres splits (Upper / Lower…) ne sont pas touchés.
    const current = await db.programs.get(PPL_ID);
    const others = await db.programs.toArray();
    await db.programs.put({
      id: PPL_ID,
      name: current?.name ?? 'Push / Pull / Legs',
      order: current?.order ?? others.length,
      createdAt: current?.createdAt ?? Date.now()
    });
    await db.days.where('programId').equals(PPL_ID).delete();
    await db.days.bulkPut(days);
    // Séance ouverte sans set validé : elle venait de l'ancien programme.
    const open = await db.sessions.filter((s) => s.endedAt == null).toArray();
    for (const s of open) if (!s.exercises.some((e) => e.sets.some((x) => x.done))) await db.sessions.delete(s.id);
    // L'historique de départ n'est importé qu'une fois : le recharger ne doit pas le redater.
    for (const s of sessions) if (!(await db.sessions.get(s.id))) await db.sessions.put(s);
  });
  const st = await getSettings();
  await saveSettings({ defaultRestSec: 180, defaultUnit: 'lb', ...(st.activeProgramId ? {} : { activeProgramId: PPL_ID }) });
}

function exerciseFromDef(d: Def, prev: Exercise | undefined): Exercise {
  const unit = d.unit ?? 'lb';
  return {
    id: prev?.id ?? uid(),
    name: d.name,
    primaryMuscle: d.muscle,
    secondaryMuscles: d.sec ?? [],
    type: d.type ?? 'compound',
    unit,
    increment: d.inc ?? (unit === 'kg' ? 2.5 : 5),
    loadMode: d.loadMode ?? 'total',
    plates: d.plates ?? d.loadMode === 'perSide',
    baseWeight: prev?.baseWeight ?? 0,
    restSec: null,
    setupNotes: d.setup ?? prev?.setupNotes ?? '',
    archived: false
  };
}

// ---------------------------------------------------------------- Upper / Lower

/**
 * Upper / Lower sur 4 jours, construit avec les exercices de tes Push et Pull
 * (même machines, mêmes fourchettes de reps) pour que le moteur garde tes références.
 * Les deux jours de jambes sont des copies exactes de ceux de ton PPL.
 */
interface UpperItem {
  name: string;
  sets: number;
  /** Repos conseillé si tu n'en as pas déjà réglé un (s). null = repos global. */
  rest: number | null;
}

const UPPER: { id: string; name: string; weekday: number; items: UpperItem[] }[] = [
  {
    id: 'ul-upper-a',
    name: 'Upper A (middle chest / upper back)',
    weekday: 1,
    items: [
      { name: 'Chest press machine', sets: 3, rest: null },
      { name: 'T-bar row', sets: 4, rest: null },
      { name: 'Shoulder press machine (prise neutre)', sets: 2, rest: null },
      { name: 'Lat pulldown (machine)', sets: 3, rest: null },
      { name: 'Pec deck', sets: 2, rest: 120 },
      { name: 'Seated lateral raises', sets: 4, rest: 120 },
      { name: 'Seated curl 1 bras (machine)', sets: 2, rest: 120 },
      { name: 'Single arm cable extension', sets: 2, rest: 120 }
    ]
  },
  {
    id: 'ul-upper-b',
    name: 'Upper B (upper chest / lats)',
    weekday: 4,
    items: [
      { name: 'Incline Smith bench (30°)', sets: 3, rest: null },
      { name: 'High to low row', sets: 4, rest: null },
      { name: 'Shoulder press machine (prise large)', sets: 2, rest: null },
      { name: '45° seated row', sets: 4, rest: null },
      { name: 'Low to high pec fly', sets: 2, rest: 120 },
      { name: 'Standing lateral raises (machine)', sets: 4, rest: 120 },
      { name: 'Preacher curl', sets: 2, rest: 120 },
      { name: 'EZ bar cable extension', sets: 3, rest: 120 }
    ]
  }
];

/** Jours de jambes du PPL d'origine et leur place dans la semaine Upper / Lower. */
const LOWER = [
  { pplId: 'split-v2-3', weekday: 2 },
  { pplId: 'split-v2-6', weekday: 5 }
];

export const UPPER_LOWER_WHY = [
  'Chaque muscle est travaillé 2 fois par semaine, comme dans ton PPL. À volume égal, deux séances par muscle et par semaine suffisent pour la croissance ; une fréquence plus haute aide surtout la force (Pelland et coll., 2026).',
  'Volume : au moins 10 sets durs par semaine pour chaque muscle du haut du corps (pecs, dos, épaules latérales, biceps, triceps), le seuil retenu par l’ACSM (2026). L’onglet Analyse le montre muscle par muscle.',
  'Les mouvements lourds (développés, rowings, tirages) passent en premier : la force progresse mieux quand l’exercice est fait en début de séance (ACSM, 2026).',
  'Poussée et tirage alternent : pendant que les pecs récupèrent, c’est le dos qui travaille, et inversement. Chaque set reste de meilleure qualité.',
  'Exercices, réglages machine et fourchettes de reps sont ceux de tes Push et Pull : le moteur garde tes références et tes cibles continuent de monter.',
  'Repos : 3 min sur les exercices lourds, 2 min sur les isolations. Au-delà de 90 secondes, la recherche ne voit plus de différence nette pour le muscle (Singer et coll., 2024). Chaque séance du haut dure ainsi 70 à 75 minutes environ.',
  'Upper A met l’accent sur le milieu des pecs et le haut du dos, Upper B sur le haut des pecs et le grand dorsal, comme tes deux Push et tes deux Pull.',
  'Tes deux jours de jambes sont repris tels quels.'
];

const LOWER_MUSCLES = new Set(['Quadriceps', 'Ischio-jambiers', 'Fessiers', 'Mollets', 'Adducteurs']);
const findDef = (name: string) => SPLIT_V2.flatMap((d) => d.items).find((d) => norm(d.name) === norm(name));

/**
 * Crée le split Upper / Lower à côté du PPL, sans rien modifier d'autre.
 * Renvoie false s'il existe déjà ou si aucun PPL n'est là pour servir de base.
 */
export async function seedUpperLower(): Promise<boolean> {
  if (await db.programs.get(UL_ID)) return false;
  const allDays = await db.days.toArray();
  const ppl = allDays.filter((d) => d.programId === PPL_ID).sort((a, b) => a.order - b.order);
  if (!ppl.length) return false;

  const library = await db.exercises.toArray();
  const byId = new Map(library.map((e) => [e.id, e]));
  const byName = new Map<string, Exercise>();
  // un exercice visible l'emporte sur un exercice archivé du même nom
  for (const e of [...library].sort((a, b) => Number(!!b.archived) - Number(!!a.archived))) byName.set(norm(e.name), e);
  const created: Exercise[] = [];

  // Jambes : tes jours actuels, avec toutes tes modifications.
  const isLower = (d: ProgramDay) => {
    const total = d.items.reduce((a, it) => a + it.sets, 0);
    const low = d.items.reduce((a, it) => a + (LOWER_MUSCLES.has(byId.get(it.exerciseId)?.primaryMuscle ?? '') ? it.sets : 0), 0);
    return total > 0 && low / total >= 0.6;
  };
  const legDays: ProgramDay[] = [];
  for (const l of LOWER) {
    const src = ppl.find((d) => d.id === l.pplId && isLower(d)) ?? ppl.find((d) => isLower(d) && !legDays.some((x) => x.name === d.name));
    if (!src || legDays.some((x) => x.name === src.name)) continue;
    legDays.push({
      ...src,
      id: `ul-${src.id}`,
      programId: UL_ID,
      weekdays: [l.weekday],
      items: src.items.map((it) => ({ ...it, id: uid() }))
    });
  }

  // Haut du corps : tes exercices, tes fourchettes et tes notes ; seuls les sets changent.
  const pplItem = (exerciseId: string): ProgramItem | undefined => {
    for (const d of ppl) for (const it of d.items) if (it.exerciseId === exerciseId) return it;
    return undefined;
  };
  const resolve = (name: string): Exercise | null => {
    const found = byName.get(norm(name));
    if (found) return found;
    const def = findDef(name);
    if (!def) return null;
    const ex = exerciseFromDef(def, undefined);
    created.push(ex);
    byName.set(norm(name), ex);
    return ex;
  };
  const upperDays: ProgramDay[] = UPPER.map((u) => ({
    id: u.id,
    programId: UL_ID,
    name: u.name,
    order: 0,
    weekdays: [u.weekday],
    items: u.items.flatMap((ui): ProgramItem[] => {
      const ex = resolve(ui.name);
      if (!ex) return [];
      const prev = pplItem(ex.id);
      const def = findDef(ui.name);
      return [
        {
          id: uid(),
          exerciseId: ex.id,
          sets: ui.sets,
          repMin: prev?.repMin ?? def?.min ?? 8,
          repMax: prev?.repMax ?? def?.max ?? 12,
          rirTarget: prev?.rirTarget ?? 1,
          // ton réglage de repos l'emporte ; sinon 2 min sur les isolations
          restSec: prev?.restSec ?? (ex.restSec != null ? null : ui.rest),
          notes: prev?.notes ?? ''
        }
      ];
    })
  }));

  // Ordre de la semaine : Upper A, Lower, Upper B, Lower.
  const week = [upperDays[0], legDays[0], upperDays[1], legDays[1]].filter((d): d is ProgramDay => !!d).map((d, i) => ({ ...d, order: i }));
  const programs = await db.programs.toArray();
  const program: Program = { id: UL_ID, name: 'Upper / Lower', order: Math.max(-1, ...programs.map((p) => p.order)) + 1, createdAt: Date.now(), why: UPPER_LOWER_WHY };

  await db.transaction('rw', [db.programs, db.days, db.exercises], async () => {
    if (await db.programs.get(UL_ID)) return;
    if (created.length) await db.exercises.bulkPut(created);
    // un exercice archivé réutilisé redevient visible
    for (const d of upperDays) for (const it of d.items) if (byId.get(it.exerciseId)?.archived) await db.exercises.update(it.exerciseId, { archived: false });
    await db.programs.put(program);
    await db.days.bulkPut(week);
  });
  await saveSettings({ upperLowerSeeded: true });
  return true;
}

// ---------------------------------------------------------------- Jours optionnels

interface OptionalDay {
  slug: string;
  name: string;
  items: UpperItem[];
  /** En dessous, la séance n'a plus de sens (exercices supprimés). */
  minItems: number;
}

/**
 * Pecs + dos avec tes exercices : 8 sets de pecs, 11 de dos, environ 1 h.
 * Lourds d'abord, poussée et tirage alternés, isolations à la fin.
 */
export const CHEST_BACK_DAY: OptionalDay = {
  slug: 'chest-back',
  name: 'Chest / Back',
  minItems: 4,
  items: [
    { name: 'Incline Smith bench (30°)', sets: 3, rest: null },
    { name: 'T-bar row', sets: 3, rest: null },
    { name: 'Chest press machine', sets: 3, rest: null },
    { name: 'Lat pulldown (machine)', sets: 3, rest: null },
    { name: '45° seated row', sets: 3, rest: null },
    { name: 'Pec deck', sets: 2, rest: 120 },
    { name: 'Pullover machine', sets: 2, rest: 120 }
  ]
};

/**
 * Bras avec tes exercices : 7 sets directs de biceps, 7 de triceps, 2 d'avant-bras, environ 50 min.
 * Biceps et triceps alternent (l'un récupère pendant que l'autre travaille) ; le preacher curl,
 * qui charge le biceps étiré, passe en premier ; les avant-bras finissent pour ne pas gêner la prise.
 */
export const ARMS_DAY: OptionalDay = {
  slug: 'arms',
  name: 'Arms',
  minItems: 4,
  items: [
    { name: 'Preacher curl', sets: 3, rest: 120 },
    { name: 'EZ bar cable extension', sets: 4, rest: 120 },
    { name: 'Seated curl 1 bras (machine)', sets: 2, rest: 120 },
    { name: 'Single arm cable extension', sets: 3, rest: 120 },
    { name: 'Cable hammer curl', sets: 2, rest: 120 },
    { name: 'Reverse curl', sets: 2, rest: 120 }
  ]
};

/**
 * Ajoute un jour optionnel (aucun jour de semaine coché) au split donné : il ne remplace rien
 * et se lance depuis « Changer de séance ». Fourchettes de reps, RIR, notes et repos repris
 * de tes jours existants ; un exercice archivé redevient visible. Renvoie l'id du jour, ou null.
 */
export async function seedOptionalDay(programId: string, def: OptionalDay): Promise<string | null> {
  const id = `${programId}-${def.slug}`;
  if (await db.days.get(id)) return id;
  const library = await db.exercises.toArray();
  const byName = new Map<string, Exercise>();
  for (const e of [...library].sort((a, b) => Number(!!b.archived) - Number(!!a.archived))) byName.set(norm(e.name), e);
  const allDays = await db.days.toArray();
  const own = allDays.filter((d) => d.programId === programId);
  // le réglage du même split d'abord, sinon celui d'un autre split
  const prevItem = (exerciseId: string): ProgramItem | undefined => {
    for (const list of [own, allDays]) for (const d of list) for (const it of d.items) if (it.exerciseId === exerciseId) return it;
    return undefined;
  };
  const items: ProgramItem[] = [];
  for (const ci of def.items) {
    const ex = byName.get(norm(ci.name));
    if (!ex) continue;
    const prev = prevItem(ex.id);
    const d = findDef(ci.name);
    items.push({
      id: uid(),
      exerciseId: ex.id,
      sets: ci.sets,
      repMin: prev?.repMin ?? d?.min ?? 8,
      repMax: prev?.repMax ?? d?.max ?? 12,
      rirTarget: prev?.rirTarget ?? 1,
      restSec: prev?.restSec ?? (ex.restSec != null ? null : ci.rest),
      notes: prev?.notes ?? ''
    });
  }
  if (items.length < def.minItems) return null;
  const day: ProgramDay = {
    id,
    programId,
    name: def.name,
    order: Math.max(-1, ...own.map((d) => d.order)) + 1,
    weekdays: [],
    items
  };
  await db.transaction('rw', db.days, async () => {
    if (!(await db.days.get(id))) await db.days.put(day);
  });
  for (const it of items) if (library.find((e) => e.id === it.exerciseId)?.archived) await db.exercises.update(it.exerciseId, { archived: false });
  return id;
}
