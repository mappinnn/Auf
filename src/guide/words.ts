import type { AlgCase } from '../algs/library';
import { OPPOSITE, type Face } from '../cube/geometry';
import { applyTurn, type Facelets } from '../cube/model';
import { CROSS_VIEWS, isPieceHome, type Slot } from '../cube/pieces';
import { COLOR_NAMES } from '../view/colors';
import type { Plan } from './course';
import { isJoined, whereIs, type PairParts, type PairPlan } from './pairs';
import type { GuideStepId } from './steps';

/** What somebody would say who sits next to you: what to look at, and the idea behind the next turns. */
export interface Hint {
  title: string;
  look: string;
  idea: string;
}

const color = (face: Face) => COLOR_NAMES[face];
const plural = (number: number, noun: string) => `${number} ${number === 1 ? noun : `${noun}s`}`;

/** What to do in a step, without any help. */
export function goalOf(step: GuideStepId, pair: number, cross: Face): string {
  const top = color(OPPOSITE[cross]);
  switch (step) {
    case 'cross':
      return `Make the ${color(cross)} cross`;
    case 'pair':
      return `Put in pair ${pair} of 4`;
    case 'oll-edges':
      return `Make a ${top} cross on top`;
    case 'oll':
      return `Get the whole top ${top}`;
    case 'pll-corners':
      return 'Put the top corners in order';
    case 'pll':
      return 'Finish the last layer';
  }
}

export const STEP_NAMES: Record<GuideStepId, string> = {
  cross: 'Cross',
  pair: 'Pair',
  'oll-edges': 'OLL edges',
  oll: 'OLL corners',
  'pll-corners': 'PLL corners',
  pll: 'PLL edges',
};

export function hintFor(plan: Plan, facelets: Facelets, cross: Face): Hint {
  switch (plan.kind) {
    case 'back':
      return plan.isAsked
        ? { title: 'Back to the start of this step', look: 'These turns bring you there.', idea: '' }
        : { title: 'Something came apart', look: 'These turns bring back what you had already.', idea: '' };
    case 'cross':
      return crossHint(plan.tracker.remaining.length, facelets, cross);
    case 'pair':
      return plan.pair.kind === 'free' ? FREE : pairHint(plan.pair, facelets, cross);
    case 'case':
      return caseHint(plan.item, cross);
  }
}

/** So many edges of the cross are right next to each other already, once their layer is turned. */
export function edgesTogether(facelets: Facelets, cross: Face): number {
  const { crossEdges } = CROSS_VIEWS[cross];
  return Math.max(
    ...([0, 1, 2, 3] as const).map((amount) => {
      const turned = amount ? applyTurn(facelets, { face: cross, amount }) : facelets;
      return crossEdges.filter((edge) => isPieceHome(turned, edge)).length;
    }),
  );
}

function crossHint(length: number, facelets: Facelets, cross: Face): Hint {
  const together = edgesTogether(facelets, cross);
  return {
    title: `The ${color(cross)} cross, ${plural(length, 'turn')} away`,
    look:
      together < 2
        ? `Find the four ${color(cross)} edges first. Everything else is grey.`
        : together === 4
          ? 'All four edges fit together. Only their layer has to turn.'
          : `${together === 2 ? 'Two' : 'Three'} of the four ${color(cross)} edges fit together already. Keep them that way.`,
    idea: 'Say where each edge goes before you turn the first one.',
  };
}

const FREE: Hint = {
  title: 'Free a stuck piece',
  look: 'Every open pair has a piece in the wrong slot. The picture shows the slot to start with.',
  idea: 'Lift the slot, turn the top and lower it again. Something else goes in, and the stuck pieces come out on top.',
};

/** The two side colours of a pair, always in the same order. */
export const pairName = ({ faces }: Slot): string => faces.map(color).join(' and ');

