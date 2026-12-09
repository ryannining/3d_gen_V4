import * as THREE from 'three';
import type {
  ArrayPrimitive,
  CopyPrimitive,
  MarsPrimitive,
  MirrorPrimitive,
  PrimitiveTransform,
  SvgExtrudePrimitive,
  SvgRevolvePrimitive,
  SvgSketchDef,
  SvgSweepPoint,
  SvgSweepPrimitive,
  SvgSweepStop,
} from '../types/marsPolyV3';
import {
  ensureCCW,
  ensureCW,
  parseSvgSketch,
  sampleCircleProfile,
  signedArea2D,
  type ParsedSvgSketch,
  type Vec2Tuple,
} from './svgPathParser';

function num(val: unknown, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const p = Number(val);
    if (Number.isFinite(p)) return p;
  }
  return fallback;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function parseScaleTuple(s: number | [number, number, number] | undefined): [number, number, number] {
  if (typeof s === 'number' && Number.isFinite(s)) return [s, s, s];
  if (Array.isArray(s) && s.length >= 3) {
    return [num(s[0], 1), num(s[1], 1), num(s[2], 1)];
  }
  return [1, 1, 1];
}

function parseVec3(v: [number, number, number] | undefined, fallback: [number, number, number] = [0, 0, 0]): [number, number, number] {
  if (Array.isArray(v) && v.length >= 3) {
    return [num(v[0], fallback[0]), num(v[1], fallback[1]), num(v[2], fallback[2])];
  }
  return fallback;
}

/**
 * Flips triangle winding order (i1 <-> i2) on both indexed and non-indexed geometries.
 * Essential after negative-scale mirror reflection so outward normals stay outward!
 */
export function flipTriangleWinding(geo: THREE.BufferGeometry): void {
  if (geo.index) {
    const arr = geo.index.array as Uint16Array | Uint32Array;
    for (let i = 0; i + 2 < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    geo.index.needsUpdate = true;
    return;
  }

  const pos = geo.getAttribute('position');
  if (!pos) return;
  const attrs = Object.values(geo.attributes);
  const count = pos.count;
  for (let i = 0; i + 2 < count; i += 3) {
    for (const attr of attrs) {
      if (!(attr instanceof THREE.BufferAttribute)) continue;
      const itemSize = attr.itemSize;
      for (let k = 0; k < itemSize; k++) {
        const idx1 = (i + 1) * itemSize + k;
        const idx2 = (i + 2) * itemSize + k;
        const tmp = attr.array[idx1];
        (attr.array as Float32Array)[idx1] = attr.array[idx2];
        (attr.array as Float32Array)[idx2] = tmp;
      }
    }
  }
  for (const attr of attrs) {
    if (attr instanceof THREE.BufferAttribute) attr.needsUpdate = true;
  }
}

/**
 * Applies a parametric PrimitiveTransform (Scale -> Euler XYZ Rotate -> Translate).
 * Automatically flips triangle winding if scale has an odd number of negative axes.
 */
export function applyTransformToGeometry(
  geo: THREE.BufferGeometry,
  transform?: PrimitiveTransform,
  rotX?: number,
  rotY?: number,
  rotZ?: number,
  pivot?: [number, number, number],
): void {
  const [sx, sy, sz] = parseScaleTuple(transform?.scale);
  const [rx, ry, rz] = transform?.rot
    ? parseVec3(transform.rot, [0, 0, 0])
    : [num(rotX, 0), num(rotY, 0), num(rotZ, 0)];
  const [tx, ty, tz] = parseVec3(transform?.pos, [0, 0, 0]);

  const hasScale = Math.abs(sx - 1) > 1e-5 || Math.abs(sy - 1) > 1e-5 || Math.abs(sz - 1) > 1e-5;
  const hasRot = Math.abs(rx) > 1e-5 || Math.abs(ry) > 1e-5 || Math.abs(rz) > 1e-5;
  const hasPos = Math.abs(tx) > 1e-5 || Math.abs(ty) > 1e-5 || Math.abs(tz) > 1e-5;
  if (!hasScale && !hasRot && !hasPos) return;

  const px = pivot ? pivot[0] : 0;
  const py = pivot ? pivot[1] : 0;
  const pz = pivot ? pivot[2] : 0;

  if (pivot && (px !== 0 || py !== 0 || pz !== 0)) {
    geo.translate(-px, -py, -pz);
  }
  if (hasScale) {
    const safeSx = Math.abs(sx) < 1e-4 ? 1e-4 : sx;
    const safeSy = Math.abs(sy) < 1e-4 ? 1e-4 : sy;
    const safeSz = Math.abs(sz) < 1e-4 ? 1e-4 : sz;
    geo.scale(safeSx, safeSy, safeSz);
    if (safeSx * safeSy * safeSz < 0) {
      flipTriangleWinding(geo);
    }
  }
  if (hasRot) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
    geo.applyMatrix4(m);
  }
  if (pivot && (px !== 0 || py !== 0 || pz !== 0)) {
    geo.translate(px, py, pz);
  }
  if (hasPos) {
    geo.translate(tx, ty, tz);
  }
}

