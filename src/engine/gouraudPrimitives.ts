import * as THREE from 'three';
import type {
  BeveledBoxPrimitive,
  BoxPrimitive,
  ConePrimitive,
  CylinderPrimitive,
  EllipsoidPrimitive,
  EmissiveAnimConfig,
  ExtrudePrimitive,
  FrondPrimitive,
  LathePrimitive,
  MarsPrimitive,
  TaperedBoxPrimitive,
  TubePrimitive,
} from '../types/marsPolyV3';

const _cBot = new THREE.Color();
const _cMid = new THREE.Color();
const _cTop = new THREE.Color();
const _cOut = new THREE.Color();
const _upA = new THREE.Vector3(0, 1, 0);
const _upB = new THREE.Vector3(1, 0, 0);

function num(val: unknown, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function optNum(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function safeColorString(val: unknown, fallback: string): string {
  if (typeof val !== 'string' || !val.trim()) return fallback;
  const trimmed = val.trim();
  try {
    const c = new THREE.Color();
    c.set(trimmed);
    if (Number.isFinite(c.r) && Number.isFinite(c.g) && Number.isFinite(c.b)) {
      return `#${c.getHexString()}`;
    }
  } catch {
    // fallback below
  }
  return fallback;
}

function safeOptionalColor(val: unknown): string | undefined {
  if (typeof val !== 'string' || !val.trim()) return undefined;
  const trimmed = val.trim();
  try {
    const c = new THREE.Color();
    c.set(trimmed);
    if (Number.isFinite(c.r) && Number.isFinite(c.g) && Number.isFinite(c.b)) {
      return `#${c.getHexString()}`;
    }
  } catch {
    // ignore invalid color
  }
  return undefined;
}

function extractVec3(
  obj: Record<string, unknown>,
  keys: [string, string, string],
  arrKeys: string[],
  fallback: [number, number, number] = [0, 0, 0],
): [number, number, number] {
  for (const ak of arrKeys) {
    const arr = obj[ak];
    if (Array.isArray(arr) && arr.length >= 3) {
      return [
        num(arr[0], fallback[0]),
        num(arr[1], fallback[1]),
        num(arr[2], fallback[2]),
      ];
    }
    if (arr && typeof arr === 'object' && !Array.isArray(arr)) {
      const rec = arr as Record<string, unknown>;
      if ('x' in rec || 'y' in rec || 'z' in rec) {
        return [
          num(rec.x, fallback[0]),
          num(rec.y, fallback[1]),
          num(rec.z, fallback[2]),
        ];
      }
    }
  }
  return [
    num(obj[keys[0]], fallback[0]),
    num(obj[keys[1]], fallback[1]),
    num(obj[keys[2]], fallback[2]),
  ];
}

function extractRot(obj: Record<string, unknown>): {
  rotX?: number;
  rotY?: number;
  rotZ?: number;
} {
  const arr = Array.isArray(obj.rot)
    ? obj.rot
    : Array.isArray(obj.rotation)
      ? obj.rotation
      : null;
  const rx = optNum(obj.rotX ?? obj.rx_rot ?? (arr ? arr[0] : undefined));
  const ry = optNum(obj.rotY ?? obj.ry_rot ?? (arr ? arr[1] : undefined));
  const rz = optNum(obj.rotZ ?? obj.rz_rot ?? (arr ? arr[2] : undefined));
  return {
    ...(rx !== undefined ? { rotX: rx } : {}),
    ...(ry !== undefined ? { rotY: ry } : {}),
    ...(rz !== undefined ? { rotZ: rz } : {}),
  };
}

function sanitizeEmissiveAnim(raw: unknown): EmissiveAnimConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const allowedModes = new Set(['steady', 'pulse', 'blink', 'flicker', 'strobe', 'wave']);
  const mode =
    typeof r.mode === 'string' && allowedModes.has(r.mode)
      ? (r.mode as EmissiveAnimConfig['mode'])
      : 'pulse';
  return {
    mode,
    freq: Math.max(0.1, num(r.freq, 1.5)),
    phase: num(r.phase, 0),
    min: Math.max(0, num(r.min, 0.08)),
    max: Math.max(0.1, num(r.max, 1.8)),
    duty: THREE.MathUtils.clamp(num(r.duty, 0.45), 0.05, 0.95),
    seed: num(r.seed, 1),
  };
}

const KIND_ALIASES: Record<string, MarsPrimitive['kind']> = {
  ellipsoid: 'ellipsoid',
  sphere: 'ellipsoid',
  oval: 'ellipsoid',
  ball: 'ellipsoid',
  cylinder: 'cylinder',
  capsule: 'cylinder',
  rod: 'cylinder',
  pillar: 'cylinder',
  pole: 'cylinder',
  cone: 'cone',
  spike: 'cone',
  horn: 'cone',
  box: 'box',
  cube: 'box',
  plank: 'box',
  wall: 'box',
  beveledbox: 'beveledBox',
  roundedbox: 'beveledBox',
  chamferbox: 'beveledBox',
  taperedbox: 'taperedBox',
  pyramid: 'taperedBox',
  frustum: 'taperedBox',
  prism: 'taperedBox',
  wedge: 'taperedBox',
  roof: 'taperedBox',
  lathe: 'lathe',
  revolve: 'lathe',
  tube: 'tube',
  spline: 'tube',
  pipe: 'tube',
  curve: 'tube',
  extrude: 'extrude',
  polygon: 'extrude',
  shape: 'extrude',
  frond: 'frond',
  leaf: 'frond',
  blade: 'frond',
  thatch: 'frond',
  svgextrude: 'svgExtrude',
  svg_extrude: 'svgExtrude',
  svgsweep: 'svgSweep',
  svg_sweep: 'svgSweep',
  sweep: 'svgSweep',
  svgrevolve: 'svgRevolve',
  svg_revolve: 'svgRevolve',
  copy: 'copy',
  clone: 'copy',
  instance: 'copy',
  mirror: 'mirror',
  reflect: 'mirror',
  symmetry: 'mirror',
  array: 'array',
  repeat: 'array',
  pattern: 'array',
};

const DEFAULT_FLAT_KINDS = new Set<MarsPrimitive['kind']>([
  'box',
  'taperedBox',
  'extrude',
  'svgExtrude',
]);

/**
 * Determines whether a primitive renders with crisp flat face lighting or smooth Gouraud normals.
 * Explicit `shading: 'flat' | 'smooth'` always wins; otherwise boxes, taperedBoxes, and extrudes default to 'flat'.
 */
export function resolvePrimitiveShading(p: Pick<MarsPrimitive, 'kind' | 'shading'>): 'smooth' | 'flat' {
  if (p.shading === 'flat' || p.shading === 'smooth') return p.shading;
  return DEFAULT_FLAT_KINDS.has(p.kind) ? 'flat' : 'smooth';
}

function extractShading(obj: Record<string, unknown>): 'smooth' | 'flat' | undefined {
  const raw =
    typeof obj.shading === 'string'
      ? obj.shading
      : typeof obj.surface === 'string'
        ? obj.surface
        : '';
  const lower = raw.trim().toLowerCase();
  if (lower === 'flat' || lower === 'faceted' || lower === 'hard') return 'flat';
  if (lower === 'smooth' || lower === 'soft' || lower === 'gouraud') return 'smooth';
  if (obj.flatShading === true || obj.flat === true) return 'flat';
  if (obj.flatShading === false || obj.smoothShading === true) return 'smooth';
  return undefined;
}

/**
 * Defensively normalizes any AI-generated or saved Mars Poly primitive into a clean,
 * strictly finite `MarsPrimitive`. Recovers common LLM field aliases (e.g. `r` vs `rBot`/`rTop`,
 * `x/y/z` vs `cx/cy/cz`, `w/h/d` vs `sx/sy/sz`, `pos`/`size` arrays, `cy` vs `y0`, `{y,r}` lathe rings)
 * so malformed JSON never produces NaN vertices or breaks the 3D scene.
 */
export function normalizeMarsPrimitive(raw: unknown, fallbackPart = 'base'): MarsPrimitive | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const rawKind = typeof p.kind === 'string' ? p.kind.trim().toLowerCase() : '';
  const kind = KIND_ALIASES[rawKind] ?? (rawKind ? 'box' : null);
  if (!kind) return null;

  const part =
    typeof p.part === 'string' && p.part.trim() ? p.part.trim() : fallbackPart;
  const id = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : undefined;
  const groupId = typeof p.groupId === 'string' && p.groupId.trim() ? p.groupId.trim() : undefined;
  const color = safeColorString(p.color, '#94A3B8');
  const topColor = safeOptionalColor(p.topColor);
  const botColor = safeOptionalColor(p.botColor);
  const shading = extractShading(p);
  const emissive = Boolean(p.emissive);
  const emissiveAnim = sanitizeEmissiveAnim(p.emissiveAnim);
  const rot = extractRot(p);

  let transform: MarsPrimitive['transform'];
  if (p.transform && typeof p.transform === 'object' && !Array.isArray(p.transform)) {
    const tr = p.transform as Record<string, unknown>;
    const tOut: NonNullable<MarsPrimitive['transform']> = {};
    if (Array.isArray(tr.pos) && tr.pos.length >= 3) {
      tOut.pos = [num(tr.pos[0], 0), num(tr.pos[1], 0), num(tr.pos[2], 0)];
    }
    if (Array.isArray(tr.rot) && tr.rot.length >= 3) {
      tOut.rot = [num(tr.rot[0], 0), num(tr.rot[1], 0), num(tr.rot[2], 0)];
    }
    if (typeof tr.scale === 'number' && Number.isFinite(tr.scale)) {
      tOut.scale = tr.scale;
    } else if (Array.isArray(tr.scale) && tr.scale.length >= 3) {
      tOut.scale = [num(tr.scale[0], 1), num(tr.scale[1], 1), num(tr.scale[2], 1)];
    }
    if (tOut.pos || tOut.rot || tOut.scale !== undefined) transform = tOut;
  }

  const base = {
    ...(id ? { id } : {}),
    ...(groupId ? { groupId } : {}),
    part,
    color,
    ...(topColor ? { topColor } : {}),
    ...(botColor ? { botColor } : {}),
    ...(shading ? { shading } : {}),
    ...(emissive ? { emissive: true } : {}),
    ...(emissiveAnim ? { emissiveAnim } : {}),
    ...rot,
    ...(transform ? { transform } : {}),
  };

  switch (kind) {
    case 'ellipsoid': {
      const [cx, cy, cz] = extractVec3(p, ['cx', 'cy', 'cz'], ['pos', 'position', 'center'], [
        num(p.x, 0),
        num(p.y, 0.2),
        num(p.z, 0),
      ]);
      const uniformR = optNum(p.r ?? p.radius);
      const sxHalf = optNum(p.sx ?? p.w ?? p.width);
      const syHalf = optNum(p.sy ?? p.h ?? p.height);
      const szHalf = optNum(p.sz ?? p.d ?? p.depth);
      const rx = Math.max(0.004, num(p.rx, uniformR ?? (sxHalf !== undefined ? sxHalf * 0.5 : 0.12)));
      const ry = Math.max(0.004, num(p.ry, uniformR ?? (syHalf !== undefined ? syHalf * 0.5 : rx)));
      const rz = Math.max(0.004, num(p.rz, uniformR ?? (szHalf !== undefined ? szHalf * 0.5 : rx)));
      return {
        ...base,
        kind: 'ellipsoid',
        cx,
        cy,
        cz,
        rx,
        ry,
        rz,
        radialSegs: optNum(p.radialSegs ?? p.segs),
        heightRings: optNum(p.heightRings ?? p.rings),
      };
    }

    case 'cylinder': {
      const hasEndpoints =
        optNum(p.x0) !== undefined ||
        optNum(p.y0) !== undefined ||
        optNum(p.x1) !== undefined ||
        optNum(p.y1) !== undefined ||
        Array.isArray(p.from) ||
        Array.isArray(p.to) ||
        Array.isArray(p.p0) ||
        Array.isArray(p.p1);

      let x0: number, y0: number, z0: number, x1: number, y1: number, z1: number;
      if (hasEndpoints) {
        [x0, y0, z0] = extractVec3(p, ['x0', 'y0', 'z0'], ['from', 'p0', 'start'], [0, 0, 0]);
        [x1, y1, z1] = extractVec3(p, ['x1', 'y1', 'z1'], ['to', 'p1', 'end'], [x0, y0 + 0.4, z0]);
      } else {
        const [cx, cy, cz] = extractVec3(p, ['cx', 'cy', 'cz'], ['pos', 'position', 'center'], [
          num(p.x, 0),
          num(p.y, 0.3),
          num(p.z, 0),
        ]);
        const h = Math.max(0.02, num(p.h ?? p.height ?? p.sy ?? p.length, 0.4));
        x0 = cx;
        z0 = cz;
        x1 = cx;
        z1 = cz;
        if (optNum(p.y0) !== undefined) {
          y0 = num(p.y0, 0);
          y1 = y0 + h;
        } else {
          y0 = cy - h * 0.5;
          y1 = cy + h * 0.5;
        }
      }

      if (Math.hypot(x1 - x0, y1 - y0, z1 - z0) < 0.004) {
        y1 = y0 + 0.05;
      }

      const fallbackR = Math.max(0.002, num(p.r ?? p.radius ?? p.rx, 0.06));
      const rBot = Math.max(0.002, num(p.rBot ?? p.rBottom ?? p.radiusBottom, fallbackR));
      const rTop = Math.max(0.002, num(p.rTop ?? p.radiusTop, rBot));

      return {
        ...base,
        kind: 'cylinder',
        x0,
        y0,
        z0,
        x1,
        y1,
        z1,
        rBot,
        rTop,
        radialSegs: optNum(p.radialSegs ?? p.segs),
      };
    }

    case 'cone': {
      const hasEndpoints =
        optNum(p.x0) !== undefined ||
        optNum(p.y0) !== undefined ||
        optNum(p.x1) !== undefined ||
        optNum(p.y1) !== undefined ||
        Array.isArray(p.from) ||
        Array.isArray(p.to) ||
        Array.isArray(p.p0) ||
        Array.isArray(p.p1);

      let x0: number, y0: number, z0: number, x1: number, y1: number, z1: number;
      if (hasEndpoints) {
        [x0, y0, z0] = extractVec3(p, ['x0', 'y0', 'z0'], ['from', 'p0', 'start', 'base'], [0, 0, 0]);
        [x1, y1, z1] = extractVec3(p, ['x1', 'y1', 'z1'], ['to', 'p1', 'end', 'tip'], [x0, y0 + 0.5, z0]);
      } else {
        const [cx, cy, cz] = extractVec3(p, ['cx', 'cy', 'cz'], ['pos', 'position', 'center'], [
          num(p.x, 0),
          num(p.y, 0.4),
          num(p.z, 0),
        ]);
        const h = Math.max(0.02, num(p.h ?? p.height ?? p.sy ?? p.length, 0.5));
        x0 = cx;
        z0 = cz;
        x1 = cx;
        z1 = cz;
        y0 = optNum(p.y0) !== undefined ? num(p.y0, 0) : cy - h * 0.5;
        y1 = y0 + h;
      }

      if (Math.hypot(x1 - x0, y1 - y0, z1 - z0) < 0.004) {
        y1 = y0 + 0.08;
      }

      const r = Math.max(0.003, num(p.r ?? p.rBot ?? p.radius ?? p.rx ?? p.rBottom, 0.18));

      return {
        ...base,
        kind: 'cone',
        x0,
        y0,
        z0,
        x1,
        y1,
        z1,
        r,
        radialSegs: optNum(p.radialSegs ?? p.segs),
      };
    }

    case 'box': {
      const [cx, cy, cz] = extractVec3(p, ['cx', 'cy', 'cz'], ['pos', 'position', 'center'], [
        num(p.x, 0),
        num(p.y, 0.2),
        num(p.z, 0),
      ]);
      const [sx, sy, sz] = extractVec3(p, ['sx', 'sy', 'sz'], ['size', 'scale', 'dims'], [
        num(p.w ?? p.width, 0.25),
        num(p.h ?? p.height, 0.25),
        num(p.d ?? p.depth, 0.25),
      ]);
      return {
        ...base,
        kind: 'box',
        cx,
        cy,
        cz,
        sx: Math.max(0.004, Math.abs(sx)),
        sy: Math.max(0.004, Math.abs(sy)),
        sz: Math.max(0.004, Math.abs(sz)),
      };
    }

    case 'beveledBox': {
      const [cx, cy, cz] = extractVec3(p, ['cx', 'cy', 'cz'], ['pos', 'position', 'center'], [
        num(p.x, 0),
        num(p.y, 0.2),
        num(p.z, 0),
      ]);
      const [sx, sy, sz] = extractVec3(p, ['sx', 'sy', 'sz'], ['size', 'scale', 'dims'], [
        num(p.w ?? p.width, 0.25),
        num(p.h ?? p.height, 0.25),
        num(p.d ?? p.depth, 0.25),
      ]);
      const safeSx = Math.max(0.008, Math.abs(sx));
      const safeSy = Math.max(0.008, Math.abs(sy));
      const safeSz = Math.max(0.008, Math.abs(sz));
      const minDim = Math.min(safeSx, safeSy, safeSz);
      const bevel = THREE.MathUtils.clamp(
        num(p.bevel, minDim * 0.14),
        0.001,
        minDim * 0.35,
      );
      return {
        ...base,
        kind: 'beveledBox',
        cx,
        cy,
        cz,
        sx: safeSx,
        sy: safeSy,
        sz: safeSz,
        bevel,
      };
    }

    case 'taperedBox': {
      const [cx, cyFallback, cz] = extractVec3(p, ['cx', 'cy', 'cz'], ['pos', 'position', 'center'], [
        num(p.x, 0),
        num(p.y, 0.3),
        num(p.z, 0),
      ]);
      const h = Math.max(0.004, Math.abs(num(p.h ?? p.height ?? p.sy, 0.4)));
      const y0 = optNum(p.y0) !== undefined ? num(p.y0, 0) : cyFallback - h * 0.5;
      const wBot = Math.max(0.004, Math.abs(num(p.wBot ?? p.wBottom ?? p.w ?? p.sx ?? p.width, 0.4)));
      const dBot = Math.max(0.004, Math.abs(num(p.dBot ?? p.dBottom ?? p.d ?? p.sz ?? p.depth, wBot)));
      const wTop = Math.max(0.004, Math.abs(num(p.wTop ?? p.topW, wBot * 0.5)));
      const dTop = Math.max(0.004, Math.abs(num(p.dTop ?? p.topD, dBot * 0.5)));
      return {
        ...base,
        kind: 'taperedBox',
        cx,
        y0,
        cz,
        wBot,
        dBot,
        wTop,
        dTop,
        h,
      };
    }

    case 'lathe': {
      const cx = num(p.cx ?? p.x, 0);
      const cz = num(p.cz ?? p.z, 0);
      const rawRings = Array.isArray(p.rings) ? p.rings : [];
      const rings: LathePrimitive['rings'] = [];
      for (const item of rawRings) {
        if (Array.isArray(item) && item.length >= 2) {
          const y = num(item[0], 0);
          const rx = Math.max(0.002, Math.abs(num(item[1], 0.1)));
          const rz = Math.max(0.002, Math.abs(num(item[2], rx)));
          rings.push({ y, rx, rz });
        } else if (item && typeof item === 'object') {
          const rObj = item as Record<string, unknown>;
          const y = num(rObj.y, rings.length * 0.12);
          const rx = Math.max(0.002, Math.abs(num(rObj.rx ?? rObj.r ?? rObj.radius, 0.1)));
          const rz = Math.max(0.002, Math.abs(num(rObj.rz ?? rObj.rx ?? rObj.r ?? rObj.radius, rx)));
          const rc = safeOptionalColor(rObj.color);
          rings.push({ y, rx, rz, ...(rc ? { color: rc } : {}) });
        }
      }
      if (rings.length < 2) {
        const cy = num(p.cy ?? p.y, 0.2);
        rings.push({ y: cy - 0.1, rx: 0.12, rz: 0.12 }, { y: cy + 0.1, rx: 0.08, rz: 0.08 });
      }
      return {
        ...base,
        kind: 'lathe',
        cx,
        cz,
        radialSegs: optNum(p.radialSegs ?? p.segs),
        rings,
      };
    }

    case 'tube': {
      const rawPts = Array.isArray(p.points) ? p.points : [];
      const points: TubePrimitive['points'] = [];
      for (const item of rawPts) {
        if (Array.isArray(item) && item.length >= 3) {
          const r = Math.max(0.003, Math.abs(num(item[3], 0.03)));
          points.push({
            x: num(item[0], 0),
            y: num(item[1], 0),
            z: num(item[2], 0),
            rx: r,
            rz: r,
          });
        } else if (item && typeof item === 'object') {
          const pt = item as Record<string, unknown>;
          const rx = Math.max(0.003, Math.abs(num(pt.rx ?? pt.r ?? pt.radius, 0.03)));
          const rz = Math.max(0.003, Math.abs(num(pt.rz ?? pt.rx ?? pt.r ?? pt.radius, rx)));
          points.push({
            x: num(pt.x, 0),
            y: num(pt.y, 0),
            z: num(pt.z, 0),
            rx,
            rz,
          });
        }
      }
      if (points.length < 2) {
        points.push(
          { x: 0, y: 0, z: 0, rx: 0.03, rz: 0.03 },
          { x: 0, y: 0.25, z: 0, rx: 0.025, rz: 0.025 },
        );
      }
      return {
        ...base,
        kind: 'tube',
        points,
        radialSegs: optNum(p.radialSegs ?? p.segs),
        subdivisions: optNum(p.subdivisions ?? p.steps),
        smooth: p.smooth !== false,
      };
    }

    case 'extrude': {
      const parseLoop = (arr: unknown): Array<[number, number]> => {
        if (!Array.isArray(arr)) return [];
        const out: Array<[number, number]> = [];
        for (const pt of arr) {
          if (Array.isArray(pt) && pt.length >= 2) {
            out.push([num(pt[0], 0), num(pt[1], 0)]);
          } else if (pt && typeof pt === 'object') {
            const o = pt as Record<string, unknown>;
            out.push([num(o.u ?? o.x, 0), num(o.v ?? o.y, 0)]);
          }
        }
        return out;
      };
      let contour = parseLoop(p.contour ?? p.points);
      if (contour.length < 3) {
        contour = [
          [-0.1, -0.1],
          [0.1, -0.1],
          [0.1, 0.1],
          [-0.1, 0.1],
        ];
      }
      const holes = Array.isArray(p.holes)
        ? p.holes.map(parseLoop).filter((h) => h.length >= 3)
        : undefined;
      const [cx, cy, cz] = extractVec3(p, ['cx', 'cy', 'cz'], ['pos', 'position', 'center'], [
        num(p.x, 0),
        num(p.y, 0),
        num(p.z, 0),
      ]);
      const axis = p.axis === 'x' || p.axis === 'y' || p.axis === 'z' ? p.axis : 'z';
      return {
        ...base,
        kind: 'extrude',
        axis,
        cx,
        cy,
        cz,
        depth: Math.max(0.005, Math.abs(num(p.depth ?? p.d ?? p.thickness, 0.05))),
        bevel: Math.max(0, num(p.bevel, 0)),
        contour,
        ...(holes && holes.length > 0 ? { holes } : {}),
      };
    }

    case 'frond': {
      const [x0, y0, z0] = extractVec3(p, ['x0', 'y0', 'z0'], ['from', 'pos', 'origin'], [
        num(p.cx ?? p.x, 0),
        num(p.cy ?? p.y, 0.5),
        num(p.cz ?? p.z, 0),
      ]);
      const dirX = num(p.dirX, 0);
      const dirZ = num(p.dirZ, dirX === 0 ? 1 : 0);
      const length = Math.max(0.04, Math.abs(num(p.length ?? p.len ?? p.l, 0.4)));
      const width = Math.max(0.015, Math.abs(num(p.width ?? p.w, 0.15)));
      const arch = num(p.arch, length * 0.26);
      return {
        ...base,
        kind: 'frond',
        x0,
        y0,
        z0,
        dirX,
        dirZ,
        length,
        width,
        arch,
      };
    }

    case 'svgExtrude': {
      const sketchId =
        typeof p.sketchId === 'string'
          ? p.sketchId.trim()
          : typeof p.profileId === 'string'
            ? p.profileId.trim()
            : '';
      const axis = p.axis === 'x' || p.axis === 'y' || p.axis === 'z' ? p.axis : 'z';
      const [cx, cy, cz] = extractVec3(p, ['cx', 'cy', 'cz'], ['center'], [0, 0, 0]);
      return {
        ...base,
        kind: 'svgExtrude',
        sketchId,
        axis,
        cx,
        cy,
        cz,
        depth: Math.max(0.004, Math.abs(num(p.depth ?? p.d ?? p.thickness, 0.04))),
        bevel: Math.max(0, num(p.bevel, 0)),
        taper: optNum(p.taper),
      };
    }

    case 'svgSweep': {
      const profileId =
        typeof p.profileId === 'string' && p.profileId.trim()
          ? p.profileId.trim()
          : typeof p.sketchId === 'string' && p.sketchId.trim()
            ? p.sketchId.trim()
            : undefined;
      const pathSketchId =
        typeof p.pathSketchId === 'string' && p.pathSketchId.trim()
          ? p.pathSketchId.trim()
          : undefined;
      const pathPlane =
        p.pathPlane === 'yz' || p.pathPlane === 'xz' || p.pathPlane === 'xy' ? p.pathPlane : 'xy';
      const rawPts = Array.isArray(p.pathPoints ?? p.points)
        ? ((p.pathPoints ?? p.points) as unknown[])
        : [];
      const pathPoints = rawPts
        .map((pt) => {
          if (Array.isArray(pt) && pt.length >= 3) {
            return {
              x: num(pt[0], 0),
              y: num(pt[1], 0),
              z: num(pt[2], 0),
              scale: pt.length >= 4 ? num(pt[3], 1) : 1,
            };
          }
          if (pt && typeof pt === 'object') {
            const o = pt as Record<string, unknown>;
            const sc = optNum(o.scale ?? o.r);
            return {
              x: num(o.x, 0),
              y: num(o.y, 0),
              z: num(o.z, 0),
              ...(sc !== undefined ? { scale: sc } : {}),
              ...(optNum(o.sx ?? o.rx) !== undefined ? { sx: optNum(o.sx ?? o.rx) } : {}),
              ...(optNum(o.sy ?? o.ry ?? o.rz) !== undefined
                ? { sy: optNum(o.sy ?? o.ry ?? o.rz) }
                : {}),
              ...(optNum(o.twist) !== undefined ? { twist: optNum(o.twist) } : {}),
            };
          }
          return null;
        })
        .filter((v): v is NonNullable<typeof v> => v !== null);

      const scaleStops = Array.isArray(p.scaleStops)
        ? p.scaleStops
            .filter((st): st is Record<string, unknown> => Boolean(st && typeof st === 'object'))
            .map((st) => ({
              t: THREE.MathUtils.clamp(num(st.t, 0), 0, 1),
              ...(optNum(st.scale) !== undefined ? { scale: optNum(st.scale) } : {}),
              ...(optNum(st.sx) !== undefined ? { sx: optNum(st.sx) } : {}),
              ...(optNum(st.sy) !== undefined ? { sy: optNum(st.sy) } : {}),
              ...(optNum(st.twist) !== undefined ? { twist: optNum(st.twist) } : {}),
            }))
        : undefined;

      return {
        ...base,
        kind: 'svgSweep',
        ...(profileId ? { profileId } : {}),
        ...(optNum(p.profileScale) !== undefined ? { profileScale: optNum(p.profileScale) } : {}),
        ...(pathPoints.length >= 2 ? { pathPoints } : {}),
        ...(pathSketchId ? { pathSketchId } : {}),
        pathPlane,
        ...(scaleStops && scaleStops.length > 0 ? { scaleStops } : {}),
        smooth: p.smooth !== false,
        subdivisions: optNum(p.subdivisions ?? p.steps),
        capStart: p.capStart !== false,
        capEnd: p.capEnd !== false,
      };
    }

    case 'svgRevolve': {
      const sketchId =
        typeof p.sketchId === 'string'
          ? p.sketchId.trim()
          : typeof p.profileId === 'string'
            ? p.profileId.trim()
            : '';
      const axis = p.axis === 'x' || p.axis === 'y' || p.axis === 'z' ? p.axis : 'y';
      const [cx, cy, cz] = extractVec3(p, ['cx', 'cy', 'cz'], ['center'], [0, 0, 0]);
      return {
        ...base,
        kind: 'svgRevolve',
        sketchId,
        axis,
        cx,
        cy,
        cz,
        radialSegs: optNum(p.radialSegs ?? p.segs),
        phiStart: optNum(p.phiStart),
        phiLength: optNum(p.phiLength),
        capStart: p.capStart !== false,
        capEnd: p.capEnd !== false,
      };
    }

    case 'copy': {
      const sourceId = Array.isArray(p.sourceId)
        ? p.sourceId.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : typeof p.sourceId === 'string'
          ? p.sourceId.trim()
          : typeof p.targetId === 'string'
            ? p.targetId.trim()
            : '';
      const partMap =
        p.partMap && typeof p.partMap === 'object' && !Array.isArray(p.partMap)
          ? (p.partMap as Record<string, string>)
          : undefined;
      return {
        ...base,
        kind: 'copy',
        sourceId,
        ...(typeof p.newPart === 'string' && p.newPart.trim() ? { newPart: p.newPart.trim() } : {}),
        ...(partMap ? { partMap } : {}),
        ...(p.recolor === true ? { recolor: true } : {}),
      };
    }

    case 'mirror': {
      const sourceId = Array.isArray(p.sourceId)
        ? p.sourceId.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : typeof p.sourceId === 'string'
          ? p.sourceId.trim()
          : typeof p.targetId === 'string'
            ? p.targetId.trim()
            : '';
      const axis = p.axis === 'y' || p.axis === 'z' ? p.axis : 'x';
      const partMap =
        p.partMap && typeof p.partMap === 'object' && !Array.isArray(p.partMap)
          ? (p.partMap as Record<string, string>)
          : undefined;
      return {
        ...base,
        kind: 'mirror',
        sourceId,
        axis,
        offset: num(p.offset, 0),
        ...(typeof p.newPart === 'string' && p.newPart.trim() ? { newPart: p.newPart.trim() } : {}),
        ...(partMap ? { partMap } : {}),
        autoFlipPartSide: p.autoFlipPartSide !== false,
        ...(p.recolor === true ? { recolor: true } : {}),
      };
    }

    case 'array': {
      const sourceId = Array.isArray(p.sourceId)
        ? p.sourceId.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : typeof p.sourceId === 'string'
          ? p.sourceId.trim()
          : typeof p.targetId === 'string'
            ? p.targetId.trim()
            : '';
      const mode = p.mode === 'radial' ? 'radial' : 'linear';
      const count = THREE.MathUtils.clamp(Math.round(num(p.count, 3)), 1, 32);
      const axis = p.axis === 'x' || p.axis === 'z' ? p.axis : 'y';
      const stepPos: [number, number, number] | undefined =
        Array.isArray(p.stepPos) && p.stepPos.length >= 3
          ? [num(p.stepPos[0], 0), num(p.stepPos[1], 0), num(p.stepPos[2], 0)]
          : undefined;
      const stepRot: [number, number, number] | undefined =
        Array.isArray(p.stepRot) && p.stepRot.length >= 3
          ? [num(p.stepRot[0], 0), num(p.stepRot[1], 0), num(p.stepRot[2], 0)]
          : undefined;
      const stepScale: number | [number, number, number] | undefined =
        typeof p.stepScale === 'number' && Number.isFinite(p.stepScale)
          ? p.stepScale
          : Array.isArray(p.stepScale) && p.stepScale.length >= 3
            ? [num(p.stepScale[0], 1), num(p.stepScale[1], 1), num(p.stepScale[2], 1)]
            : undefined;
      const center: [number, number, number] | undefined =
        Array.isArray(p.center) && p.center.length >= 3
          ? [num(p.center[0], 0), num(p.center[1], 0), num(p.center[2], 0)]
          : undefined;
      return {
        ...base,
        kind: 'array',
        sourceId,
        mode,
        count,
        ...(p.includeOriginal === true ? { includeOriginal: true } : {}),
        ...(stepPos ? { stepPos } : {}),
        ...(stepRot ? { stepRot } : {}),
        ...(stepScale !== undefined ? { stepScale } : {}),
        axis,
        ...(center ? { center } : {}),
        ...(optNum(p.radius) !== undefined ? { radius: optNum(p.radius) } : {}),
        ...(optNum(p.angleSpan) !== undefined ? { angleSpan: optNum(p.angleSpan) } : {}),
        alignTangent: p.alignTangent !== false,
        ...(typeof p.newPart === 'string' && p.newPart.trim() ? { newPart: p.newPart.trim() } : {}),
        ...(p.recolor === true ? { recolor: true } : {}),
      };
    }
  }
}

