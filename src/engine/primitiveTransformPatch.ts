import * as THREE from 'three';
import type { MarsPrimitive, PrimitiveTransform } from '../types/marsPolyV3';

export type GizmoMode = 'translate' | 'rotate' | 'scale';

export interface GizmoTransformDelta {
  mode: GizmoMode;
  /** Translation delta in author-space meters (already divided by voxelScale and un-rotated from bone pose) */
  deltaPos: [number, number, number];
  /** Rotation delta quaternion in author space (XYZW) */
  deltaQuat: [number, number, number, number];
  /** Scale multiplier along author X/Y/Z axes */
  deltaScale: [number, number, number];
}

function round3(v: number): number {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
}

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function parseScaleTuple(s: PrimitiveTransform['scale']): [number, number, number] {
  if (typeof s === 'number' && Number.isFinite(s)) return [s, s, s];
  if (Array.isArray(s) && s.length >= 3) {
    return [num(s[0], 1), num(s[1], 1), num(s[2], 1)];
  }
  return [1, 1, 1];
}

function composeEulerXYZ(
  cur: [number, number, number],
  deltaQuatTuple: [number, number, number, number],
): [number, number, number] {
  const qCur = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(cur[0], cur[1], cur[2], 'XYZ'),
  );
  const qDelta = new THREE.Quaternion(
    deltaQuatTuple[0],
    deltaQuatTuple[1],
    deltaQuatTuple[2],
    deltaQuatTuple[3],
  );
  const qNext = qDelta.multiply(qCur).normalize();
  const eNext = new THREE.Euler().setFromQuaternion(qNext, 'XYZ');
  return [round3(eNext.x), round3(eNext.y), round3(eNext.z)];
}

function hasAnyTransformPos(p: MarsPrimitive): boolean {
  return Boolean(p.transform?.pos && p.transform.pos.length === 3);
}

/**
 * Applies a 3D Gizmo drag delta (translate, rotate, or scale) directly to a MarsPolyV4 primitive,
 * mutating its natural JSON geometry fields (`cx/cy/cz`, `x0/y0/z0..x1/y1/z1`, `sx/sy/sz`,
 * `points`, `pathPoints`, `rotX/Y/Z`) whenever possible so the Blueprint JSON stays clean and readable.
 */