/**
 * Automatically flips left/right canonical bone part names when mirroring across X.
 */
export function flipBonePartSide(partName: string): string {
  if (!partName) return partName;
  if (partName.startsWith('left')) return `right${partName.slice(4)}`;
  if (partName.startsWith('right')) return `left${partName.slice(5)}`;
  if (partName.startsWith('frontLeft')) return `frontRight${partName.slice(9)}`;
  if (partName.startsWith('frontRight')) return `frontLeft${partName.slice(10)}`;
  if (partName.startsWith('midLeft')) return `midRight${partName.slice(7)}`;
  if (partName.startsWith('midRight')) return `midLeft${partName.slice(8)}`;
  if (partName.startsWith('backLeft')) return `backRight${partName.slice(8)}`;
  if (partName.startsWith('backRight')) return `backLeft${partName.slice(9)}`;
  if (partName.endsWith('_L')) return `${partName.slice(0, -2)}_R`;
  if (partName.endsWith('_R')) return `${partName.slice(0, -2)}_L`;
  return partName;
}

export function buildSketchMap(
  sketches: SvgSketchDef[] | undefined,
  polyScale = 1.0,
): Map<string, ParsedSvgSketch> {
  const map = new Map<string, ParsedSvgSketch>();
  if (!Array.isArray(sketches)) return map;
  for (const sk of sketches) {
    if (!sk || typeof sk.id !== 'string' || !sk.id.trim()) continue;
    map.set(sk.id.trim(), parseSvgSketch(sk, polyScale));
  }
  return map;
}

/**
 * 1. SVG EXTRUDE: Extrudes a 2D SVG closed sketch (with optional cutout holes, bevel, and taper).
 */
export function buildSvgExtrudeGeometry(
  p: SvgExtrudePrimitive,
  sketchMap: Map<string, ParsedSvgSketch>,
): THREE.BufferGeometry {
  const sketch = sketchMap.get(p.sketchId);
  const contour: Vec2Tuple[] =
    sketch && sketch.subpaths[0] && sketch.subpaths[0].points.length >= 3
      ? ensureCCW(sketch.subpaths[0].points)
      : [
          [-0.08, -0.08],
          [0.08, -0.08],
          [0.08, 0.08],
          [-0.08, 0.08],
        ];

  const shape = new THREE.Shape();
  shape.moveTo(contour[0][0], contour[0][1]);
  for (let i = 1; i < contour.length; i++) {
    shape.lineTo(contour[i][0], contour[i][1]);
  }
  shape.closePath();

  if (sketch && sketch.holes.length > 0) {
    for (const hPts of sketch.holes) {
      if (hPts.length < 3) continue;
      const cw = ensureCW(hPts);
      const hole = new THREE.Path();
      hole.moveTo(cw[0][0], cw[0][1]);
      for (let i = 1; i < cw.length; i++) hole.lineTo(cw[i][0], cw[i][1]);
      hole.closePath();
      shape.holes.push(hole);
    }
  }

  const depth = Math.max(0.004, Math.abs(num(p.depth, 0.04)));
  const bevel = clamp(num(p.bevel, 0), 0, depth * 0.45);
  const taper = clamp(num(p.taper, 1.0), 0.05, 3.0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0.0005,
    bevelSegments: 2,
    steps: Math.abs(taper - 1) > 0.01 ? 2 : 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  });

  // Center extrusion thickness along Z
  geo.translate(0, 0, -depth * 0.5);

  // Optional taper along extrusion thickness (front face scales toward `taper`)
  if (Math.abs(taper - 1) > 0.01) {
    const pos = geo.getAttribute('position');
    const bCx = sketch ? sketch.bounds.cx : 0;
    const bCy = sketch ? sketch.bounds.cy : 0;
    const halfD = Math.max(1e-4, depth * 0.5 + bevel);
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      const t = clamp((z + halfD) / (2 * halfD), 0, 1);
      const sc = 1 + (taper - 1) * t;
      pos.setXY(i, bCx + (pos.getX(i) - bCx) * sc, bCy + (pos.getY(i) - bCy) * sc);
    }
    pos.needsUpdate = true;
  }

  const axis = p.axis ?? 'z';
  if (axis === 'x') {
    geo.rotateY(Math.PI / 2);
  } else if (axis === 'y') {
    geo.rotateX(-Math.PI / 2);
  }

  // Apply local scale & rotation around local origin, then place at (cx,cy,cz) + transform.pos
  applyTransformToGeometry(geo, {
    scale: p.transform?.scale,
    rot: p.transform?.rot,
  }, p.rotX, p.rotY, p.rotZ);

  const tx = num(p.cx, 0) + (p.transform?.pos ? num(p.transform.pos[0], 0) : 0);
  const ty = num(p.cy, 0) + (p.transform?.pos ? num(p.transform.pos[1], 0) : 0);
  const tz = num(p.cz, 0) + (p.transform?.pos ? num(p.transform.pos[2], 0) : 0);
  if (tx !== 0 || ty !== 0 || tz !== 0) {
    geo.translate(tx, ty, tz);
  }

  return geo;
}

