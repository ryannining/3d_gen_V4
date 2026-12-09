import type { SvgSketchDef } from '../types/marsPolyV3';

export type Vec2Tuple = [number, number];

export interface ParsedSubpath {
  points: Vec2Tuple[];
  closed: boolean;
}

export interface SketchBounds2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export interface ParsedSvgSketch {
  id: string;
  kind: SvgSketchDef['kind'];
  subpaths: ParsedSubpath[];
  holes: Vec2Tuple[][];
  closed: boolean;
  bounds: SketchBounds2D;
  /** Canonical SVG path `d` string for crisp 2D SVG preview rendering */
  svgPathD: string;
  holePathDs: string[];
}

function sNum(val: unknown, fallback = 0): number {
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

/** Signed area (positive = CCW in standard Cartesian +X right, +Y up) */
export function signedArea2D(pts: Vec2Tuple[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    area += x0 * y1 - x1 * y0;
  }
  return area * 0.5;
}

export function ensureCCW(pts: Vec2Tuple[]): Vec2Tuple[] {
  if (pts.length < 3) return pts;
  return signedArea2D(pts) < 0 ? [...pts].reverse() : pts;
}

export function ensureCW(pts: Vec2Tuple[]): Vec2Tuple[] {
  if (pts.length < 3) return pts;
  return signedArea2D(pts) > 0 ? [...pts].reverse() : pts;
}

export function dedupeConsecutive2D(pts: Vec2Tuple[], eps = 1e-5): Vec2Tuple[] {
  const out: Vec2Tuple[] = [];
  for (const pt of pts) {
    if (!Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
    if (out.length === 0) {
      out.push([pt[0], pt[1]]);
    } else {
      const prev = out[out.length - 1];
      if (Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > eps) {
        out.push([pt[0], pt[1]]);
      }
    }
  }
  if (out.length > 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(last[0] - first[0], last[1] - first[1]) <= eps) {
      out.pop();
    }
  }
  return out;
}

function sampleQuadratic(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  segs: number,
): Vec2Tuple[] {
  const out: Vec2Tuple[] = [];
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const mt = 1 - t;
    out.push([
      mt * mt * x0 + 2 * mt * t * x1 + t * t * x2,
      mt * mt * y0 + 2 * mt * t * y1 + t * t * y2,
    ]);
  }
  return out;
}

function sampleCubic(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  segs: number,
): Vec2Tuple[] {
  const out: Vec2Tuple[] = [];
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const mt = 1 - t;
    const mt2 = mt * mt;
    const t2 = t * t;
    out.push([
      mt2 * mt * x0 + 3 * mt2 * t * x1 + 3 * mt * t2 * x2 + t2 * t * x3,
      mt2 * mt * y0 + 3 * mt2 * t * y1 + 3 * mt * t2 * y2 + t2 * t * y3,
    ]);
  }
  return out;
}

/** SVG elliptical arc (A/a) conversion per W3C SVG 1.1 F.6.5 implementation notes */
function sampleSvgArc(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  xAxisRotationDeg: number,
  largeArcFlag: number,
  sweepFlag: number,
  x2: number,
  y2: number,
  segs: number,
): Vec2Tuple[] {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx < 1e-6 || ry < 1e-6 || (Math.abs(x1 - x2) < 1e-6 && Math.abs(y1 - y2) < 1e-6)) {
    return [[x2, y2]];
  }
  const phi = (xAxisRotationDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);

  const dx2 = (x1 - x2) * 0.5;
  const dy2 = (y1 - y2) * 0.5;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const x1p2 = x1p * x1p;
  const y1p2 = y1p * y1p;

  const lambda = x1p2 / rx2 + y1p2 / ry2;
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const rxSq = rx * rx;
  const rySq = ry * ry;
  const num = Math.max(0, rxSq * rySq - rxSq * y1p2 - rySq * x1p2);
  const den = Math.max(1e-9, rxSq * y1p2 + rySq * x1p2);
  const coef = (largeArcFlag === sweepFlag ? -1 : 1) * Math.sqrt(num / den);

  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) * 0.5;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) * 0.5;

  const angleBetween = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.max(1e-9, Math.hypot(ux, uy) * Math.hypot(vx, vy));
    const ang = Math.acos(clamp(dot / len, -1, 1));
    return ux * vy - uy * vx < 0 ? -ang : ang;
  };

  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;

  const theta1 = angleBetween(1, 0, ux, uy);
  let dTheta = angleBetween(ux, uy, vx, vy);
  if (!sweepFlag && dTheta > 0) dTheta -= Math.PI * 2;
  if (sweepFlag && dTheta < 0) dTheta += Math.PI * 2;

  const steps = Math.max(2, Math.round((Math.abs(dTheta) / (Math.PI * 0.5)) * segs));
  const out: Vec2Tuple[] = [];
  for (let i = 1; i <= steps; i++) {
    const theta = theta1 + (dTheta * i) / steps;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    out.push([
      cx + cosPhi * rx * ct - sinPhi * ry * st,
      cy + sinPhi * rx * ct + cosPhi * ry * st,
    ]);
  }
  return out;
}

