import * as THREE from 'three';
import {
  DEFAULT_MESH_GOURAUD_SETTINGS,
  type EmissiveAnimConfig,
  type GouraudTonePreset,
  type MarsPolyV3Asset,
  type MarsPrimitive,
  type MeshGouraudSettings,
  type SelectedPrimitiveInfo,
  type V3PipelineMetrics,
  type ViewportDisplayMode,
} from '../types/marsPolyV3';
import {
  applyGouraudGradient,
  buildMarsPrimitiveGeometry,
  normalizeMarsPrimitive,
  resolveGouraudColors,
  resolvePrimitiveShading,
  sanitizeBufferGeometry,
} from './gouraudPrimitives';
import {
  applyTransformToGeometry,
  buildSketchMap,
  buildSvgExtrudeGeometry,
  buildSvgRevolveGeometry,
  buildSvgSweepGeometry,
  evaluateModifierPrimitive,
  isModifierPrimitive,
  isSvgCadGeometryPrimitive,
  type EvaluatedCadItem,
} from './svgCadCompiler';
import { applyV3NormalPostProcess } from './v3NormalPostProcess';
import { V3_RIG_TAXONOMY, type PivotAnchor } from './v3RigTaxonomy';

export interface EmissiveLightHandle {
  material: THREE.MeshLambertMaterial;
  baseEmissive: THREE.Color;
  anim: EmissiveAnimConfig;
}

export interface CompiledV3Rig {
  asset: MarsPolyV3Asset;
  rootGroup: THREE.Group;
  exportGroup: THREE.Group;
  motionRoot: THREE.Group;
  skeleton: THREE.Skeleton;
  rootBone: THREE.Bone;
  boneMap: Map<string, THREE.Bone>;
  detailMeshes: Array<{
    mesh: THREE.Mesh;
    edgeLines: THREE.LineSegments;
    selectLines: THREE.LineSegments;
    gouraudMat: THREE.MeshLambertMaterial;
    partMat: THREE.MeshLambertMaterial;
    wireMat: THREE.MeshBasicMaterial;
    isEmissive: boolean;
    primitiveIndex: number;
    originPrimitiveIndex?: number;
  }>;
  emissiveHandles: EmissiveLightHandle[];
  skeletonHelper: THREE.SkeletonHelper;
  heightScale: number;
  boundsSize: THREE.Vector3;
  boundsCenter: THREE.Vector3;
  metrics: V3PipelineMetrics;
}

function deterministicNoise(t: number, seed: number): number {
  const x = Math.sin(t * 17.31 + seed * 31.7) * 43758.5453;
  const f1 = x - Math.floor(x);
  const y = Math.sin(t * 43.17 + seed * 11.3) * 19283.2341;
  const f2 = y - Math.floor(y);
  return f1 * 0.65 + f2 * 0.35;
}

export function evaluateEmissiveAnim(anim: EmissiveAnimConfig, t: number): number {
  const freq = Math.max(0.1, anim.freq || 1.5);
  const phase = anim.phase ?? 0;
  const minVal = anim.min ?? 0.08;
  const maxVal = anim.max ?? 1.8;
  const duty = THREE.MathUtils.clamp(anim.duty ?? 0.45, 0.05, 0.95);
  const seed = anim.seed ?? 1;

  const omega = t * freq * Math.PI * 2 + phase;
  const cycle = (((t * freq + phase / (Math.PI * 2)) % 1) + 1) % 1;

  let factor = 1;
  switch (anim.mode) {
    case 'steady':
      factor = 1;
      break;
    case 'pulse':
      factor = 0.5 + 0.5 * Math.sin(omega);
      break;
    case 'wave':
      factor = Math.pow(0.5 + 0.5 * Math.sin(omega), 1.6);
      break;
    case 'blink':
      factor = cycle < duty ? 1 : 0;
      break;
    case 'strobe':
      factor = cycle < 0.14 || (cycle > 0.22 && cycle < 0.34) ? 1 : 0;
      break;
    case 'flicker': {
      const n = deterministicNoise(Math.floor(t * freq * 5), seed);
      factor = n > 0.32 ? 0.55 + n * 0.45 : n * 0.35;
      break;
    }
    default:
      factor = 0.5 + 0.5 * Math.sin(omega);
  }
  return THREE.MathUtils.lerp(minVal, maxVal, factor);
}

