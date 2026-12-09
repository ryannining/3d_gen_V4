import { compileDust3DGraphToV3 } from '../engine/dust3dToV3Compiler';
import type { MarsPolyV3Asset } from '../types/marsPolyV3';

/**
 * Rich, articulated untextured Gouraud presets for Red Shaft: Primus — Mars Poly V4 Engine.
 * Crisp sculpted Gouraud primitives with multi-segment articulated rigs, animated emissives,
 * fixed connected-joint normal blending, and live generic normal blend post-processing.
 */
const FAUNA_PRESETS: MarsPolyV3Asset[] = [
  // 1. Articulated Quadruped: Gnu Savana Primus
  compileDust3DGraphToV3({
    id: 'fau_wildebeest',
    nameId: 'Gnu Savana Primus',
    nameEn: 'Primus Wildebeest',
    rigKind: 'quadruped',
    biome: 'dunes',
    source: 'preset',
    descriptionId:
      'Fauna quadruped Mars V4 dengan punuk bahu melengkung, moncong panjang miring, tanduk melengkung tajam, dan 4 kaki 2-segmen.',
    descriptionEn:
      'Mars V4 low-poly Gouraud wildebeest with high shoulder hump, sloped muzzle, curved horns, and articulated 2-segment legs.',
    graph: {
      blendRadius: 0.085,
      resolution: 26,
      nodes: [
        // Arched bovine torso & high shoulder hump
        { id: 'pelvis', part: 'pelvis', x: 0, y: 0.92, z: -0.46, radius: 0.21, ryScale: 1.05, rzScale: 1.15, color: '#847E7A' },
        { id: 'spine', part: 'spine', x: 0, y: 0.96, z: -0.08, radius: 0.23, ryScale: 1.08, rzScale: 1.18, color: '#928B86' },
        { id: 'chest', part: 'chest', x: 0, y: 1.05, z: 0.30, radius: 0.28, ryScale: 1.14, rzScale: 1.12, color: '#7D7671' },
        { id: 'neck', part: 'neck', x: 0, y: 1.04, z: 0.56, radius: 0.20, ryScale: 1.15, rzScale: 1.0, color: '#6E6863' },
        // Heavy sloped wildebeest head & muzzle
        { id: 'headTop', part: 'head', x: 0, y: 1.10, z: 0.78, radius: 0.145, ryScale: 1.15, rzScale: 1.1, color: '#8E8883' },
        { id: 'muzzleMid', part: 'head', x: 0, y: 0.92, z: 0.91, radius: 0.115, ryScale: 1.12, rzScale: 1.0, color: '#7A7470' },
        { id: 'snout', part: 'head', x: 0, y: 0.76, z: 0.97, radius: 0.095, ryScale: 0.85, rzScale: 1.05, color: '#585350' },
        { id: 'jaw', part: 'jaw', x: 0, y: 0.84, z: 0.83, radius: 0.072, ryScale: 0.8, rzScale: 1.1, color: '#524D4A' },
        // Crisp detail features: Eyes, Ears, Curved Horns (mirrored -X -> +X)
        { id: 'eyeL', part: 'head', x: -0.105, y: 1.06, z: 0.84, radius: 0.026, color: '#272422', mirrored: true, detail: true },
        { id: 'earBase', part: 'head', x: -0.11, y: 1.12, z: 0.71, radius: 0.036, color: '#645E5A', mirrored: true, detail: true },
        { id: 'earTip', part: 'head', x: -0.22, y: 1.11, z: 0.67, radius: 0.014, color: '#4B4643', mirrored: true, detail: true },
        { id: 'hornBase', part: 'head', x: -0.08, y: 1.18, z: 0.76, radius: 0.044, color: '#46413E', mirrored: true, detail: true },
        { id: 'hornMid', part: 'head', x: -0.21, y: 1.19, z: 0.78, radius: 0.032, color: '#393533', mirrored: true, detail: true },
        { id: 'hornTip', part: 'head', x: -0.23, y: 1.34, z: 0.82, radius: 0.012, color: '#242120', mirrored: true, detail: true },
        // Hanging 3-segment tail
        { id: 'tail1', part: 'tail1', x: 0, y: 0.91, z: -0.68, radius: 0.055, color: '#5D5753' },
        { id: 'tail2', part: 'tail2', x: 0, y: 0.68, z: -0.76, radius: 0.044, color: '#3D3836' },
        { id: 'tail3', part: 'tail3', x: 0, y: 0.44, z: -0.79, radius: 0.052, color: '#292524' },
        // Slender articulated Front Legs (mirrored)
        { id: 'flHip', part: 'frontLeftUpper', x: -0.16, y: 0.84, z: 0.30, radius: 0.11, color: '#7A7470', mirrored: true },
        { id: 'flKnee', part: 'frontLeftLower', x: -0.16, y: 0.47, z: 0.28, radius: 0.056, color: '#6E6863', mirrored: true },
        { id: 'flAnkle', part: 'frontLeftLower', x: -0.16, y: 0.15, z: 0.28, radius: 0.042, color: '#585350', mirrored: true },
        { id: 'flHoof', part: 'frontLeftLower', x: -0.16, y: 0.045, z: 0.31, radius: 0.048, rzScale: 1.25, color: '#2D2A28', mirrored: true },
        // Slender articulated Back Legs (mirrored)
        { id: 'blHip', part: 'backLeftUpper', x: -0.155, y: 0.83, z: -0.44, radius: 0.125, color: '#7A7470', mirrored: true },
        { id: 'blKnee', part: 'backLeftLower', x: -0.16, y: 0.46, z: -0.53, radius: 0.058, color: '#6E6863', mirrored: true },
        { id: 'blAnkle', part: 'backLeftLower', x: -0.16, y: 0.15, z: -0.49, radius: 0.042, color: '#585350', mirrored: true },
        { id: 'blHoof', part: 'backLeftLower', x: -0.16, y: 0.045, z: -0.46, radius: 0.046, rzScale: 1.25, color: '#2D2A28', mirrored: true },
      ],
      edges: [
        { from: 'pelvis', to: 'spine', part: 'spine' },
        { from: 'spine', to: 'chest', part: 'chest' },
        { from: 'chest', to: 'neck', part: 'neck' },
        { from: 'neck', to: 'headTop', part: 'head' },
        { from: 'headTop', to: 'muzzleMid', part: 'head' },
        { from: 'muzzleMid', to: 'snout', part: 'head' },
        { from: 'earBase', to: 'earTip', part: 'head', taperCone: true, mirrored: true, detail: true },
        { from: 'hornBase', to: 'hornMid', part: 'head', mirrored: true, detail: true },
        { from: 'hornMid', to: 'hornTip', part: 'head', taperCone: true, mirrored: true, detail: true },
        { from: 'pelvis', to: 'tail1', part: 'tail1' },
        { from: 'tail1', to: 'tail2', part: 'tail2' },
        { from: 'tail2', to: 'tail3', part: 'tail3' },
        { from: 'flHip', to: 'flKnee', part: 'frontLeftUpper', mirrored: true },
        { from: 'flKnee', to: 'flAnkle', part: 'frontLeftLower', mirrored: true },
        { from: 'flAnkle', to: 'flHoof', part: 'frontLeftLower', mirrored: true },
        { from: 'blHip', to: 'blKnee', part: 'backLeftUpper', mirrored: true },
        { from: 'blKnee', to: 'blAnkle', part: 'backLeftLower', mirrored: true },
        { from: 'blAnkle', to: 'blHoof', part: 'backLeftLower', mirrored: true },
      ],
    },
  }),

  // 2. Dust3D-Compiled Articulated Quadruped: Serigala Pasir Primus (Same Quadruped Kind -> Shared Animations!)
  compileDust3DGraphToV3({
    id: 'fau_dune_wolf',
    nameId: 'Serigala Pasir Primus',
    nameEn: 'Primus Dune Stalker',
    rigKind: 'quadruped',
    biome: 'canyon',
    source: 'preset',
    descriptionId:
      'Variasi Quadruped bertubuh ramping dengan 3 segmen tulang punggung, ekor 3 segmen, dan mata menyala.',
    descriptionEn:
      'Articulated low-poly dune wolf sharing the exact Quadruped animation set with 3-part spine, 3-segment tail, and glowing eyes.',
    graph: {
      blendRadius: 0.075,
      resolution: 26,
      nodes: [
        { id: 'pelvis', part: 'pelvis', x: 0, y: 0.72, z: -0.4, radius: 0.165, ryScale: 0.95, rzScale: 1.15, color: '#8C6D58' },
        { id: 'spine', part: 'spine', x: 0, y: 0.75, z: -0.02, radius: 0.16, ryScale: 0.95, rzScale: 1.15, color: '#9D7B64' },
        { id: 'chest', part: 'chest', x: 0, y: 0.79, z: 0.34, radius: 0.215, ryScale: 1.05, rzScale: 1.1, color: '#5E493C' },
        { id: 'neck', part: 'neck', x: 0, y: 0.96, z: 0.54, radius: 0.135, color: '#6E5546' },
        { id: 'head', part: 'head', x: 0, y: 1.05, z: 0.7, radius: 0.145, rzScale: 1.15, color: '#9D7B64' },
        { id: 'snout', part: 'head', x: 0, y: 1.02, z: 0.92, radius: 0.072, color: '#D8C3B0' },
        { id: 'jaw', part: 'jaw', x: 0, y: 0.95, z: 0.87, radius: 0.055, rzScale: 1.35, color: '#BFA693' },
        { id: 'eyeL', part: 'head', x: -0.09, y: 1.09, z: 0.8, radius: 0.026, color: '#F59E0B', mirrored: true, detail: true, emissive: true, emissiveAnim: { mode: 'pulse', freq: 1.6, min: 0.7, max: 1.9 } },
        { id: 'earBase', part: 'head', x: -0.095, y: 1.15, z: 0.66, radius: 0.048, color: '#5E493C', mirrored: true, detail: true },
        { id: 'earTip', part: 'head', x: -0.135, y: 1.33, z: 0.64, radius: 0.014, color: '#3E3028', mirrored: true, detail: true },
        // 3-segment tail
        { id: 'tail1', part: 'tail1', x: 0, y: 0.75, z: -0.64, radius: 0.082, color: '#5E493C' },
        { id: 'tail2', part: 'tail2', x: 0, y: 0.66, z: -0.9, radius: 0.088, color: '#4A382E' },
        { id: 'tail3', part: 'tail3', x: 0, y: 0.58, z: -1.14, radius: 0.04, color: '#D8C3B0' },
        // Left Front Leg (mirrored across X=0 -> Right Front Leg)
        { id: 'flHip', part: 'frontLeftUpper', x: -0.165, y: 0.7, z: 0.34, radius: 0.092, color: '#7A5E4D', mirrored: true },
        { id: 'flKnee', part: 'frontLeftLower', x: -0.175, y: 0.39, z: 0.32, radius: 0.058, color: '#6E5546', mirrored: true },
        { id: 'flPaw', part: 'frontLeftLower', x: -0.175, y: 0.055, z: 0.37, radius: 0.058, rzScale: 1.25, color: '#D8C3B0', mirrored: true },
        // Left Back Leg (mirrored -> Right Back Leg)
        { id: 'blHip', part: 'backLeftUpper', x: -0.165, y: 0.69, z: -0.4, radius: 0.11, color: '#7A5E4D', mirrored: true },
        { id: 'blKnee', part: 'backLeftLower', x: -0.175, y: 0.38, z: -0.49, radius: 0.064, color: '#6E5546', mirrored: true },
        { id: 'blPaw', part: 'backLeftLower', x: -0.175, y: 0.055, z: -0.4, radius: 0.058, rzScale: 1.25, color: '#D8C3B0', mirrored: true },
      ],
      edges: [
        { from: 'pelvis', to: 'spine', part: 'spine' },
        { from: 'spine', to: 'chest', part: 'chest' },
        { from: 'chest', to: 'neck', part: 'neck' },
        { from: 'neck', to: 'head', part: 'head' },
        { from: 'head', to: 'snout', part: 'head' },
        { from: 'earBase', to: 'earTip', part: 'head', taperCone: true, mirrored: true, detail: true },
        { from: 'pelvis', to: 'tail1', part: 'tail1' },
        { from: 'tail1', to: 'tail2', part: 'tail2' },
        { from: 'tail2', to: 'tail3', part: 'tail3', taperCone: true },
        { from: 'flHip', to: 'flKnee', part: 'frontLeftUpper', mirrored: true },
        { from: 'flKnee', to: 'flPaw', part: 'frontLeftLower', mirrored: true },
        { from: 'blHip', to: 'blKnee', part: 'backLeftUpper', mirrored: true },
        { from: 'blKnee', to: 'blPaw', part: 'backLeftLower', mirrored: true },
      ],
    },
  }),

  // 3. Dust3D-Compiled Quadruped Variation 3: Babi Zirah Basalt
  compileDust3DGraphToV3({
    id: 'fau_iron_boar',
    nameId: 'Babi Zirah Basalt',
    nameEn: 'Basalt Ironhide Boar',
    rigKind: 'quadruped',
    biome: 'crater',
    source: 'preset',
    descriptionId:
      'Variasi Quadruped bertubuh padat bergading melengkung tajam dan kristal punggung menyala. Berbagi set animasi Quadruped yang sama dengan Gnu & Serigala.',
    descriptionEn:
      'Stout armored quadruped boar with crisp curved tusks and glowing dorsal crystals sharing the exact Quadruped animation set.',
    graph: {
      blendRadius: 0.085,
      resolution: 25,
      nodes: [
        { id: 'pelvis', part: 'pelvis', x: 0, y: 0.56, z: -0.38, radius: 0.24, color: '#5C4033' },
        { id: 'spine', part: 'spine', x: 0, y: 0.62, z: -0.02, radius: 0.28, color: '#6E4C3C' },
        { id: 'chest', part: 'chest', x: 0, y: 0.66, z: 0.34, radius: 0.31, color: '#4A3329' },
        { id: 'crest1', part: 'chest', x: 0, y: 0.94, z: 0.3, radius: 0.072, color: '#F97316', detail: true, emissive: true, emissiveAnim: { mode: 'wave', freq: 1.4, phase: 0, min: 0.4, max: 1.7 } },
        { id: 'crest2', part: 'spine', x: 0, y: 0.89, z: -0.04, radius: 0.065, color: '#F97316', detail: true, emissive: true, emissiveAnim: { mode: 'wave', freq: 1.4, phase: 1.4, min: 0.4, max: 1.7 } },
        { id: 'neck', part: 'neck', x: 0, y: 0.65, z: 0.58, radius: 0.21, color: '#4A3329' },
        { id: 'head', part: 'head', x: 0, y: 0.63, z: 0.78, radius: 0.185, color: '#5C4033' },
        { id: 'snout', part: 'head', x: 0, y: 0.56, z: 0.98, radius: 0.105, color: '#A17464' },
        { id: 'tuskBase', part: 'head', x: -0.1, y: 0.54, z: 0.89, radius: 0.036, color: '#F5EAD6', mirrored: true, detail: true },
        { id: 'tuskTip', part: 'head', x: -0.22, y: 0.74, z: 0.98, radius: 0.012, color: '#FFFDF7', mirrored: true, detail: true },
        { id: 'eyeL', part: 'head', x: -0.14, y: 0.71, z: 0.85, radius: 0.026, color: '#FB923C', mirrored: true, detail: true, emissive: true, emissiveAnim: { mode: 'steady', freq: 1, max: 1.6 } },
        { id: 'tail1', part: 'tail1', x: 0, y: 0.6, z: -0.64, radius: 0.05, color: '#3D2A22' },
        { id: 'tail2', part: 'tail2', x: 0, y: 0.52, z: -0.78, radius: 0.034, color: '#3D2A22' },
        { id: 'flHip', part: 'frontLeftUpper', x: -0.21, y: 0.48, z: 0.32, radius: 0.115, color: '#4A3329', mirrored: true },
        { id: 'flKnee', part: 'frontLeftLower', x: -0.21, y: 0.25, z: 0.32, radius: 0.075, color: '#3D2A22', mirrored: true },
        { id: 'flHoof', part: 'frontLeftLower', x: -0.21, y: 0.055, z: 0.34, radius: 0.068, color: '#1F1A18', mirrored: true },
        { id: 'blHip', part: 'backLeftUpper', x: -0.2, y: 0.47, z: -0.36, radius: 0.115, color: '#4A3329', mirrored: true },
        { id: 'blKnee', part: 'backLeftLower', x: -0.2, y: 0.24, z: -0.4, radius: 0.074, color: '#3D2A22', mirrored: true },
        { id: 'blHoof', part: 'backLeftLower', x: -0.2, y: 0.055, z: -0.36, radius: 0.066, color: '#1F1A18', mirrored: true },
      ],
      edges: [
        { from: 'pelvis', to: 'spine', part: 'spine' },
        { from: 'spine', to: 'chest', part: 'chest' },
        { from: 'chest', to: 'neck', part: 'neck' },
        { from: 'neck', to: 'head', part: 'head' },
        { from: 'head', to: 'snout', part: 'head' },
        { from: 'tuskBase', to: 'tuskTip', part: 'head', taperCone: true, mirrored: true, detail: true },
        { from: 'pelvis', to: 'tail1', part: 'tail1' },
        { from: 'tail1', to: 'tail2', part: 'tail2', taperCone: true },
        { from: 'flHip', to: 'flKnee', part: 'frontLeftUpper', mirrored: true },
        { from: 'flKnee', to: 'flHoof', part: 'frontLeftLower', mirrored: true },
        { from: 'blHip', to: 'blKnee', part: 'backLeftUpper', mirrored: true },
        { from: 'blKnee', to: 'blHoof', part: 'backLeftLower', mirrored: true },
      ],
    },
  }),

  // 4. User's canonical Mars Blink-Back Scarab (insect_hexapod with staggered emissiveAnim!)
  {
    schemaVersion: 'mars-poly-v4',
    id: 'fau_glow_scarab',
    category: 'fauna',
    rigKind: 'insect_hexapod',
    nameId: 'Kumbang Lampu Mars',
    nameEn: 'Mars Blink-Back Scarab',
    biome: 'dunes',
    voxelScale: 1.0,
    occluder: false,
    descriptionId:
      'Serangga kumbang Mars berkaki 6 dengan deretan kantong cahaya bioluminesens berkedip bergantian di punggungnya.',
    descriptionEn:
      'Six-legged Martian scarab beetle with staggered blinking bioluminescent dorsal pods.',
    _meta: { source: 'preset', createdAt: '2026-03-01T00:00:00Z' },
    primitives: [
      { kind: 'ellipsoid', part: 'thorax', cx: 0, cy: 0.2, cz: 0.08, rx: 0.16, ry: 0.11, rz: 0.15, radialSegs: 10, heightRings: 6, color: '#312E81', topColor: '#6366F1', botColor: '#1E1B4B' },
      { kind: 'ellipsoid', part: 'head', cx: 0, cy: 0.18, cz: 0.27, rx: 0.1, ry: 0.08, rz: 0.1, radialSegs: 10, heightRings: 5, color: '#1E293B', topColor: '#475569', botColor: '#0F172A' },
      { kind: 'cone', part: 'head', x0: -0.04, y0: 0.16, z0: 0.34, x1: -0.08, y1: 0.15, z1: 0.44, r: 0.022, radialSegs: 6, color: '#CBD5E1', topColor: '#F8FAFC', botColor: '#475569' },
      { kind: 'cone', part: 'head', x0: 0.04, y0: 0.16, z0: 0.34, x1: 0.08, y1: 0.15, z1: 0.44, r: 0.022, radialSegs: 6, color: '#CBD5E1', topColor: '#F8FAFC', botColor: '#475569' },
      { kind: 'ellipsoid', part: 'head', cx: -0.065, cy: 0.21, cz: 0.33, rx: 0.025, ry: 0.022, rz: 0.025, radialSegs: 7, heightRings: 4, color: '#38BDF8', topColor: '#E0F2FE', botColor: '#0284C7', emissive: true, emissiveAnim: { mode: 'pulse', freq: 1.8, phase: 0, min: 0.6, max: 1.9 } },
      { kind: 'ellipsoid', part: 'head', cx: 0.065, cy: 0.21, cz: 0.33, rx: 0.025, ry: 0.022, rz: 0.025, radialSegs: 7, heightRings: 4, color: '#38BDF8', topColor: '#E0F2FE', botColor: '#0284C7', emissive: true, emissiveAnim: { mode: 'pulse', freq: 1.8, phase: 0, min: 0.6, max: 1.9 } },
      { kind: 'ellipsoid', part: 'abdomen', cx: 0, cy: 0.23, cz: -0.18, rx: 0.2, ry: 0.145, rz: 0.26, radialSegs: 12, heightRings: 6, color: '#1E3A5F', topColor: '#38BDF8', botColor: '#0F172A' },
      // Staggered blinking bioluminescent pods along abdomen
      { kind: 'ellipsoid', part: 'abdomen', cx: 0, cy: 0.37, cz: -0.07, rx: 0.06, ry: 0.036, rz: 0.06, radialSegs: 8, heightRings: 4, color: '#38BDF8', topColor: '#E0F2FE', botColor: '#0284C7', emissive: true, emissiveAnim: { mode: 'blink', freq: 2.2, phase: 0.0, min: 0.06, max: 2.2, duty: 0.45 } },
      { kind: 'ellipsoid', part: 'abdomen', cx: 0, cy: 0.36, cz: -0.21, rx: 0.065, ry: 0.038, rz: 0.065, radialSegs: 8, heightRings: 4, color: '#FBBF24', topColor: '#FEF08A', botColor: '#D97706', emissive: true, emissiveAnim: { mode: 'blink', freq: 2.2, phase: 2.1, min: 0.06, max: 2.3, duty: 0.45 } },
      { kind: 'ellipsoid', part: 'abdomen', cx: 0, cy: 0.31, cz: -0.34, rx: 0.055, ry: 0.032, rz: 0.055, radialSegs: 8, heightRings: 4, color: '#34D399', topColor: '#A7F3D0', botColor: '#059669', emissive: true, emissiveAnim: { mode: 'flicker', freq: 3.4, phase: 4.2, min: 0.08, max: 2.4, seed: 9 } },
      // Antennae
      { kind: 'tube', part: 'antennaL', smooth: true, subdivisions: 8, radialSegs: 5, color: '#94A3B8', topColor: '#E2E8F0', botColor: '#334155', points: [{ x: -0.05, y: 0.22, z: 0.31, rx: 0.014, rz: 0.014 }, { x: -0.11, y: 0.31, z: 0.4, rx: 0.01, rz: 0.01 }, { x: -0.18, y: 0.36, z: 0.49, rx: 0.006, rz: 0.006 }] },
      { kind: 'tube', part: 'antennaR', smooth: true, subdivisions: 8, radialSegs: 5, color: '#94A3B8', topColor: '#E2E8F0', botColor: '#334155', points: [{ x: 0.05, y: 0.22, z: 0.31, rx: 0.014, rz: 0.014 }, { x: 0.11, y: 0.31, z: 0.4, rx: 0.01, rz: 0.01 }, { x: 0.18, y: 0.36, z: 0.49, rx: 0.006, rz: 0.006 }] },
      // 6 Articulated 2-segment legs (Upper + Lower)
      { kind: 'cylinder', part: 'legL1', x0: -0.13, y0: 0.18, z0: 0.14, x1: -0.25, y1: 0.16, z1: 0.22, rBot: 0.024, rTop: 0.018, radialSegs: 6, color: '#475569', topColor: '#94A3B8', botColor: '#1E293B' },
      { kind: 'cylinder', part: 'legL1Lower', x0: -0.25, y0: 0.16, z0: 0.22, x1: -0.34, y1: 0.0, z1: 0.27, rBot: 0.018, rTop: 0.011, radialSegs: 6, color: '#334155', topColor: '#64748B', botColor: '#0F172A' },
      { kind: 'cylinder', part: 'legL2', x0: -0.15, y0: 0.18, z0: 0.0, x1: -0.28, y1: 0.16, z1: 0.0, rBot: 0.025, rTop: 0.018, radialSegs: 6, color: '#475569', topColor: '#94A3B8', botColor: '#1E293B' },
      { kind: 'cylinder', part: 'legL2Lower', x0: -0.28, y0: 0.16, z0: 0.0, x1: -0.38, y1: 0.0, z1: 0.0, rBot: 0.018, rTop: 0.011, radialSegs: 6, color: '#334155', topColor: '#64748B', botColor: '#0F172A' },
      { kind: 'cylinder', part: 'legL3', x0: -0.14, y0: 0.18, z0: -0.14, x1: -0.27, y1: 0.16, z1: -0.22, rBot: 0.024, rTop: 0.018, radialSegs: 6, color: '#475569', topColor: '#94A3B8', botColor: '#1E293B' },
      { kind: 'cylinder', part: 'legL3Lower', x0: -0.27, y0: 0.16, z0: -0.22, x1: -0.36, y1: 0.0, z1: -0.29, rBot: 0.018, rTop: 0.011, radialSegs: 6, color: '#334155', topColor: '#64748B', botColor: '#0F172A' },
      { kind: 'cylinder', part: 'legR1', x0: 0.13, y0: 0.18, z0: 0.14, x1: 0.25, y1: 0.16, z1: 0.22, rBot: 0.024, rTop: 0.018, radialSegs: 6, color: '#475569', topColor: '#94A3B8', botColor: '#1E293B' },
      { kind: 'cylinder', part: 'legR1Lower', x0: 0.25, y0: 0.16, z0: 0.22, x1: 0.34, y1: 0.0, z1: 0.27, rBot: 0.018, rTop: 0.011, radialSegs: 6, color: '#334155', topColor: '#64748B', botColor: '#0F172A' },
      { kind: 'cylinder', part: 'legR2', x0: 0.15, y0: 0.18, z0: 0.0, x1: 0.28, y1: 0.16, z1: 0.0, rBot: 0.025, rTop: 0.018, radialSegs: 6, color: '#475569', topColor: '#94A3B8', botColor: '#1E293B' },
      { kind: 'cylinder', part: 'legR2Lower', x0: 0.28, y0: 0.16, z0: 0.0, x1: 0.38, y1: 0.0, z1: 0.0, rBot: 0.018, rTop: 0.011, radialSegs: 6, color: '#334155', topColor: '#64748B', botColor: '#0F172A' },
      { kind: 'cylinder', part: 'legR3', x0: 0.14, y0: 0.18, z0: -0.14, x1: 0.27, y1: 0.16, z1: -0.22, rBot: 0.024, rTop: 0.018, radialSegs: 6, color: '#475569', topColor: '#94A3B8', botColor: '#1E293B' },
      { kind: 'cylinder', part: 'legR3Lower', x0: 0.27, y0: 0.16, z0: -0.22, x1: 0.36, y1: 0.0, z1: -0.29, rBot: 0.018, rTop: 0.011, radialSegs: 6, color: '#334155', topColor: '#64748B', botColor: '#0F172A' },
    ],
  },

  // 5. Dust3D-Compiled Articulated Reptile: Komodo Kaldera (3-seg tail + articulated spine + 2-seg legs!)
  compileDust3DGraphToV3({
    id: 'fau_caldera_monitor',
    nameId: 'Komodo Kaldera',
    nameEn: 'Caldera Monitor Lizard',
    rigKind: 'reptile',
    biome: 'volcanic',
    source: 'preset',
    descriptionId:
      'Kadal raksasa low-poly menyatu dengan punggung bersegmen (pelvis-spine-chest), rahang, ekor cambuk 3 segmen, dan 4 kaki merayap 2 segmen.',
    descriptionEn:
      'Watertight blended monitor lizard with 3-segment undulating whip tail, flexing spine, and articulated 2-segment crawler legs.',
    graph: {
      blendRadius: 0.065,
      resolution: 26,
      nodes: [
        { id: 'pelvis', part: 'pelvis', x: 0, y: 0.28, z: -0.32, radius: 0.145, ryScale: 0.72, rzScale: 1.2, color: '#2F6F58' },
        { id: 'spine', part: 'spine', x: 0, y: 0.3, z: 0.0, radius: 0.16, ryScale: 0.74, rzScale: 1.2, color: '#398368' },
        { id: 'chest', part: 'chest', x: 0, y: 0.31, z: 0.32, radius: 0.155, ryScale: 0.76, rzScale: 1.1, color: '#2B624E' },
        { id: 'neck', part: 'neck', x: 0, y: 0.34, z: 0.54, radius: 0.1, color: '#398368' },
        { id: 'head', part: 'head', x: 0, y: 0.36, z: 0.72, radius: 0.11, ryScale: 0.75, rzScale: 1.35, color: '#459678' },
        { id: 'jaw', part: 'jaw', x: 0, y: 0.3, z: 0.78, radius: 0.075, ryScale: 0.55, rzScale: 1.4, color: '#C9B382' },
        { id: 'eyeL', part: 'head', x: -0.075, y: 0.41, z: 0.76, radius: 0.024, color: '#FACC15', mirrored: true, detail: true, emissive: true, emissiveAnim: { mode: 'pulse', freq: 1.2, min: 0.7, max: 1.7 } },
        // 3-segment undulating lizard tail!
        { id: 'tail1', part: 'tail1', x: 0, y: 0.25, z: -0.62, radius: 0.11, color: '#2F6F58' },
        { id: 'tail2', part: 'tail2', x: 0, y: 0.19, z: -0.98, radius: 0.074, color: '#265B48' },
        { id: 'tail3', part: 'tail3', x: 0, y: 0.13, z: -1.36, radius: 0.032, color: '#D97736' },
        // Sprawled 2-segment legs (mirrored -X -> +X)
        { id: 'flHip', part: 'frontLeftUpper', x: -0.15, y: 0.26, z: 0.3, radius: 0.068, color: '#2B624E', mirrored: true },
        { id: 'flElbow', part: 'frontLeftLower', x: -0.32, y: 0.22, z: 0.34, radius: 0.054, color: '#265B48', mirrored: true },
        { id: 'flFoot', part: 'frontLeftLower', x: -0.35, y: 0.04, z: 0.38, radius: 0.05, color: '#1E4638', mirrored: true },
        { id: 'blHip', part: 'backLeftUpper', x: -0.15, y: 0.25, z: -0.3, radius: 0.076, color: '#2B624E', mirrored: true },
        { id: 'blKnee', part: 'backLeftLower', x: -0.33, y: 0.22, z: -0.34, radius: 0.056, color: '#265B48', mirrored: true },
        { id: 'blFoot', part: 'backLeftLower', x: -0.36, y: 0.04, z: -0.3, radius: 0.05, color: '#1E4638', mirrored: true },
      ],
      edges: [
        { from: 'pelvis', to: 'spine', part: 'spine' },
        { from: 'spine', to: 'chest', part: 'chest' },
        { from: 'chest', to: 'neck', part: 'neck' },
        { from: 'neck', to: 'head', part: 'head' },
        { from: 'pelvis', to: 'tail1', part: 'tail1' },
        { from: 'tail1', to: 'tail2', part: 'tail2' },
        { from: 'tail2', to: 'tail3', part: 'tail3', taperCone: true },
        { from: 'flHip', to: 'flElbow', part: 'frontLeftUpper', mirrored: true },
        { from: 'flElbow', to: 'flFoot', part: 'frontLeftLower', mirrored: true },
        { from: 'blHip', to: 'blKnee', part: 'backLeftUpper', mirrored: true },
        { from: 'blKnee', to: 'blFoot', part: 'backLeftLower', mirrored: true },
      ],
    },
  }),

  // 6. Dust3D-Compiled Articulated Flying Bird: Elang Surya (2-segment Inner/Outer Wings + 2-seg Tail!)
  compileDust3DGraphToV3({
    id: 'fau_solar_hawk',
    nameId: 'Elang Surya',
    nameEn: 'Solar Crest Hawk',
    rigKind: 'bird_flying',
    biome: 'highlands',
    source: 'preset',
    descriptionId:
      'Burung pemangsa dengan kulit sayap menyatu halus ke dada, artikulasi sayap 2-segmen (leftWingInner → leftWingOuter), dan paruh tajam.',
    descriptionEn:
      'Blended flying raptor with 2-segment articulated inner/outer wings, crisp beak, and layered tail feathers.',
    graph: {
      blendRadius: 0.07,
      resolution: 26,
      nodes: [
        { id: 'body', part: 'body', x: 0, y: 0.56, z: -0.1, radius: 0.16, rzScale: 1.2, color: '#7C4D33' },
        { id: 'chest', part: 'chest', x: 0, y: 0.66, z: 0.14, radius: 0.185, color: '#A1623D' },
        { id: 'neck', part: 'neck', x: 0, y: 0.82, z: 0.3, radius: 0.105, color: '#E8DEC8' },
        { id: 'head', part: 'head', x: 0, y: 0.92, z: 0.4, radius: 0.115, color: '#F3ECE0' },
        { id: 'beakBase', part: 'head', x: 0, y: 0.91, z: 0.48, radius: 0.048, color: '#EAB308', detail: true },
        { id: 'beak', part: 'head', x: 0, y: 0.87, z: 0.65, radius: 0.014, color: '#CA8A04', detail: true },
        { id: 'eyeL', part: 'head', x: -0.075, y: 0.95, z: 0.47, radius: 0.022, color: '#F59E0B', mirrored: true, detail: true, emissive: true, emissiveAnim: { mode: 'steady', freq: 1, max: 1.5 } },
        { id: 'tail1', part: 'tail1', x: 0, y: 0.52, z: -0.38, radius: 0.095, ryScale: 0.38, color: '#5C3824' },
        { id: 'tail2', part: 'tail2', x: 0, y: 0.48, z: -0.68, radius: 0.115, ryScale: 0.28, color: '#E8DEC8' },
        // 2-segment Wings (Inner -> Outer, mirrored across X=0!)
        { id: 'wRoot', part: 'leftWingInner', x: -0.18, y: 0.72, z: 0.12, radius: 0.092, ryScale: 0.48, color: '#7C4D33', mirrored: true },
        { id: 'wMid', part: 'leftWingInner', x: -0.64, y: 0.82, z: 0.06, radius: 0.088, ryScale: 0.38, color: '#643C26', mirrored: true },
        { id: 'wOuter', part: 'leftWingOuter', x: -1.16, y: 0.8, z: -0.08, radius: 0.068, ryScale: 0.32, color: '#472B1B', mirrored: true },
        { id: 'wTip', part: 'leftWingOuter', x: -1.52, y: 0.75, z: -0.22, radius: 0.028, ryScale: 0.3, color: '#F59E0B', mirrored: true },
        // Talons
        { id: 'legTop', part: 'leftLeg', x: -0.1, y: 0.42, z: -0.02, radius: 0.048, color: '#D97706', mirrored: true },
        { id: 'legClaw', part: 'leftLeg', x: -0.1, y: 0.12, z: 0.04, radius: 0.042, color: '#CA8A04', mirrored: true },
      ],
      edges: [
        { from: 'body', to: 'chest', part: 'chest' },
        { from: 'chest', to: 'neck', part: 'neck' },
        { from: 'neck', to: 'head', part: 'head' },
        { from: 'beakBase', to: 'beak', part: 'head', taperCone: true, detail: true },
        { from: 'body', to: 'tail1', part: 'tail1' },
        { from: 'tail1', to: 'tail2', part: 'tail2' },
        { from: 'wRoot', to: 'wMid', part: 'leftWingInner', mirrored: true },
        { from: 'wMid', to: 'wOuter', part: 'leftWingOuter', mirrored: true },
        { from: 'wOuter', to: 'wTip', part: 'leftWingOuter', taperCone: true, mirrored: true },
        { from: 'legTop', to: 'legClaw', part: 'leftLeg', mirrored: true },
      ],
    },
  }),

];

