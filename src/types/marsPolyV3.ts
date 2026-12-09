/**
 * "Red Shaft: Primus" — Dust3D Blended Low-Poly + Animation Engine V3 ("mars-poly-v3") Schema
 * Right-handed world meters: +Y is UP (Y = 0.0 is ground), +Z is FRONT, -X is LEFT, +X is RIGHT.
 */

export type RigKind =
  | 'biped'
  | 'quadruped'
  | 'reptile'
  | 'serpent'
  | 'bird_flying'
  | 'bird_ground'
  | 'insect_hexapod'
  | 'vegetation'
  | 'prop_static';

export type AssetCategory = 'character' | 'fauna' | 'flora' | 'prop' | 'building' | 'vehicle';

export type EmissiveAnimMode = 'blink' | 'pulse' | 'flicker' | 'strobe' | 'wave' | 'steady';

export interface EmissiveAnimConfig {
  mode: EmissiveAnimMode;
  freq: number;
  phase?: number;
  min?: number;
  max?: number;
  duty?: number;
  seed?: number;
}

export interface PrimitiveBase {
  kind:
    | 'tube'
    | 'extrude'
    | 'beveledBox'
    | 'lathe'
    | 'ellipsoid'
    | 'taperedBox'
    | 'cylinder'
    | 'cone'
    | 'box'
    | 'frond';
  part: string;
  color: string;
  topColor?: string;
  botColor?: string;
  /** Surface lighting mode: 'flat' for crisp faceted surfaces (boxes/walls/roofs/crystals), 'smooth' for curved Gouraud shading */
  shading?: 'smooth' | 'flat';
  emissive?: boolean;
  emissiveAnim?: EmissiveAnimConfig;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
}

export interface TubePoint {
  x: number;
  y: number;
  z: number;
  rx?: number;
  rz?: number;
  r?: number;
}

export interface TubePrimitive extends PrimitiveBase {
  kind: 'tube';
  smooth?: boolean;
  subdivisions?: number;
  radialSegs?: number;
  points: TubePoint[];
}

export interface ExtrudePrimitive extends PrimitiveBase {
  kind: 'extrude';
  axis?: 'x' | 'y' | 'z';
  cx?: number;
  cy?: number;
  cz?: number;
  depth: number;
  bevel?: number;
  contour: Array<[number, number]>;
  holes?: Array<Array<[number, number]>>;
}

export interface BeveledBoxPrimitive extends PrimitiveBase {
  kind: 'beveledBox';
  cx: number;
  cy: number;
  cz: number;
  sx: number;
  sy: number;
  sz: number;
  bevel?: number;
}

export interface LatheRing {
  y: number;
  rx: number;
  rz?: number;
  color?: string;
}

export interface LathePrimitive extends PrimitiveBase {
  kind: 'lathe';
  cx?: number;
  cz?: number;
  radialSegs?: number;
  rings: LatheRing[];
}

export interface EllipsoidPrimitive extends PrimitiveBase {
  kind: 'ellipsoid';
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  ry: number;
  rz: number;
  radialSegs?: number;
  heightRings?: number;
}

export interface TaperedBoxPrimitive extends PrimitiveBase {
  kind: 'taperedBox';
  cx: number;
  y0: number;
  cz: number;
  wBot: number;
  dBot: number;
  wTop: number;
  dTop: number;
  h: number;
}

export interface CylinderPrimitive extends PrimitiveBase {
  kind: 'cylinder';
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  rBot: number;
  rTop: number;
  radialSegs?: number;
}

export interface ConePrimitive extends PrimitiveBase {
  kind: 'cone';
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  r: number;
  radialSegs?: number;
}

export interface BoxPrimitive extends PrimitiveBase {
  kind: 'box';
  cx: number;
  cy: number;
  cz: number;
  sx: number;
  sy: number;
  sz: number;
}

export interface FrondPrimitive extends PrimitiveBase {
  kind: 'frond';
  x0: number;
  y0: number;
  z0: number;
  dirX: number;
  dirZ: number;
  length: number;
  width: number;
  arch?: number;
}

export type MarsPrimitive =
  | TubePrimitive
  | ExtrudePrimitive
  | BeveledBoxPrimitive
  | LathePrimitive
  | EllipsoidPrimitive
  | TaperedBoxPrimitive
  | CylinderPrimitive
  | ConePrimitive
  | BoxPrimitive
  | FrondPrimitive;

