/** What a cube tells. Reduced from upstream's `types.ts` to what the app uses. */
export type SmartCubeEvent =
    | {
          type: 'MOVE';
          /** Index in URFDLB. */
          face: number;
          /** 0 is clockwise, 1 is counterclockwise. */
          direction: 0 | 1;
          /** On the clock of this computer. Null for a turn that came late, with a newer one. */
          localTimestamp: number | null;
          /** On the clock of the cube, in milliseconds. Null if it has none. */
          cubeTimestamp: number | null;
      }
    | {
          type: 'FACELETS';
          /** URFDLB face order, row by row. */
          facelets: string;
          /** When it was sent, if it came together with a turn. */
          localTimestamp?: number;
          /** A turn that is part of it may still be on its way. */
          mayOvertake?: true;
      }
    | {
          type: 'GYRO';
          quaternion: { x: number; y: number; z: number; w: number };
          /** Whether the sensor knows what is up. Otherwise it only tells how the cube is turned from one moment to the next. */
          knowsUp: boolean;
      }
    | { type: 'BATTERY'; batteryLevel: number };

export const SOLVED_FACELET = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';

export type SmartCubeCommand = 'REQUEST_FACELETS' | 'REQUEST_BATTERY' | 'REQUEST_RESET';

/** The connection, as a driver sees it. In upstream, every driver has its own. */
export interface SmartCubeLink {
    listen(service: string, characteristic: string, onMessage: (value: DataView) => void): Promise<void>;
    read(service: string, characteristic: string): Promise<DataView>;
    write(service: string, characteristic: string, data: Uint8Array<ArrayBuffer>): Promise<void>;
    emit(event: SmartCubeEvent): void;
}

export interface SmartCubeDriver {
    /** Listens to the cube, and asks for its position. */
    start(): Promise<void>;
    /** False if this cube has no such command. */
    send(command: SmartCubeCommand): Promise<boolean>;
}