export function updateCompiledEmissives(rig: CompiledV3Rig, elapsedSec: number): void {
  for (const h of rig.emissiveHandles) {
    h.material.emissiveIntensity = evaluateEmissiveAnim(h.anim, elapsedSec);
  }
}

function isFiniteBox3(box: THREE.Box3 | null | undefined): box is THREE.Box3 {
  if (!box || box.isEmpty()) return false;
  return (
    Number.isFinite(box.min.x) &&
    Number.isFinite(box.min.y) &&
    Number.isFinite(box.min.z) &&
    Number.isFinite(box.max.x) &&
    Number.isFinite(box.max.y) &&
    Number.isFinite(box.max.z)
  );
}

function computePivotFromBounds(box: THREE.Box3, anchor: PivotAnchor): THREE.Vector3 {
  if (!isFiniteBox3(box)) return new THREE.Vector3(0, 0.5, 0);
  const c = new THREE.Vector3();
  box.getCenter(c);
  switch (anchor) {
    case 'top':
      return new THREE.Vector3(c.x, box.max.y - (box.max.y - box.min.y) * 0.08, c.z);
    case 'bottom':
      return new THREE.Vector3(c.x, box.min.y + (box.max.y - box.min.y) * 0.06, c.z);
    case 'front':
      return new THREE.Vector3(c.x, c.y, box.max.z - (box.max.z - box.min.z) * 0.08);
    case 'back':
      return new THREE.Vector3(c.x, c.y, box.min.z + (box.max.z - box.min.z) * 0.08);
    case 'innerX': {
      const innerX = Math.abs(box.min.x) < Math.abs(box.max.x) ? box.min.x : box.max.x;
      return new THREE.Vector3(innerX, c.y, c.z);
    }
    default:
      return c;
  }
}

function applyToneAndContrast(
  prim: MarsPrimitive,
  tonePreset: GouraudTonePreset,
  contrast: number,
): MarsPrimitive {
  if (prim.emissive) return prim;

  const k = THREE.MathUtils.clamp(contrast, 0, 1.5);
  const resolved = resolveGouraudColors(prim.color, prim.topColor, prim.botColor);
  const mid = resolved.mid.clone();
  let top = resolved.top.clone();
  let bot = resolved.bot.clone();

  if (tonePreset === 'clay') {
    mid.set('#9E9990');
    top.set('#CFCAC1');
    bot.set('#635F58');
  } else if (tonePreset === 'vibrant') {
    const hsl = { h: 0, s: 0, l: 0 };
    mid.getHSL(hsl);
    mid.setHSL(hsl.h, Math.min(1, hsl.s * 1.24 + 0.05), hsl.l);
    top = mid.clone().offsetHSL(0.012, -0.02, 0.18);
    bot = mid.clone().offsetHSL(-0.012, 0.06, -0.19);
  } else if (tonePreset === 'mars_sun') {
    top = top.clone().offsetHSL(0.012, -0.02, 0.02);
    bot = bot.clone().offsetHSL(-0.014, 0.04, -0.02);
  } else if (tonePreset === 'neutral') {
    const hsl = { h: 0, s: 0, l: 0 };
    mid.getHSL(hsl);
    top = new THREE.Color().setHSL(hsl.h, hsl.s, Math.min(1, hsl.l + 0.14));
    bot = new THREE.Color().setHSL(hsl.h, hsl.s, Math.max(0, hsl.l - 0.15));
  }

  // Scale top & bot deviation from mid by gouraudContrast
  const lerpUnclamped = (base: THREE.Color, target: THREE.Color, factor: number) =>
    new THREE.Color(
      THREE.MathUtils.clamp(base.r + (target.r - base.r) * factor, 0, 1),
      THREE.MathUtils.clamp(base.g + (target.g - base.g) * factor, 0, 1),
      THREE.MathUtils.clamp(base.b + (target.b - base.b) * factor, 0, 1),
    );

  const finalTop = lerpUnclamped(mid, top, k);
  const finalBot = lerpUnclamped(mid, bot, k);

  return {
    ...prim,
    color: `#${mid.getHexString()}`,
    topColor: `#${finalTop.getHexString()}`,
    botColor: `#${finalBot.getHexString()}`,
  };
}