// Flagship Mars Poly V4 Character: Dunes Ranger (16-bone Articulated Biped with Joint Normal Blend!)
const RANGER_PRIMUS_PRESET: MarsPolyV3Asset = {
  schemaVersion: 'mars-poly-v4',
  id: 'chr_primus_ranger',
  category: 'character',
  rigKind: 'biped',
  nameId: 'Ranger Primus V4',
  nameEn: 'Dunes Ranger',
  biome: 'dunes',
  voxelScale: 1.0,
  occluder: false,
  descriptionId:
    'Karakter biped 16-tulang Mars Poly V4 dengan blend normal sendi halus: tudung gurun, respirator, mata menyala, panel dada, sabuk, pelindung lutut, sepatu bot, dan ransel.',
  descriptionEn:
    'Mars Poly V4 Martian Dunes Ranger with 16-bone rig, smooth joint normal blending, pointed desert hood, breather mask, glowing eyes, chest telemetry rig, knee pads, boots, and backpack.',
  _meta: { source: 'preset', createdAt: '2026-03-01T00:00:00Z' },
    primitives: [
      // Pelvis & Utility Belt + Buckle
      { kind: 'ellipsoid', part: 'pelvis', cx: 0, cy: 0.56, cz: 0, rx: 0.145, ry: 0.085, rz: 0.125, radialSegs: 10, heightRings: 5, color: '#243028', topColor: '#37483D', botColor: '#131A15' },
      { kind: 'lathe', part: 'pelvis', cx: 0, cz: 0, radialSegs: 12, color: '#D94B26', topColor: '#F97316', botColor: '#9A2E14', rings: [{ y: 0.57, rx: 0.158, rz: 0.136 }, { y: 0.625, rx: 0.158, rz: 0.136 }] },
      { kind: 'beveledBox', part: 'pelvis', cx: 0, cy: 0.598, cz: 0.136, sx: 0.068, sy: 0.056, sz: 0.028, bevel: 0.008, color: '#D6B892', topColor: '#F3DFC1', botColor: '#8C6F4E' },
      // Lower Spine & Desert Jacket Torso
      { kind: 'lathe', part: 'spine', cx: 0, cz: 0, radialSegs: 12, color: '#7A3E24', topColor: '#A85B36', botColor: '#4A2212', rings: [{ y: 0.61, rx: 0.15, rz: 0.128 }, { y: 0.72, rx: 0.165, rz: 0.138 }, { y: 0.80, rx: 0.175, rz: 0.142 }] },
      { kind: 'lathe', part: 'torso', cx: 0, cz: 0, radialSegs: 12, color: '#8A482B', topColor: '#BC6B42', botColor: '#562916', rings: [{ y: 0.78, rx: 0.176, rz: 0.142 }, { y: 0.90, rx: 0.185, rz: 0.145 }, { y: 0.97, rx: 0.155, rz: 0.125 }] },
      // Tan Desert Collar Scarf
      { kind: 'ellipsoid', part: 'torso', cx: 0, cy: 0.965, cz: 0.01, rx: 0.148, ry: 0.048, rz: 0.135, radialSegs: 12, heightRings: 5, color: '#C8A882', topColor: '#EBD3B5', botColor: '#7D6347' },
      // Chest Harness Straps + Red-Orange Telemetry Box + Glowing Indicators
      { kind: 'tube', part: 'torso', smooth: true, subdivisions: 8, radialSegs: 6, color: '#D8BE9B', topColor: '#F5E4CA', botColor: '#8B7252', points: [{ x: -0.055, y: 0.92, z: 0.142, rx: 0.014, rz: 0.01 }, { x: -0.045, y: 0.81, z: 0.155, rx: 0.014, rz: 0.01 }, { x: -0.085, y: 0.71, z: 0.142, rx: 0.014, rz: 0.01 }] },
      { kind: 'tube', part: 'torso', smooth: true, subdivisions: 8, radialSegs: 6, color: '#D8BE9B', topColor: '#F5E4CA', botColor: '#8B7252', points: [{ x: 0.055, y: 0.92, z: 0.142, rx: 0.014, rz: 0.01 }, { x: 0.06, y: 0.81, z: 0.155, rx: 0.014, rz: 0.01 }, { x: 0.085, y: 0.71, z: 0.142, rx: 0.014, rz: 0.01 }] },
      { kind: 'beveledBox', part: 'torso', cx: 0.068, cy: 0.815, cz: 0.155, sx: 0.095, sy: 0.11, sz: 0.042, bevel: 0.01, color: '#DF4322', topColor: '#FB6B46', botColor: '#8F240F' },
      { kind: 'beveledBox', part: 'torso', cx: 0.068, cy: 0.822, cz: 0.176, sx: 0.056, sy: 0.046, sz: 0.012, bevel: 0.003, color: '#38BDF8', topColor: '#BAE6FD', botColor: '#0369A1', emissive: true, emissiveAnim: { mode: 'pulse', freq: 1.5, min: 0.5, max: 1.7 } },
      { kind: 'ellipsoid', part: 'torso', cx: 0.092, cy: 0.785, cz: 0.178, rx: 0.012, ry: 0.012, rz: 0.008, radialSegs: 6, heightRings: 4, color: '#F8FAFC', topColor: '#FFFFFF', botColor: '#94A3B8', emissive: true, emissiveAnim: { mode: 'blink', freq: 2.0, min: 0.1, max: 1.9, duty: 0.4 } },
      // Desert Field Backpack + Beacon
      { kind: 'beveledBox', part: 'backpack', cx: 0, cy: 0.84, cz: -0.21, sx: 0.22, sy: 0.26, sz: 0.14, bevel: 0.025, color: '#6E4B33', topColor: '#966A4A', botColor: '#3F281A' },
      { kind: 'beveledBox', part: 'backpack', cx: 0, cy: 0.93, cz: -0.225, sx: 0.19, sy: 0.075, sz: 0.125, bevel: 0.018, color: '#8A6042', topColor: '#B5835F', botColor: '#4E3320' },
      { kind: 'ellipsoid', part: 'backpack', cx: 0.075, cy: 1.0, cz: -0.23, rx: 0.024, ry: 0.024, rz: 0.024, radialSegs: 8, heightRings: 4, color: '#38BDF8', topColor: '#E0F2FE', botColor: '#0284C7', emissive: true, emissiveAnim: { mode: 'strobe', freq: 1.2, min: 0.08, max: 2.2 } },
      // Neck, Pointed Hood, Shadowed Face, Glowing Eyes, Respirator Mask
      { kind: 'cylinder', part: 'neck', x0: 0, y0: 0.96, z0: 0, x1: 0, y1: 1.04, z1: 0.01, rBot: 0.072, rTop: 0.068, radialSegs: 9, color: '#A3341D', topColor: '#D94B26', botColor: '#5C1B0D' },
      { kind: 'ellipsoid', part: 'head', cx: 0, cy: 1.155, cz: -0.01, rx: 0.165, ry: 0.175, rz: 0.175, radialSegs: 12, heightRings: 7, color: '#864326', topColor: '#B8653E', botColor: '#4C2211' },
      { kind: 'cone', part: 'head', x0: 0, y0: 1.24, z0: -0.09, x1: 0, y1: 1.35, z1: -0.22, r: 0.082, radialSegs: 8, color: '#74381F', topColor: '#A45735', botColor: '#411D0E' },
      { kind: 'ellipsoid', part: 'head', cx: 0, cy: 1.135, cz: 0.072, rx: 0.112, ry: 0.115, rz: 0.105, radialSegs: 10, heightRings: 6, color: '#3D1E13', topColor: '#5C3120', botColor: '#1E0D08' },
      // Glowing White Ranger Eyes
      { kind: 'beveledBox', part: 'head', cx: -0.044, cy: 1.15, cz: 0.168, sx: 0.032, sy: 0.022, sz: 0.014, bevel: 0.005, color: '#F8FAFC', topColor: '#FFFFFF', botColor: '#CBD5E1', emissive: true, emissiveAnim: { mode: 'steady', freq: 1, max: 1.7 } },
      { kind: 'beveledBox', part: 'head', cx: 0.044, cy: 1.15, cz: 0.168, sx: 0.032, sy: 0.022, sz: 0.014, bevel: 0.005, color: '#F8FAFC', topColor: '#FFFFFF', botColor: '#CBD5E1', emissive: true, emissiveAnim: { mode: 'steady', freq: 1, max: 1.7 } },
      // Blue-Slate Breather Respirator & Side Canisters
      { kind: 'ellipsoid', part: 'head', cx: 0, cy: 1.07, cz: 0.172, rx: 0.056, ry: 0.044, rz: 0.048, radialSegs: 10, heightRings: 5, color: '#475E75', topColor: '#7C9AB8', botColor: '#223142' },
      { kind: 'cylinder', part: 'head', x0: -0.04, y0: 1.06, z0: 0.17, x1: -0.105, y1: 1.045, z1: 0.195, rBot: 0.032, rTop: 0.036, radialSegs: 8, color: '#5A7692', topColor: '#92B2D1', botColor: '#2B3B4D' },
      { kind: 'cylinder', part: 'head', x0: 0.04, y0: 1.06, z0: 0.17, x1: 0.105, y1: 1.045, z1: 0.195, rBot: 0.032, rTop: 0.036, radialSegs: 8, color: '#5A7692', topColor: '#92B2D1', botColor: '#2B3B4D' },
      // Left 3-Segment Arm (Pauldron + UpperArm + Forearm + Red Cuff + Glove)
      { kind: 'ellipsoid', part: 'leftUpperArm', cx: -0.215, cy: 0.905, cz: 0, rx: 0.078, ry: 0.072, rz: 0.076, radialSegs: 10, heightRings: 5, color: '#944D2D', topColor: '#C97549', botColor: '#542815' },
      { kind: 'cylinder', part: 'leftUpperArm', x0: -0.215, y0: 0.89, z0: 0, x1: -0.245, y1: 0.72, z1: -0.01, rBot: 0.062, rTop: 0.054, radialSegs: 8, color: '#6E361E', topColor: '#9B5131', botColor: '#3E1C0E' },
      { kind: 'cylinder', part: 'leftForearm', x0: -0.245, y0: 0.72, z0: -0.01, x1: -0.265, y1: 0.56, z1: 0.015, rBot: 0.052, rTop: 0.048, radialSegs: 8, color: '#5E2D18', topColor: '#874428', botColor: '#33160B' },
      { kind: 'cylinder', part: 'leftForearm', x0: -0.262, y0: 0.585, z0: 0.01, x1: -0.268, y1: 0.545, z1: 0.018, rBot: 0.054, rTop: 0.054, radialSegs: 8, color: '#D94122', topColor: '#FB6B46', botColor: '#8F240F' },
      { kind: 'ellipsoid', part: 'leftHand', cx: -0.27, cy: 0.505, cz: 0.025, rx: 0.044, ry: 0.054, rz: 0.042, radialSegs: 8, heightRings: 5, color: '#2B1B16', topColor: '#4C332B', botColor: '#140C09' },
      // Right 3-Segment Arm (Mirror +X)
      { kind: 'ellipsoid', part: 'rightUpperArm', cx: 0.215, cy: 0.905, cz: 0, rx: 0.078, ry: 0.072, rz: 0.076, radialSegs: 10, heightRings: 5, color: '#944D2D', topColor: '#C97549', botColor: '#542815' },
      { kind: 'cylinder', part: 'rightUpperArm', x0: 0.215, y0: 0.89, z0: 0, x1: 0.245, y1: 0.72, z1: -0.01, rBot: 0.062, rTop: 0.054, radialSegs: 8, color: '#6E361E', topColor: '#9B5131', botColor: '#3E1C0E' },
      { kind: 'cylinder', part: 'rightForearm', x0: 0.245, y0: 0.72, z0: -0.01, x1: 0.265, y1: 0.56, z1: 0.015, rBot: 0.052, rTop: 0.048, radialSegs: 8, color: '#5E2D18', topColor: '#874428', botColor: '#33160B' },
      { kind: 'cylinder', part: 'rightForearm', x0: 0.262, y0: 0.585, z0: 0.01, x1: 0.268, y1: 0.545, z1: 0.018, rBot: 0.054, rTop: 0.054, radialSegs: 8, color: '#D94122', topColor: '#FB6B46', botColor: '#8F240F' },
      { kind: 'ellipsoid', part: 'rightHand', cx: 0.27, cy: 0.505, cz: 0.025, rx: 0.044, ry: 0.054, rz: 0.042, radialSegs: 8, heightRings: 5, color: '#2B1B16', topColor: '#4C332B', botColor: '#140C09' },
      // Left 3-Segment Leg (Olive Cargo Trousers + Knee Pad + Chunky Desert Boot)
      { kind: 'cylinder', part: 'leftThigh', x0: -0.095, y0: 0.55, z0: 0, x1: -0.10, y1: 0.31, z1: 0.01, rBot: 0.074, rTop: 0.064, radialSegs: 9, color: '#253329', topColor: '#3B4F40', botColor: '#131C16' },
      { kind: 'beveledBox', part: 'leftShin', cx: -0.10, cy: 0.315, cz: 0.062, sx: 0.062, sy: 0.072, sz: 0.032, bevel: 0.01, color: '#6E482E', topColor: '#9C6B47', botColor: '#3E2616' },
      { kind: 'cylinder', part: 'leftShin', x0: -0.10, y0: 0.31, z0: 0.01, x1: -0.10, y1: 0.12, z1: 0, rBot: 0.062, rTop: 0.056, radialSegs: 9, color: '#1F2B23', topColor: '#324438', botColor: '#101712' },
      { kind: 'beveledBox', part: 'leftFoot', cx: -0.10, cy: 0.068, cz: 0.038, sx: 0.105, sy: 0.095, sz: 0.165, bevel: 0.018, color: '#6E3F24', topColor: '#9C5E3A', botColor: '#3B1F10' },
      { kind: 'beveledBox', part: 'leftFoot', cx: -0.10, cy: 0.016, cz: 0.042, sx: 0.112, sy: 0.032, sz: 0.174, bevel: 0.008, color: '#241814', topColor: '#3B2822', botColor: '#0F0907' },
      // Right 3-Segment Leg (Mirror +X)
      { kind: 'cylinder', part: 'rightThigh', x0: 0.095, y0: 0.55, z0: 0, x1: 0.10, y1: 0.31, z1: 0.01, rBot: 0.074, rTop: 0.064, radialSegs: 9, color: '#253329', topColor: '#3B4F40', botColor: '#131C16' },
      { kind: 'beveledBox', part: 'rightShin', cx: 0.10, cy: 0.315, cz: 0.062, sx: 0.062, sy: 0.072, sz: 0.032, bevel: 0.01, color: '#6E482E', topColor: '#9C6B47', botColor: '#3E2616' },
      { kind: 'cylinder', part: 'rightShin', x0: 0.10, y0: 0.31, z0: 0.01, x1: 0.10, y1: 0.12, z1: 0, rBot: 0.062, rTop: 0.056, radialSegs: 9, color: '#1F2B23', topColor: '#324438', botColor: '#101712' },
      { kind: 'beveledBox', part: 'rightFoot', cx: 0.10, cy: 0.068, cz: 0.038, sx: 0.105, sy: 0.095, sz: 0.165, bevel: 0.018, color: '#6E3F24', topColor: '#9C5E3A', botColor: '#3B1F10' },
      { kind: 'beveledBox', part: 'rightFoot', cx: 0.10, cy: 0.016, cz: 0.042, sx: 0.112, sy: 0.032, sz: 0.174, bevel: 0.008, color: '#241814', topColor: '#3B2822', botColor: '#0F0907' },
    ],
};