const SVG_TOKEN_RE = /([a-zA-Z])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;

/**
 * Pure TypeScript SVG path `d` parser supporting M/m, L/l, H/h, V/v, Q/q, T/t, C/c, S/s, A/a, Z/z.
 */
export function parseSvgPathData(d: string, curveSegs = 6): ParsedSubpath[] {
  const segs = clamp(Math.round(curveSegs), 2, 24);
  const tokens: Array<{ type: 'cmd'; value: string } | { type: 'num'; value: number }> = [];
  let match: RegExpExecArray | null;
  SVG_TOKEN_RE.lastIndex = 0;
  while ((match = SVG_TOKEN_RE.exec(d)) !== null) {
    if (match[1]) {
      tokens.push({ type: 'cmd', value: match[1] });
    } else if (match[2]) {
      const v = Number(match[2]);
      if (Number.isFinite(v)) tokens.push({ type: 'num', value: v });
    }
  }

  const subpaths: ParsedSubpath[] = [];
  let current: ParsedSubpath | null = null;
  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;
  let lastCmd = '';
  let lastCtrlX = 0;
  let lastCtrlY = 0;

  let idx = 0;
  const peekNum = () => idx < tokens.length && tokens[idx].type === 'num';
  const nextNum = (): number => {
    if (idx < tokens.length && tokens[idx].type === 'num') {
      const v = (tokens[idx] as { type: 'num'; value: number }).value;
      idx++;
      return v;
    }
    return 0;
  };

  const pushSubpathIfValid = () => {
    if (current && current.points.length >= 2) {
      const clean = dedupeConsecutive2D(current.points);
      if (clean.length >= 2) {
        subpaths.push({ points: clean, closed: current.closed });
      }
    }
  };

  let safety = 0;
  while (idx < tokens.length && safety++ < 4000) {
    const tok = tokens[idx];
    let cmd = lastCmd;
    if (tok.type === 'cmd') {
      cmd = tok.value;
      idx++;
    } else if (!cmd) {
      idx++;
      continue;
    }

    const isRel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === 'Z') {
      if (current) {
        current.closed = true;
        cx = startX;
        cy = startY;
      }
      lastCmd = 'Z';
      continue;
    }

    if (upper === 'M') {
      pushSubpathIfValid();
      const x = nextNum() + (isRel ? cx : 0);
      const y = nextNum() + (isRel ? cy : 0);
      cx = x;
      cy = y;
      startX = x;
      startY = y;
      current = { points: [[x, y]], closed: false };
      lastCmd = isRel ? 'l' : 'L';
      continue;
    }

    if (!current) {
      current = { points: [[cx, cy]], closed: false };
      startX = cx;
      startY = cy;
    }

    switch (upper) {
      case 'L': {
        const x = nextNum() + (isRel ? cx : 0);
        const y = nextNum() + (isRel ? cy : 0);
        current.points.push([x, y]);
        cx = x;
        cy = y;
        lastCmd = cmd;
        break;
      }
      case 'H': {
        const x = nextNum() + (isRel ? cx : 0);
        current.points.push([x, cy]);
        cx = x;
        lastCmd = cmd;
        break;
      }
      case 'V': {
        const y = nextNum() + (isRel ? cy : 0);
        current.points.push([cx, y]);
        cy = y;
        lastCmd = cmd;
        break;
      }
      case 'Q': {
        const x1 = nextNum() + (isRel ? cx : 0);
        const y1 = nextNum() + (isRel ? cy : 0);
        const x = nextNum() + (isRel ? cx : 0);
        const y = nextNum() + (isRel ? cy : 0);
        current.points.push(...sampleQuadratic(cx, cy, x1, y1, x, y, segs));
        lastCtrlX = x1;
        lastCtrlY = y1;
        cx = x;
        cy = y;
        lastCmd = cmd;
        break;
      }
      case 'T': {
        const prevUpper = lastCmd.toUpperCase();
        const x1 = prevUpper === 'Q' || prevUpper === 'T' ? 2 * cx - lastCtrlX : cx;
        const y1 = prevUpper === 'Q' || prevUpper === 'T' ? 2 * cy - lastCtrlY : cy;
        const x = nextNum() + (isRel ? cx : 0);
        const y = nextNum() + (isRel ? cy : 0);
        current.points.push(...sampleQuadratic(cx, cy, x1, y1, x, y, segs));
        lastCtrlX = x1;
        lastCtrlY = y1;
        cx = x;
        cy = y;
        lastCmd = cmd;
        break;
      }
      case 'C': {
        const x1 = nextNum() + (isRel ? cx : 0);
        const y1 = nextNum() + (isRel ? cy : 0);
        const x2 = nextNum() + (isRel ? cx : 0);
        const y2 = nextNum() + (isRel ? cy : 0);
        const x = nextNum() + (isRel ? cx : 0);
        const y = nextNum() + (isRel ? cy : 0);
        current.points.push(...sampleCubic(cx, cy, x1, y1, x2, y2, x, y, segs));
        lastCtrlX = x2;
        lastCtrlY = y2;
        cx = x;
        cy = y;
        lastCmd = cmd;
        break;
      }
      case 'S': {
        const prevUpper = lastCmd.toUpperCase();
        const x1 = prevUpper === 'C' || prevUpper === 'S' ? 2 * cx - lastCtrlX : cx;
        const y1 = prevUpper === 'C' || prevUpper === 'S' ? 2 * cy - lastCtrlY : cy;
        const x2 = nextNum() + (isRel ? cx : 0);
        const y2 = nextNum() + (isRel ? cy : 0);
        const x = nextNum() + (isRel ? cx : 0);
        const y = nextNum() + (isRel ? cy : 0);
        current.points.push(...sampleCubic(cx, cy, x1, y1, x2, y2, x, y, segs));
        lastCtrlX = x2;
        lastCtrlY = y2;
        cx = x;
        cy = y;
        lastCmd = cmd;
        break;
      }
      case 'A': {
        const rx = nextNum();
        const ry = nextNum();
        const rot = nextNum();
        const largeArc = nextNum() ? 1 : 0;
        const sweep = nextNum() ? 1 : 0;
        const x = nextNum() + (isRel ? cx : 0);
        const y = nextNum() + (isRel ? cy : 0);
        current.points.push(...sampleSvgArc(cx, cy, rx, ry, rot, largeArc, sweep, x, y, segs));
        cx = x;
        cy = y;
        lastCmd = cmd;
        break;
      }
      default: {
        // Skip unknown command arguments safely
        while (peekNum()) idx++;
        lastCmd = '';
      }
    }
  }

  pushSubpathIfValid();
  return subpaths;
}

