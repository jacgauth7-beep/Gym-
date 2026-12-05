/** Gestion des splits : activer, créer, dupliquer, renommer, supprimer. */
import { EXAMPLE_ID, PPL_ID, db, getSettings, repairPrograms, resolveActiveProgram, saveSettings } from '../db';
import type { Program, ProgramDay } from '../types';
import { ARMS_DAY, CHEST_BACK_DAY, seedOptionalDay, seedUpperLower } from './mySplit';
import { discardEmptyActive } from './session';
import { uid } from './util';

/**
 * Au lancement : range les jours dans des splits, puis crée le split Upper / Lower
 * à côté du PPL et les jours optionnels (une seule fois : supprimés ensuite, ils ne reviennent pas).
 */
export async function migratePrograms() {
  try {
    await repairPrograms();
    const s = await getSettings();
    if (!s.upperLowerSeeded && (await db.programs.get(PPL_ID))) await seedUpperLower();
    // Jours optionnels (Chest / Back, Arms) : une fois chacun, dans le split actif, pour qui a le split V2.
    // Supprimé ensuite, un jour ne revient pas.
    const extras = [
      { def: CHEST_BACK_DAY, flag: 'chestBackSeeded' },
      { def: ARMS_DAY, flag: 'armsSeeded' }
    ] as const;
    for (const { def, flag } of extras) {
      const s2 = await getSettings();
      if (s2[flag] || !(await db.programs.get(PPL_ID))) continue;
      const active = resolveActiveProgram(s2.activeProgramId, await db.programs.orderBy('order').toArray());
      if (active && (await seedOptionalDay(active, def))) await saveSettings({ [flag]: true });
    }
  } catch {
    /* non bloquant : l'app reste utilisable avec les jours existants */
  }
}

/** Le split choisi devient celui de l'onglet Séance. Une séance déjà commencée n'est pas touchée. */
export async function activateProgram(id: string) {
  await saveSettings({ activeProgramId: id });
  await discardEmptyActive();
}

async function nextOrder() {
  const all = await db.programs.toArray();
  return Math.max(-1, ...all.map((p) => p.order)) + 1;
}

export async function createProgram(name: string, days: Omit<ProgramDay, 'programId'>[] = [], id = uid()): Promise<Program> {
  const p: Program = { id, name, order: await nextOrder(), createdAt: Date.now() };
  await db.transaction('rw', [db.programs, db.days], async () => {
    await db.programs.put(p);
    await db.days.bulkPut(days.map((d) => ({ ...d, programId: id })));
  });
  return p;
}

/** Copie un split et ses jours (nouveaux identifiants, mêmes exercices : l'historique est commun). */
export async function duplicateProgram(id: string, name: string): Promise<Program> {
  const days = (await db.days.where('programId').equals(id).toArray()).sort((a, b) => a.order - b.order);
  const src = await db.programs.get(id);
  const copy = await createProgram(
    name,
    days.map((d) => ({ ...d, id: uid(), items: d.items.map((it) => ({ ...it, id: uid() })) }))
  );
  if (src?.why) await db.programs.update(copy.id, { why: src.why });
  return copy;
}

export async function renameProgram(id: string, name: string) {
  await db.programs.update(id, { name });
}

/** Supprime un split inactif et ses jours. L'historique des séances est conservé. */
export async function deleteProgram(id: string) {
  const s = await getSettings();
  if (s.activeProgramId === id) throw new Error('Impossible de supprimer le split actif');
  await db.transaction('rw', [db.programs, db.days], async () => {
    await db.days.where('programId').equals(id).delete();
    await db.programs.delete(id);
  });
}

/** Programme d'exemple de l'accueil, rangé dans son propre split. */
export async function createExampleProgram(days: ProgramDay[]) {
  await createProgram('Haut / Bas (exemple)', days, EXAMPLE_ID);
}