/**
 * Scrubs any non-finite vertex position, normal, or color from a BufferGeometry
 * so Three.js computeBoundingBox/computeBoundingSphere and WebGL never throw NaN errors.
 */
export function sanitizeBufferGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  if (pos) {
    let fixed = false;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        pos.setXYZ(
          i,
          Number.isFinite(x) ? x : 0,
          Number.isFinite(y) ? y : 0,
          Number.isFinite(z) ? z : 0,
        );
        fixed = true;
      }
    }
    if (fixed) pos.needsUpdate = true;
  }

  const norm = geo.attributes.normal;
  if (norm) {
    let fixedN = false;
    for (let i = 0; i < norm.count; i++) {
      const nx = norm.getX(i);
      const ny = norm.getY(i);
      const nz = norm.getZ(i);
      if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
        norm.setXYZ(i, 0, 1, 0);
        fixedN = true;
      }
    }
    if (fixedN) norm.needsUpdate = true;
  }

  return geo;
}

/**
 * Auto-derives Gouraud highlight (topColor) and underside shade (botColor) if omitted.
 */
export function resolveGouraudColors(
  baseHex: string,
  topHex?: string,
  botHex?: string,
): { top: THREE.Color; mid: THREE.Color; bot: THREE.Color } {
  const mid = new THREE.Color(safeColorString(baseHex, '#94A3B8'));
  const top = topHex
    ? new THREE.Color(safeColorString(topHex, `#${mid.getHexString()}`))
    : mid.clone().offsetHSL(0.01, -0.04, 0.16);
  const bot = botHex
    ? new THREE.Color(safeColorString(botHex, `#${mid.getHexString()}`))
    : mid.clone().offsetHSL(-0.01, 0.05, -0.18);
  return { top, mid, bot };
}

