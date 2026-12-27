/** Beats and seconds of a song that changes its tempo now and then. */
export class Tempo {
  private marks: { beat: number; time: number; bpm: number }[];

  constructor(bpm: number) {
    this.marks = [{ beat: 0, time: 0, bpm }];
  }

  private at(isBefore: (mark: { beat: number; time: number }) => boolean) {
    return this.marks.findLast(isBefore) ?? this.marks[0];
  }

  timeOf(beat: number): number {
    const mark = this.at((one) => one.beat <= beat);
    return mark.time + ((beat - mark.beat) * 60) / mark.bpm;
  }

  beatOf(time: number): number {
    const mark = this.at((one) => one.time <= time);
    return mark.beat + ((time - mark.time) * mark.bpm) / 60;
  }

  bpmAt(beat: number): number {
    return this.at((one) => one.beat <= beat).bpm;
  }

  /** From this beat on, the song has another tempo. Changes have to come in their order. */
  change(beat: number, bpm: number): void {
    if (this.bpmAt(beat) === bpm) return;
    const mark = { beat, time: this.timeOf(beat), bpm };
    this.marks = [...this.marks.filter((one) => one.beat < beat), mark];
  }

  /** Takes back all changes after a beat. */
  forget(beat: number): void {
    this.marks = this.marks.filter((mark, i) => !i || mark.beat <= beat);
  }
}
