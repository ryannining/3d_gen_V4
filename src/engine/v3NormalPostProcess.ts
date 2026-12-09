import * as THREE from 'three';

export interface V3NormalMeshEntry {
  geometry: THREE.BufferGeometry;
  boneName: string;
  baseColor: THREE.Color;
  isEmissive?: boolean;
  /** Flat-shaded surfaces keep 100% crisp faceted face normals and are never smoothed */
  isFlat?: boolean;
  /** Keep sharp 90° edges on box-like hard-surface accessories */
  preserveHardEdges?: boolean;
}

export interface V3NormalPostProcessOptions {
  /** Stage 1 (Always-on Joint Blend): proximity radius for connected parent <-> child joints (default 0.048m) */
  jointRadius?: number;
  /** Stage 2 (Generic Blend Slider): proximity radius for general nearby-vertex normal smoothing (0 = off, 0.01..0.09m) */
  genericRadius?: number;
  /** Minimum dot(nA, nB) required to blend two normals (default 0.32 ≈ 71°, protects 90° box corners & flat caps) */
  minNormalDot?: number;
  /** Normal blend strength multiplier (default 1.7) */
  strength?: number;
  /** Tight RGB distance threshold for matching-material joint continuity (default 0.17) */
  jointColorMatchThreshold?: number;
  /** Map of boneName -> parentBoneName so Stage 1 targets connected joints & Stage 2 avoids non-adjacent limbs */
  boneParentMap?: Map<string, string | null>;
}

interface VertexRecord {
  meshIdx: number;
  vertIdx: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  r: number;
  g: number;
  b: number;
}

function cellKey(cx: number, cy: number, cz: number): string {
  return `${cx},${cy},${cz}`;
}

/**
 * Mars Poly V4 Two-Stage O(N) Spatial-Hash Post-Processing:
 *
 * 1. **Joint Blend (Fixed / Always Active)**:
 *    Targets strictly connected parent <-> child joints (e.g., upperArm <-> forearm, spine <-> torso,
 *    thigh <-> shin, tail1 <-> tail2). Smoothly welds vertex normals across the joint AND gently equalizes
 *    local Gouraud top/bot gradient jumps ONLY when both joint segments share the same material color
 *    (`colorDist <= 0.17`), eliminating dark/bright elbow/knee bands while keeping belts, cuffs, and armor sharp.
 *
 * 2. **Generic Normal Blend (Live Slider: `genericRadius`)**:
 *    Blends ONLY vertex normals (never alters colors!) across any nearby touching primitives within
 *    `genericRadius`, guarded by angle threshold (`minNormalDot`), flat-cap protection, and hard-edge box checks.
 */