/**
 * Dust3D Node-Edge Skeleton Graph:
 * Organic body/limb nodes & edges fuse seamlessly via Smooth-Min SDF + Surface Nets into
 * ONE watertight low-poly quad mesh. Sharp detail features (eyes, horns, tusks, emissive pods)
 * set `detail: true` so they remain crisp while skinned to the exact same skeleton!
 */
export interface DustNodeDef {
  id: string;
  part: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  ryScale?: number;
  rzScale?: number;
  color: string;
  mirrored?: boolean;
  /** Keep as crisp low-poly detail attachment (eyes, horns, tusks, claws, glowing pods) instead of SDF-blending into body */
  detail?: boolean;
  emissive?: boolean;
  emissiveAnim?: EmissiveAnimConfig;
}

export interface DustEdgeDef {
  from: string;
  to: string;
  part: string;
  color?: string;
  taperCone?: boolean;
  mirrored?: boolean;
  /** Keep edge as crisp tapered detail tube (horns, tusks, antennae, sharp ears) */
  detail?: boolean;
}

export interface Dust3DGraph {
  /** Smooth-min blending radius (meters, default ~0.075) controlling how organically limbs blend into torso */
  blendRadius?: number;
  /** Target grid cells along longest axis (default 24 -> ~450-850 low-poly quads) */
  resolution?: number;
  nodes: DustNodeDef[];
  edges: DustEdgeDef[];
}

/**
 * Baked watertight low-poly blended mesh payload included in exported JSON
 * so game engines can load the exact Dust3D blended skin with zero primitive seams.
 */
export interface BakedBlendedMeshData {
  /** Interleaved xyz floats */
  positions: number[];
  /** Interleaved RGB floats (0..1) with Gouraud top/mid/bot shading */
  colors: number[];
  /** Triangle indices into positions */
  indices: number[];
  /** Quad wireframe edge index pairs [a0,b0, a1,b1, ...] for crisp quad topology visualization */
  quadEdges: number[];
  /** 4 bone indices per vertex */
  skinIndices: number[];
  /** 4 normalized bone weights per vertex */
  skinWeights: number[];
  /** Canonical V3 skeleton hierarchy */
  bones: Array<{
    name: string;
    parent: string | null;
    position: [number, number, number];
  }>;
}

export interface MarsPolyV3Asset {
  schemaVersion: 'mars-poly-v3' | 'mars-poly-v4';
  id: string;
  category: AssetCategory;
  rigKind: RigKind;
  nameId: string;
  nameEn: string;
  biome: string;
  voxelScale: number;
  occluder: boolean;
  descriptionId: string;
  descriptionEn: string;
  /** Sculpted Mars Poly V4/V3 Gouraud primitives */
  primitives: MarsPrimitive[];
  /** Optional legacy skeleton graph (kept optional for backward compatibility with older JSON imports) */
  dust3dGraph?: Dust3DGraph;
  _meta?: {
    source: 'preset' | 'ai_sculptor' | 'ai_dust3d';
    createdAt: string;
  };
}

export type ViewportDisplayMode =
  | 'gouraud'
  | 'gouraud_edges'
  | 'rig'
  | 'parts'
  | 'wireframe';

export type GouraudTonePreset = 'mars_sun' | 'neutral' | 'vibrant' | 'clay';

export interface MeshGouraudSettings {
  /** Low-poly segment density multiplier: 0.6 (Ultra Low) .. 1.5 (Smooth) */
  polyScale: number;
  /** Generic nearby-vertex normal-only blend radius in meters (0 = off, 0.005..0.35). Joint normal blend stays always active! */
  genericBlendRadius: number;
  /** Gouraud AO top/bottom gradient contrast: 0.0 (Clean Lambert, default) .. 1.4 (Rich AO) */
  gouraudContrast: number;
  /** Stylistic vertex-color lighting tint */
  tonePreset: GouraudTonePreset;
}

export const DEFAULT_MESH_GOURAUD_SETTINGS: MeshGouraudSettings = {
  polyScale: 1.0,
  genericBlendRadius: 0.1,
  gouraudContrast: 0.0,
  tonePreset: 'mars_sun',
};

export interface V3PipelineMetrics {
  primitiveCount: number;
  partCount: number;
  boneCount: number;
  triangleCount: number;
  vertexCount: number;
  emissiveCount: number;
  heightMeters: number;
  buildMs: number;
}

export type AiProviderKind = 'gemini' | 'openai_compat';

export interface AiProviderConfig {
  provider: AiProviderKind;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export const DEFAULT_AI_PROVIDER_CONFIG: AiProviderConfig = {
  provider: 'gemini',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
};

