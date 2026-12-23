export interface Quaternion {
  x: number;
  y: number;
  z: number;
  w: number;
}

/** The sensor's axes point to red, blue and white. Here they point to red, white and green. */
export const fromSensor = ({ x, y, z, w }: Quaternion): Quaternion => ({ x, y: z, z: -y, w });

/** Whether so many degrees lie between two rotations. Every rotation can be written in two ways, with opposite signs. */
export const isApart = (a: Quaternion, b: Quaternion, degrees: number): boolean =>
  Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w) < Math.cos((degrees * Math.PI) / 360);
