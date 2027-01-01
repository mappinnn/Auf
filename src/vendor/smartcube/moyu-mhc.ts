import { now } from '../gan/utils';
import { MoyuV1Client, moyuStickersToFaceletString } from './moyu-v1';
import { SOLVED_FACELET, type SmartCubeCommand, type SmartCubeDriver, type SmartCubeLink } from './types';

const UUID_SUFFIX = '-0000-1000-8000-00805f9b34fb';
export const MOYU_MHC_SERVICE = '00001000' + UUID_SUFFIX;
const CHRCT_UUID_WRITE = '00001001' + UUID_SUFFIX;
const CHRCT_UUID_READ = '00001002' + UUID_SUFFIX;
const CHRCT_UUID_TURN = '00001003' + UUID_SUFFIX;

const DEVICE_FACE_TO_AXIS = [3, 4, 5, 1, 2, 0] as const;

/** How often to ask for the position if turns get in between, and how long to wait before that, in milliseconds. */
const ATTEMPTS = 10;
const PAUSE = 200;

/**
 * MoYu cubes with a name like MHC. They tell how far a face was moved, so a turn is when it passes the middle.
 *
 * Their motion sensor (0x1004) is left out: there is no recording that shows how its axes lie.
 */
export class MoyuMhcDriver implements SmartCubeDriver {
    private readonly v1: MoyuV1Client;
    private faceStatus = [0, 0, 0, 0, 0, 0];
    /** Counts the messages about turns. */
    private turnMessages = 0;

    constructor(private readonly link: SmartCubeLink) {
        this.v1 = new MoyuV1Client((frame) => link.write(MOYU_MHC_SERVICE, CHRCT_UUID_WRITE, frame));
    }

    async start(): Promise<void> {
        await this.link.listen(MOYU_MHC_SERVICE, CHRCT_UUID_READ, (value) => this.v1.onReadNotification(value));
        await this.link.listen(MOYU_MHC_SERVICE, CHRCT_UUID_TURN, (value) => this.parseTurn(value));
        // Without an answer, nobody knows the position, but the turns still count.
        await this.readState().catch(() => this.link.emit({ type: 'FACELETS', facelets: SOLVED_FACELET, mayOvertake: true }));
    }

    async send(command: SmartCubeCommand): Promise<boolean> {
        if (command === 'REQUEST_FACELETS') {
            await this.readState();
        } else if (command === 'REQUEST_BATTERY') {
            this.link.emit({ type: 'BATTERY', batteryLevel: await this.v1.getBattery() });
        } else {
            await this.v1.setSolved();
            this.faceStatus = [0, 0, 0, 0, 0, 0];
        }
        return true;
    }

    private async readState(): Promise<void> {
        for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
            const before = this.turnMessages;
            const { stickers, angles } = await this.v1.getCubeState();
            // With a turn in between, nobody knows whether the answer is from before or after it.
            if (this.turnMessages !== before) {
                await new Promise((resolve) => setTimeout(resolve, PAUSE));
                continue;
            }
            this.faceStatus = angles.map((angle) => angle % 9);
            this.link.emit({ type: 'FACELETS', facelets: moyuStickersToFaceletString(stickers), mayOvertake: true });
            return;
        }
    }

    private parseTurn(data: DataView): void {
        const timestamp = now();
        if (data.byteLength < 1) return;
        const nMoves = data.getUint8(0);
        if (data.byteLength < 1 + nMoves * 6) return;
        this.turnMessages++;

        for (let i = 0; i < nMoves; i++) {
            const offset = 1 + i * 6;
            const ts =
                ((data.getUint8(offset + 1) << 24) |
                    (data.getUint8(offset) << 16) |
                    (data.getUint8(offset + 3) << 8) |
                    data.getUint8(offset + 2)) >>>
                0;

            const face = data.getUint8(offset + 4);
            const axis = DEVICE_FACE_TO_AXIS[face];
            if (axis === undefined) continue;

            const dir = Math.round(data.getInt8(offset + 5) / 36);
            const prevRot = this.faceStatus[face];
            const curRot = prevRot + dir;
            this.faceStatus[face] = (curRot + 9) % 9;

            let direction: 0 | 1;
            if (prevRot >= 5 && curRot <= 4) {
                direction = 1;
            } else if (prevRot <= 4 && curRot >= 5) {
                direction = 0;
            } else {
                continue;
            }
            this.link.emit({
                type: 'MOVE',
                face: axis,
                direction,
                localTimestamp: timestamp,
                cubeTimestamp: Math.round((ts / 65536) * 1000),
            });
        }
    }
}
