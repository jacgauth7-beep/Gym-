import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { SPLIT_V2 } from './lib/mySplit';
import type { Exercise } from './types';

/**
 * Simule le téléphone tel qu'il est avant la mise à jour : base v2, split V2 (PPL) avec des modifications
 * de l'utilisateur, une séance en cours. Puis ouvre la nouvelle version.
 */
describe('splits : mise à jour depuis la version 2.0', () => {
  it('range le PPL dans un split, crée Upper / Lower à côté, sans rien perdre', async () => {
    const v2 = new Dexie('gym-pwa');
    v2.version(1).stores({ exercises: 'id, name', days: 'id, order', sessions: 'id, startedAt, endedAt, dayId', bodyweights: 'id, date', settings: 'id' });
    v2.version(2).stores({ checkins: 'id, date' });

    const exId = new Map<string, string>();
    let n = 0;
    const exercises: Exercise[] = [];
    for (const d of SPLIT_V2)
      for (const it of d.items) {
        if (exId.has(it.name)) continue;
        const id = `ex${n++}`;
        exId.set(it.name, id);
        exercises.push({ id, name: it.name, primaryMuscle: it.muscle, secondaryMuscles: it.sec ?? [], type: it.type ?? 'compound', unit: it.unit ?? 'lb', increment: it.inc ?? 5, loadMode: it.loadMode ?? 'total', baseWeight: 0, restSec: null, setupNotes: it.setup ?? '', plates: it.loadMode === 'perSide' });
      }
    // l'utilisateur a réglé 2:00 au niveau de l'exercice pour le curl preacher
    exercises.find((e) => e.name === 'Preacher curl')!.restSec = 120;
    await v2.table('exercises').bulkPut(exercises);
    const days = SPLIT_V2.map((d, i) => ({
      id: `split-v2-${d.weekday}`,
      name: d.name,
      order: i,
      weekdays: [d.weekday],
      items: d.items.map((it, k) => ({ id: `it-${d.weekday}-${k}`, exerciseId: exId.get(it.name)!, sets: it.sets, repMin: it.min, repMax: it.max, rirTarget: 1, restSec: null, notes: it.notes ?? '' }))
    }));
    // modifications faites sur le téléphone : un set de plus au hack squat, repos réglé aux élévations latérales
    const quads = days.find((d) => d.id === 'split-v2-6')!;
    quads.items.find((it) => it.exerciseId === exId.get('Hack squat (machine)'))!.sets = 4;
    days.find((d) => d.id === 'split-v2-1')!.items.find((it) => it.exerciseId === exId.get('Seated lateral raises'))!.restSec = 90 as never;
    await v2.table('days').bulkPut(days);
    await v2.table('sessions').put({ id: 'live', dayId: 'split-v2-1', dayName: 'Push (middle chest)', startedAt: Date.now() - 600e3, endedAt: null, note: '', exercises: [{ id: 'x', exerciseId: exId.get('Chest press machine'), swappedFromId: null, programItemId: 'it-1-0', repMin: 6, repMax: 8, rirTarget: 1, restSec: null, skipped: false, note: '', sets: [{ id: 's', weight: 230, notation: '', reps: 7, rir: 1, done: true, completedAt: Date.now() - 300e3, restTakenSec: null, note: '', target: null }] }] });
    await v2.table('settings').put({ id: 'settings', onboarded: true, trainingYears: 2, goal: 'maintain', defaultUnit: 'lb', defaultRestSec: 180, plateLb: 45, plateKg: 20, sound: true, vibrate: true, notify: false, keepAwake: true, dailyCheckin: true, deloadUntil: null, lastBackupAt: null, engine: {} });
    v2.close();

    const { db, getSettings, PPL_ID, UL_ID } = await import('./db');
    const { migratePrograms, activateProgram, deleteProgram, duplicateProgram } = await import('./lib/programs');
    const { plannedWeekly, estimateDayMinutes } = await import('./lib/engine');
    const { DEFAULT_ENGINE } = await import('./lib/defaults');

    await migratePrograms();
    await migratePrograms(); // idempotent

    // PPL intact, rangé dans son split, toujours actif ; Chest / Back ajouté en jour optionnel
    const ppl = (await db.days.toArray()).filter((d) => d.programId === PPL_ID).sort((a, b) => a.order - b.order);
    expect(ppl.map((d) => d.id)).toEqual([...days.map((d) => d.id), 'prog-ppl-chest-back', 'prog-ppl-arms']);
    const cb = ppl[ppl.length - 2];
    expect(cb.name).toBe('Chest / Back');
    expect(cb.weekdays).toEqual([]);
    expect(cb.items.map((it) => exercises.find((e) => e.id === it.exerciseId)!.name)).toEqual([
      'Incline Smith bench (30°)', 'T-bar row', 'Chest press machine', 'Lat pulldown (machine)', '45° seated row', 'Pec deck', 'Pullover machine'
    ]);
    // jour optionnel : jamais proposé automatiquement, pas compté dans la semaine type
    const { planToday } = await import('./lib/session');
    for (let d = 0; d < 7; d++) {
      const plan = planToday(ppl, [], new Date(2026, 10, 29 + d, 12));
      expect(plan && plan.kind !== 'rest' ? plan.day.id : null).not.toBe(cb.id);
    }
    const pplVol = plannedWeekly(ppl, new Map((await db.exercises.toArray()).map((e) => [e.id, e])), DEFAULT_ENGINE);
    expect(pplVol.get('Pectoraux')!.sets).toBe(14);
    expect((await getSettings()).chestBackSeeded).toBe(true);
    expect((await getSettings()).armsSeeded).toBe(true);
    expect(ppl.find((d) => d.id === 'split-v2-6')!.items.find((it) => it.exerciseId === exId.get('Hack squat (machine)'))!.sets).toBe(4);
    expect((await getSettings()).activeProgramId).toBe(PPL_ID);
    expect((await getSettings()).upperLowerSeeded).toBe(true);
    expect(await db.sessions.get('live')).toBeTruthy();

    // Upper / Lower : 4 jours, Lun / Mar / Jeu / Ven
    const ul = (await db.days.toArray()).filter((d) => d.programId === UL_ID).sort((a, b) => a.order - b.order);
    expect(ul.map((d) => d.name)).toEqual(['Upper A (middle chest / upper back)', 'Legs (ischios/fessiers)', 'Upper B (upper chest / lats)', 'Legs (quads)']);
    expect(ul.map((d) => d.weekdays)).toEqual([[1], [2], [4], [5]]);
    expect((await db.programs.get(UL_ID))!.why!.length).toBeGreaterThan(3);

    // jambes : copies exactes de tes jours actuels (modifications comprises), avec leurs propres identifiants
    const ulQuads = ul.find((d) => d.name === 'Legs (quads)')!;
    expect(ulQuads.items.map((it) => [it.exerciseId, it.sets, it.repMin, it.repMax])).toEqual(quads.items.map((it) => [it.exerciseId, it.sets, it.repMin, it.repMax]));
    expect(ulQuads.items.every((it, i) => it.id !== quads.items[i].id)).toBe(true);

    // haut du corps : uniquement des exercices de tes Push et Pull, aucun exercice créé
    const pushPull = new Set(SPLIT_V2.filter((d) => /Push|Pull/.test(d.name)).flatMap((d) => d.items.map((it) => exId.get(it.name)!)));
    const uppers = ul.filter((d) => d.name.startsWith('Upper'));
    for (const d of uppers) for (const it of d.items) expect(pushPull.has(it.exerciseId)).toBe(true);
    expect(await db.exercises.count()).toBe(exercises.length);

    // tes réglages de repos sont respectés ; sinon 2 min sur les isolations, repos global sur les composés
    const item = (name: string) => uppers.flatMap((d) => d.items).find((it) => it.exerciseId === exId.get(name))!;
    expect(item('Seated lateral raises').restSec).toBe(90);
    expect(item('Preacher curl').restSec).toBeNull();
    expect(item('Pec deck').restSec).toBe(120);
    expect(item('Chest press machine').restSec).toBeNull();
    // mêmes fourchettes de reps que dans le PPL
    expect([item('Chest press machine').repMin, item('Chest press machine').repMax]).toEqual([6, 8]);
    expect([item('45° seated row').repMin, item('45° seated row').repMax]).toEqual([10, 12]);

    // science : ≥ 10 sets durs par semaine pour chaque muscle du haut, 2 fois par semaine
    const exMap = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
    const vol = plannedWeekly(ul, exMap, DEFAULT_ENGINE);
    for (const m of ['Pectoraux', 'Dos (largeur)', 'Dos (épaisseur)', 'Épaules latérales', 'Biceps', 'Triceps']) {
      expect(vol.get(m)!.sets, m).toBeGreaterThanOrEqual(10);
      expect(vol.get(m)!.freq, m).toBe(2);
    }
    // séances du haut : au plus 75 minutes, au plus 8 sets directs par muscle et par séance
    for (const d of uppers) {
      expect(estimateDayMinutes(d, exMap, 180)).toBeLessThanOrEqual(75);
      const direct = new Map<string, number>();
      for (const it of d.items) direct.set(exMap.get(it.exerciseId)!.primaryMuscle, (direct.get(exMap.get(it.exerciseId)!.primaryMuscle) ?? 0) + it.sets);
      for (const [m, v] of direct) expect(v, `${d.name} ${m}`).toBeLessThanOrEqual(8);
      // les exercices lourds d'abord
      expect(exMap.get(d.items[0].exerciseId)!.type).toBe('compound');
      expect(exMap.get(d.items[d.items.length - 1].exerciseId)!.type).toBe('isolation');
    }

    // changer de split : la séance déjà commencée n'est pas touchée
    await activateProgram(UL_ID);
    expect((await getSettings()).activeProgramId).toBe(UL_ID);
    expect(await db.sessions.get('live')).toBeTruthy();

    // dupliquer, puis supprimer : l'original et l'historique restent
    const copy = await duplicateProgram(UL_ID, 'UL bis');
    expect((await db.days.where('programId').equals(copy.id).count())).toBe(4);
    await deleteProgram(copy.id);
    expect(await db.days.where('programId').equals(copy.id).count()).toBe(0);
    expect(await db.days.where('programId').equals(UL_ID).count()).toBe(4);
    await expect(deleteProgram(UL_ID)).rejects.toThrow();

    // cas réel : déjà en 2.1 avec Upper / Lower actif → Chest / Back s'ajoute à l'Upper / Lower
    await activateProgram(UL_ID);
    const { saveSettings } = await import('./db');
    await saveSettings({ chestBackSeeded: false });
    await db.days.delete('prog-ppl-chest-back');
    await migratePrograms();
    const ul2 = (await db.days.toArray()).filter((d) => d.programId === UL_ID).sort((a, b) => a.order - b.order);
    expect(ul2.map((d) => d.name)).toEqual(['Upper A (middle chest / upper back)', 'Legs (ischios/fessiers)', 'Upper B (upper chest / lats)', 'Legs (quads)', 'Chest / Back']);
    expect(ul2[4].weekdays).toEqual([]);
    // la semaine type de l'Upper / Lower ne change pas
    const vol2 = plannedWeekly(ul2, exMap, DEFAULT_ENGINE);
    for (const m of ['Pectoraux', 'Dos (largeur)', 'Dos (épaisseur)']) expect(vol2.get(m)!.sets).toBe(vol.get(m)!.sets);
    // ton réglage de repos est repris ; 2 min par défaut pour les isolations
    expect(ul2[4].items.find((it) => it.exerciseId === exId.get('Pullover machine'))!.restSec).toBe(120);
    // une seule fois
    await migratePrograms();
    expect((await db.days.toArray()).filter((d) => d.name === 'Chest / Back')).toHaveLength(1);

    // Arms : même chemin (Upper / Lower actif au moment de la mise à jour 2.3)
    await saveSettings({ armsSeeded: false });
    await db.days.delete('prog-ppl-arms');
    await migratePrograms();
    const ul3 = (await db.days.toArray()).filter((d) => d.programId === UL_ID).sort((a, b) => a.order - b.order);
    expect(ul3.map((d) => d.name)).toEqual([...ul2.map((d) => d.name), 'Arms']);
    const arms = ul3[ul3.length - 1];
    expect(arms.id).toBe(`${UL_ID}-arms`);
    expect(arms.weekdays).toEqual([]);
    const armEx = arms.items.map((it) => exMap.get(it.exerciseId)!);
    expect(armEx.map((e) => e.name)).toEqual([
      'Preacher curl', 'EZ bar cable extension', 'Seated curl 1 bras (machine)', 'Single arm cable extension', 'Cable hammer curl', 'Reverse curl'
    ]);
    // tes exercices, aucun créé ; biceps et triceps alternent sur les 4 premiers
    expect(await db.exercises.count()).toBe(exercises.length);
    expect(armEx.slice(0, 4).map((e) => e.primaryMuscle)).toEqual(['Biceps', 'Triceps', 'Biceps', 'Triceps']);
    // par séance : 7 sets directs de biceps et de triceps, sous le seuil d'environ 11 où les sets en plus ne se mesurent plus
    const armSets = (m: string) => arms.items.reduce((a, it) => a + (exMap.get(it.exerciseId)!.primaryMuscle === m ? it.sets : 0), 0);
    expect(armSets('Biceps')).toBe(7);
    expect(armSets('Triceps')).toBe(7);
    expect(armSets('Avant-bras')).toBe(2);
    const armVol = plannedWeekly([arms], exMap, DEFAULT_ENGINE);
    for (const m of ['Biceps', 'Triceps']) expect(armVol.get(m)!.sets, m).toBeLessThanOrEqual(11);
    expect(estimateDayMinutes(arms, exMap, 180)).toBeLessThanOrEqual(60);
    // mêmes fourchettes que d'habitude ; ton repos réglé sur l'exercice est respecté, sinon 2 min
    const armItem = (name: string) => arms.items.find((it) => it.exerciseId === exId.get(name))!;
    expect([armItem('Cable hammer curl').repMin, armItem('Cable hammer curl').repMax]).toEqual([10, 12]);
    expect(armItem('Preacher curl').restSec).toBeNull();
    expect(armItem('Reverse curl').restSec).toBe(120);
    // la semaine type ne change pas ; avec Arms en plus, biceps et triceps restent dans la zone 10–20
    const vol3 = plannedWeekly(ul3, exMap, DEFAULT_ENGINE);
    for (const m of ['Biceps', 'Triceps']) expect(vol3.get(m)!.sets).toBe(vol.get(m)!.sets);
    const withArms = plannedWeekly([...ul3.filter((d) => d.weekdays.length), { ...arms, weekdays: [6] }], exMap, DEFAULT_ENGINE);
    for (const m of ['Biceps', 'Triceps']) expect(withArms.get(m)!.sets, m).toBeLessThanOrEqual(DEFAULT_ENGINE.volumeHigh);
    await migratePrograms();
    expect((await db.days.toArray()).filter((d) => d.name === 'Arms')).toHaveLength(1);

    // un Upper / Lower supprimé ne revient pas tout seul
    await activateProgram(PPL_ID);
    await deleteProgram(UL_ID);
    await migratePrograms();
    expect(await db.programs.get(UL_ID)).toBeUndefined();
  });
});