export function applyV3NormalPostProcess(
  entries: V3NormalMeshEntry[],
  options: V3NormalPostProcessOptions,
): void {
  const jointRadius = Math.max(0, options.jointRadius ?? 0.048);
  const genericRadius = Math.max(0, options.genericRadius ?? 0);
  const maxRadius = Math.max(jointRadius, genericRadius);
  if (maxRadius <= 0.001 || entries.length < 2) return;

  const minDot = options.minNormalDot ?? 0.32;
  const strength = options.strength ?? 1.7;
  const jointColorMatch = options.jointColorMatchThreshold ?? 0.17;
  const parentMap = options.boneParentMap;

  const jointRadiusSq = jointRadius * jointRadius;
  const genericRadiusSq = genericRadius * genericRadius;
  const invCell = 1 / maxRadius;

  const isParentChild = (boneA: string, boneB: string): boolean => {
    if (!parentMap || boneA === boneB) return false;
    return parentMap.get(boneA) === boneB || parentMap.get(boneB) === boneA;
  };

  // 1. Snapshot world-space vertices into a single Spatial Hash Grid
  const grid = new Map<string, VertexRecord[]>();
  const recordsPerMesh: VertexRecord[][] = entries.map(() => []);

  for (let mi = 0; mi < entries.length; mi++) {
    const entry = entries[mi];
    if (entry.isEmissive || entry.isFlat) continue;
    const pos = entry.geometry.attributes.position;
    const norm = entry.geometry.attributes.normal;
    const col = entry.geometry.attributes.color;
    if (!pos || !norm) continue;

    const list = recordsPerMesh[mi];
    for (let vi = 0; vi < pos.count; vi++) {
      const x = pos.getX(vi);
      const y = pos.getY(vi);
      const z = pos.getZ(vi);
      const nx = norm.getX(vi);
      const ny = norm.getY(vi);
      const nz = norm.getZ(vi);
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(z) ||
        !Number.isFinite(nx) ||
        !Number.isFinite(ny) ||
        !Number.isFinite(nz)
      ) {
        continue;
      }
      const rec: VertexRecord = {
        meshIdx: mi,
        vertIdx: vi,
        x,
        y,
        z,
        nx,
        ny,
        nz,
        r: col && Number.isFinite(col.getX(vi)) ? col.getX(vi) : entry.baseColor.r,
        g: col && Number.isFinite(col.getY(vi)) ? col.getY(vi) : entry.baseColor.g,
        b: col && Number.isFinite(col.getZ(vi)) ? col.getZ(vi) : entry.baseColor.b,
      };
      list.push(rec);

      const key = cellKey(Math.floor(x * invCell), Math.floor(y * invCell), Math.floor(z * invCell));
      const bucket = grid.get(key);
      if (bucket) bucket.push(rec);
      else grid.set(key, [rec]);
    }
  }

  // 2. Query 27 neighboring cells per vertex: Stage 1 (Connected Joint) + Stage 2 (Generic Normal-Only)
  for (let mi = 0; mi < entries.length; mi++) {
    const entryA = entries[mi];
    if (entryA.isEmissive || entryA.isFlat) continue;
    const list = recordsPerMesh[mi];
    if (list.length === 0) continue;

    const normAttr = entryA.geometry.attributes.normal;
    const colAttr = entryA.geometry.attributes.color;
    let modifiedNorm = false;
    let modifiedCol = false;

    for (let k = 0; k < list.length; k++) {
      const a = list[k];
      const cx0 = Math.floor(a.x * invCell);
      const cy0 = Math.floor(a.y * invCell);
      const cz0 = Math.floor(a.z * invCell);

      let sumNx = a.nx;
      let sumNy = a.ny;
      let sumNz = a.nz;
      let normW = 1.0;

      let sumR = a.r;
      let sumG = a.g;
      let sumB = a.b;
      let colW = 1.0;

      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const bucket = grid.get(cellKey(cx0 + dx, cy0 + dy, cz0 + dz));
            if (!bucket) continue;

            for (let bi = 0; bi < bucket.length; bi++) {
              const b = bucket[bi];
              if (b.meshIdx === a.meshIdx) continue;

              const entryB = entries[b.meshIdx];
              const sameBone = entryA.boneName === entryB.boneName;
              const connectedJoint = isParentChild(entryA.boneName, entryB.boneName);
              if (!sameBone && !connectedJoint) continue;

              const ddx = a.x - b.x;
              const ddy = a.y - b.y;
              const ddz = a.z - b.z;
              const dSq = ddx * ddx + ddy * ddy + ddz * ddz;

              const inJointRange = connectedJoint && jointRadius > 0.001 && dSq <= jointRadiusSq;
              const inGenericRange = genericRadius > 0.001 && dSq <= genericRadiusSq;
              if (!inJointRange && !inGenericRange) continue;

              // Protect 90° creases & flat horizontal end-caps from corrupting side walls
              const dot = a.nx * b.nx + a.ny * b.ny + a.nz * b.nz;
              if (dot < minDot) continue;
              if (Math.abs(b.ny) > 0.92 && Math.abs(a.ny) < 0.72) continue;

              const colorDist = Math.hypot(
                entryA.baseColor.r - entryB.baseColor.r,
                entryA.baseColor.g - entryB.baseColor.g,
                entryA.baseColor.b - entryB.baseColor.b,
              );
              const sameMaterial = colorDist <= jointColorMatch;

              // Hard-edge boxes (chest radio, buckle, knee pads, boots) never blend against different materials
              if ((entryA.preserveHardEdges || entryB.preserveHardEdges) && !sameMaterial) continue;

              const dist = Math.sqrt(dSq);

              // Stage 1: Fixed Joint Normal + Tight Matching-Material Crease Continuity
              if (inJointRange) {
                const f = 1 - dist / jointRadius;
                const w = f * f * strength * (sameMaterial ? 1.2 : 0.55);
                sumNx += b.nx * w;
                sumNy += b.ny * w;
                sumNz += b.nz * w;
                normW += w;

                // Only equalize Gouraud top/bot gradient step on matching-material connected joints (e.g. upperArm <-> forearm)
                if (colAttr && sameMaterial && !entryA.preserveHardEdges && !entryB.preserveHardEdges) {
                  const cw = f * f * 1.1;
                  sumR += b.r * cw;
                  sumG += b.g * cw;
                  sumB += b.b * cw;
                  colW += cw;
                }
              }

              // Stage 2: Generic Proximity Normal-Only Blend (Slider-controlled, NEVER touches vertex colors!)
              if (inGenericRange) {
                const f = 1 - dist / genericRadius;
                const w = f * f * (strength * 0.85) * (sameMaterial ? 1.0 : 0.45);
                sumNx += b.nx * w;
                sumNy += b.ny * w;
                sumNz += b.nz * w;
                normW += w;
              }
            }
          }
        }
      }

      if (normW > 1.001) {
        const len = Math.hypot(sumNx, sumNy, sumNz) || 1;
        normAttr.setXYZ(a.vertIdx, sumNx / len, sumNy / len, sumNz / len);
        modifiedNorm = true;
      }
      if (colW > 1.001 && colAttr) {
        colAttr.setXYZ(a.vertIdx, sumR / colW, sumG / colW, sumB / colW);
        modifiedCol = true;
      }
    }

    if (modifiedNorm) normAttr.needsUpdate = true;
    if (modifiedCol && colAttr) colAttr.needsUpdate = true;
  }
}