const VALKYRIE_HORNED_PRESET: MarsPolyV3Asset = {
  schemaVersion: 'mars-poly-v4',
  id: 'chr_horned_valkyrie_cad',
  category: 'character',
  rigKind: 'biped',
  nameId: 'Ksatria Tanduk Bersayap (SVG-CAD)',
  nameEn: 'Horned Winged Valkyrie (SVG-CAD)',
  biome: 'citadel',
  voxelScale: 1.0,
  occluder: false,
  descriptionId:
    'Showcase Hybrid SVG-CAD: tanduk spiral pakai svgSweep + scale/twist per titik, sayap pakai svgExtrude berlubang, helm pakai svgRevolve, duri punggung pakai array, dan simetri lengan/kaki/sayap/tanduk pakai mirror X.',
  descriptionEn:
    'Hybrid SVG-CAD showcase: spiral horns via svgSweep with per-point scale and twist, cutout wings via svgExtrude, helmet dome via svgRevolve, dorsal fins via linear array, and full X-axis mirror symmetry.',
  _meta: { source: 'preset', createdAt: '2026-03-02T00:00:00Z' },
  sketches: [
    {
      id: 'horn_section',
      label: 'Penampang Tanduk (Hex Ridge)',
      kind: 'path',
      closed: true,
      d: 'M 0.036 0 L 0.020 0.028 L -0.024 0.024 L -0.038 0 L -0.024 -0.024 L 0.020 -0.028 Z',
    },
    {
      id: 'wing_primary',
      label: 'Siluet Sayap Utama (Extrude + Lubang)',
      kind: 'path',
      closed: true,
      curveSegs: 6,
      d: 'M 0 0 C 0.14 0.14 0.34 0.25 0.56 0.34 C 0.48 0.17 0.42 0.08 0.46 0.01 C 0.35 -0.03 0.28 -0.10 0.31 -0.18 C 0.19 -0.15 0.10 -0.12 0 -0.15 Z',
      holes: ['M 0.14 0.04 L 0.31 0.13 L 0.26 0.03 L 0.14 -0.01 Z'],
    },
    {
      id: 'wing_feather_lower',
      label: 'Bulu Sayap Bawah',
      kind: 'path',
      closed: true,
      curveSegs: 5,
      d: 'M 0 0 C 0.12 0.02 0.28 -0.02 0.40 -0.10 C 0.29 -0.14 0.16 -0.15 0 -0.09 Z',
    },
    {
      id: 'helm_dome',
      label: 'Profil Kubah Helm (Revolve)',
      kind: 'path',
      closed: false,
      curveSegs: 6,
      d: 'M 0.13 0.00 L 0.155 0.07 Q 0.165 0.18 0.12 0.26 Q 0.065 0.31 0.004 0.32',
    },
    {
      id: 'helm_crest',
      label: 'Jambul Helm (Extrude)',
      kind: 'path',
      closed: true,
      curveSegs: 5,
      d: 'M 0.02 0 Q 0.11 0.11 0.01 0.20 Q -0.08 0.16 -0.14 0.04 L -0.06 0 Z',
    },
    {
      id: 'dorsal_fin',
      label: 'Sirip Punggung (Array)',
      kind: 'path',
      closed: true,
      d: 'M 0 0 L -0.09 0.035 L -0.02 0.065 L 0.02 0.015 Z',
    },
  ],
  primitives: [
    // Pelvis & Cuirass Core
    { kind: 'ellipsoid', part: 'pelvis', cx: 0, cy: 0.56, cz: 0, rx: 0.14, ry: 0.085, rz: 0.12, radialSegs: 10, heightRings: 5, color: '#273040', topColor: '#3E4C63', botColor: '#131822' },
    { kind: 'lathe', part: 'pelvis', cx: 0, cz: 0, radialSegs: 12, color: '#C88D3B', topColor: '#F3C677', botColor: '#7A4F17', rings: [{ y: 0.565, rx: 0.155, rz: 0.132 }, { y: 0.62, rx: 0.155, rz: 0.132 }] },
    { kind: 'lathe', part: 'spine', cx: 0, cz: 0, radialSegs: 12, color: '#334155', topColor: '#64748B', botColor: '#1E293B', rings: [{ y: 0.61, rx: 0.142, rz: 0.122 }, { y: 0.72, rx: 0.158, rz: 0.134 }, { y: 0.80, rx: 0.172, rz: 0.144 }] },
    { kind: 'lathe', part: 'torso', cx: 0, cz: 0, radialSegs: 12, color: '#475569', topColor: '#94A3B8', botColor: '#1E293B', rings: [{ y: 0.78, rx: 0.175, rz: 0.146 }, { y: 0.90, rx: 0.192, rz: 0.152 }, { y: 0.98, rx: 0.152, rz: 0.126 }] },
    { kind: 'beveledBox', part: 'torso', cx: 0, cy: 0.86, cz: 0.148, sx: 0.11, sy: 0.12, sz: 0.04, bevel: 0.012, color: '#C88D3B', topColor: '#F3C677', botColor: '#7A4F17' },
    { kind: 'beveledBox', part: 'torso', cx: 0, cy: 0.86, cz: 0.172, sx: 0.044, sy: 0.052, sz: 0.014, bevel: 0.004, color: '#38BDF8', topColor: '#E0F2FE', botColor: '#0284C7', emissive: true, emissiveAnim: { mode: 'pulse', freq: 1.6, min: 0.45, max: 1.8 } },

    // Neck & Revolved Knight Helmet Dome (svgRevolve!)
    { kind: 'cylinder', part: 'neck', x0: 0, y0: 0.96, z0: 0, x1: 0, y1: 1.04, z1: 0, rBot: 0.068, rTop: 0.064, radialSegs: 8, color: '#1E293B', topColor: '#475569', botColor: '#0F172A' },
    {
      kind: 'svgRevolve',
      id: 'helmet_dome',
      part: 'head',
      sketchId: 'helm_dome',
      axis: 'y',
      cx: 0,
      cy: 1.02,
      cz: -0.005,
      radialSegs: 14,
      color: '#475569',
      topColor: '#CBD5E1',
      botColor: '#1E293B',
    },
    // Extruded Helmet Crest Fin (svgExtrude!)
    {
      kind: 'svgExtrude',
      id: 'helmet_crest_fin',
      part: 'head',
      sketchId: 'helm_crest',
      axis: 'x',
      cx: 0,
      cy: 1.24,
      cz: -0.02,
      depth: 0.022,
      bevel: 0.004,
      taper: 0.72,
      shading: 'flat',
      color: '#C88D3B',
      topColor: '#FDE68A',
      botColor: '#78350F',
    },
    // Glowing Visor Slit
    { kind: 'beveledBox', part: 'head', cx: 0, cy: 1.145, cz: 0.145, sx: 0.125, sy: 0.024, sz: 0.028, bevel: 0.005, color: '#38BDF8', topColor: '#E0F2FE', botColor: '#0369A1', emissive: true, emissiveAnim: { mode: 'steady', freq: 1, max: 1.9 } },

    // Curved Twisted Left Horn via svgSweep + per-point scale & twist!
    {
      kind: 'svgSweep',
      id: 'horn_left',
      part: 'head',
      profileId: 'horn_section',
      profileScale: 1.0,
      smooth: true,
      subdivisions: 16,
      color: '#D4A559',
      topColor: '#FDE68A',
      botColor: '#5C3A12',
      pathPoints: [
        { x: -0.125, y: 1.20, z: 0.02, scale: 1.15, twist: 0.0 },
        { x: -0.235, y: 1.26, z: 0.05, scale: 0.92, twist: 0.45 },
        { x: -0.315, y: 1.37, z: -0.01, scale: 0.68, twist: 0.95 },
        { x: -0.325, y: 1.49, z: -0.10, scale: 0.44, twist: 1.50 },
        { x: -0.270, y: 1.59, z: -0.04, scale: 0.22, twist: 2.05 },
        { x: -0.225, y: 1.66, z: 0.05, scale: 0.04, twist: 2.55 },
      ],
    },
    // Mirror Left Horn -> Exact Symmetrical Right Horn!
    {
      kind: 'mirror',
      id: 'horn_right',
      sourceId: 'horn_left',
      axis: 'x',
      part: 'head',
      color: '#D4A559',
    },

    // Left Wing Assembly via svgExtrude (Primary Cutout Wing + Lower Feather)
    {
      kind: 'svgExtrude',
      id: 'wing_left_top',
      groupId: 'wing_left_group',
      part: 'backpack',
      sketchId: 'wing_primary',
      axis: 'z',
      cx: -0.09,
      cy: 0.91,
      cz: -0.17,
      depth: 0.024,
      bevel: 0.005,
      taper: 0.78,
      shading: 'flat',
      transform: { rot: [0.06, 2.78, -0.08] },
      color: '#B87B2D',
      topColor: '#F5D08A',
      botColor: '#694012',
    },
    {
      kind: 'svgExtrude',
      id: 'wing_left_bot',
      groupId: 'wing_left_group',
      part: 'backpack',
      sketchId: 'wing_feather_lower',
      axis: 'z',
      cx: -0.09,
      cy: 0.79,
      cz: -0.175,
      depth: 0.018,
      bevel: 0.003,
      shading: 'flat',
      transform: { rot: [0.08, 2.74, -0.12] },
      color: '#64748B',
      topColor: '#CBD5E1',
      botColor: '#1E293B',
    },
    // Mirror Entire Left Wing Group -> Right Wing!
    {
      kind: 'mirror',
      id: 'wing_right_group',
      sourceId: 'wing_left_group',
      axis: 'x',
      part: 'backpack',
      color: '#B87B2D',
    },

    // Dorsal Spine Fin Seed + Linear Array (4 descending armor fins!)
    {
      kind: 'svgExtrude',
      id: 'dorsal_fin_seed',
      part: 'backpack',
      sketchId: 'dorsal_fin',
      axis: 'x',
      cx: 0,
      cy: 0.92,
      cz: -0.16,
      depth: 0.022,
      bevel: 0.004,
      shading: 'flat',
      color: '#C88D3B',
      topColor: '#FDE68A',
      botColor: '#6E4514',
    },
    {
      kind: 'array',
      sourceId: 'dorsal_fin_seed',
      mode: 'linear',
      count: 3,
      stepPos: [0, -0.078, -0.008],
      stepScale: 0.88,
      part: 'backpack',
      color: '#C88D3B',
    },

    // Left 3-Segment Armored Arm (grouped so ONE mirror creates the Right Arm & flips bone names!)
    { kind: 'ellipsoid', groupId: 'arm_left_group', part: 'leftUpperArm', cx: -0.225, cy: 0.91, cz: 0, rx: 0.084, ry: 0.074, rz: 0.082, radialSegs: 10, heightRings: 5, color: '#C88D3B', topColor: '#F3C677', botColor: '#7A4F17' },
    { kind: 'cylinder', groupId: 'arm_left_group', part: 'leftUpperArm', x0: -0.22, y0: 0.89, z0: 0, x1: -0.25, y1: 0.72, z1: -0.01, rBot: 0.058, rTop: 0.05, radialSegs: 8, color: '#334155', topColor: '#64748B', botColor: '#1E293B' },
    { kind: 'cylinder', groupId: 'arm_left_group', part: 'leftForearm', x0: -0.25, y0: 0.72, z0: -0.01, x1: -0.27, y1: 0.55, z1: 0.015, rBot: 0.052, rTop: 0.048, radialSegs: 8, color: '#475569', topColor: '#94A3B8', botColor: '#1E293B' },
    { kind: 'ellipsoid', groupId: 'arm_left_group', part: 'leftHand', cx: -0.275, cy: 0.50, cz: 0.025, rx: 0.044, ry: 0.052, rz: 0.042, radialSegs: 8, heightRings: 5, color: '#1E293B', topColor: '#475569', botColor: '#0F172A' },
    {
      kind: 'mirror',
      id: 'arm_right_group',
      sourceId: 'arm_left_group',
      axis: 'x',
      autoFlipPartSide: true,
      part: 'rightUpperArm',
      color: '#475569',
    },

    // Left 3-Segment Armored Leg (grouped so ONE mirror creates the Right Leg & flips bone names!)
    { kind: 'cylinder', groupId: 'leg_left_group', part: 'leftThigh', x0: -0.095, y0: 0.55, z0: 0, x1: -0.10, y1: 0.31, z1: 0.01, rBot: 0.072, rTop: 0.062, radialSegs: 9, color: '#273040', topColor: '#475569', botColor: '#111827' },
    { kind: 'beveledBox', groupId: 'leg_left_group', part: 'leftShin', cx: -0.10, cy: 0.315, cz: 0.062, sx: 0.062, sy: 0.074, sz: 0.032, bevel: 0.01, color: '#C88D3B', topColor: '#F3C677', botColor: '#7A4F17' },
    { kind: 'cylinder', groupId: 'leg_left_group', part: 'leftShin', x0: -0.10, y0: 0.31, z0: 0.01, x1: -0.10, y1: 0.12, z1: 0, rBot: 0.06, rTop: 0.054, radialSegs: 9, color: '#334155', topColor: '#64748B', botColor: '#1E293B' },
    { kind: 'beveledBox', groupId: 'leg_left_group', part: 'leftFoot', cx: -0.10, cy: 0.065, cz: 0.038, sx: 0.102, sy: 0.092, sz: 0.165, bevel: 0.018, color: '#475569', topColor: '#94A3B8', botColor: '#1E293B' },
    {
      kind: 'mirror',
      id: 'leg_right_group',
      sourceId: 'leg_left_group',
      axis: 'x',
      autoFlipPartSide: true,
      part: 'rightThigh',
      color: '#475569',
    },
  ],
};

export const V3_PRESET_ASSETS: MarsPolyV3Asset[] = [
  VALKYRIE_HORNED_PRESET,
  RANGER_PRIMUS_PRESET,
  ...FAUNA_PRESETS,
];

