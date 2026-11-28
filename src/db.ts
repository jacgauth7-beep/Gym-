import Dexie, { type Table } from 'dexie';
import type { BodyWeight, Checkin, Exercise, Program, ProgramDay, Session, Settings } from './types';
import { DEFAULT_ENGINE, DEFAULT_SETTINGS } from './lib/defaults';

class GymDB extends Dexie {
  exercises!: Table<Exercise, string>;
  days!: Table<ProgramDay, string>;
  sessions!: Table<Session, string>;
  bodyweights!: Table<BodyWeight, string>;
  settings!: Table<Settings, string>;
  checkins!: Table<Checkin, string>;
  programs!: Table<Program, string>;

  constructor() {
    super('gym-pwa');
    this.version(1).stores({
      exercises: 'id, name',
      days: 'id, order',
      sessions: 'id, startedAt, endedAt, dayId',
      bodyweights: 'id, date',
      settings: 'id'
    });
    // v2 : ajoute seulement une table. Les données existantes ne sont pas touchées.
    this.version(2).stores({
      checkins: 'id, date'
    });
    // v3 : plusieurs splits. Les jours existants sont rangés dans un split, rien n'est supprimé.
    this.version(3)
      .stores({
        programs: 'id, order',
        days: 'id, order, programId'
      })
      .upgrade(async (tx) => {
        const days = await tx.table('days').toArray();
        if (!days.length) return;
        const isV2 = days.some((d) => String(d.id).startsWith('split-v2-'));
        const id = isV2 ? PPL_ID : MAIN_ID;
        await tx.table('programs').put({ id, name: isV2 ? 'Push / Pull / Legs' : 'Mon programme', order: 0, createdAt: Date.now() });
        await tx
          .table('days')
          .toCollection()
          .modify((d: ProgramDay) => {
            if (!d.programId) d.programId = id;
          });
        const s = await tx.table('settings').get('settings');
        if (s && !s.activeProgramId) await tx.table('settings').put({ ...s, activeProgramId: id });
      });
  }
}

/** Identifiants fixes des splits fournis par l'app. */
export const PPL_ID = 'prog-ppl';
export const UL_ID = 'prog-ul';
export const MAIN_ID = 'prog-main';
export const EXAMPLE_ID = 'prog-example';

export const db = new GymDB();

export async function getSettings(): Promise<Settings> {
  const s = await db.settings.get('settings');
  return mergeSettings(s);
}

/** Complète les réglages stockés avec les nouvelles clés par défaut. */
export function mergeSettings(s: Settings | undefined): Settings {
  if (!s) return DEFAULT_SETTINGS;
  return { ...DEFAULT_SETTINGS, ...s, engine: { ...DEFAULT_ENGINE, ...s.engine } };
}

export async function saveSettings(patch: Partial<Settings>) {
  const cur = await getSettings();
  await db.settings.put({ ...cur, ...patch, id: 'settings' });
}

/**
 * Mises à niveau douces des données, sans changement de schéma.
 * Idempotent et sans risque : en cas d'erreur l'app continue avec les valeurs par défaut calculées à la lecture.
 */
export async function softMigrate() {
  try {
    await db.exercises
      .filter((e) => e.plates === undefined)
      .modify((e) => {
        e.plates = e.loadMode === 'perSide' || /t[- ]?bar/i.test(e.name);
      });
  } catch {
    /* non bloquant */
  }
}

/** Exercice chargé avec des plates ? (valeur explicite, sinon déduite du mode de charge) */
export const usesPlates = (e: Pick<Exercise, 'plates' | 'loadMode'>) => e.plates ?? e.loadMode === 'perSide';

export interface Backup {
  version: number;
  exportedAt: string;
  exercises: Exercise[];
  days: ProgramDay[];
  sessions: Session[];
  bodyweights: BodyWeight[];
  settings: Settings[];
  checkins?: Checkin[];
  programs?: Program[];
}

export async function exportAll(): Promise<Backup> {
  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    exercises: await db.exercises.toArray(),
    days: await db.days.toArray(),
    sessions: await db.sessions.toArray(),
    bodyweights: await db.bodyweights.toArray(),
    settings: await db.settings.toArray(),
    checkins: await db.checkins.toArray(),
    programs: await db.programs.toArray()
  };
}

/** Vérifie qu'un fichier ressemble à une sauvegarde de l'app avant de tout remplacer. */
export function isBackup(data: unknown): data is Backup {
  const d = data as Backup;
  return !!d && typeof d === 'object' && Array.isArray(d.exercises) && Array.isArray(d.days) && Array.isArray(d.sessions);
}

export async function importAll(data: Backup) {
  await db.transaction('rw', [db.exercises, db.days, db.sessions, db.bodyweights, db.settings, db.checkins, db.programs], async () => {
    await Promise.all([db.exercises.clear(), db.days.clear(), db.sessions.clear(), db.bodyweights.clear(), db.settings.clear(), db.checkins.clear(), db.programs.clear()]);
    await db.exercises.bulkPut(data.exercises ?? []);
    await db.days.bulkPut(data.days ?? []);
    await db.sessions.bulkPut(data.sessions ?? []);
    await db.bodyweights.bulkPut(data.bodyweights ?? []);
    await db.settings.bulkPut(data.settings ?? []);
    await db.checkins.bulkPut(data.checkins ?? []);
    await db.programs.bulkPut(data.programs ?? []);
  });
  // Une sauvegarde d'avant les splits n'a pas de programmes : on les recrée.
  await repairPrograms();
}

/**
 * Garantit que chaque jour appartient à un split et que le split actif existe.
 * Idempotent : sans effet quand tout est déjà cohérent.
 */
export async function repairPrograms() {
  await db.transaction('rw', [db.days, db.programs, db.settings], async () => {
    const programs = await db.programs.orderBy('order').toArray();
    const days = await db.days.toArray();
    const orphans = days.filter((d) => !d.programId || !programs.some((p) => p.id === d.programId));
    if (orphans.length) {
      let target = programs[0]?.id;
      if (!target) {
        const isV2 = orphans.some((d) => d.id.startsWith('split-v2-'));
        target = isV2 ? PPL_ID : MAIN_ID;
        const p: Program = { id: target, name: isV2 ? 'Push / Pull / Legs' : 'Mon programme', order: 0, createdAt: Date.now() };
        await db.programs.put(p);
        programs.push(p);
      }
      for (const d of orphans) await db.days.update(d.id, { programId: target });
    }
    const s = await db.settings.get('settings');
    if (s && programs.length && !programs.some((p) => p.id === s.activeProgramId)) {
      await db.settings.put({ ...s, activeProgramId: programs[0].id });
    }
  });
}

/** Split actif : celui des réglages s'il existe encore, sinon le premier. */
export function resolveActiveProgram(activeId: string | null | undefined, programs: Program[]): string | null {
  if (activeId && programs.some((p) => p.id === activeId)) return activeId;
  return programs[0]?.id ?? null;
}

// Accès console pour le débogage (Safari → Développement).
if (typeof window !== 'undefined') (window as unknown as { gymdb: GymDB }).gymdb = db;