export function applyGizmoDeltaToPrimitive(
  prim: MarsPrimitive,
  delta: GizmoTransformDelta,
): MarsPrimitive {
  const [dx, dy, dz] = delta.deltaPos;
  const [dsx, dsy, dsz] = delta.deltaScale;
  const qDelta = new THREE.Quaternion(
    delta.deltaQuat[0],
    delta.deltaQuat[1],
    delta.deltaQuat[2],
    delta.deltaQuat[3],
  );

  // 1. TRANSLATE
  if (delta.mode === 'translate') {
    if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4 && Math.abs(dz) < 1e-4) return prim;

    if (prim.kind === 'tube' && Array.isArray(prim.points) && !hasAnyTransformPos(prim)) {
      return {
        ...prim,
        points: prim.points.map((pt) => ({
          ...pt,
          x: round3(num(pt.x, 0) + dx),
          y: round3(num(pt.y, 0) + dy),
          z: round3(num(pt.z, 0) + dz),
        })),
      };
    }

    if (
      prim.kind === 'svgSweep' &&
      Array.isArray(prim.pathPoints) &&
      prim.pathPoints.length >= 2 &&
      !hasAnyTransformPos(prim)
    ) {
      return {
        ...prim,
        pathPoints: prim.pathPoints.map((pt) => ({
          ...pt,
          x: round3(num(pt.x, 0) + dx),
          y: round3(num(pt.y, 0) + dy),
          z: round3(num(pt.z, 0) + dz),
        })),
      };
    }

    if (
      (prim.kind === 'cylinder' || prim.kind === 'cone') &&
      !hasAnyTransformPos(prim)
    ) {
      return {
        ...prim,
        x0: round3(num(prim.x0, 0) + dx),
        y0: round3(num(prim.y0, 0) + dy),
        z0: round3(num(prim.z0, 0) + dz),
        x1: round3(num(prim.x1, 0) + dx),
        y1: round3(num(prim.y1, 0) + dy),
        z1: round3(num(prim.z1, 0) + dz),
      };
    }

    if (prim.kind === 'taperedBox' && !hasAnyTransformPos(prim)) {
      return {
        ...prim,
        cx: round3(num(prim.cx, 0) + dx),
        y0: round3(num(prim.y0, 0) + dy),
        cz: round3(num(prim.cz, 0) + dz),
      };
    }

    if (prim.kind === 'lathe' && !hasAnyTransformPos(prim)) {
      return {
        ...prim,
        cx: round3(num(prim.cx, 0) + dx),
        cz: round3(num(prim.cz, 0) + dz),
        rings: prim.rings.map((r) => ({
          ...r,
          y: round3(num(r.y, 0) + dy),
        })),
      };
    }

    if (prim.kind === 'frond' && !hasAnyTransformPos(prim)) {
      return {
        ...prim,
        x0: round3(num(prim.x0, 0) + dx),
        y0: round3(num(prim.y0, 0) + dy),
        z0: round3(num(prim.z0, 0) + dz),
      };
    }

    if (
      (prim.kind === 'box' ||
        prim.kind === 'beveledBox' ||
        prim.kind === 'ellipsoid' ||
        prim.kind === 'extrude' ||
        prim.kind === 'svgExtrude' ||
        prim.kind === 'svgRevolve') &&
      !hasAnyTransformPos(prim)
    ) {
      return {
        ...prim,
        cx: round3(num(prim.cx, 0) + dx),
        cy: round3(num(prim.cy, 0) + dy),
        cz: round3(num(prim.cz, 0) + dz),
      };
    }

    // Modifiers (copy/mirror/array), svgSweep with pathSketchId, or primitives already using transform.pos
    const curPos = prim.transform?.pos ?? [0, 0, 0];
    return {
      ...prim,
      transform: {
        ...prim.transform,
        pos: [
          round3(num(curPos[0], 0) + dx),
          round3(num(curPos[1], 0) + dy),
          round3(num(curPos[2], 0) + dz),
        ],
      },
    };
  }

  // 2. ROTATE
  if (delta.mode === 'rotate') {
    const angle = 2 * Math.acos(Math.min(1, Math.abs(qDelta.w)));
    if (angle < 1e-4) return prim;

    // For tube: rotate control points directly around their centroid
    if (prim.kind === 'tube' && Array.isArray(prim.points) && prim.points.length >= 2) {
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (const pt of prim.points) {
        cx += num(pt.x, 0);
        cy += num(pt.y, 0);
        cz += num(pt.z, 0);
      }
      cx /= prim.points.length;
      cy /= prim.points.length;
      cz /= prim.points.length;
      const v = new THREE.Vector3();
      return {
        ...prim,
        points: prim.points.map((pt) => {
          v.set(num(pt.x, 0) - cx, num(pt.y, 0) - cy, num(pt.z, 0) - cz).applyQuaternion(qDelta);
          return {
            ...pt,
            x: round3(v.x + cx),
            y: round3(v.y + cy),
            z: round3(v.z + cz),
          };
        }),
      };
    }

    // For cylinder / cone: rotate endpoints directly around midpoint
    if (prim.kind === 'cylinder' || prim.kind === 'cone') {
      const mx = (num(prim.x0, 0) + num(prim.x1, 0)) * 0.5;
      const my = (num(prim.y0, 0) + num(prim.y1, 0)) * 0.5;
      const mz = (num(prim.z0, 0) + num(prim.z1, 0)) * 0.5;
      const p0 = new THREE.Vector3(num(prim.x0, 0) - mx, num(prim.y0, 0) - my, num(prim.z0, 0) - mz)
        .applyQuaternion(qDelta);
      const p1 = new THREE.Vector3(num(prim.x1, 0) - mx, num(prim.y1, 0) - my, num(prim.z1, 0) - mz)
        .applyQuaternion(qDelta);
      return {
        ...prim,
        x0: round3(p0.x + mx),
        y0: round3(p0.y + my),
        z0: round3(p0.z + mz),
        x1: round3(p1.x + mx),
        y1: round3(p1.y + my),
        z1: round3(p1.z + mz),
      };
    }

    // If primitive already uses transform.rot or is a modifier, update transform.rot
    if (
      prim.transform?.rot ||
      prim.kind === 'copy' ||
      prim.kind === 'mirror' ||
      prim.kind === 'array'
    ) {
      const curRot: [number, number, number] = prim.transform?.rot
        ? [num(prim.transform.rot[0], 0), num(prim.transform.rot[1], 0), num(prim.transform.rot[2], 0)]
        : [num(prim.rotX, 0), num(prim.rotY, 0), num(prim.rotZ, 0)];
      const nextRot = composeEulerXYZ(curRot, delta.deltaQuat);
      return {
        ...prim,
        transform: {
          ...prim.transform,
          rot: nextRot,
        },
      };
    }

    // Standard primitives + svgExtrude + svgSweep + svgRevolve support rotX/rotY/rotZ cleanly
    const nextRot = composeEulerXYZ(
      [num(prim.rotX, 0), num(prim.rotY, 0), num(prim.rotZ, 0)],
      delta.deltaQuat,
    );
    return {
      ...prim,
      rotX: nextRot[0],
      rotY: nextRot[1],
      rotZ: nextRot[2],
    };
  }

  // 3. SCALE
  const safeSx = Math.max(0.05, Math.min(8, dsx));
  const safeSy = Math.max(0.05, Math.min(8, dsy));
  const safeSz = Math.max(0.05, Math.min(8, dsz));
  if (
    Math.abs(safeSx - 1) < 1e-4 &&
    Math.abs(safeSy - 1) < 1e-4 &&
    Math.abs(safeSz - 1) < 1e-4
  ) {
    return prim;
  }

  if (prim.kind === 'box' || prim.kind === 'beveledBox') {
    return {
      ...prim,
      sx: round3(Math.max(0.008, num(prim.sx, 0.1) * safeSx)),
      sy: round3(Math.max(0.008, num(prim.sy, 0.1) * safeSy)),
      sz: round3(Math.max(0.008, num(prim.sz, 0.1) * safeSz)),
    };
  }

  if (prim.kind === 'taperedBox') {
    const oldH = Math.max(0.01, num(prim.h, 0.2));
    const nextH = round3(Math.max(0.01, oldH * safeSy));
    return {
      ...prim,
      y0: round3(num(prim.y0, 0) + (oldH - nextH) * 0.5),
      wBot: round3(Math.max(0.008, num(prim.wBot, 0.1) * safeSx)),
      wTop: round3(Math.max(0.008, num(prim.wTop, 0.1) * safeSx)),
      dBot: round3(Math.max(0.008, num(prim.dBot, 0.1) * safeSz)),
      dTop: round3(Math.max(0.008, num(prim.dTop, 0.1) * safeSz)),
      h: nextH,
    };
  }

  if (prim.kind === 'ellipsoid') {
    return {
      ...prim,
      rx: round3(Math.max(0.008, num(prim.rx, 0.1) * safeSx)),
      ry: round3(Math.max(0.008, num(prim.ry, 0.1) * safeSy)),
      rz: round3(Math.max(0.008, num(prim.rz, 0.1) * safeSz)),
    };
  }

  if (prim.kind === 'cylinder') {
    const mx = (num(prim.x0, 0) + num(prim.x1, 0)) * 0.5;
    const my = (num(prim.y0, 0) + num(prim.y1, 0)) * 0.5;
    const mz = (num(prim.z0, 0) + num(prim.z1, 0)) * 0.5;
    const radialScale = Math.sqrt(safeSx * safeSz);
    return {
      ...prim,
      x0: round3(mx + (num(prim.x0, 0) - mx) * safeSx),
      y0: round3(my + (num(prim.y0, 0) - my) * safeSy),
      z0: round3(mz + (num(prim.z0, 0) - mz) * safeSz),
      x1: round3(mx + (num(prim.x1, 0) - mx) * safeSx),
      y1: round3(my + (num(prim.y1, 0) - my) * safeSy),
      z1: round3(mz + (num(prim.z1, 0) - mz) * safeSz),
      rTop: round3(Math.max(0.004, num(prim.rTop, 0.06) * radialScale)),
      rBot: round3(Math.max(0.004, num(prim.rBot, 0.06) * radialScale)),
    };
  }

  if (prim.kind === 'cone') {
    const mx = (num(prim.x0, 0) + num(prim.x1, 0)) * 0.5;
    const my = (num(prim.y0, 0) + num(prim.y1, 0)) * 0.5;
    const mz = (num(prim.z0, 0) + num(prim.z1, 0)) * 0.5;
    const radialScale = Math.sqrt(safeSx * safeSz);
    return {
      ...prim,
      x0: round3(mx + (num(prim.x0, 0) - mx) * safeSx),
      y0: round3(my + (num(prim.y0, 0) - my) * safeSy),
      z0: round3(mz + (num(prim.z0, 0) - mz) * safeSz),
      x1: round3(mx + (num(prim.x1, 0) - mx) * safeSx),
      y1: round3(my + (num(prim.y1, 0) - my) * safeSy),
      z1: round3(mz + (num(prim.z1, 0) - mz) * safeSz),
      r: round3(Math.max(0.005, num(prim.r, 0.08) * radialScale)),
    };
  }

  if (prim.kind === 'tube' && Array.isArray(prim.points) && prim.points.length >= 2) {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const pt of prim.points) {
      cx += num(pt.x, 0);
      cy += num(pt.y, 0);
      cz += num(pt.z, 0);
    }
    cx /= prim.points.length;
    cy /= prim.points.length;
    cz /= prim.points.length;
    const avgR = Math.cbrt(safeSx * safeSy * safeSz);
    return {
      ...prim,
      points: prim.points.map((pt) => ({
        ...pt,
        x: round3(cx + (num(pt.x, 0) - cx) * safeSx),
        y: round3(cy + (num(pt.y, 0) - cy) * safeSy),
        z: round3(cz + (num(pt.z, 0) - cz) * safeSz),
        ...(pt.r !== undefined ? { r: round3(Math.max(0.004, pt.r * avgR)) } : {}),
        ...(pt.rx !== undefined ? { rx: round3(Math.max(0.004, pt.rx * safeSx)) } : {}),
        ...(pt.rz !== undefined ? { rz: round3(Math.max(0.004, pt.rz * safeSz)) } : {}),
      })),
    };
  }

  if (prim.kind === 'svgSweep' && Array.isArray(prim.pathPoints) && prim.pathPoints.length >= 2) {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const pt of prim.pathPoints) {
      cx += num(pt.x, 0);
      cy += num(pt.y, 0);
      cz += num(pt.z, 0);
    }
    cx /= prim.pathPoints.length;
    cy /= prim.pathPoints.length;
    cz /= prim.pathPoints.length;
    const avgR = Math.cbrt(safeSx * safeSy * safeSz);
    return {
      ...prim,
      pathPoints: prim.pathPoints.map((pt) => ({
        ...pt,
        x: round3(cx + (num(pt.x, 0) - cx) * safeSx),
        y: round3(cy + (num(pt.y, 0) - cy) * safeSy),
        z: round3(cz + (num(pt.z, 0) - cz) * safeSz),
        ...(pt.scale !== undefined
          ? { scale: round3(Math.max(0.02, pt.scale * avgR)) }
          : pt.sx !== undefined || pt.sy !== undefined
            ? {
                sx: round3(Math.max(0.02, num(pt.sx, 1) * avgR)),
                sy: round3(Math.max(0.02, num(pt.sy, 1) * avgR)),
              }
            : { scale: round3(avgR) }),
      })),
    };
  }

  // Generic transform.scale for svgExtrude, svgRevolve, extrude, lathe, frond, copy, mirror, array
  const [csx, csy, csz] = parseScaleTuple(prim.transform?.scale);
  return {
    ...prim,
    transform: {
      ...prim.transform,
      scale: [
        round3(Math.max(0.05, csx * safeSx)),
        round3(Math.max(0.05, csy * safeSy)),
        round3(Math.max(0.05, csz * safeSz)),
      ],
    },
  };
}