function evalSweepStops(
  stops: SvgSweepStop[] | undefined,
  t: number,
): { sx: number; sy: number; twist: number } {
  if (!stops || stops.length === 0) return { sx: 1, sy: 1, twist: 0 };
  const sorted = [...stops].sort((a, b) => num(a.t, 0) - num(b.t, 0));
  if (t <= num(sorted[0].t, 0)) {
    const s = num(sorted[0].scale, 1);
    return {
      sx: num(sorted[0].sx, s),
      sy: num(sorted[0].sy, s),
      twist: num(sorted[0].twist, 0),
    };
  }
  const last = sorted[sorted.length - 1];
  if (t >= num(last.t, 1)) {
    const s = num(last.scale, 1);
    return {
      sx: num(last.sx, s),
      sy: num(last.sy, s),
      twist: num(last.twist, 0),
    };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    const ta = num(a.t, 0);
    const tb = num(b.t, 1);
    if (t >= ta && t <= tb) {
      const f = tb - ta > 1e-5 ? (t - ta) / (tb - ta) : 0;
      const sa = num(a.scale, 1);
      const sb = num(b.scale, 1);
      return {
        sx: THREE.MathUtils.lerp(num(a.sx, sa), num(b.sx, sb), f),
        sy: THREE.MathUtils.lerp(num(a.sy, sa), num(b.sy, sb), f),
        twist: THREE.MathUtils.lerp(num(a.twist, 0), num(b.twist, 0), f),
      };
    }
  }
  return { sx: 1, sy: 1, twist: 0 };
}

/**
 * 2. SVG SWEEP: Sweeps a 2D SVG cross-section profile along a 3D spline/polyline (or 2D SVG path)
 * with per-point `scale` / `(sx, sy)` and `twist` using Rotation-Minimizing Parallel Transport frames.
 */
