export default class Cube {
  constructor(other?: Cube);
  static fromString(facelets: string): Cube;
  static random(): Cube;
  cp: number[];
  co: number[];
  ep: number[];
  eo: number[];
  asString(): string;
  clone(): Cube;
  move(alg: string): Cube;
  multiply(other: Cube): Cube;
}
