import { FACELETS, FACES, HOLDS, OPPOSITE, rightOf, type Face } from './geometry';
import { applyTurn, type Facelets } from './model';

/** The stickers of one corner or edge, as indexes into a facelet string. */
export interface Piece {
  faces: Face[];
  stickers: number[];
}

const PIECES: Piece[] = [];
{
  const byPlace = new Map<string, Piece>();
  FACELETS.forEach(({ face, piece }, i) => {
    const place = piece.join();
    if (!byPlace.has(place)) byPlace.set(place, { faces: [], stickers: [] });
    byPlace.get(place)!.faces.push(face);
    byPlace.get(place)!.stickers.push(i);
  });
  PIECES.push(...byPlace.values());
}
export const EDGES = PIECES.filter(({ faces }) => faces.length === 2);
export const CORNERS = PIECES.filter(({ faces }) => faces.length === 3);

/** For a corner or an edge. */
export const isPieceHome = (facelets: Facelets, { faces, stickers }: Piece): boolean =>
  stickers.every((sticker, i) => facelets[sticker] === faces[i]);

export interface Slot {
  corner: Piece;
  edge: Piece;
  /** The two side faces of the slot. */
  faces: [Face, Face];
}

/** Everything that depends on which colour the cross has. */
export interface CrossView {
  cross: Face;
  top: Face;
  crossEdges: Piece[];
  slots: Slot[];
  /** Stickers of the last layer that point up: the edges and all eight. */
  topEdges: number[];
  topAll: number[];
  /** For each side, its two corner stickers in the last layer. */
  headlights: [number, number][];
  /** The four sides, one after the other around the top. */
  sides: Face[];
  /** For each of these sides, the sticker of its edge in the last layer. */
  topEdgeSides: number[];
  /** Corners of the last layer. */
  topCorners: Piece[];
}

/** The sides in the order in which somebody sees them who walks around the cube. */
function around(top: Face): Face[] {
  const sides = [HOLDS.find(({ up }) => up === top)!.front];
  while (sides.length < 4) sides.push(rightOf({ up: top, front: sides.at(-1)! }));
  return sides;
}

export const CROSS_VIEWS = Object.fromEntries(
  FACES.map((cross) => {
    const top = OPPOSITE[cross];
    const has = (piece: Piece, face: Face) => piece.faces.includes(face);
    const slots = EDGES.filter((edge) => !has(edge, cross) && !has(edge, top)).map((edge) => ({
      edge,
      corner: CORNERS.find((corner) => has(corner, cross) && edge.faces.every((face) => has(corner, face)))!,
      faces: edge.faces as [Face, Face],
    }));
    const up = (piece: Piece) => piece.stickers[piece.faces.indexOf(top)];
    const topEdges = EDGES.filter((edge) => has(edge, top)).map(up);
    const topCorners = CORNERS.filter((corner) => has(corner, top));
    const sides = around(top);
    return [
      cross,
      {
        cross,
        top,
        crossEdges: EDGES.filter((edge) => has(edge, cross)),
        slots,
        topEdges,
        topAll: [...topEdges, ...topCorners.map(up)],
        headlights: sides.map(
          (side) =>
            topCorners
              .filter((corner) => has(corner, side))
              .map((corner) => corner.stickers[corner.faces.indexOf(side)]) as [number, number],
        ),
        sides,
        topEdgeSides: sides.map((side) => {
          const edge = EDGES.find((piece) => has(piece, top) && has(piece, side))!;
          return edge.stickers[edge.faces.indexOf(side)];
        }),
        topCorners,
      } satisfies CrossView,
    ];
  }),
) as Record<Face, CrossView>;

export const isSlotSolved = (facelets: Facelets, { corner, edge }: Slot) =>
  isPieceHome(facelets, corner) && isPieceHome(facelets, edge);

/** The cross, and all pairs that are in. */
export const finishedPieces = (facelets: Facelets, { crossEdges, slots }: CrossView): Piece[] => [
  ...crossEdges,
  ...slots.filter((slot) => isSlotSolved(facelets, slot)).flatMap(({ corner, edge }) => [corner, edge]),
];