function pairHint({ slot, item, parts }: PairPlan, facelets: Facelets, cross: Face): Hint {
  const top = OPPOSITE[cross];
  const corner = whereIs(facelets, slot.corner, slot, cross);
  const edge = whereIs(facelets, slot.edge, slot, cross);
  const facesUp = CROSS_VIEWS[cross].topCorners.some(({ faces, stickers }) => {
    const isIt = stickers.every((i) => slot.corner.faces.includes(facelets[i] as Face));
    return isIt && facelets[stickers[faces.indexOf(top)]] === cross;
  });
  const cornerText = {
    top: `The corner is on top with ${color(cross)} facing ${facesUp ? 'up' : 'the side'}`,
    home: 'The corner is in place',
    twisted: 'The corner is in its slot, but twisted',
    stuck: 'The corner is in the wrong slot',
  }[corner];
  const edgeText = {
    top: corner === 'top' ? 'the edge is on top as well' : 'the edge is on top',
    home: 'the edge is in place',
    twisted: 'the edge is in its slot, but flipped',
    stuck: 'the edge is in the wrong slot',
  }[edge];
  return {
    title: `The ${pairName(slot)} pair`,
    look: `${cornerText}, and ${edgeText}.`,
    idea: isJoined(facelets, slot) && corner === 'top' && edge === 'top' ? JOINED : ideaFor(item!, parts, cross),
  };
}

const JOINED = 'They are together already. Turn the pair away from its slot, lift the slot and bring the pair back over it.';

/** Why they can't go in right away, and which of the two ways they go in then. */
function ideaFor({ group }: AlgCase, parts: PairParts | null, cross: Face): string {
  const isTogether = parts?.isJoined ?? true;
  if (parts?.at === 0 && !isTogether) return 'They are ready. With the corner above its slot and the edge on the far side, lift the slot, and they meet.';
  const way = isTogether ? 'Bring them next to each other, and put them in as a pair.' : 'Bring the corner above its slot and the edge to the far side. When the slot is lifted, they meet.';
  return `${reasonFor(group, cross)} ${way}`;
}

function reasonFor(group: string, cross: Face): string {
  switch (group) {
    case 'Both on top, white facing up':
      return `With ${color(cross)} facing up, nothing fits yet. The first lift brings ${color(cross)} to the side.`;
    case 'Both on top, colours on top differ':
      return 'Their colours on top differ.';
    case 'Both on top, colours on top match':
      return 'Their colours on top are the same.';
    case 'Edge in the slot':
      return 'The edge has to come out once more, because the corner can only go in together with it.';
    case 'Corner in the slot':
      return 'The corner has to come out once more to meet its edge.';
    default:
      return 'They are in the right slot, but not the right way round, so take them out first.';
  }
}

/** What to look for in the cases of 2-look OLL and PLL. `top` is the colour of the last layer. */
const LOOKS: Record<string, (top: string) => string> = {
  'oll2-line': (top) => `Look at the edges only. Two opposite ones show ${top}, so with the centre they make a line.`,
  'oll2-l-shape': (top) => `Look at the edges only. Two neighbours show ${top}, so with the centre they make an L.`,
  'oll2-dot': (top) => `Look at the edges only. None of them shows ${top}, so there is just the dot in the middle.`,
  'oll2-h': (top) => `No corner shows ${top} on top. Two look to one side, and two to the opposite side.`,
  'oll2-pi': (top) => `No corner shows ${top} on top. Two of them look to the same side, the others away from each other.`,
  'oll2-u': (top) => `Two neighbouring corners show ${top}. The other two look to the same side.`,
  'oll2-t': (top) => `Two neighbouring corners show ${top}. The other two look away from each other.`,
  'oll2-l': (top) => `Two corners across from each other show ${top}.`,
  'oll2-sune': (top) => `Only one corner shows ${top}. With it at the front left, the front right corner shows ${top} in front.`,
  'oll2-antisune': (top) => `Only one corner shows ${top}. It looks like a Sune in the mirror.`,
  'pll2-headlights': () => 'Look at the corners from the side. One side shows the same colour twice, like headlights.',
  'pll2-diagonal': () => 'Look at the corners from the side. No side shows the same colour twice.',
  'pll2-h': () => 'All four edges are wrong, and each one belongs to the opposite side.',
  'pll2-z': () => 'All four edges are wrong, and each one belongs to a neighbouring side.',
  'pll2-ua': () => 'One side is finished. The other three edges have to move on anticlockwise.',
  'pll2-ub': () => 'One side is finished. The other three edges have to move on clockwise.',
};

function caseHint(item: AlgCase, cross: Face): Hint {
  const look = LOOKS[item.id];
  return {
    title: item.label,
    look: look
      ? look(color(OPPOSITE[cross]))
      : item.stage === 'oll'
        ? `Look at the pattern on top. It belongs to the group "${item.group}".`
        : 'Look at the sides of the top layer: which pieces belong together already?',
    idea: 'Turn the top until your cube looks like the picture. That is how the algorithm starts.',
  };
}