/**
 * Stamps vertical Gouraud vertex color gradient (botColor -> color -> topColor)
 * across the BufferGeometry's Y span.
 */
export function applyGouraudGradient(
  geo: THREE.BufferGeometry,
  colorHex: string,
  topHex?: string,
  botHex?: string,
  perVertexColorOverride?: Float32Array,
): THREE.BufferGeometry {
  if (perVertexColorOverride) {
    geo.setAttribute('color', new THREE.BufferAttribute(perVertexColorOverride, 3));
    return geo;
  }

  const pos = geo.attributes.position;
  if (!pos) return geo;

  const { top, mid, bot } = resolveGouraudColors(colorHex, topHex, botHex);
  _cTop.copy(top);
  _cMid.copy(mid);
  _cBot.copy(bot);

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (!Number.isFinite(y)) continue;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minY) || !Number.isFinite(maxY)) {
    minY = 0;
    maxY = 1;
  }
  const span = Math.max(1e-5, maxY - minY);
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp(((Number.isFinite(y) ? y : minY) - minY) / span, 0, 1);
    if (t < 0.5) {
      _cOut.copy(_cBot).lerp(_cMid, t * 2);
    } else {
      _cOut.copy(_cMid).lerp(_cTop, (t - 0.5) * 2);
    }
    colors[i * 3] = _cOut.r;
    colors[i * 3 + 1] = _cOut.g;
    colors[i * 3 + 2] = _cOut.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function applyOptionalEulerAroundCenter(
  geo: THREE.BufferGeometry,
  rotX?: number,
  rotY?: number,
  rotZ?: number,
  cx?: number,
  cy?: number,
  cz?: number,
): void {
  const rx = num(rotX, 0);
  const ry = num(rotY, 0);
  const rz = num(rotZ, 0);
  if (!rx && !ry && !rz) return;

  geo.computeBoundingBox();
  const center = new THREE.Vector3();
  if (
    cx !== undefined &&
    cy !== undefined &&
    cz !== undefined &&
    Number.isFinite(cx) &&
    Number.isFinite(cy) &&
    Number.isFinite(cz)
  ) {
    center.set(cx, cy, cz);
  } else if (geo.boundingBox && !geo.boundingBox.isEmpty()) {
    geo.boundingBox.getCenter(center);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
  geo.translate(-center.x, -center.y, -center.z);
  m.makeRotationFromQuaternion(q);
  geo.applyMatrix4(m);
  geo.translate(center.x, center.y, center.z);
}

function safeUnitDirection(a: THREE.Vector3, b: THREE.Vector3): { dir: THREE.Vector3; len: number } {
  const dir = new THREE.Vector3().subVectors(b, a);
  const rawLen = dir.length();
  if (!Number.isFinite(rawLen) || rawLen < 1e-4) {
    return { dir: new THREE.Vector3(0, 1, 0), len: 0.02 };
  }
  return { dir: dir.divideScalar(rawLen), len: rawLen };
}

function buildEllipsoid(p: EllipsoidPrimitive): THREE.BufferGeometry {
  const segs = THREE.MathUtils.clamp(Math.round(num(p.radialSegs, 10)), 5, 24);
  const rings = THREE.MathUtils.clamp(Math.round(num(p.heightRings, 6)), 3, 16);
  const geo = new THREE.SphereGeometry(1, segs, rings);
  geo.scale(
    Math.max(0.004, Math.abs(num(p.rx, 0.1))),
    Math.max(0.004, Math.abs(num(p.ry, 0.1))),
    Math.max(0.004, Math.abs(num(p.rz, 0.1))),
  );
  const cx = num(p.cx, 0);
  const cy = num(p.cy, 0);
  const cz = num(p.cz, 0);
  geo.translate(cx, cy, cz);
  applyOptionalEulerAroundCenter(geo, p.rotX, p.rotY, p.rotZ, cx, cy, cz);
  return geo;
}

function buildCylinder(p: CylinderPrimitive): THREE.BufferGeometry {
  const a = new THREE.Vector3(num(p.x0, 0), num(p.y0, 0), num(p.z0, 0));
  const b = new THREE.Vector3(num(p.x1, 0), num(p.y1, 0.3), num(p.z1, 0));
  const { dir, len } = safeUnitDirection(a, b);
  const segs = THREE.MathUtils.clamp(Math.round(num(p.radialSegs, 8)), 4, 20);
  const geo = new THREE.CylinderGeometry(
    Math.max(0.002, Math.abs(num(p.rTop, 0.05))),
    Math.max(0.002, Math.abs(num(p.rBot, 0.05))),
    Math.max(0.004, len),
    segs,
    1,
    false,
  );
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(_upA, dir);
  geo.applyQuaternion(quat);
  geo.translate(mid.x, mid.y, mid.z);
  return geo;
}

function buildCone(p: ConePrimitive): THREE.BufferGeometry {
  const a = new THREE.Vector3(num(p.x0, 0), num(p.y0, 0), num(p.z0, 0));
  const b = new THREE.Vector3(num(p.x1, 0), num(p.y1, 0.4), num(p.z1, 0));
  const { dir, len } = safeUnitDirection(a, b);
  const segs = THREE.MathUtils.clamp(Math.round(num(p.radialSegs, 6)), 3, 18);
  const geo = new THREE.ConeGeometry(
    Math.max(0.003, Math.abs(num(p.r, 0.1))),
    Math.max(0.004, len),
    segs,
    1,
    false,
  );
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(_upA, dir);
  geo.applyQuaternion(quat);
  geo.translate(mid.x, mid.y, mid.z);
  return geo;
}

function buildBox(p: BoxPrimitive): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(
    Math.max(0.004, Math.abs(num(p.sx, 0.2))),
    Math.max(0.004, Math.abs(num(p.sy, 0.2))),
    Math.max(0.004, Math.abs(num(p.sz, 0.2))),
  );
  const cx = num(p.cx, 0);
  const cy = num(p.cy, 0);
  const cz = num(p.cz, 0);
  geo.translate(cx, cy, cz);
  applyOptionalEulerAroundCenter(geo, p.rotX, p.rotY, p.rotZ, cx, cy, cz);
  return geo;
}