/**
 * Mars Poly V4 Articulated Gouraud Auto-Rigger:
 * Compiles sculpted primitives into an articulated THREE.Skeleton with:
 * - Live low-poly segment scaling (`polyScale`)
 * - Live Gouraud contrast & studio tone presets
 * - Fixed Connected-Joint Normal Blend + Slider Generic Normal Blend post-processing
 * - Animated `emissiveAnim` light handles & crisp edge-topology overlay
 */
export function compileV3Asset(
  asset: MarsPolyV3Asset,
  settings?: Partial<MeshGouraudSettings>,
): CompiledV3Rig {
  const t0 = performance.now();
  const cfg: MeshGouraudSettings = { ...DEFAULT_MESH_GOURAUD_SETTINGS, ...settings };
  const taxonomy = V3_RIG_TAXONOMY[asset.rigKind] ?? V3_RIG_TAXONOMY.prop_static;
  const rootSpec = taxonomy.parts[0];
  const scale = Number.isFinite(asset.voxelScale) && asset.voxelScale > 0 ? asset.voxelScale : 1.0;

  // 0. Defensively normalize every primitive while preserving its exact 0-based JSON array index
  const rawList = Array.isArray(asset.primitives) ? asset.primitives : [];
  const normalizedEntries: Array<{ prim: MarsPrimitive; rawIndex: number }> = [];
  for (let rawIndex = 0; rawIndex < rawList.length; rawIndex++) {
    const clean = normalizeMarsPrimitive(rawList[rawIndex], rootSpec.part);
    if (clean) normalizedEntries.push({ prim: clean, rawIndex });
  }
  if (normalizedEntries.length === 0) {
    normalizedEntries.push({
      rawIndex: 0,
      prim: {
        kind: 'box',
        part: rootSpec.part,
        cx: 0,
        cy: 0.25,
        cz: 0,
        sx: 0.5,
        sy: 0.5,
        sz: 0.5,
        color: '#94A3B8',
        shading: 'flat',
      },
    });
  }

  // 1. Parse 2D SVG sketches and evaluate all Hybrid Mars V4 + SVG-CAD + Modifier primitives
  //    in author space so mirror planes, copy offsets, and radial array centers stay exact!
  const sketchMap = buildSketchMap(asset.sketches, cfg.polyScale);
  const evaluatedItems: EvaluatedCadItem[] = [];
  const registryById = new Map<string, EvaluatedCadItem[]>();

  const registerItem = (item: EvaluatedCadItem) => {
    evaluatedItems.push(item);
    if (item.id) {
      const list = registryById.get(item.id) ?? [];
      list.push(item);
      registryById.set(item.id, list);
    }
    if (item.groupId) {
      const list = registryById.get(item.groupId) ?? [];
      list.push(item);
      registryById.set(item.groupId, list);
    }
  };

  const MAX_TOTAL_MESHES = 220;

  for (const { prim, rawIndex } of normalizedEntries) {
    if (evaluatedItems.length >= MAX_TOTAL_MESHES) break;

    if (isModifierPrimitive(prim)) {
      const generated = evaluateModifierPrimitive(prim, registryById, rawIndex);
      for (const item of generated) {
        if (evaluatedItems.length >= MAX_TOTAL_MESHES) {
          item.geo.dispose();
          break;
        }
        registerItem(item);
      }
      continue;
    }

    const shading = resolvePrimitiveShading(prim);
    let geo: THREE.BufferGeometry;
    let sketchId: string | undefined;
    try {
      if (isSvgCadGeometryPrimitive(prim)) {
        if (prim.kind === 'svgExtrude') {
          sketchId = prim.sketchId;
          geo = buildSvgExtrudeGeometry(prim, sketchMap);
        } else if (prim.kind === 'svgSweep') {
          sketchId = prim.profileId || prim.pathSketchId;
          geo = buildSvgSweepGeometry(prim, sketchMap, cfg.polyScale);
        } else {
          sketchId = prim.sketchId;
          geo = buildSvgRevolveGeometry(prim, sketchMap, cfg.polyScale);
        }
      } else {
        geo = buildMarsPrimitiveGeometry(prim, cfg.polyScale);
        if (prim.transform) {
          geo.computeBoundingBox();
          const c = new THREE.Vector3();
          if (geo.boundingBox && !geo.boundingBox.isEmpty()) geo.boundingBox.getCenter(c);
          applyTransformToGeometry(geo, prim.transform, undefined, undefined, undefined, [
            c.x,
            c.y,
            c.z,
          ]);
        }
      }
    } catch {
      geo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    }

    sanitizeBufferGeometry(geo);
    if (shading === 'flat' && geo.index) {
      const flatGeo = geo.toNonIndexed();
      geo.dispose();
      geo = flatGeo;
    }
    geo.computeVertexNormals();
    sanitizeBufferGeometry(geo);

    registerItem({
      geo,
      part: prim.part,
      color: prim.color,
      topColor: prim.topColor,
      botColor: prim.botColor,
      shading,
      emissive: Boolean(prim.emissive),
      emissiveAnim: prim.emissiveAnim,
      id: prim.id,
      groupId: prim.groupId,
      sourceKind: prim.kind,
      primitiveIndex: rawIndex,
      sketchId,
    });
  }

  if (evaluatedItems.length === 0) {
    const fallbackGeo = new THREE.BoxGeometry(0.4, 0.4, 0.4).toNonIndexed();
    fallbackGeo.translate(0, 0.2, 0);
    fallbackGeo.computeVertexNormals();
    registerItem({
      geo: fallbackGeo,
      part: rootSpec.part,
      color: '#94A3B8',
      shading: 'flat',
      emissive: false,
      sourceKind: 'box',
      primitiveIndex: 0,
    });
  }

  // 2. Compute exact ground alignment across ALL evaluated geometries (including SVG-CAD & modifiers)
  const totalBox = new THREE.Box3();
  for (const item of evaluatedItems) {
    item.geo.computeBoundingBox();
    if (isFiniteBox3(item.geo.boundingBox)) totalBox.union(item.geo.boundingBox);
  }
  const shiftY = isFiniteBox3(totalBox) ? -totalBox.min.y * scale : 0;

  interface StagedPrim {
    dp: {
      kind: MarsPrimitive['kind'];
      emissive?: boolean;
      emissiveAnim?: MarsPrimitive['emissiveAnim'];
      color: string;
    };
    tintedPrim: {
      color: string;
      topColor?: string;
      botColor?: string;
      emissive?: boolean;
      emissiveAnim?: MarsPrimitive['emissiveAnim'];
    };
    geo: THREE.BufferGeometry;
    partName: string;
    isEmissive: boolean;
    isFlat: boolean;
    baseColor: THREE.Color;
    primitiveIndex: number;
    originPrimitiveIndex?: number;
    id?: string;
    sketchId?: string;
  }

  const partBoxes = new Map<string, THREE.Box3>();
  const stagedPrims: StagedPrim[] = [];
  const overallBox = new THREE.Box3();

  for (const item of evaluatedItems) {
    const geo = item.geo;
    if (Math.abs(scale - 1) > 1e-5) {
      geo.scale(scale, scale, scale);
    }
    if (Math.abs(shiftY) > 1e-5) {
      geo.translate(0, shiftY, 0);
    }

    const isFlat = item.shading === 'flat';
    if (isFlat && geo.index) {
      const nonIdx = geo.toNonIndexed();
      geo.dispose();
      item.geo = nonIdx;
    }
    const finalGeo = item.geo;
    finalGeo.computeVertexNormals();
    sanitizeBufferGeometry(finalGeo);

    const tinted = applyToneAndContrast(
      {
        kind: 'box',
        part: item.part,
        cx: 0,
        cy: 0,
        cz: 0,
        sx: 0.1,
        sy: 0.1,
        sz: 0.1,
        color: item.color,
        topColor: item.topColor,
        botColor: item.botColor,
        emissive: item.emissive,
        emissiveAnim: item.emissiveAnim,
      },
      cfg.tonePreset,
      cfg.gouraudContrast,
    );

    // Apply fresh Gouraud vertex colors (preserving custom ring colors if non-tinted, otherwise world-aligned vertical gradient)
    applyGouraudGradient(finalGeo, tinted.color, tinted.topColor, tinted.botColor);
    finalGeo.computeBoundingBox();

    if (isFiniteBox3(finalGeo.boundingBox)) {
      overallBox.union(finalGeo.boundingBox);
      const ex = partBoxes.get(item.part);
      if (ex) ex.union(finalGeo.boundingBox);
      else partBoxes.set(item.part, finalGeo.boundingBox.clone());
    }

    stagedPrims.push({
      dp: {
        kind: item.sourceKind,
        emissive: item.emissive,
        emissiveAnim: item.emissiveAnim,
        color: item.color,
      },
      tintedPrim: tinted,
      geo: finalGeo,
      partName: item.part,
      isEmissive: item.emissive,
      isFlat,
      baseColor: new THREE.Color(tinted.color || '#E2E8F0'),
      primitiveIndex: item.primitiveIndex,
      originPrimitiveIndex: item.originPrimitiveIndex,
      id: item.id,
      sketchId: item.sketchId,
    });
  }

  const boundsSize = new THREE.Vector3(1, 1, 1);
  const overallCenter = new THREE.Vector3(0, 0.5, 0);
  if (isFiniteBox3(overallBox)) {
    overallBox.getSize(boundsSize);
    overallBox.getCenter(overallCenter);
  }
  const heightMeters = Math.max(0.25, boundsSize.y);

  // 2. Build Real THREE.Bone Hierarchy from Taxonomy + Active Parts
  const activePartNames = new Set<string>([rootSpec.part]);
  for (const pName of partBoxes.keys()) activePartNames.add(pName);

  const specByName = new Map(taxonomy.parts.map((s) => [s.part, s]));
  for (const pName of Array.from(activePartNames)) {
    let cur = specByName.get(pName)?.parent ?? null;
    while (cur) {
      activePartNames.add(cur);
      cur = specByName.get(cur)?.parent ?? null;
    }
  }

  const orderedBoneNames: string[] = [];
  for (const spec of taxonomy.parts) {
    if (activePartNames.has(spec.part)) orderedBoneNames.push(spec.part);
  }
  for (const extra of activePartNames) {
    if (!orderedBoneNames.includes(extra)) orderedBoneNames.push(extra);
  }

  const worldPivots = new Map<string, THREE.Vector3>();
  for (const partName of orderedBoneNames) {
    const spec = specByName.get(partName);
    const box = partBoxes.get(partName);
    if (box) {
      worldPivots.set(partName, computePivotFromBounds(box, spec?.anchor ?? 'center'));
    } else {
      worldPivots.set(partName, overallCenter.clone());
    }
  }

  const boneMap = new Map<string, THREE.Bone>();
  const boneDebugColors = new Map<string, THREE.Color>();
  const bones: THREE.Bone[] = [];
  const parentLookup = new Map<string, string | null>();

  for (let i = 0; i < orderedBoneNames.length; i++) {
    const partName = orderedBoneNames[i];
    const bone = new THREE.Bone();
    bone.name = partName;
    boneMap.set(partName, bone);
    bones.push(bone);

    const spec = specByName.get(partName);
    boneDebugColors.set(
      partName,
      new THREE.Color(spec?.debugColor ?? `hsl(${(i * 47) % 360}, 65%, 56%)`),
    );
  }

  const rootBone = boneMap.get(rootSpec.part)!;
  for (const partName of orderedBoneNames) {
    const bone = boneMap.get(partName)!;
    const spec = specByName.get(partName);
    const parentName =
      partName === rootSpec.part
        ? null
        : spec?.parent && boneMap.has(spec.parent)
          ? spec.parent
          : rootSpec.part;
    parentLookup.set(partName, parentName);

    const wp = worldPivots.get(partName)!;
    if (parentName) {
      const parentBone = boneMap.get(parentName)!;
      const pwp = worldPivots.get(parentName)!;
      bone.position.copy(wp).sub(pwp);
      parentBone.add(bone);
    } else {
      bone.position.copy(wp);
    }
  }

  // 3. Mars Poly V4 Two-Stage Spatial-Hash Normal Post-Processing
  // Stage 1 (Fixed): Always smoothly blends connected parent <-> child joints.
  // Stage 2 (Slider): Optional generic proximity normal-only blend across touching primitives.
  if (stagedPrims.length > 1) {
    applyV3NormalPostProcess(
      stagedPrims.map((s) => ({
        geometry: s.geo,
        boneName: boneMap.has(s.partName) ? s.partName : rootSpec.part,
        baseColor: s.baseColor,
        isEmissive: s.isEmissive,
        isFlat: s.isFlat,
        preserveHardEdges:
          s.isFlat ||
          s.dp.kind === 'box' ||
          s.dp.kind === 'beveledBox' ||
          s.dp.kind === 'taperedBox' ||
          s.dp.kind === 'svgExtrude',
      })),
      {
        jointRadius: 0.048 * scale,
        genericRadius: Math.max(0, cfg.genericBlendRadius) * scale,
        minNormalDot: 0.32,
        strength: 1.7,
        jointColorMatchThreshold: 0.17,
        boneParentMap: parentLookup,
      },
    );
  }

  // 4. Assemble Scene Hierarchy & Attach Local-Space Meshes to Articulated Bones
  const rootGroup = new THREE.Group();
  rootGroup.name = `${asset.id}_V4Root`;

  const motionRoot = new THREE.Group();
  motionRoot.name = 'Root';
  rootGroup.add(motionRoot);

  const exportGroup = new THREE.Group();
  exportGroup.name = `${asset.id}_Rig`;
  motionRoot.add(exportGroup);
  exportGroup.add(rootBone);

  rootBone.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  const detailMeshes: CompiledV3Rig['detailMeshes'] = [];
  const emissiveHandles: EmissiveLightHandle[] = [];
  const sharedEdgeMat = new THREE.LineBasicMaterial({
    color: 0x0b0e14,
    transparent: true,
    opacity: 0.36,
  });
  const sharedSelectEdgeMat = new THREE.LineBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.96,
    depthTest: false,
  });

  let totalTris = 0;
  let totalVerts = 0;
  let emissiveCount = 0;

  for (const s of stagedPrims) {
    const targetBoneName = boneMap.has(s.partName) ? s.partName : rootSpec.part;
    const bone = boneMap.get(targetBoneName)!;
    const pivot = worldPivots.get(targetBoneName)!;

    s.geo.translate(-pivot.x, -pivot.y, -pivot.z);
    s.geo.computeBoundingBox();
    s.geo.computeBoundingSphere();

    const dbgCol = boneDebugColors.get(targetBoneName) ?? new THREE.Color('#94A3B8');

    const dGouraud = new THREE.MeshLambertMaterial({
      vertexColors: true,
      flatShading: s.isFlat,
      ...(s.isEmissive
        ? {
            emissive: s.baseColor.clone(),
            emissiveIntensity: s.dp.emissiveAnim?.max ?? 1.5,
          }
        : {}),
    });
    const dPartMat = new THREE.MeshLambertMaterial({ color: dbgCol, flatShading: s.isFlat });
    const dWireMat = new THREE.MeshBasicMaterial({
      color: s.isEmissive ? s.baseColor : new THREE.Color('#E59A3C'),
      wireframe: true,
    });

    const m = new THREE.Mesh(s.geo, dGouraud);
    m.name = `${targetBoneName}_${s.dp.kind}`;
    m.castShadow = true;
    m.receiveShadow = true;
    const pickInfo: SelectedPrimitiveInfo = {
      assetId: asset.id,
      primitiveIndex: s.primitiveIndex,
      originPrimitiveIndex: s.originPrimitiveIndex,
      part: targetBoneName,
      kind: s.dp.kind,
      id: s.id,
      sketchId: s.sketchId,
    };
    m.userData.pickInfo = pickInfo;

    // Subtle crisp low-poly edge overlay for 'gouraud_edges' inspection mode
    const edgesGeo = new THREE.EdgesGeometry(s.geo, 22);
    const edgeLines = new THREE.LineSegments(edgesGeo, sharedEdgeMat);
    edgeLines.visible = false;
    edgeLines.raycast = () => {};
    m.add(edgeLines);

    // Reusable amber highlight overlay when user clicks this 3D primitive (shares edgesGeo)
    const selectLines = new THREE.LineSegments(edgesGeo, sharedSelectEdgeMat);
    selectLines.visible = false;
    selectLines.renderOrder = 16;
    selectLines.raycast = () => {};
    m.add(selectLines);

    bone.add(m);

    detailMeshes.push({
      mesh: m,
      edgeLines,
      selectLines,
      gouraudMat: dGouraud,
      partMat: dPartMat,
      wireMat: dWireMat,
      isEmissive: s.isEmissive,
      primitiveIndex: s.primitiveIndex,
      originPrimitiveIndex: s.originPrimitiveIndex,
    });

    const idx = s.geo.index;
    totalTris += idx ? Math.floor(idx.count / 3) : Math.floor(s.geo.attributes.position.count / 3);
    totalVerts += s.geo.attributes.position.count;

    if (s.isEmissive) {
      emissiveCount++;
      if (s.dp.emissiveAnim) {
        emissiveHandles.push({
          material: dGouraud,
          baseEmissive: s.baseColor.clone(),
          anim: s.dp.emissiveAnim,
        });
      }
    }
  }

  // 5. Real Three.js SkeletonHelper for Auto-Rig inspection
  const skeletonHelper = new THREE.SkeletonHelper(rootBone);
  skeletonHelper.visible = false;
  (skeletonHelper.material as THREE.LineBasicMaterial).depthTest = false;
  skeletonHelper.renderOrder = 20;
  rootGroup.add(skeletonHelper);

  const buildMs = Math.max(0.4, Number((performance.now() - t0).toFixed(1)));

  return {
    asset,
    rootGroup,
    exportGroup,
    motionRoot,
    skeleton,
    rootBone,
    boneMap,
    detailMeshes,
    emissiveHandles,
    skeletonHelper,
    heightScale: THREE.MathUtils.clamp(heightMeters / 1.0, 0.4, 2.2),
    boundsSize,
    boundsCenter: overallCenter,
    metrics: {
      primitiveCount: stagedPrims.length,
      partCount: partBoxes.size,
      boneCount: bones.length,
      triangleCount: totalTris,
      vertexCount: totalVerts,
      emissiveCount,
      heightMeters: Number(heightMeters.toFixed(2)),
      buildMs,
    },
  };
}

