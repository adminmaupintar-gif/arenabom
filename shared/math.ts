/**
 * Math helpers for 2D/3D physics, vector reflection, and collision detection
 */

export interface Vec2 {
  x: number;
  z: number;
}

/**
 * Reflects a 2D velocity vector against a surface normal vector (nx, nz).
 * Formula: v' = v - 2 * (v . n) * n
 * Assumes normal (nx, nz) is normalized.
 */
export function reflectVector2D(vx: number, vz: number, nx: number, nz: number): { vx: number; vz: number } {
  // Normalize normal just in case
  const len = Math.hypot(nx, nz);
  if (len < 0.00001) return { vx: -vx, vz: -vz };
  const nX = nx / len;
  const nZ = nz / len;

  const dot = vx * nX + vz * nZ;
  return {
    vx: vx - 2 * dot * nX,
    vz: vz - 2 * dot * nZ,
  };
}

export function distance2D(x1: number, z1: number, x2: number, z2: number): number {
  return Math.hypot(x2 - x1, z2 - z1);
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function angleBetweenPoints(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(toX - fromX, toZ - fromZ);
}

export function normalize2D(x: number, z: number): { x: number; z: number } {
  const d = Math.hypot(x, z);
  if (d < 0.00001) return { x: 0, z: 0 };
  return { x: x / d, z: z / d };
}
