import data from "@/data/placement.json";
import { shuffle } from "./words";
import type { Placement } from "./types";

export type PlacementItem = { text: string; band: number | null }; // null = invented word

export function placementItems(random: () => number = Math.random): PlacementItem[] {
  return shuffle(
    [
      ...data.bands.flatMap((words, band) => words.map((text) => ({ text, band }))),
      ...data.fake.map((text) => ({ text, band: null })),
    ],
    random,
  );
}

/** Saying yes to invented words means some of the real yeses were guesses, so they count for less. */
export function scorePlacement(answers: { item: PlacementItem; yes: boolean }[], now: Date): Placement {
  return { takenAt: now.toISOString(), ...scoreYesNo(answers) };
}

export function scoreYesNo(answers: { item: PlacementItem; yes: boolean }[]) {
  const share = (list: { yes: boolean }[]) => (list.length ? list.filter((a) => a.yes).length / list.length : 0);
  const falseAlarms = share(answers.filter((a) => a.item.band === null));
  const bands = data.bands.map((_, b) => {
    const hits = share(answers.filter((a) => a.item.band === b));
    return falseAlarms >= 1 ? 0 : Math.max(0, (hits - falseAlarms) / (1 - falseAlarms));
  });
  const estimate = Math.round((bands.reduce((s, b) => s + b, 0) * data.bandSize) / 100) * 100;
  return { bands, falseAlarms, estimate };
}

/** Too many yeses to invented words: the result says little about real ones. */
export const isUnreliable = (p: Placement) => p.falseAlarms > 0.25;

/** A word in a band the person mostly knows. Such words are taught last. */
export function isProbablyKnown(rank: number | null, placement: Placement | null): boolean {
  if (!placement || isUnreliable(placement) || rank === null) return false;
  const band = Math.floor((rank - 1) / data.bandSize);
  return (placement.bands[band] ?? 0) >= 0.85;
}
