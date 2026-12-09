import * as THREE from 'three';
import type {
  AssetCategory,
  Dust3DGraph,
  DustEdgeDef,
  DustNodeDef,
  MarsPolyV3Asset,
  MarsPrimitive,
  RigKind,
} from '../types/marsPolyV3';
import { V3_RIG_TAXONOMY } from './v3RigTaxonomy';

function deriveGouraudHexTriplet(baseHex: string): {
  color: string;
  topColor: string;
  botColor: string;
} {
  const base = new THREE.Color(baseHex || '#7C8594');
  const top = base.clone().offsetHSL(0.012, -0.05, 0.17);
  const bot = base.clone().offsetHSL(-0.012, 0.06, -0.17);
  return {
    color: `#${base.getHexString().toUpperCase()}`,
    topColor: `#${top.getHexString().toUpperCase()}`,
    botColor: `#${bot.getHexString().toUpperCase()}`,
  };
}

function mirrorPartName(part: string, rigKind: RigKind): string {
  const map = V3_RIG_TAXONOMY[rigKind]?.mirrorMap ?? {};
  return map[part] ?? part;
}

/**
 * Dust3D Skeleton-First Compiler:
 * Transforms a Dust3D Node (sphere) + Edge (line) + Symmetry graph into a 100% compliant
 * Red Shaft: Primus `mars-poly-v3` untextured Gouraud asset.
 *
 * How Dust3D logic maps to mars-poly-v3:
 * 1. X-Symmetry Mirroring: Any node/edge with `mirrored: true` and |x| > 0.015 mirrors across X=0
 *    (-X Left <-> +X Right) and automatically maps its bone `part` name (e.g., frontLeftLeg -> frontRightLeg).
 * 2. Ground Alignment: Automatically shifts all nodes so lowest foot/paw touches Y = 0.0.
 * 3. Edge Sweeping -> Oriented tapered `cylinder` or `cone` primitives linking Node A -> Node B.
 * 4. Joint Envelopes -> Smooth Gouraud `ellipsoid` hulls at each Node matching radius/proportion.
 * 5. Gouraud Shading -> Automatic topColor (sunlit) / color / botColor (shaded underside) gradients.
 */