export function applyViewportDisplayMode(rig: CompiledV3Rig, mode: ViewportDisplayMode): void {
  rig.skeletonHelper.visible = mode === 'rig';

  for (const d of rig.detailMeshes) {
    d.edgeLines.visible = mode === 'gouraud_edges' && !d.isEmissive;

    if (mode === 'parts') {
      d.mesh.material = d.partMat;
    } else if (mode === 'wireframe') {
      d.mesh.material = d.wireMat;
    } else {
      d.mesh.material = d.gouraudMat;
      d.gouraudMat.transparent = mode === 'rig';
      d.gouraudMat.opacity = mode === 'rig' ? 0.36 : 1.0;
      d.gouraudMat.depthWrite = mode !== 'rig';
    }
  }
}

export function applySelectedPrimitiveHighlight(
  rig: CompiledV3Rig,
  selectedPrimitiveIndex: number | null,
): void {
  for (const d of rig.detailMeshes) {
    const isDirect =
      selectedPrimitiveIndex !== null && d.primitiveIndex === selectedPrimitiveIndex;
    d.selectLines.visible = isDirect;

    if (!d.isEmissive) {
      if (isDirect) {
        d.gouraudMat.emissive.set('#E59A3C');
        d.gouraudMat.emissiveIntensity = 0.28;
      } else {
        d.gouraudMat.emissive.set('#000000');
        d.gouraudMat.emissiveIntensity = 0;
      }
    }
  }
}

export function disposeCompiledV3Rig(rig: CompiledV3Rig): void {
  const edgeMats = new Set<THREE.Material>();
  for (const d of rig.detailMeshes) {
    d.mesh.geometry.dispose();
    d.edgeLines.geometry.dispose();
    if (d.edgeLines.material instanceof THREE.Material) {
      edgeMats.add(d.edgeLines.material);
    }
    if (d.selectLines.material instanceof THREE.Material) {
      edgeMats.add(d.selectLines.material);
    }
    d.gouraudMat.dispose();
    d.partMat.dispose();
    d.wireMat.dispose();
  }
  for (const em of edgeMats) em.dispose();

  rig.skeletonHelper.geometry.dispose();
  (rig.skeletonHelper.material as THREE.Material).dispose();
}