function buildBeveledBox(p: BeveledBoxPrimitive): THREE.BufferGeometry {
  const sx = Math.max(0.008, Math.abs(num(p.sx, 0.2)));
  const sy = Math.max(0.008, Math.abs(num(p.sy, 0.2)));
  const sz = Math.max(0.008, Math.abs(num(p.sz, 0.2)));
  const minDim = Math.min(sx, sy, sz);
  const b = THREE.MathUtils.clamp(num(p.bevel, minDim * 0.14), 0.001, minDim * 0.35);

  const w = Math.max(0.002, sx - b * 2);
  const h = Math.max(0.002, sy - b * 2);
  const d = Math.max(0.002, sz - b * 2);

  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -h / 2);
  shape.lineTo(w / 2, -h / 2);
  shape.lineTo(w / 2, h / 2);
  shape.lineTo(-w / 2, h / 2);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: b,
    bevelThickness: b,
  });
  geo.center();
  const cx = num(p.cx, 0);
  const cy = num(p.cy, 0);
  const cz = num(p.cz, 0);
  geo.translate(cx, cy, cz);
  applyOptionalEulerAroundCenter(geo, p.rotX, p.rotY, p.rotZ, cx, cy, cz);
  return geo;
}

function buildTaperedBox(p: TaperedBoxPrimitive): THREE.BufferGeometry {
  const wB = Math.max(0.004, Math.abs(num(p.wBot, 0.3))) * 0.5;
  const dB = Math.max(0.004, Math.abs(num(p.dBot, 0.3))) * 0.5;
  const wT = Math.max(0.004, Math.abs(num(p.wTop, 0.15))) * 0.5;
  const dT = Math.max(0.004, Math.abs(num(p.dTop, 0.15))) * 0.5;
  const y0 = num(p.y0, 0);
  const y1 = y0 + Math.max(0.004, Math.abs(num(p.h, 0.3)));
  const cx = num(p.cx, 0);
  const cz = num(p.cz, 0);

  const verts = new Float32Array([
    // Bottom 4 (0..3)
    cx - wB, y0, cz - dB,
    cx + wB, y0, cz - dB,
    cx + wB, y0, cz + dB,
    cx - wB, y0, cz + dB,
    // Top 4 (4..7)
    cx - wT, y1, cz - dT,
    cx + wT, y1, cz - dT,
    cx + wT, y1, cz + dT,
    cx - wT, y1, cz + dT,
  ]);
  const indices = [
    // Bottom
    0, 1, 2, 0, 2, 3,
    // Top
    4, 6, 5, 4, 7, 6,
    // Front (+Z)
    3, 2, 6, 3, 6, 7,
    // Back (-Z)
    1, 0, 4, 1, 4, 5,
    // Left (-X)
    0, 3, 7, 0, 7, 4,
    // Right (+X)
    2, 1, 5, 2, 5, 6,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setIndex(indices);
  applyOptionalEulerAroundCenter(geo, p.rotX, p.rotY, p.rotZ, cx, (y0 + y1) * 0.5, cz);
  return geo;
}

function buildLathe(p: LathePrimitive): { geo: THREE.BufferGeometry; ringColors?: Float32Array } {
  const rawRings =
    p.rings && p.rings.length >= 2
      ? p.rings
      : [
          { y: 0, rx: 0.1, rz: 0.1 },
          { y: 0.2, rx: 0.1, rz: 0.1 },
        ];

  // Normalize rings to ascending Y (bottom -> top) so top-to-bottom AI definitions never turn inside-out
  const firstY = num(rawRings[0].y, 0);
  const lastY = num(rawRings[rawRings.length - 1].y, 0);
  const ordered = firstY > lastY ? [...rawRings].reverse() : [...rawRings];
  const rings = ordered
    .map((r, idx) => ({ r, y: num(r.y, idx * 0.1), idx }))
    .sort((a, b) => (a.y !== b.y ? a.y - b.y : a.idx - b.idx))
    .map((item) => item.r);

  const segs = THREE.MathUtils.clamp(Math.round(num(p.radialSegs, 10)), 4, 24);
  const cx = num(p.cx, 0);
  const cz = num(p.cz, 0);

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const hasPerRingColors = rings.some((r) => Boolean(r.color));
  const { top, mid, bot } = resolveGouraudColors(p.color, p.topColor, p.botColor);

  const safeYs = rings.map((r, idx) => num(r.y, idx * 0.1));
  const minY = Math.min(...safeYs);
  const maxY = Math.max(...safeYs);
  const span = Math.max(1e-5, maxY - minY);

  const ringCount = rings.length;
  for (let ri = 0; ri < ringCount; ri++) {
    const ring = rings[ri];
    const ry = safeYs[ri];
    const rx = Math.max(0.001, Math.abs(num(ring.rx, 0.1)));
    const rz = Math.max(0.001, Math.abs(num(ring.rz ?? ring.rx, rx)));

    let rc: THREE.Color;
    if (ring.color) {
      rc = new THREE.Color(safeColorString(ring.color, p.color));
    } else {
      const t = THREE.MathUtils.clamp((ry - minY) / span, 0, 1);
      rc = t < 0.5 ? bot.clone().lerp(mid, t * 2) : mid.clone().lerp(top, (t - 0.5) * 2);
    }

    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      positions.push(cx + Math.cos(a) * rx, ry, cz + Math.sin(a) * rz);
      colors.push(rc.r, rc.g, rc.b);
    }
  }

  // Side quads (ascending Y guarantees outward-facing CCW winding)
  for (let ri = 0; ri < ringCount - 1; ri++) {
    const row0 = ri * segs;
    const row1 = (ri + 1) * segs;
    for (let s = 0; s < segs; s++) {
      const next = (s + 1) % segs;
      indices.push(row0 + s, row1 + s, row1 + next);
      indices.push(row0 + s, row1 + next, row0 + next);
    }
  }

  // Cap bottom (-Y outward) & top (+Y outward) using separate ring vertices so flat caps NEVER corrupt side-wall normals
  const firstRing = rings[0];
  const botCapCol = firstRing.color ? new THREE.Color(safeColorString(firstRing.color, p.color)) : bot;
  const botCenterIdx = positions.length / 3;
  positions.push(cx, safeYs[0], cz);
  colors.push(botCapCol.r, botCapCol.g, botCapCol.b);
  const botRimStart = positions.length / 3;
  for (let s = 0; s < segs; s++) {
    positions.push(positions[s * 3], positions[s * 3 + 1], positions[s * 3 + 2]);
    colors.push(botCapCol.r, botCapCol.g, botCapCol.b);
  }
  for (let s = 0; s < segs; s++) {
    const next = (s + 1) % segs;
    indices.push(botCenterIdx, botRimStart + s, botRimStart + next);
  }

  const lastRing = rings[ringCount - 1];
  const lastRow = (ringCount - 1) * segs;
  const topCapCol = lastRing.color ? new THREE.Color(safeColorString(lastRing.color, p.color)) : top;
  const topCenterIdx = positions.length / 3;
  positions.push(cx, safeYs[ringCount - 1], cz);
  colors.push(topCapCol.r, topCapCol.g, topCapCol.b);
  const topRimStart = positions.length / 3;
  for (let s = 0; s < segs; s++) {
    const src = (lastRow + s) * 3;
    positions.push(positions[src], positions[src + 1], positions[src + 2]);
    colors.push(topCapCol.r, topCapCol.g, topCapCol.b);
  }
  for (let s = 0; s < segs; s++) {
    const next = (s + 1) % segs;
    indices.push(topCenterIdx, topRimStart + next, topRimStart + s);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  applyOptionalEulerAroundCenter(geo, p.rotX, p.rotY, p.rotZ, cx, (minY + maxY) * 0.5, cz);
  return { geo, ringColors: hasPerRingColors ? new Float32Array(colors) : undefined };
}

function buildTube(p: TubePrimitive): THREE.BufferGeometry {
  const rawPts =
    p.points && p.points.length >= 2
      ? p.points
      : [
          { x: 0, y: 0, z: 0, rx: 0.03, rz: 0.03 },
          { x: 0, y: 0.2, z: 0, rx: 0.02, rz: 0.02 },
        ];
  const segs = THREE.MathUtils.clamp(Math.round(num(p.radialSegs, 6)), 4, 16);
  const subs = THREE.MathUtils.clamp(Math.round(num(p.subdivisions, 10)), 2, 28);

  const vecs = rawPts.map((pt) => new THREE.Vector3(num(pt.x, 0), num(pt.y, 0), num(pt.z, 0)));
  const rxVals = rawPts.map((pt) => Math.max(0.003, Math.abs(num(pt.rx ?? pt.r, 0.03))));
  const rzVals = rawPts.map((pt) => Math.max(0.003, Math.abs(num(pt.rz ?? pt.rx ?? pt.r, 0.03))));

  const sampleCenters: THREE.Vector3[] = [];
  const sampleRx: number[] = [];
  const sampleRz: number[] = [];

  if (p.smooth !== false && vecs.length >= 3) {
    const curve = new THREE.CatmullRomCurve3(vecs);
    for (let i = 0; i <= subs; i++) {
      const t = i / subs;
      sampleCenters.push(curve.getPoint(t));
      const fIdx = t * (rawPts.length - 1);
      const i0 = Math.floor(fIdx);
      const i1 = Math.min(rawPts.length - 1, i0 + 1);
      const frac = fIdx - i0;
      sampleRx.push(THREE.MathUtils.lerp(rxVals[i0], rxVals[i1], frac));
      sampleRz.push(THREE.MathUtils.lerp(rzVals[i0], rzVals[i1], frac));
    }
  } else {
    for (let i = 0; i < vecs.length; i++) {
      sampleCenters.push(vecs[i]);
      sampleRx.push(rxVals[i]);
      sampleRz.push(rzVals[i]);
    }
  }

  const positions: number[] = [];
  const indices: number[] = [];
  const count = sampleCenters.length;

  let prevTangent: THREE.Vector3 | null = null;
  const right = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < count; i++) {
    const tangent = new THREE.Vector3();
    if (i === 0) {
      tangent.subVectors(sampleCenters[1], sampleCenters[0]);
    } else if (i === count - 1) {
      tangent.subVectors(sampleCenters[count - 1], sampleCenters[count - 2]);
    } else {
      tangent.subVectors(sampleCenters[i + 1], sampleCenters[i - 1]);
    }
    if (!Number.isFinite(tangent.lengthSq()) || tangent.lengthSq() < 1e-8) {
      tangent.set(0, 1, 0);
    } else {
      tangent.normalize();
    }

    if (!prevTangent) {
      const ref = Math.abs(tangent.dot(_upA)) > 0.9 ? _upB : _upA;
      right.crossVectors(ref, tangent).normalize();
      up.crossVectors(tangent, right).normalize();
    } else {
      const q = new THREE.Quaternion().setFromUnitVectors(prevTangent, tangent);
      right.applyQuaternion(q);
      if (right.lengthSq() < 1e-6) {
        const ref = Math.abs(tangent.dot(_upA)) > 0.9 ? _upB : _upA;
        right.crossVectors(ref, tangent);
      }
      right.normalize();
      up.crossVectors(tangent, right).normalize();
    }
    prevTangent = tangent.clone();

    const c = sampleCenters[i];
    const rx = sampleRx[i];
    const rz = sampleRz[i];
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const vx = c.x + right.x * Math.cos(a) * rx + up.x * Math.sin(a) * rz;
      const vy = c.y + right.y * Math.cos(a) * rx + up.y * Math.sin(a) * rz;
      const vz = c.z + right.z * Math.cos(a) * rx + up.z * Math.sin(a) * rz;
      positions.push(vx, vy, vz);
    }
  }

  for (let i = 0; i < count - 1; i++) {
    const r0 = i * segs;
    const r1 = (i + 1) * segs;
    for (let s = 0; s < segs; s++) {
      const next = (s + 1) % segs;
      indices.push(r0 + s, r0 + next, r1 + next);
      indices.push(r0 + s, r1 + next, r1 + s);
    }
  }

  // Start & end caps
  const startCap = positions.length / 3;
  positions.push(sampleCenters[0].x, sampleCenters[0].y, sampleCenters[0].z);
  for (let s = 0; s < segs; s++) {
    const next = (s + 1) % segs;
    indices.push(startCap, next, s);
  }
  const endCap = positions.length / 3;
  const lastC = sampleCenters[count - 1];
  const lastRow = (count - 1) * segs;
  positions.push(lastC.x, lastC.y, lastC.z);
  for (let s = 0; s < segs; s++) {
    const next = (s + 1) % segs;
    indices.push(endCap, lastRow + s, lastRow + next);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

function buildExtrude(p: ExtrudePrimitive): THREE.BufferGeometry {
  const contour =
    p.contour && p.contour.length >= 3
      ? p.contour
      : [
          [-0.08, -0.08],
          [0.08, -0.08],
          [0.08, 0.08],
          [-0.08, 0.08],
        ];
  const shape = new THREE.Shape();
  shape.moveTo(num(contour[0][0], 0), num(contour[0][1], 0));
  for (let i = 1; i < contour.length; i++) {
    shape.lineTo(num(contour[i][0], 0), num(contour[i][1], 0));
  }
  shape.closePath();

  if (p.holes) {
    for (const h of p.holes) {
      if (h.length < 3) continue;
      const holePath = new THREE.Path();
      holePath.moveTo(num(h[0][0], 0), num(h[0][1], 0));
      for (let i = 1; i < h.length; i++) holePath.lineTo(num(h[i][0], 0), num(h[i][1], 0));
      holePath.closePath();
      shape.holes.push(holePath);
    }
  }

  const bevel = Math.max(0, num(p.bevel, 0));
  const depth = Math.max(0.005, Math.abs(num(p.depth, 0.04)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0.0005,
    bevelSegments: 2,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  geo.translate(0, 0, -depth * 0.5);

  const axis = p.axis ?? 'z';
  if (axis === 'x') {
    geo.rotateY(Math.PI / 2);
  } else if (axis === 'y') {
    geo.rotateX(-Math.PI / 2);
  }

  const cx = num(p.cx, 0);
  const cy = num(p.cy, 0);
  const cz = num(p.cz, 0);
  geo.translate(cx, cy, cz);
  applyOptionalEulerAroundCenter(geo, p.rotX, p.rotY, p.rotZ, cx, cy, cz);
  return geo;
}

function buildFrond(p: FrondPrimitive): THREE.BufferGeometry {
  const rawDx = num(p.dirX, 0);
  const rawDz = num(p.dirZ, 1);
  const dirLen = Math.hypot(rawDx, rawDz) || 1;
  const dx = rawDx / dirLen;
  const dz = rawDz / dirLen;
  const px = -dz;
  const pz = dx;

  const x0 = num(p.x0, 0);
  const y0 = num(p.y0, 0);
  const z0 = num(p.z0, 0);
  const length = Math.max(0.04, Math.abs(num(p.length, 0.35)));
  const halfW = Math.max(0.015, Math.abs(num(p.width, 0.12))) * 0.5;
  const arch = num(p.arch, length * 0.28);
  const steps = 6;

  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const dist = t * length;
    const yArch = Math.sin(t * Math.PI) * arch - t * t * arch * 0.45;
    const wFactor = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const w = halfW * wFactor;
    const ridgeLift = w * 0.24;

    const cx = x0 + dx * dist;
    const cy = y0 + yArch;
    const cz = z0 + dz * dist;

    positions.push(
      cx - px * w, cy, cz - pz * w,
      cx, cy + ridgeLift, cz,
      cx + px * w, cy, cz + pz * w,
    );
  }

  for (let i = 0; i < steps; i++) {
    const r0 = i * 3;
    const r1 = (i + 1) * 3;
    // Top face
    indices.push(r0 + 0, r0 + 1, r1 + 1, r0 + 0, r1 + 1, r1 + 0);
    indices.push(r0 + 1, r0 + 2, r1 + 2, r0 + 1, r1 + 2, r1 + 1);
    // Back face so leaf is visible from below with Gouraud lighting
    indices.push(r0 + 0, r1 + 1, r0 + 1, r0 + 0, r1 + 0, r1 + 1);
    indices.push(r0 + 1, r1 + 2, r0 + 2, r0 + 1, r1 + 1, r1 + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * Compiles any of the 10 mars-poly-v4/v3 sculptor primitive types into an indexed,
 * Gouraud-vertex-colored BufferGeometry with smooth, NaN-free vertex normals.
 * Supports live `polyScale` (0.5 .. 1.6) to dial polygon density lower or smoother on the fly.
 */
export function buildMarsPrimitiveGeometry(
  rawPrim: MarsPrimitive,
  polyScale = 1.0,
): THREE.BufferGeometry {
  const p = normalizeMarsPrimitive(rawPrim) ?? {
    kind: 'box' as const,
    part: 'base',
    cx: 0,
    cy: 0.1,
    cz: 0,
    sx: 0.15,
    sy: 0.15,
    sz: 0.15,
    color: '#94A3B8',
  };

  const s = THREE.MathUtils.clamp(num(polyScale, 1.0), 0.5, 1.6);
  const scaleSeg = (val: number, min: number, max: number) =>
    THREE.MathUtils.clamp(Math.round(val * s), min, max);

  let geo: THREE.BufferGeometry;
  let customColors: Float32Array | undefined;

  try {
    switch (p.kind) {
      case 'ellipsoid':
        geo = buildEllipsoid({
          ...p,
          radialSegs: scaleSeg(p.radialSegs ?? 10, 5, 22),
          heightRings: scaleSeg(p.heightRings ?? 6, 3, 14),
        });
        break;
      case 'cylinder':
        geo = buildCylinder({
          ...p,
          radialSegs: scaleSeg(p.radialSegs ?? 8, 5, 20),
        });
        break;
      case 'cone':
        geo = buildCone({
          ...p,
          radialSegs: scaleSeg(p.radialSegs ?? 6, 4, 16),
        });
        break;
      case 'box':
        geo = buildBox(p);
        break;
      case 'beveledBox':
        geo = buildBeveledBox(p);
        break;
      case 'taperedBox':
        geo = buildTaperedBox(p);
        break;
      case 'lathe': {
        const res = buildLathe({
          ...p,
          radialSegs: scaleSeg(p.radialSegs ?? 10, 5, 20),
        });
        geo = res.geo;
        customColors = res.ringColors;
        break;
      }
      case 'tube':
        geo = buildTube({
          ...p,
          radialSegs: scaleSeg(p.radialSegs ?? 7, 4, 16),
          subdivisions: scaleSeg(p.subdivisions ?? 8, 4, 24),
        });
        break;
      case 'extrude':
        geo = buildExtrude(p);
        break;
      case 'frond':
        geo = buildFrond(p);
        break;
      default:
        geo = new THREE.SphereGeometry(0.1, 8, 6);
    }
  } catch {
    geo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
  }

  const shading = resolvePrimitiveShading(p);

  sanitizeBufferGeometry(geo);
  if (shading === 'flat') {
    // Convert to non-indexed so every polygon face gets true crisp flat normals
    // both in Three.js viewport and exported GLB meshes.
    if (geo.index) {
      const flatGeo = geo.toNonIndexed();
      if (customColors) {
        const idxAttr = geo.index;
        const expanded = new Float32Array(idxAttr.count * 3);
        for (let i = 0; i < idxAttr.count; i++) {
          const vi = idxAttr.getX(i);
          expanded[i * 3] = customColors[vi * 3] ?? 0.6;
          expanded[i * 3 + 1] = customColors[vi * 3 + 1] ?? 0.6;
          expanded[i * 3 + 2] = customColors[vi * 3 + 2] ?? 0.6;
        }
        customColors = expanded;
      }
      geo.dispose();
      geo = flatGeo;
    }
    geo.computeVertexNormals();
  } else {
    geo.computeVertexNormals();
  }
  sanitizeBufferGeometry(geo);
  applyGouraudGradient(geo, p.color, p.topColor, p.botColor, customColors);
  return geo;
}