export function buildSvgSweepGeometry(
  p: SvgSweepPrimitive,
  sketchMap: Map<string, ParsedSvgSketch>,
  polyScale = 1.0,
): THREE.BufferGeometry {
  const s = clamp(num(polyScale, 1.0), 0.5, 1.6);

  // 1. Cross-section profile (CCW around local origin)
  const profileSketch = p.profileId ? sketchMap.get(p.profileId) : undefined;
  const rawProfile: Vec2Tuple[] =
    profileSketch && profileSketch.subpaths[0] && profileSketch.subpaths[0].points.length >= 3
      ? ensureCCW(profileSketch.subpaths[0].points)
      : sampleCircleProfile(clamp(Math.round(8 * s), 5, 18), 0.045, 0.045);

  const profScale = Math.max(0.005, num(p.profileScale, 1.0));
  const profile: Vec2Tuple[] = rawProfile.map(([u, v]) => [u * profScale, v * profScale]);

  // 2. Build raw control path points with per-point sx, sy, twist
  interface CtrlPt {
    pos: THREE.Vector3;
    sx: number;
    sy: number;
    twist: number;
  }

  let ctrlPts: CtrlPt[] = [];

  if (Array.isArray(p.pathPoints) && p.pathPoints.length >= 2) {
    ctrlPts = p.pathPoints.map((pt: SvgSweepPoint) => {
      const baseScale = num(pt.scale, 1.0);
      return {
        pos: new THREE.Vector3(num(pt.x, 0), num(pt.y, 0), num(pt.z, 0)),
        sx: Math.max(0.001, num(pt.sx, baseScale)),
        sy: Math.max(0.001, num(pt.sy, baseScale)),
        twist: num(pt.twist, 0),
      };
    });
  } else if (p.pathSketchId && sketchMap.has(p.pathSketchId)) {
    const pathSketch = sketchMap.get(p.pathSketchId)!;
    const pts2d = pathSketch.subpaths[0]?.points ?? [];
    const plane = p.pathPlane ?? 'xy';
    ctrlPts = pts2d.map(([u, v], idx) => {
      const t = pts2d.length > 1 ? idx / (pts2d.length - 1) : 0;
      const stop = evalSweepStops(p.scaleStops, t);
      const pos =
        plane === 'yz'
          ? new THREE.Vector3(0, v, u)
          : plane === 'xz'
            ? new THREE.Vector3(u, 0, v)
            : new THREE.Vector3(u, v, 0);
      return {
        pos,
        sx: Math.max(0.001, stop.sx),
        sy: Math.max(0.001, stop.sy),
        twist: stop.twist,
      };
    });
  }

  // Dedupe consecutive identical points
  const cleanCtrl: CtrlPt[] = [];
  for (const cp of ctrlPts) {
    if (cleanCtrl.length === 0 || cp.pos.distanceTo(cleanCtrl[cleanCtrl.length - 1].pos) > 1e-4) {
      cleanCtrl.push(cp);
    }
  }
  if (cleanCtrl.length < 2) {
    cleanCtrl.length = 0;
    cleanCtrl.push(
      { pos: new THREE.Vector3(0, 0, 0), sx: 1, sy: 1, twist: 0 },
      { pos: new THREE.Vector3(0, 0.25, 0.05), sx: 0.2, sy: 0.2, twist: 0 },
    );
  }

  // 3. Resample spline smoothly
  const useSmooth = p.smooth !== false && cleanCtrl.length >= 3;
  const targetSamples = clamp(
    Math.round(num(p.subdivisions, Math.max(cleanCtrl.length * 2, 10)) * s),
    Math.max(3, cleanCtrl.length),
    48,
  );

  const centers: THREE.Vector3[] = [];
  const sampleSx: number[] = [];
  const sampleSy: number[] = [];
  const sampleTwist: number[] = [];

  if (useSmooth) {
    const curve = new THREE.CatmullRomCurve3(
      cleanCtrl.map((c) => c.pos),
      false,
      'centripetal',
    );
    const n = targetSamples;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      centers.push(curve.getPoint(t));
      const fIdx = t * (cleanCtrl.length - 1);
      const i0 = Math.floor(fIdx);
      const i1 = Math.min(cleanCtrl.length - 1, i0 + 1);
      const frac = fIdx - i0;
      let sx = THREE.MathUtils.lerp(cleanCtrl[i0].sx, cleanCtrl[i1].sx, frac);
      let sy = THREE.MathUtils.lerp(cleanCtrl[i0].sy, cleanCtrl[i1].sy, frac);
      let tw = THREE.MathUtils.lerp(cleanCtrl[i0].twist, cleanCtrl[i1].twist, frac);
      if (p.scaleStops && p.scaleStops.length > 0 && Array.isArray(p.pathPoints)) {
        const st = evalSweepStops(p.scaleStops, t);
        sx *= st.sx;
        sy *= st.sy;
        tw += st.twist;
      }
      sampleSx.push(Math.max(0.001, sx));
      sampleSy.push(Math.max(0.001, sy));
      sampleTwist.push(tw);
    }
  } else {
    // Piecewise linear subdivision
    const segsPerSpan = Math.max(1, Math.round(targetSamples / Math.max(1, cleanCtrl.length - 1)));
    for (let sIdx = 0; sIdx < cleanCtrl.length - 1; sIdx++) {
      const a = cleanCtrl[sIdx];
      const b = cleanCtrl[sIdx + 1];
      const startJ = sIdx === 0 ? 0 : 1;
      for (let j = startJ; j <= segsPerSpan; j++) {
        const f = j / segsPerSpan;
        centers.push(new THREE.Vector3().lerpVectors(a.pos, b.pos, f));
        sampleSx.push(Math.max(0.001, THREE.MathUtils.lerp(a.sx, b.sx, f)));
        sampleSy.push(Math.max(0.001, THREE.MathUtils.lerp(a.sy, b.sy, f)));
        sampleTwist.push(THREE.MathUtils.lerp(a.twist, b.twist, f));
      }
    }
  }

  // 4. Rotation-Minimizing Parallel Transport Frame (T, N, B)
  const count = centers.length;
  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const prev = centers[Math.max(0, i - 1)];
    const next = centers[Math.min(count - 1, i + 1)];
    const T = new THREE.Vector3().subVectors(next, prev);
    if (T.lengthSq() < 1e-10) T.set(0, 1, 0);
    else T.normalize();
    tangents.push(T);
  }

  const normals: THREE.Vector3[] = [];
  const binormals: THREE.Vector3[] = [];

  const refUp = Math.abs(tangents[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const N0 = new THREE.Vector3().crossVectors(refUp, tangents[0]);
  if (N0.lengthSq() < 1e-8) N0.set(1, 0, 0);
  else N0.normalize();
  const B0 = new THREE.Vector3().crossVectors(tangents[0], N0).normalize();
  normals.push(N0);
  binormals.push(B0);

  const qStep = new THREE.Quaternion();
  for (let i = 1; i < count; i++) {
    qStep.setFromUnitVectors(tangents[i - 1], tangents[i]);
    const Ni = normals[i - 1].clone().applyQuaternion(qStep);
    // Re-orthogonalize against tangents[i]
    Ni.addScaledVector(tangents[i], -Ni.dot(tangents[i]));
    if (Ni.lengthSq() < 1e-8) {
      const alt = Math.abs(tangents[i].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      Ni.crossVectors(alt, tangents[i]);
    }
    Ni.normalize();
    const Bi = new THREE.Vector3().crossVectors(tangents[i], Ni).normalize();
    normals.push(Ni);
    binormals.push(Bi);
  }

  // 5. Build sweep wall rings + outward-wound triangles + optional caps
  const ringLen = profile.length;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < count; i++) {
    const C = centers[i];
    const N = normals[i];
    const B = binormals[i];
    const sx = sampleSx[i];
    const sy = sampleSy[i];
    const ct = Math.cos(sampleTwist[i]);
    const st = Math.sin(sampleTwist[i]);

    for (let j = 0; j < ringLen; j++) {
      const pu = profile[j][0] * sx;
      const pv = profile[j][1] * sy;
      const ru = pu * ct - pv * st;
      const rv = pu * st + pv * ct;
      positions.push(
        C.x + N.x * ru + B.x * rv,
        C.y + N.y * ru + B.y * rv,
        C.z + N.z * ru + B.z * rv,
      );
    }
  }

  for (let i = 0; i < count - 1; i++) {
    const r0 = i * ringLen;
    const r1 = (i + 1) * ringLen;
    for (let j = 0; j < ringLen; j++) {
      const jn = (j + 1) % ringLen;
      const a = r0 + j;
      const b = r0 + jn;
      const c = r1 + jn;
      const d = r1 + j;
      indices.push(a, b, c, a, c, d);
    }
  }

  // Start cap (separate vertices so cap normal stays crisp)
  if (p.capStart !== false && (sampleSx[0] > 0.005 || sampleSy[0] > 0.005)) {
    const capCenterIdx = positions.length / 3;
    const C0 = centers[0];
    positions.push(C0.x, C0.y, C0.z);
    const ringStart = positions.length / 3;
    for (let j = 0; j < ringLen; j++) {
      positions.push(positions[j * 3], positions[j * 3 + 1], positions[j * 3 + 2]);
    }
    for (let j = 0; j < ringLen; j++) {
      const jn = (j + 1) % ringLen;
      indices.push(capCenterIdx, ringStart + jn, ringStart + j);
    }
  }

  // End cap
  if (p.capEnd !== false && (sampleSx[count - 1] > 0.005 || sampleSy[count - 1] > 0.005)) {
    const capCenterIdx = positions.length / 3;
    const Ce = centers[count - 1];
    positions.push(Ce.x, Ce.y, Ce.z);
    const lastRingOffset = (count - 1) * ringLen;
    const ringStart = positions.length / 3;
    for (let j = 0; j < ringLen; j++) {
      const src = (lastRingOffset + j) * 3;
      positions.push(positions[src], positions[src + 1], positions[src + 2]);
    }
    for (let j = 0; j < ringLen; j++) {
      const jn = (j + 1) % ringLen;
      indices.push(capCenterIdx, ringStart + j, ringStart + jn);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);

  // Apply optional transform / Euler rotation
  geo.computeBoundingBox();
  const c = new THREE.Vector3();
  if (geo.boundingBox && !geo.boundingBox.isEmpty()) geo.boundingBox.getCenter(c);
  if (p.transform) {
    applyTransformToGeometry(geo, p.transform);
  } else if (p.rotX || p.rotY || p.rotZ) {
    applyTransformToGeometry(geo, undefined, p.rotX, p.rotY, p.rotZ, [c.x, c.y, c.z]);
  }
  return geo;
}

/**
 * 3. SVG REVOLVE: Revolves a 2D SVG profile (X = radius, Y = height) around Y/X/Z axis
 * with guaranteed outward winding and watertight top/bottom caps.
 */
export function buildSvgRevolveGeometry(
  p: SvgRevolvePrimitive,
  sketchMap: Map<string, ParsedSvgSketch>,
  polyScale = 1.0,
): THREE.BufferGeometry {
  const s = clamp(num(polyScale, 1.0), 0.5, 1.6);
  const segs = clamp(Math.round(num(p.radialSegs, 12) * s), 5, 32);
  const phiStart = num(p.phiStart, 0);
  const phiLength = clamp(num(p.phiLength, Math.PI * 2), 0.1, Math.PI * 2);
  const fullCircle = phiLength >= Math.PI * 2 - 1e-3;

  const sketch = sketchMap.get(p.sketchId);
  let pts: Vec2Tuple[] =
    sketch && sketch.subpaths[0] && sketch.subpaths[0].points.length >= 2
      ? sketch.subpaths[0].points.map(([x, y]): Vec2Tuple => [Math.max(0.0005, Math.abs(x)), y])
      : [
          [0.08, 0],
          [0.12, 0.1],
          [0.06, 0.25],
        ];

  const isClosedProfile = Boolean(sketch?.closed && pts.length >= 3);
  if (isClosedProfile) {
    // Ensure CCW in (r, y) so outer edge ascends in Y and inner edge descends -> outward normals!
    if (signedArea2D(pts) < 0) pts = [...pts].reverse();
  } else if (pts[0][1] > pts[pts.length - 1][1]) {
    // Open profile: sort bottom-to-top so ascending Y gives outward normals
    pts = [...pts].reverse();
  }

  const ringPoints = isClosedProfile ? [...pts, pts[0]] : pts;
  const cols = fullCircle ? segs : segs + 1;
  const rows = ringPoints.length;

  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < rows; i++) {
    const [r, y] = ringPoints[i];
    for (let j = 0; j < cols; j++) {
      const frac = fullCircle ? j / segs : j / segs;
      const phi = phiStart + frac * phiLength;
      positions.push(Math.cos(phi) * r, y, Math.sin(phi) * r);
    }
  }

  for (let i = 0; i < rows - 1; i++) {
    const r0 = i * cols;
    const r1 = (i + 1) * cols;
    for (let j = 0; j < segs; j++) {
      const jn = fullCircle ? (j + 1) % cols : j + 1;
      const v00 = r0 + j;
      const v01 = r0 + jn;
      const v10 = r1 + j;
      const v11 = r1 + jn;
      // Verified outward winding: (v10 - v00) x (v11 - v10) = (+Y) x (+dPhi) = +R
      indices.push(v00, v10, v11, v00, v11, v01);
    }
  }

  // Watertight bottom/top caps for open profiles revolved 360°
  if (!isClosedProfile && fullCircle) {
    const first = ringPoints[0];
    if (p.capStart !== false && first[0] > 0.004) {
      const cIdx = positions.length / 3;
      positions.push(0, first[1], 0);
      const start = positions.length / 3;
      for (let j = 0; j < segs; j++) {
        const phi = phiStart + (j / segs) * phiLength;
        positions.push(Math.cos(phi) * first[0], first[1], Math.sin(phi) * first[0]);
      }
      for (let j = 0; j < segs; j++) {
        const jn = (j + 1) % segs;
        indices.push(cIdx, start + j, start + jn);
      }
    }

    const last = ringPoints[ringPoints.length - 1];
    if (p.capEnd !== false && last[0] > 0.004) {
      const cIdx = positions.length / 3;
      positions.push(0, last[1], 0);
      const start = positions.length / 3;
      for (let j = 0; j < segs; j++) {
        const phi = phiStart + (j / segs) * phiLength;
        positions.push(Math.cos(phi) * last[0], last[1], Math.sin(phi) * last[0]);
      }
      for (let j = 0; j < segs; j++) {
        const jn = (j + 1) % segs;
        indices.push(cIdx, start + jn, start + j);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);

  const axis = p.axis ?? 'y';
  if (axis === 'x') geo.rotateZ(-Math.PI / 2);
  else if (axis === 'z') geo.rotateX(Math.PI / 2);

  applyTransformToGeometry(
    geo,
    { scale: p.transform?.scale, rot: p.transform?.rot },
    p.rotX,
    p.rotY,
    p.rotZ,
  );

  const tx = num(p.cx, 0) + (p.transform?.pos ? num(p.transform.pos[0], 0) : 0);
  const ty = num(p.cy, 0) + (p.transform?.pos ? num(p.transform.pos[1], 0) : 0);
  const tz = num(p.cz, 0) + (p.transform?.pos ? num(p.transform.pos[2], 0) : 0);
  if (tx !== 0 || ty !== 0 || tz !== 0) {
    geo.translate(tx, ty, tz);
  }
  return geo;
}

export interface EvaluatedCadItem {
  geo: THREE.BufferGeometry;
  part: string;
  color: string;
  topColor?: string;
  botColor?: string;
  shading: 'smooth' | 'flat';
  emissive: boolean;
  emissiveAnim?: MarsPrimitive['emissiveAnim'];
  id?: string;
  groupId?: string;
  sourceKind: MarsPrimitive['kind'];
  /** 0-based index inside asset.primitives[] */
  primitiveIndex: number;
  /** Original source primitive index when created by copy/mirror/array */
  originPrimitiveIndex?: number;
  /** Associated SVG sketch id when created by svgExtrude/svgSweep/svgRevolve */
  sketchId?: string;
}

export function isModifierPrimitive(
  p: MarsPrimitive,
): p is CopyPrimitive | MirrorPrimitive | ArrayPrimitive {
  return p.kind === 'copy' || p.kind === 'mirror' || p.kind === 'array';
}

export function isSvgCadGeometryPrimitive(
  p: MarsPrimitive,
): p is SvgExtrudePrimitive | SvgSweepPrimitive | SvgRevolvePrimitive {
  return p.kind === 'svgExtrude' || p.kind === 'svgSweep' || p.kind === 'svgRevolve';
}

function resolveSources(
  sourceId: string | string[],
  registryById: Map<string, EvaluatedCadItem[]>,
): EvaluatedCadItem[] {
  const ids = Array.isArray(sourceId) ? sourceId : [sourceId];
  const out: EvaluatedCadItem[] = [];
  const seen = new Set<EvaluatedCadItem>();
  for (const rawId of ids) {
    if (typeof rawId !== 'string') continue;
    const list = registryById.get(rawId.trim());
    if (!list) continue;
    for (const item of list) {
      if (!seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
  }
  return out;
}

function resolveModifierPart(
  srcPart: string,
  mod: { newPart?: string; partMap?: Record<string, string> },
  mirrorFlipX = false,
): string {
  if (mod.partMap && typeof mod.partMap[srcPart] === 'string' && mod.partMap[srcPart].trim()) {
    return mod.partMap[srcPart].trim();
  }
  if (typeof mod.newPart === 'string' && mod.newPart.trim()) {
    return mod.newPart.trim();
  }
  if (mirrorFlipX) {
    return flipBonePartSide(srcPart);
  }
  return srcPart;
}

/**
 * Evaluates a `copy`, `mirror`, or `array` modifier against the accumulated ID/groupId registry.
 * Enforces safety bounds (max 32 array copies, winding-safe reflection, clean normal recompute).
 */
export function evaluateModifierPrimitive(
  mod: CopyPrimitive | MirrorPrimitive | ArrayPrimitive,
  registryById: Map<string, EvaluatedCadItem[]>,
  modifierIndex: number,
): EvaluatedCadItem[] {
  const sources = resolveSources(mod.sourceId, registryById);
  if (sources.length === 0) return [];

  const results: EvaluatedCadItem[] = [];

  if (mod.kind === 'copy') {
    for (const src of sources) {
      const geo = src.geo.clone();
      geo.computeBoundingBox();
      const pivot = new THREE.Vector3();
      if (geo.boundingBox && !geo.boundingBox.isEmpty()) geo.boundingBox.getCenter(pivot);
      applyTransformToGeometry(geo, mod.transform, mod.rotX, mod.rotY, mod.rotZ, [
        pivot.x,
        pivot.y,
        pivot.z,
      ]);
      geo.computeVertexNormals();
      results.push({
        geo,
        part: resolveModifierPart(src.part, mod, false),
        color: mod.recolor && mod.color ? mod.color : src.color,
        topColor: mod.recolor ? mod.topColor : src.topColor,
        botColor: mod.recolor ? mod.botColor : src.botColor,
        shading: mod.shading ?? src.shading,
        emissive: mod.emissive ?? src.emissive,
        emissiveAnim: mod.emissiveAnim ?? src.emissiveAnim,
        id: mod.id,
        groupId: mod.groupId,
        sourceKind: 'copy',
        primitiveIndex: modifierIndex,
        originPrimitiveIndex: src.originPrimitiveIndex ?? src.primitiveIndex,
        sketchId: src.sketchId,
      });
    }
    return results;
  }

  if (mod.kind === 'mirror') {
    const axis = mod.axis === 'y' || mod.axis === 'z' ? mod.axis : 'x';
    const offset = num(mod.offset, 0);
    const shouldFlipSide = axis === 'x' && mod.autoFlipPartSide !== false;

    for (const src of sources) {
      const geo = src.geo.clone();
      if (offset !== 0) {
        geo.translate(
          axis === 'x' ? -offset : 0,
          axis === 'y' ? -offset : 0,
          axis === 'z' ? -offset : 0,
        );
      }
      geo.scale(
        axis === 'x' ? -1 : 1,
        axis === 'y' ? -1 : 1,
        axis === 'z' ? -1 : 1,
      );
      // Critical: reverse triangle winding so mirrored surface is NEVER inside-out!
      flipTriangleWinding(geo);

      if (offset !== 0) {
        geo.translate(
          axis === 'x' ? offset : 0,
          axis === 'y' ? offset : 0,
          axis === 'z' ? offset : 0,
        );
      }
      if (mod.transform || mod.rotX || mod.rotY || mod.rotZ) {
        geo.computeBoundingBox();
        const pivot = new THREE.Vector3();
        if (geo.boundingBox && !geo.boundingBox.isEmpty()) geo.boundingBox.getCenter(pivot);
        applyTransformToGeometry(geo, mod.transform, mod.rotX, mod.rotY, mod.rotZ, [
          pivot.x,
          pivot.y,
          pivot.z,
        ]);
      }
      geo.computeVertexNormals();

      results.push({
        geo,
        part: resolveModifierPart(src.part, mod, shouldFlipSide),
        color: mod.recolor && mod.color ? mod.color : src.color,
        topColor: mod.recolor ? mod.topColor : src.topColor,
        botColor: mod.recolor ? mod.botColor : src.botColor,
        shading: mod.shading ?? src.shading,
        emissive: mod.emissive ?? src.emissive,
        emissiveAnim: mod.emissiveAnim ?? src.emissiveAnim,
        id: mod.id,
        groupId: mod.groupId,
        sourceKind: 'mirror',
        primitiveIndex: modifierIndex,
        originPrimitiveIndex: src.originPrimitiveIndex ?? src.primitiveIndex,
        sketchId: src.sketchId,
      });
    }
    return results;
  }

  // Array modifier (linear or radial)
  const count = clamp(Math.round(num(mod.count, 3)), 1, 32);
  const startIndex = mod.includeOriginal ? 0 : 1;
  const endIndex = mod.includeOriginal ? count : count + 1;

  if (mod.mode === 'radial') {
    const axis = mod.axis === 'x' || mod.axis === 'z' ? mod.axis : 'y';
    const [cx, cy, cz] = parseVec3(mod.center, [0, 0, 0]);
    const radius = num(mod.radius, 0);
    const angleSpan = num(mod.angleSpan, Math.PI * 2);
    const totalSlots = mod.includeOriginal ? count : count + 1;
    const alignTangent = mod.alignTangent !== false;

    for (let idx = startIndex; idx < endIndex; idx++) {
      const frac = Math.abs(angleSpan - Math.PI * 2) < 1e-3
        ? idx / Math.max(1, totalSlots)
        : idx / Math.max(1, totalSlots - 1);
      const angle = frac * angleSpan;

      for (const src of sources) {
        const geo = src.geo.clone();
        geo.translate(-cx, -cy, -cz);
        if (radius !== 0) {
          if (axis === 'y') geo.translate(radius, 0, 0);
          else if (axis === 'x') geo.translate(0, radius, 0);
          else geo.translate(radius, 0, 0);
        }
        if (alignTangent) {
          if (axis === 'y') geo.rotateY(angle);
          else if (axis === 'x') geo.rotateX(angle);
          else geo.rotateZ(angle);
        } else {
          // Orbit center without rotating item orientation
          geo.computeBoundingBox();
          const bCenter = new THREE.Vector3();
          if (geo.boundingBox) geo.boundingBox.getCenter(bCenter);
          const rotated = bCenter.clone();
          if (axis === 'y') rotated.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
          else if (axis === 'x') rotated.applyAxisAngle(new THREE.Vector3(1, 0, 0), angle);
          else rotated.applyAxisAngle(new THREE.Vector3(0, 0, 1), angle);
          geo.translate(rotated.x - bCenter.x, rotated.y - bCenter.y, rotated.z - bCenter.z);
        }
        geo.translate(cx, cy, cz);
        if (mod.transform) applyTransformToGeometry(geo, mod.transform);
        geo.computeVertexNormals();

        results.push({
          geo,
          part: mod.newPart?.trim() || src.part,
          color: mod.recolor && mod.color ? mod.color : src.color,
          topColor: mod.recolor ? mod.topColor : src.topColor,
          botColor: mod.recolor ? mod.botColor : src.botColor,
          shading: mod.shading ?? src.shading,
          emissive: mod.emissive ?? src.emissive,
          emissiveAnim: mod.emissiveAnim ?? src.emissiveAnim,
          id: mod.id,
          groupId: mod.groupId,
          sourceKind: 'array',
          primitiveIndex: modifierIndex,
          originPrimitiveIndex: src.originPrimitiveIndex ?? src.primitiveIndex,
          sketchId: src.sketchId,
        });
      }
    }
    return results;
  }

  // Linear array
  const [dx, dy, dz] = parseVec3(mod.stepPos, [0, 0, -0.12]);
  const [drx, dry, drz] = parseVec3(mod.stepRot, [0, 0, 0]);
  const [ssx, ssy, ssz] = parseScaleTuple(mod.stepScale);

  for (let idx = startIndex; idx < endIndex; idx++) {
    const step = idx;
    const scX = Math.pow(Math.max(0.1, ssx), step);
    const scY = Math.pow(Math.max(0.1, ssy), step);
    const scZ = Math.pow(Math.max(0.1, ssz), step);

    for (const src of sources) {
      const geo = src.geo.clone();
      geo.computeBoundingBox();
      const pivot = new THREE.Vector3();
      if (geo.boundingBox && !geo.boundingBox.isEmpty()) geo.boundingBox.getCenter(pivot);

      applyTransformToGeometry(
        geo,
        {
          scale: [scX, scY, scZ],
          rot: [drx * step, dry * step, drz * step],
          pos: [dx * step, dy * step, dz * step],
        },
        undefined,
        undefined,
        undefined,
        [pivot.x, pivot.y, pivot.z],
      );
      if (mod.transform) applyTransformToGeometry(geo, mod.transform);
      geo.computeVertexNormals();

      results.push({
        geo,
        part: mod.newPart?.trim() || src.part,
        color: mod.recolor && mod.color ? mod.color : src.color,
        topColor: mod.recolor ? mod.topColor : src.topColor,
        botColor: mod.recolor ? mod.botColor : src.botColor,
        shading: mod.shading ?? src.shading,
        emissive: mod.emissive ?? src.emissive,
        emissiveAnim: mod.emissiveAnim ?? src.emissiveAnim,
        id: mod.id,
        groupId: mod.groupId,
        sourceKind: 'array',
        primitiveIndex: modifierIndex,
        originPrimitiveIndex: src.originPrimitiveIndex ?? src.primitiveIndex,
        sketchId: src.sketchId,
      });
    }
  }
  return results;
}
