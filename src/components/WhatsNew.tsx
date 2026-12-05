import { useEffect, useState, useSyncExternalStore } from 'react';
import { APP_VERSION } from '../lib/pwa';
import { ArrowLeftRight, BatteryCharging, BicepsFlexed, BookOpen, CalendarDays, ChartColumn, Dumbbell, History, Layers, Lightbulb, Scale, Smartphone, Sparkles, Target } from '../ui/icons';
import { Sheet } from '../ui/overlay';

let open = false;
const listeners = new Set<() => void>();
const set = (v: boolean) => {
  open = v;
  listeners.forEach((l) => l());
};
/** Ouvre la liste complète des nouveautés (depuis Réglages). */
export const openWhatsNew = () => {
  showAll = true;
  set(true);
};
let showAll = false;

const KEY = 'seenVersion';
export function markVersionSeen() {
  try {
    localStorage.setItem(KEY, APP_VERSION);
  } catch {
    /* ignoré */
  }
}

/** Compare deux versions « 2.1.0 ». */
const newer = (a: string, b: string) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
};

interface Release {
  version: string;
  items: { Icon: typeof Sparkles; title: string; text: string }[];
  cta?: { label: string; href: string };
}

const RELEASES: Release[] = [
  {
    version: '2.3.0',
    items: [
      { Icon: BicepsFlexed, title: 'Arms', text: 'Une séance de bras avec tes exercices (environ 50 min) : biceps et triceps en alternance, avant-bras à la fin. Ajoutée à ton split comme jour optionnel.' },
      { Icon: CalendarDays, title: 'Quand la faire', text: 'Sur un jour libre, de préférence au moins 2 jours avant ta prochaine séance du haut, pour arriver frais sur tes rowings et tes développés.' }
    ],
    cta: { label: 'Faire Arms', href: '#/seance/jour/arms' }
  },
  {
    version: '2.2.0',
    items: [
      { Icon: Dumbbell, title: 'Chest / Back', text: 'Une séance pecs + dos avec tes exercices (environ 1 h), ajoutée à ton split comme jour optionnel : elle ne remplace aucun jour.' },
      { Icon: CalendarDays, title: 'Jours optionnels', text: 'Un jour sans jour de semaine coché se lance quand tu veux depuis Séance, ⋯, Changer de séance. Il ne compte pas dans ta semaine type.' }
    ],
    cta: { label: 'Faire Chest / Back', href: '#/seance/jour/chest-back' }
  },
  {
    version: '2.1.0',
    items: [
      { Icon: Layers, title: 'Plusieurs splits', text: 'Tes splits ont maintenant leurs onglets dans Programme. Ton Push / Pull / Legs est intact.' },
      { Icon: ArrowLeftRight, title: 'Upper / Lower prêt', text: '4 jours : deux Upper construits avec tes exercices de Push et de Pull, et tes deux jours de jambes tels quels. Un tap pour passer de l’un à l’autre.' },
      { Icon: Target, title: 'Progression continue', text: 'Mêmes exercices, mêmes fourchettes : tes records et tes cibles suivent d’un split à l’autre.' }
    ],
    cta: { label: 'Voir mes splits', href: '#/programme' }
  },
  {
    version: '2.0.0',
    items: [
      { Icon: Sparkles, title: 'Nouveau design', text: 'Plus lisible, plus rapide, pensé pour une seule main.' },
      { Icon: Dumbbell, title: 'Saisie sans clavier', text: 'Boutons + et − pour la charge et les reps. Les plates se règlent directement : « 2 plates + 25 ».' },
      { Icon: Target, title: 'Cibles plus justes', text: 'En reps entières, réparties sur tes sets, et ajustées à ta forme du jour après chaque set validé.' },
      { Icon: Lightbulb, title: 'Coach', text: 'Il lit ton volume, ton effort, tes repos et ta fatigue, et te dit quoi corriger en premier.' },
      { Icon: ChartColumn, title: 'Analyse du programme', text: 'Le volume prévu par muscle et la durée de chaque séance, avant même de t’entraîner.' },
      { Icon: History, title: 'Historique', text: 'Toutes tes séances dans un calendrier. Tu peux corriger ou supprimer un set après coup.' },
      { Icon: Scale, title: 'Poids, protéines et sommeil', text: 'Tendance lissée, vitesse de prise ou de perte, cible de protéines, sommeil en un tap.' },
      { Icon: BatteryCharging, title: 'Semaine de décharge', text: 'Proposée quand la fatigue s’installe. Moins de sets, plus loin de l’échec, mêmes charges.' },
      { Icon: Smartphone, title: 'Écran allumé', text: 'L’écran reste allumé pendant la séance et le minuteur indique ce qui vient ensuite.' },
      { Icon: BookOpen, title: 'Guide scientifique', text: 'Ce que dit la recherche récente et comment l’app l’applique, avec les références.' }
    ]
  }
];

/** Présente les nouveautés une seule fois après une mise à jour (et à la demande depuis Réglages). */
export function WhatsNew() {
  const isOpen = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
    () => open
  );
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    try {
      const v = localStorage.getItem(KEY);
      setSeen(v);
      if (v !== APP_VERSION) set(true);
    } catch {
      /* stockage indisponible : on n'insiste pas */
    }
  }, []);
  const close = () => {
    markVersionSeen();
    showAll = false;
    set(false);
  };
  // Après une mise à jour : seulement ce qui est nouveau depuis la version déjà vue.
  const releases = showAll || !seen ? RELEASES : RELEASES.filter((r) => newer(r.version, seen));
  const shown = releases.length ? releases : RELEASES.slice(0, 1);
  const cta = shown[0].cta;
  return (
    <Sheet
      open={isOpen}
      onClose={close}
      title="Quoi de neuf"
      subtitle={`Version ${APP_VERSION}. Tes données sont intactes.`}
      footer={
        cta ? (
          <div className="flex gap-2">
            <button className="btn btn-secondary flex-1" onClick={close}>
              Plus tard
            </button>
            <a
              className="btn btn-primary flex-1"
              href={cta.href}
              onClick={() => {
                close();
              }}
            >
              {cta.label}
            </a>
          </div>
        ) : undefined
      }
      closeLabel="C’est parti"
    >
      <div className="space-y-6">
        {shown.map((r) => (
          <section key={r.version}>
            {shown.length > 1 && <h3 className="eyebrow mb-3">Version {r.version}</h3>}
            <ul className="space-y-4">
              {r.items.map(({ Icon, title, text }) => (
                <li key={title} className="flex gap-3">
                  <span className="tone-accent flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                    <Icon size={19} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold">{title}</span>
                    <span className="block text-[13px] leading-relaxed text-mute">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