export const isCornerSolved = (facelets: Facelets, { corner }: Slot) => isPieceHome(facelets, corner);

export const isCrossSolved = (facelets: Facelets, { crossEdges }: CrossView) =>
  crossEdges.every((edge) => isPieceHome(facelets, edge));

const isPairLeft = (facelets: Facelets, view: CrossView): boolean =>
  isCrossSolved(facelets, view) && view.slots.filter((slot) => isSlotSolved(facelets, slot)).length >= view.slots.length - 1;

/**
 * More is broken than one pair. In the middle of putting it in, a layer is out of its place, which doesn't count: turning
 * the top and then that layer brings everything back.
 */
export function isApart(facelets: Facelets, cross: Face): boolean {
  const view = CROSS_VIEWS[cross];
  const amounts = [1, 2, 3] as const;
  if (isPairLeft(facelets, view)) return false;
  return [facelets, ...amounts.map((amount) => applyTurn(facelets, { face: view.top, amount }))].every((turned) =>
    FACES.every((face) => face === view.top || amounts.every((amount) => !isPairLeft(applyTurn(turned, { face, amount }), view))),
  );
}

/** Where corners and edges lie next to each other: two pairs of stickers, which have the same colours if the two belong together. */
const JOINTS = CORNERS.flatMap((corner) =>
  EDGES.filter(({ faces }) => faces.every((face) => corner.faces.includes(face))).map((edge) =>
    edge.faces.map((face, i) => [corner.stickers[corner.faces.indexOf(face)], edge.stickers[i]] as const),
  ),
);
/** Of the 24 joints, a mixed cube has one on average, and more than this one time in a thousand. Four turns from solved, it has 8 or more. */
const MOST_JOINTS = 5;

/** Whether solving the cube is a whole solve. After a few turns, or with a part of it solved, it isn't. */
export const isMixed = (facelets: Facelets): boolean =>
  JOINTS.filter((pairs) => pairs.every(([a, b]) => facelets[a] === facelets[b])).length <= MOST_JOINTS &&
  !Object.values(CROSS_VIEWS).some((view) => isCrossSolved(facelets, view));

/** The colours of the piece that is in this place, no matter how it is turned. */
export const colorsAt = (facelets: Facelets, { stickers }: Piece): string => stickers.map((i) => facelets[i]).sort().join('');

/** Cross and all four slots. */
export const isF2lSolved = (facelets: Facelets, view: CrossView) =>
  isCrossSolved(facelets, view) && view.slots.every((slot) => isSlotSolved(facelets, slot));

export const areTopEdgesOriented = (facelets: Facelets, { top, topEdges }: CrossView) =>
  topEdges.every((sticker) => facelets[sticker] === top);

export const isTopOriented = (facelets: Facelets, { top, topAll }: CrossView) =>
  topAll.every((sticker) => facelets[sticker] === top);

/** Corners of the last layer are in the right order; turning the layer would bring them home. */
export const areTopCornersPermuted = (facelets: Facelets, { headlights }: CrossView) =>
  headlights.every(([a, b]) => facelets[a] === facelets[b]);

/** Edges of the last layer show the top and follow each other in the right order, whatever the corners do. */
export function areTopEdgesPlaced(facelets: Facelets, view: CrossView): boolean {
  if (!areTopEdgesOriented(facelets, view)) return false;
  const { sides, topEdgeSides } = view;
  const shifts = topEdgeSides.map((sticker, i) => (sides.indexOf(facelets[sticker] as Face) - i + 4) % 4);
  return shifts.every((shift) => shift === shifts[0]);
}

/** Every corner of the last layer is between the right edges, even if it is twisted. Needs edges that are placed. */
export function areTopCornersPlaced(facelets: Facelets, { top, sides, topEdgeSides, topCorners }: CrossView): boolean {
  return topCorners.every(({ faces, stickers }) => {
    const wanted = faces.map((face) => (face === top ? top : facelets[topEdgeSides[sides.indexOf(face)]]));
    return stickers.every((sticker) => wanted.includes(facelets[sticker]));
  });
}