export function pointsToSvgPathD(points: Vec2Tuple[], closed: boolean): string {
  if (points.length === 0) return '';
  const fmt = (n: number) => Number(n.toFixed(4));
  let d = `M ${fmt(points[0][0])} ${fmt(points[0][1])}`;
  for (let i = 1; i < points.length; i++) {
    d += ` L ${fmt(points[i][0])} ${fmt(points[i][1])}`;
  }
  if (closed) d += ' Z';
  return d;
}

export function sampleCircleProfile(segs = 8, rx = 0.05, ry = 0.05, cx = 0, cy = 0): Vec2Tuple[] {
  const n = clamp(Math.round(segs), 3, 32);
  const pts: Vec2Tuple[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

function sampleRectProfile(
  cx: number,
  cy: number,
  w: number,
  h: number,
  cornerRadius = 0,
  curveSegs = 4,
): Vec2Tuple[] {
  const hw = Math.max(0.002, Math.abs(w) * 0.5);
  const hh = Math.max(0.002, Math.abs(h) * 0.5);
  const r = clamp(Math.abs(cornerRadius), 0, Math.min(hw, hh) * 0.95);
  if (r < 1e-4) {
    return [
      [cx - hw, cy - hh],
      [cx + hw, cy - hh],
      [cx + hw, cy + hh],
      [cx - hw, cy + hh],
    ];
  }
  const pts: Vec2Tuple[] = [];
  const corners: Array<[number, number, number, number]> = [
    [cx + hw - r, cy - hh + r, -Math.PI / 2, 0],
    [cx + hw - r, cy + hh - r, 0, Math.PI / 2],
    [cx - hw + r, cy + hh - r, Math.PI / 2, Math.PI],
    [cx - hw + r, cy - hh + r, Math.PI, Math.PI * 1.5],
  ];
  const steps = Math.max(2, Math.round(curveSegs * 0.5));
  for (const [ox, oy, a0, a1] of corners) {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      pts.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]);
    }
  }
  return dedupeConsecutive2D(pts);
}

