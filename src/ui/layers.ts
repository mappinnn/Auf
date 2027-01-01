import { meanValue } from '../timer/progress';
import { RECENT } from '../train/insights';
import { kindOf, type Layer, type LayerKind } from '../train/layer';
import { layers } from './drill';

/** Whole last layers from training, OLL and PLL in one go. */
export const layersOfKind = (kind: LayerKind, all: Layer[] = layers.value): Layer[] => all.filter(({ attempts }) => kindOf(attempts) === kind);

/** Only those count that were solved from memory. */
export function cleanTimes(list: Layer[]): { best: number | null; lately: number | null; count: number } {
  const times = list.filter(({ isClean }) => isClean).map(({ time }) => time);
  const recent = times.slice(-RECENT);
  return {
    best: times.length ? Math.min(...times) : null,
    lately: recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : null,
    count: times.length,
  };
}

/** The times of everything from memory that was solved before a last layer, with the same algorithms. */
export const timesBefore = ({ attempts, date }: Layer): number[] =>
  layersOfKind(kindOf(attempts)).filter((other) => other.isClean && other.date < date).map(({ time }) => time);

/** How long a last layer usually took until then. One or two before say nothing about that. */
export function usualBefore(layer: Layer): number | null {
  const times = timesBefore(layer);
  return times.length >= 3 ? meanValue(times.slice(-RECENT)) : null;
}
