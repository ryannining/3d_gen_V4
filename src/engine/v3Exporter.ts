import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  DEFAULT_MESH_GOURAUD_SETTINGS,
  type MarsPolyV3Asset,
  type MeshGouraudSettings,
} from '../types/marsPolyV3';
import { bakeV3AnimationClips } from './v3AnimationEngine';
import { compileV3Asset, disposeCompiledV3Rig } from './v3AutoRigger';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}

function slug(str: string): string {
  return (str || 'asset')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 42);
}

/**
 * Produces clean Red Shaft: Primus Mars Poly V4 JSON (100% compatible with mars-poly-v3 primitives)
 * including the two-stage normal post-processing profile (fixed joint blend + generic blend slider).
 */
export function toCleanMarsPolyV3JSON(
  asset: MarsPolyV3Asset,
  includeExportMeta = false,
  meshSettings?: Partial<MeshGouraudSettings>,
): Record<string, unknown> {
  const { _meta, dust3dGraph, ...rest } = asset;
  void _meta;
  void dust3dGraph;

  const basePayload: Record<string, unknown> = {
    ...rest,
    schemaVersion: 'mars-poly-v4',
  };

  if (!includeExportMeta) {
    return basePayload;
  }

  const cfg: MeshGouraudSettings = { ...DEFAULT_MESH_GOURAUD_SETTINGS, ...meshSettings };
  return {
    ...basePayload,
    normalPostProcess: {
      jointBlend: true,
      jointRadius: 0.048,
      genericBlendRadius: cfg.genericBlendRadius,
      minNormalDot: 0.32,
    },
    gouraudSettings: {
      polyScale: cfg.polyScale,
      gouraudContrast: cfg.gouraudContrast,
      tonePreset: cfg.tonePreset,
    },
  };
}

export function exportMarsPolyV3JSON(
  asset: MarsPolyV3Asset,
  meshSettings?: Partial<MeshGouraudSettings>,
): string {
  const payload = toCleanMarsPolyV3JSON(asset, true, meshSettings);
  const filename = `${slug(asset.id || asset.nameEn)}.mars-v4.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  downloadBlob(blob, filename);
  return filename;
}

export function exportKindPackV3JSON(
  rigKind: string,
  assets: MarsPolyV3Asset[],
  meshSettings?: Partial<MeshGouraudSettings>,
): string {
  const payload = {
    schemaVersion: 'mars-poly-v4-pack',
    rigKind,
    exportedAt: new Date().toISOString(),
    count: assets.length,
    assets: assets.map((a) => toCleanMarsPolyV3JSON(a, true, meshSettings)),
  };
  const filename = `red_shaft_mars_v4_pack_${slug(rigKind)}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  downloadBlob(blob, filename);
  return filename;
}

/**
 * Exports a compiled Mars Poly V4 articulated rig (with baked Joint + Generic smooth vertex normals,
 * Gouraud vertex colors, real THREE.Skeleton, and ALL baked shared THREE.AnimationClips) into `.glb`.
 */
export async function exportV3AssetToGLB(
  asset: MarsPolyV3Asset,
  meshSettings?: Partial<MeshGouraudSettings>,
): Promise<{ filename: string; bytes: number }> {
  const compiled = compileV3Asset(asset, meshSettings);
  const clips = bakeV3AnimationClips(compiled);

  // Hide edge-overlay lines so exported GLB stays pure Gouraud meshes
  for (const d of compiled.detailMeshes) {
    d.edgeLines.visible = false;
  }

  compiled.skeleton.pose();
  compiled.motionRoot.updateMatrixWorld(true);

  const exporter = new GLTFExporter();
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      compiled.motionRoot,
      (res) => {
        if (res instanceof ArrayBuffer) {
          resolve(res);
        } else {
          resolve(new TextEncoder().encode(JSON.stringify(res)).buffer);
        }
      },
      (err) => reject(err),
      { binary: true, animations: clips, onlyVisible: true },
    );
  });

  disposeCompiledV3Rig(compiled);

  const filename = `${slug(asset.id || asset.nameEn)}_${asset.rigKind}_v4.glb`;
  downloadBlob(new Blob([buffer], { type: 'model/gltf-binary' }), filename);
  return { filename, bytes: buffer.byteLength };
}
