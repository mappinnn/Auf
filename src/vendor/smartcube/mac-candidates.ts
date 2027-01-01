/**
 * Derive BLE address candidates from advertised device names (pattern-based only).
 * The last two bytes are in the name, and the others are the same for all cubes of a kind.
 */
const KNOWN: { name: RegExp; starts: string[] }[] = [
    { name: /^QY-QYSC-A-([0-9A-F]{2})([0-9A-F]{2})$/i, starts: ['CC:A2:00:00'] },
    { name: /^QY-QYSC-S-([0-9A-F]{2})([0-9A-F]{2})$/i, starts: ['CC:A3:00:00', 'CC:A3:00:01'] },
    { name: /^XMD-TornadoV4-i-([0-9A-F]{2})([0-9A-F]{2})$/i, starts: ['CC:A6:00:00'] },
    { name: /^WCU_MY32_([0-9A-F]{2})([0-9A-F]{2})$/i, starts: ['CF:30:16:00', 'CF:30:16:01', 'CF:30:16:02'] },
    { name: /^WCU_MY33_([0-9A-F]{2})([0-9A-F]{2})$/i, starts: ['CF:30:16:02', 'CF:30:16:01', 'CF:30:16:00'] },
];

export function buildMacCandidatesFromName(deviceName: string): string[] {
    for (const { name, starts } of KNOWN) {
        const match = name.exec(deviceName.trim());
        if (match) return starts.map((start) => `${start}:${match[1]}:${match[2]}`.toUpperCase());
    }
    return [];
}