export function compileDust3DGraphToV3(params: {
  id: string;
  nameId: string;
  nameEn: string;
  rigKind: RigKind;
  category?: AssetCategory;
  biome: string;
  descriptionId: string;
  descriptionEn: string;
  graph: Dust3DGraph;
  source?: 'preset' | 'ai_dust3d';
}): MarsPolyV3Asset {
  const { rigKind, graph } = params;

  const expandedNodes: DustNodeDef[] = [];
  const mirrorNodeId = new Map<string, string>();

  for (const n of graph.nodes) {
    expandedNodes.push({ ...n });
    if (n.mirrored && Math.abs(n.x) > 0.015) {
      const mId = `${n.id}__R`;
      mirrorNodeId.set(n.id, mId);
      expandedNodes.push({
        ...n,
        id: mId,
        x: -n.x,
        part: mirrorPartName(n.part, rigKind),
        mirrored: false,
      });
    }
  }

  const expandedEdges: DustEdgeDef[] = [];
  for (const e of graph.edges) {
    expandedEdges.push({ ...e });
    const mFrom = mirrorNodeId.get(e.from);
    const mTo = mirrorNodeId.get(e.to);
    if (e.mirrored || mFrom || mTo) {
      if (mFrom || mTo) {
        expandedEdges.push({
          ...e,
          from: mFrom ?? e.from,
          to: mTo ?? e.to,
          part: mirrorPartName(e.part, rigKind),
          mirrored: false,
        });
      }
    }
  }

  // Ground to Y = 0.0
  let minY = Infinity;
  for (const n of expandedNodes) {
    const ry = n.radius * (n.ryScale ?? 1);
    minY = Math.min(minY, n.y - ry);
  }
  if (!Number.isFinite(minY)) minY = 0;
  for (const n of expandedNodes) {
    n.y = Number((n.y - minY).toFixed(4));
  }

  const nodeMap = new Map<string, DustNodeDef>();
  for (const n of expandedNodes) nodeMap.set(n.id, n);

  const primitives: MarsPrimitive[] = [];

  // Identify sharp taper-tip nodes (ears, horns, tusks, beaks, tail tips) so we never place a ball on sharp points
  const taperTipIds = new Set<string>();
  for (const e of expandedEdges) {
    const a = nodeMap.get(e.from);
    const b = nodeMap.get(e.to);
    if (!a || !b) continue;
    if (e.taperCone || b.radius < a.radius * 0.35) {
      taperTipIds.add(b.id);
    }
  }

  // Convert Dust3D Nodes (spheres) -> Gouraud ellipsoids (skipping sharp cone tips)
  for (const n of expandedNodes) {
    if (taperTipIds.has(n.id) && !n.emissive) continue;
    const grad = deriveGouraudHexTriplet(n.color);
    const rx = Math.max(0.012, n.radius);
    const ry = Math.max(0.012, n.radius * (n.ryScale ?? 1));
    const rz = Math.max(0.012, n.radius * (n.rzScale ?? 1));
    primitives.push({
      kind: 'ellipsoid',
      part: n.part,
      cx: Number(n.x.toFixed(4)),
      cy: Number(n.y.toFixed(4)),
      cz: Number(n.z.toFixed(4)),
      rx: Number(rx.toFixed(4)),
      ry: Number(ry.toFixed(4)),
      rz: Number(rz.toFixed(4)),
      radialSegs: rx > 0.14 ? 10 : 8,
      heightRings: rx > 0.14 ? 6 : 5,
      color: grad.color,
      topColor: grad.topColor,
      botColor: grad.botColor,
      ...(n.emissive ? { emissive: true } : {}),
      ...(n.emissiveAnim ? { emissiveAnim: n.emissiveAnim } : {}),
    });
  }

  // Convert Dust3D Edges (lines connecting nodes) -> Oriented Cylinders or Cones
  for (const e of expandedEdges) {
    const a = nodeMap.get(e.from);
    const b = nodeMap.get(e.to);
    if (!a || !b) continue;
    const grad = deriveGouraudHexTriplet(e.color ?? a.color);
    const dist = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (dist < 0.008) continue;

    if (e.taperCone || b.radius < a.radius * 0.35) {
      primitives.push({
        kind: 'cone',
        part: e.part || b.part,
        x0: Number(a.x.toFixed(4)),
        y0: Number(a.y.toFixed(4)),
        z0: Number(a.z.toFixed(4)),
        x1: Number(b.x.toFixed(4)),
        y1: Number(b.y.toFixed(4)),
        z1: Number(b.z.toFixed(4)),
        r: Number(Math.max(0.01, a.radius * 0.92).toFixed(4)),
        radialSegs: 7,
        color: grad.color,
        topColor: grad.topColor,
        botColor: grad.botColor,
      });
    } else {
      primitives.push({
        kind: 'cylinder',
        part: e.part || a.part,
        x0: Number(a.x.toFixed(4)),
        y0: Number(a.y.toFixed(4)),
        z0: Number(a.z.toFixed(4)),
        x1: Number(b.x.toFixed(4)),
        y1: Number(b.y.toFixed(4)),
        z1: Number(b.z.toFixed(4)),
        rBot: Number(Math.max(0.01, a.radius * 0.92).toFixed(4)),
        rTop: Number(Math.max(0.01, b.radius * 0.92).toFixed(4)),
        radialSegs: Math.max(a.radius, b.radius) > 0.14 ? 9 : 7,
        color: grad.color,
        topColor: grad.topColor,
        botColor: grad.botColor,
      });
    }
  }

  return {
    schemaVersion: 'mars-poly-v4',
    id: params.id,
    category: params.category ?? (rigKind === 'vegetation' ? 'flora' : rigKind === 'prop_static' ? 'prop' : rigKind === 'biped' ? 'character' : 'fauna'),
    rigKind,
    nameId: params.nameId,
    nameEn: params.nameEn,
    biome: params.biome,
    voxelScale: 1.0,
    occluder: false,
    descriptionId: params.descriptionId,
    descriptionEn: params.descriptionEn,
    primitives,
    _meta: {
      source: params.source ?? 'preset',
      createdAt: new Date().toISOString(),
    },
  };
}