function computeBounds2D(subpaths: ParsedSubpath[], holes: Vec2Tuple[][]): SketchBounds2D {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const visit = (pts: Vec2Tuple[]) => {
    for (const [x, y] of pts) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  };
  for (const sp of subpaths) visit(sp.points);
  for (const h of holes) visit(h);
  if (!Number.isFinite(minX)) {
    return { minX: -0.1, minY: -0.1, maxX: 0.1, maxY: 0.1, width: 0.2, height: 0.2, cx: 0, cy: 0 };
  }
  const width = Math.max(1e-4, maxX - minX);
  const height = Math.max(1e-4, maxY - minY);
  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
  };
}

/**
 * Parses any `SvgSketchDef` into sampled 2D contours/polylines + canonical SVG path for 2D preview.
 */
export function parseSvgSketch(sketch: SvgSketchDef, polyScale = 1.0): ParsedSvgSketch {
  const s = clamp(sNum(polyScale, 1.0), 0.5, 1.6);
  const segs = clamp(Math.round(sNum(sketch.curveSegs, 6) * s), 3, 24);
  const kind = sketch.kind ?? 'path';
  const holes: Vec2Tuple[][] = [];
  const holePathDs: string[] = [];

  if (Array.isArray(sketch.holes)) {
    for (const hStr of sketch.holes) {
      if (typeof hStr !== 'string' || !hStr.trim()) continue;
      const parsedH = parseSvgPathData(hStr, segs);
      for (const sp of parsedH) {
        if (sp.points.length >= 3) {
          holes.push(ensureCW(sp.points));
          holePathDs.push(pointsToSvgPathD(sp.points, true));
        }
      }
    }
  }

  let subpaths: ParsedSubpath[] = [];
  let closed = sketch.closed ?? kind !== 'polyline';
  let svgPathD = '';

  switch (kind) {
    case 'circle': {
      const r = Math.max(0.004, Math.abs(sNum(sketch.r, 0.05)));
      const cx = sNum(sketch.cx, 0);
      const cy = sNum(sketch.cy, 0);
      const pts = sampleCircleProfile(Math.max(6, segs + 2), r, r, cx, cy);
      subpaths = [{ points: pts, closed: true }];
      closed = true;
      svgPathD = pointsToSvgPathD(pts, true);
      break;
    }
    case 'ellipse': {
      const rx = Math.max(0.004, Math.abs(sNum(sketch.rx ?? sketch.r, 0.06)));
      const ry = Math.max(0.004, Math.abs(sNum(sketch.ry ?? sketch.r, 0.04)));
      const cx = sNum(sketch.cx, 0);
      const cy = sNum(sketch.cy, 0);
      const pts = sampleCircleProfile(Math.max(6, segs + 2), rx, ry, cx, cy);
      subpaths = [{ points: pts, closed: true }];
      closed = true;
      svgPathD = pointsToSvgPathD(pts, true);
      break;
    }
    case 'rect': {
      const w = Math.max(0.005, Math.abs(sNum(sketch.w, 0.12)));
      const h = Math.max(0.005, Math.abs(sNum(sketch.h, 0.08)));
      const cx = sNum(sketch.cx, 0);
      const cy = sNum(sketch.cy, 0);
      const pts = sampleRectProfile(cx, cy, w, h, sNum(sketch.cornerRadius, 0), segs);
      subpaths = [{ points: pts, closed: true }];
      closed = true;
      svgPathD = pointsToSvgPathD(pts, true);
      break;
    }
    case 'polygon':
    case 'polyline': {
      const rawPts = Array.isArray(sketch.points)
        ? sketch.points
            .filter((pt) => Array.isArray(pt) && pt.length >= 2)
            .map((pt): Vec2Tuple => [sNum(pt[0], 0), sNum(pt[1], 0)])
        : [];
      const clean = dedupeConsecutive2D(rawPts);
      closed = sketch.closed ?? kind === 'polygon';
      if (clean.length >= 2) {
        subpaths = [{ points: clean, closed }];
        svgPathD = pointsToSvgPathD(clean, closed);
      }
      break;
    }
    case 'path':
    default: {
      const d = typeof sketch.d === 'string' ? sketch.d.trim() : '';
      if (d) {
        subpaths = parseSvgPathData(d, segs);
        if (subpaths.length > 0) {
          closed = sketch.closed ?? subpaths[0].closed;
          subpaths[0].closed = closed;
          svgPathD = subpaths.map((sp) => pointsToSvgPathD(sp.points, sp.closed)).join(' ');
        }
      }
      break;
    }
  }

  if (subpaths.length === 0) {
    const fallback = sampleCircleProfile(8, 0.05, 0.05);
    subpaths = [{ points: fallback, closed: true }];
    closed = true;
    svgPathD = pointsToSvgPathD(fallback, true);
  }

  const bounds = computeBounds2D(subpaths, holes);
  return {
    id: sketch.id,
    kind,
    subpaths,
    holes,
    closed,
    bounds,
    svgPathD,
    holePathDs,
  };
}
