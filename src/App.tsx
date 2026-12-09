import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Code2,
  Crosshair,
  Download,
  Layers,
  Loader2,
  Maximize2,
  MessageSquare,
  Move,
  Pause,
  Play,
  RotateCw,
  SlidersHorizontal,
  Undo2,
  X,
} from 'lucide-react';
import {
  DEFAULT_AI_PROVIDER_CONFIG,
  DEFAULT_MESH_GOURAUD_SETTINGS,
  type AiProviderConfig,
  type CustomAnimationClip,
  type GouraudTonePreset,
  type MarsPolyV3Asset,
  type MeshGouraudSettings,
  type RigKind,
  type SelectedPrimitiveInfo,
  type V3PipelineMetrics,
  type ViewportDisplayMode,
} from './types/marsPolyV3';
import { V3_PRESET_ASSETS } from './data/v3Presets';
import {
  exportKindPackV3JSON,
  exportMarsPolyV3JSON,
  exportV3AssetToGLB,
} from './engine/v3Exporter';
import {
  ALL_RIG_KINDS,
  ANIMATION_LABELS,
  V3_RIG_TAXONOMY,
} from './engine/v3RigTaxonomy';
import {
  applyGizmoDeltaToPrimitive,
  type GizmoMode,
  type GizmoTransformDelta,
} from './engine/primitiveTransformPatch';
import Viewport3D, { type CameraPreset } from './components/Viewport3D';
import ChatSculptorPanel, { type ChatMessageItem } from './components/ChatSculptorPanel';
import StudioJsonInspector from './components/StudioJsonInspector';
import JsonBlueprintView from './components/JsonBlueprintView';
import FormatDocsView from './components/FormatDocsView';

type TopTab = 'studio' | 'pack' | 'json' | 'docs';

const STORAGE_KEY = 'dustforge_v3_custom_assets';
const PROVIDER_PREFS_KEY = 'dustforge_ai_provider_prefs';
const CUSTOM_ANIMS_STORAGE_KEY = 'dustforge_v4_custom_anims';

function loadSavedCustomAssets(): MarsPolyV3Asset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MarsPolyV3Asset[]) : [];
  } catch {
    return [];
  }
}

function loadSavedCustomAnims(): Record<string, CustomAnimationClip[]> {
  try {
    const raw = localStorage.getItem(CUSTOM_ANIMS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, CustomAnimationClip[]> = {};
    for (const [assetId, clips] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(clips)) {
        const valid = clips.filter(
          (c): c is CustomAnimationClip =>
            Boolean(
              c &&
                typeof c === 'object' &&
                typeof (c as CustomAnimationClip).id === 'string' &&
                Array.isArray((c as CustomAnimationClip).keyframes) &&
                (c as CustomAnimationClip).keyframes.length >= 2,
            ),
        );
        if (valid.length > 0) out[assetId] = valid;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function mergeCustomAnims(
  base: CustomAnimationClip[] | undefined,
  extra: CustomAnimationClip[] | undefined,
): CustomAnimationClip[] | undefined {
  const map = new Map<string, CustomAnimationClip>();
  for (const c of base ?? []) map.set(c.id, c);
  for (const c of extra ?? []) map.set(c.id, c);
  return map.size > 0 ? Array.from(map.values()) : undefined;
}

function loadSavedProviderPrefs(): AiProviderConfig {
  try {
    const raw = localStorage.getItem(PROVIDER_PREFS_KEY);
    if (!raw) return DEFAULT_AI_PROVIDER_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AiProviderConfig>;
    return {
      provider: parsed.provider === 'openai_compat' ? 'openai_compat' : 'gemini',
      baseUrl:
        typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
          ? parsed.baseUrl
          : DEFAULT_AI_PROVIDER_CONFIG.baseUrl,
      model:
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model
          : DEFAULT_AI_PROVIDER_CONFIG.model,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
    };
  } catch {
    return DEFAULT_AI_PROVIDER_CONFIG;
  }
}

const DISPLAY_MODES: Array<{ id: ViewportDisplayMode; label: string }> = [
  { id: 'gouraud', label: 'Gouraud V4' },
  { id: 'gouraud_edges', label: 'Edges' },
  { id: 'rig', label: 'Auto-Rig' },
  { id: 'parts', label: 'Part Map' },
  { id: 'wireframe', label: 'Wire' },
];

const CAMERA_PRESETS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'three_quarter', label: '3/4' },
  { id: 'side', label: 'Samping' },
  { id: 'front', label: 'Depan' },
  { id: 'top', label: 'Atas' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TopTab>('studio');
  const [assets, setAssets] = useState<MarsPolyV3Asset[]>(() => {
    const savedAnims = loadSavedCustomAnims();
    return [...loadSavedCustomAssets(), ...V3_PRESET_ASSETS].map((asset) => {
      const merged = mergeCustomAnims(asset.customAnimations, savedAnims[asset.id]);
      return merged ? { ...asset, customAnimations: merged } : asset;
    });
  });
  const [activeAssetId, setActiveAssetId] = useState<string>(V3_PRESET_ASSETS[0].id);

  // Pack Sync state
  const [packKind, setPackKind] = useState<RigKind>('quadruped');

  // Viewport controls
  const [animationName, setAnimationName] = useState<string>(
    V3_RIG_TAXONOMY[V3_PRESET_ASSETS[0].rigKind].defaultAnimation,
  );
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1.0);
  const [displayMode, setDisplayMode] = useState<ViewportDisplayMode>('gouraud');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('three_quarter');
  const [cameraPresetVersion, setCameraPresetVersion] = useState(0);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [meshPanelOpen, setMeshPanelOpen] = useState(true);
  const [meshSettings, setMeshSettings] = useState<MeshGouraudSettings>(
    DEFAULT_MESH_GOURAUD_SETTINGS,
  );
  const [metrics, setMetrics] = useState<V3PipelineMetrics | null>(null);

  // Interactive 3D Picking + Transform Gizmo + Side-by-Side JSON Editor state
  const [rightPanelTab, setRightPanelTab] = useState<'chat' | 'json'>('chat');
  const [selectedPrimitive, setSelectedPrimitive] = useState<SelectedPrimitiveInfo | null>(null);
  const [selectionNonce, setSelectionNonce] = useState(0);
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [undoStack, setUndoStack] = useState<MarsPolyV3Asset[]>([]);

  // Chat AI Sculptor & Animator state
  const [chatMode, setChatMode] = useState<'sculpt' | 'animate'>('sculpt');
  const [rigKindHint, setRigKindHint] = useState<RigKind | 'auto'>('auto');
  const [providerConfig, setProviderConfig] = useState<AiProviderConfig>(loadSavedProviderPrefs);
  const [providerPanelOpen, setProviderPanelOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExportingGlb, setIsExportingGlb] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Guroud V4 aktif! Kamu bisa membentuk model 3D low-poly Gouraud atau berpindah ke mode Animasi AI untuk meminta gerakan kustom (mis. push up, duduk, melambai) yang langsung diputar di preview dan ikut terekspor ke GLB.',
    },
  ]);

  const activeAsset = useMemo(
    () => assets.find((a) => a.id === activeAssetId) ?? assets[0],
    [assets, activeAssetId],
  );

  const packAssets = useMemo(
    () => assets.filter((a) => a.rigKind === packKind).slice(0, 5),
    [assets, packKind],
  );

  const stageAssets = useMemo(() => {
    if (activeTab === 'pack') {
      return packAssets.length > 0 ? packAssets : [activeAsset];
    }
    return [activeAsset];
  }, [activeTab, packAssets, activeAsset]);

  // Persist custom AI/imported assets and per-asset custom animations in localStorage
  useEffect(() => {
    try {
      const custom = assets.filter((a) => a._meta?.source !== 'preset').slice(0, 24);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(custom));

      const animMap: Record<string, CustomAnimationClip[]> = {};
      for (const a of assets) {
        if (a.customAnimations && a.customAnimations.length > 0) {
          animMap[a.id] = a.customAnimations.slice(0, 16);
        }
      }
      localStorage.setItem(CUSTOM_ANIMS_STORAGE_KEY, JSON.stringify(animMap));
    } catch {
      // ignore quota error
    }
  }, [assets]);

  // Persist provider preferences & user-entered BYOK API key locally in this browser
  useEffect(() => {
    try {
      localStorage.setItem(
        PROVIDER_PREFS_KEY,
        JSON.stringify({
          provider: providerConfig.provider,
          baseUrl: providerConfig.baseUrl,
          model: providerConfig.model,
          apiKey: providerConfig.apiKey,
        }),
      );
    } catch {
      // ignore quota error
    }
  }, [
    providerConfig.provider,
    providerConfig.baseUrl,
    providerConfig.model,
    providerConfig.apiKey,
  ]);

  // Keep animation valid when switching assets or Pack Sync kind
  const currentRigKind: RigKind = activeTab === 'pack' ? packKind : activeAsset.rigKind;
  const availableAnims = V3_RIG_TAXONOMY[currentRigKind]?.animations ?? ['idle'];

  const activeCustomClips = useMemo(() => {
    const map = new Map<string, CustomAnimationClip>();
    for (const a of stageAssets) {
      for (const clip of a.customAnimations ?? []) {
        if (!map.has(clip.id)) map.set(clip.id, clip);
      }
    }
    return Array.from(map.values());
  }, [stageAssets]);

  const activeCustomClip = useMemo(
    () => activeCustomClips.find((c) => c.id === animationName) ?? null,
    [activeCustomClips, animationName],
  );

  useEffect(() => {
    const isBuiltIn = availableAnims.includes(animationName);
    const isCustom = activeCustomClips.some((c) => c.id === animationName);
    if (!isBuiltIn && !isCustom) {
      setAnimationName(V3_RIG_TAXONOMY[currentRigKind]?.defaultAnimation ?? 'idle');
    }
  }, [currentRigKind, availableAnims, activeCustomClips, animationName]);

  // Clear selection when switching to a different asset
  useEffect(() => {
    setSelectedPrimitive((prev) => (prev && prev.assetId === activeAssetId ? prev : null));
  }, [activeAssetId]);

  // Keyboard shortcuts: H (dock), G/R/S (gizmo), Esc (deselect), Ctrl+Z (undo)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const lower = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && lower === 'z') {
        e.preventDefault();
        setUndoStack((prev) => {
          if (prev.length === 0) return prev;
          const snapshot = prev[prev.length - 1];
          setAssets((cur) => cur.map((a) => (a.id === snapshot.id ? snapshot : a)));
          setActiveAssetId(snapshot.id);
          return prev.slice(0, -1);
        });
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (lower === 'h') {
        setDockExpanded((prev) => !prev);
      } else if (lower === 'g' || lower === 'w') {
        setGizmoMode('translate');
      } else if (lower === 'r' || lower === 'e') {
        setGizmoMode('rotate');
      } else if (lower === 's') {
        setGizmoMode('scale');
      } else if (e.key === 'Escape') {
        setSelectedPrimitive(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const flashNotice = (text: string) => {
    setExportNotice(text);
    setTimeout(() => setExportNotice(null), 2600);
  };

  const handleExportJSON = (target: MarsPolyV3Asset) => {
    const filename = exportMarsPolyV3JSON(target, meshSettings);
    flashNotice(`Diekspor: ${filename}`);
  };

  const handleExportGLB = async (target: MarsPolyV3Asset) => {
    try {
      setIsExportingGlb(true);
      const res = await exportV3AssetToGLB(target, meshSettings);
      flashNotice(`Diekspor: ${res.filename} (${Math.round(res.bytes / 1024)} KB)`);
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Gagal ekspor GLB.');
    } finally {
      setIsExportingGlb(false);
    }
  };

  const handleSendMessage = async (
    text: string,
    images: Array<{ mimeType: string; data: string; previewUrl: string }>,
  ) => {
    const userMsg: ChatMessageItem = {
      id: `u_${Date.now()}`,
      role: 'user',
      text,
      images: images.map((i) => i.previewUrl),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsGenerating(true);

    if (
      providerConfig.provider === 'openai_compat' &&
      (!providerConfig.baseUrl.trim() || !providerConfig.apiKey.trim())
    ) {
      setProviderPanelOpen(true);
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: 'Lengkapi Base URL API dan API Key pada panel Pengaturan Provider AI terlebih dahulu (atau kembali ke Default Server).',
          error: true,
        },
      ]);
      setIsGenerating(false);
      return;
    }

    const isAnimateIntent =
      chatMode === 'animate' ||
      (images.length === 0 &&
        /\b(animasi|animation|push[\s-]?up|sit[\s-]?up|squat|hormat|salute|melambai|menari|joget|salto|backflip|duduk|tarian)\b/i.test(
          text,
        ) &&
        !/\b(buatkan\s+model|model\s+3d|tambahkan\s+(jubah|topi|pedang|perisai|armor|sayap|ekor|tanduk|visor|helm|tas|senjata)|ubah\s+warna|ganti\s+warna)\b/i.test(
          text,
        ));

    if (isAnimateIntent) {
      try {
        const taxonomyBones = (V3_RIG_TAXONOMY[activeAsset.rigKind]?.parts ?? []).map((p) => p.part);
        const primitiveBones = activeAsset.primitives.map((p) => p.part).filter(Boolean);
        const boneNames = Array.from(new Set([...taxonomyBones, ...primitiveBones]));

        const resp = await fetch('/api/chat-animate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            asset: {
              id: activeAsset.id,
              nameId: activeAsset.nameId,
              rigKind: activeAsset.rigKind,
              boneNames,
            },
            existingAnimations: (activeAsset.customAnimations ?? []).map((c) => ({
              id: c.id,
              label: c.label,
            })),
            history: messages.slice(-4).map((m) => ({ role: m.role, text: m.text })),
            providerConfig:
              providerConfig.provider === 'openai_compat'
                ? providerConfig
                : { provider: 'gemini' },
          }),
        });

        const data = (await resp.json()) as {
          error?: string;
          reply?: string;
          animation?: CustomAnimationClip;
        };

        if (!resp.ok || data.error) {
          throw new Error(data.error || `Server error (${resp.status})`);
        }

        if (
          !data.animation ||
          !data.animation.id ||
          !Array.isArray(data.animation.keyframes) ||
          data.animation.keyframes.length < 2
        ) {
          throw new Error('Respons AI tidak mengandung keyframe animasi yang valid.');
        }

        const builtIns = V3_RIG_TAXONOMY[activeAsset.rigKind]?.animations ?? [];
        const safeId = builtIns.includes(data.animation.id)
          ? `custom_${data.animation.id}`
          : data.animation.id;

        const clip: CustomAnimationClip = {
          ...data.animation,
          id: safeId,
        };

        setAssets((prev) =>
          prev.map((a) => {
            if (a.id !== activeAsset.id) return a;
            const prevClips = a.customAnimations ?? [];
            const exists = prevClips.some((c) => c.id === clip.id);
            const nextClips = exists
              ? prevClips.map((c) => (c.id === clip.id ? clip : c))
              : [...prevClips, clip];
            return { ...a, customAnimations: nextClips };
          }),
        );

        setAnimationName(clip.id);
        setPlaying(true);

        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text:
              data.reply ||
              `Animasi "${clip.label}" berhasil dibuat dan langsung diputar pada ${activeAsset.nameId}.`,
            generatedAnimId: clip.id,
            generatedAnimLabel: clip.label,
            generatedAnimMeta: `${clip.duration.toFixed(1)}s · ${clip.keyframes.length} kf`,
          },
        ]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: 'assistant',
            text: err instanceof Error ? err.message : 'Gagal membuat animasi AI.',
            error: true,
          },
        ]);
      } finally {
        setIsGenerating(false);
      }
      return;
    }

    try {
      const resp = await fetch('/api/chat-sculpt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          rigKindHint,
          currentAsset: activeAsset,
          selectedPrimitive,
          history: messages.slice(-4).map((m) => ({ role: m.role, text: m.text })),
          images: images.map((i) => ({ mimeType: i.mimeType, data: i.data })),
          providerConfig:
            providerConfig.provider === 'openai_compat' ? providerConfig : { provider: 'gemini' },
        }),
      });

      const data = (await resp.json()) as {
        error?: string;
        reply?: string;
        asset?: MarsPolyV3Asset;
      };

      if (!resp.ok || data.error) {
        throw new Error(data.error || `Server error (${resp.status})`);
      }

      if (!data.asset || !Array.isArray(data.asset.primitives) || data.asset.primitives.length === 0) {
        throw new Error('Respons AI tidak mengandung data primitif Mars Poly V4.');
      }

      const validRigKind = (
        ALL_RIG_KINDS.includes(data.asset.rigKind as RigKind)
          ? data.asset.rigKind
          : rigKindHint !== 'auto'
            ? rigKindHint
            : 'quadruped'
      ) as RigKind;

      const compiledAsset: MarsPolyV3Asset = {
        ...data.asset,
        schemaVersion: 'mars-poly-v4',
        rigKind: validRigKind,
        id: `${data.asset.id || 'ai_v4'}_${Date.now().toString(36).slice(-4)}`,
        _meta: { source: 'ai_sculptor', createdAt: new Date().toISOString() },
      };

      setAssets((prev) => [compiledAsset, ...prev]);
      setActiveAssetId(compiledAsset.id);
      setAnimationName(V3_RIG_TAXONOMY[compiledAsset.rigKind].defaultAnimation);

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text:
            data.reply ||
            `Berhasil membuat ${compiledAsset.nameId} (${compiledAsset.primitives.length} primitives, rig ${compiledAsset.rigKind}).`,
          generatedAssetId: compiledAsset.id,
          generatedAssetName: `${compiledAsset.nameId} (${compiledAsset.primitives.length} prim)`,
          generatedRigKind: compiledAsset.rigKind,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Gagal menghasilkan model 3D.',
          error: true,
        },
      ]);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleBatchGenerate = async (targetKind: RigKind, theme: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `ub_${Date.now()}`,
        role: 'user',
        text: `Batch Generate 3 variasi kind ${V3_RIG_TAXONOMY[targetKind].label} — tema: ${theme}`,
      },
    ]);
    setIsGenerating(true);

    if (
      providerConfig.provider === 'openai_compat' &&
      (!providerConfig.baseUrl.trim() || !providerConfig.apiKey.trim())
    ) {
      setProviderPanelOpen(true);
      setMessages((prev) => [
        ...prev,
        {
          id: `eb_${Date.now()}`,
          role: 'assistant',
          text: 'Lengkapi Base URL API dan API Key pada panel Pengaturan Provider AI terlebih dahulu.',
          error: true,
        },
      ]);
      setIsGenerating(false);
      return;
    }

    try {
      const resp = await fetch('/api/batch-kind', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rigKind: targetKind,
          theme,
          providerConfig:
            providerConfig.provider === 'openai_compat' ? providerConfig : { provider: 'gemini' },
        }),
      });
      const data = (await resp.json()) as {
        error?: string;
        reply?: string;
        assets?: MarsPolyV3Asset[];
      };

      if (!resp.ok || data.error) {
        throw new Error(data.error || `Server error (${resp.status})`);
      }

      const generated: MarsPolyV3Asset[] = [];
      for (let i = 0; i < (data.assets ?? []).length; i++) {
        const entry = data.assets![i];
        if (!entry?.primitives?.length) continue;
        generated.push({
          ...entry,
          schemaVersion: 'mars-poly-v4',
          rigKind: targetKind,
          id: `${entry.id || `batch_${targetKind}_${i}`}_${Date.now().toString(36).slice(-3)}`,
          _meta: { source: 'ai_sculptor', createdAt: new Date().toISOString() },
        });
      }

      if (generated.length === 0) {
        throw new Error('Tidak ada variasi Mars V4 valid yang berhasil dibuat.');
      }

      setAssets((prev) => [...generated, ...prev]);
      setActiveAssetId(generated[0].id);
      setPackKind(targetKind);
      setAnimationName(V3_RIG_TAXONOMY[targetKind].defaultAnimation);

      setMessages((prev) => [
        ...prev,
        {
          id: `ab_${Date.now()}`,
          role: 'assistant',
          text:
            data.reply ||
            `Berhasil membuat ${generated.length} variasi ${V3_RIG_TAXONOMY[targetKind].label} dengan rig & animasi seragam. Buka tab Pack Sync untuk melihat semuanya bergerak serempak!`,
          generatedBatchIds: generated.map((g) => g.id),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `eb_${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Batch generate gagal.',
          error: true,
        },
      ]);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApplyEditedAsset = (updated: MarsPolyV3Asset) => {
    setUndoStack((prev) => [...prev.slice(-19), activeAsset]);
    setAssets((prev) => {
      const exists = prev.some((a) => a.id === updated.id);
      if (exists) return prev.map((a) => (a.id === updated.id ? updated : a));
      return [updated, ...prev];
    });
    setActiveAssetId(updated.id);
  };

  const handleSelectPrimitiveFrom3D = (info: SelectedPrimitiveInfo | null) => {
    setSelectedPrimitive(info);
    if (info) {
      setSelectionNonce((n) => n + 1);
      if (activeTab === 'studio') {
        setRightPanelTab('json');
      }
    }
  };

  const handleSelectPrimitiveIndex = (index: number | null) => {
    if (index === null || index < 0 || index >= activeAsset.primitives.length) {
      setSelectedPrimitive(null);
      return;
    }
    const prim = activeAsset.primitives[index];
    const sketchId =
      prim.kind === 'svgExtrude' || prim.kind === 'svgRevolve'
        ? prim.sketchId
        : prim.kind === 'svgSweep'
          ? prim.profileId || prim.pathSketchId
          : undefined;
    setSelectedPrimitive({
      assetId: activeAsset.id,
      primitiveIndex: index,
      part: prim.part,
      kind: prim.kind,
      id: prim.id,
      sketchId,
    });
  };

  const handleCommitGizmoTransform = (primitiveIndex: number, delta: GizmoTransformDelta) => {
    const targetPrim = activeAsset.primitives[primitiveIndex];
    if (!targetPrim) return;
    const patched = applyGizmoDeltaToPrimitive(targetPrim, delta);
    if (patched === targetPrim) return;

    setUndoStack((prev) => [...prev.slice(-19), activeAsset]);
    const nextPrimitives = activeAsset.primitives.map((p, i) =>
      i === primitiveIndex ? patched : p,
    );
    const updatedAsset: MarsPolyV3Asset = {
      ...activeAsset,
      primitives: nextPrimitives,
    };
    setAssets((prev) => prev.map((a) => (a.id === updatedAsset.id ? updatedAsset : a)));
  };

  const handleUndoTransform = () => {
    if (undoStack.length === 0) return;
    const snapshot = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setAssets((prev) => prev.map((a) => (a.id === snapshot.id ? snapshot : a)));
    setActiveAssetId(snapshot.id);
    flashNotice('Perubahan terakhir diurungkan');
  };

  const handleDeleteAsset = (id: string) => {
    setAssets((prev) => {
      const next = prev.filter((a) => a.id !== id);
      if (id === activeAssetId && next.length > 0) {
        setActiveAssetId(next[0].id);
      }
      return next;
    });
  };

  const handleDeleteCustomAnim = (animId: string) => {
    const targetIds = new Set(stageAssets.map((a) => a.id));
    setAssets((prev) =>
      prev.map((a) => {
        if (!targetIds.has(a.id) || !a.customAnimations?.length) return a;
        const nextClips = a.customAnimations.filter((c) => c.id !== animId);
        return {
          ...a,
          customAnimations: nextClips.length > 0 ? nextClips : undefined,
        };
      }),
    );
    if (animationName === animId) {
      setAnimationName(V3_RIG_TAXONOMY[currentRigKind]?.defaultAnimation ?? 'idle');
    }
    flashNotice('Animasi kustom dihapus');
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0F1115] text-[#E8ECF2] overflow-hidden">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="h-14 px-6 border-b border-[#222834] bg-[#11141A] flex items-center justify-between gap-8 shrink-0 z-30">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('studio')}
          className="font-display text-lg font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Guroud V4
        </button>

        {/* Zone 2: 4 Concise Single-Line Navigation Links */}
        <nav className="flex items-center gap-6 text-sm font-medium">
          {(
            [
              { id: 'studio', label: 'Studio Chat' },
              { id: 'pack', label: 'Pack Sync' },
              { id: 'json', label: 'Blueprint JSON' },
              { id: 'docs', label: 'Format Docs' },
            ] as Array<{ id: TopTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === item.id
                  ? 'text-[#F8FAFC] border-[#E59A3C]'
                  : 'text-[#8C98AB] border-transparent hover:text-[#E8ECF2]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: 1 Primary CTA */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => handleExportJSON(activeAsset)}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#111318] bg-[#E59A3C] hover:bg-[#EEA952] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export V4 JSON
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 relative overflow-hidden">
        {activeTab === 'studio' || activeTab === 'pack' ? (
          <div className="w-full h-full flex overflow-hidden">
            {/* Dominant Unobstructed 3D Gouraud Viewport */}
            <div className="relative flex-1 min-w-0 h-full">
              <Viewport3D
                assets={stageAssets}
                meshSettings={meshSettings}
                animationName={animationName}
                activeCustomClip={activeCustomClip}
                playing={playing}
                speed={speed}
                displayMode={displayMode}
                cameraPreset={cameraPreset}
                cameraPresetVersion={cameraPresetVersion}
                selectedPrimitiveIndex={
                  activeTab === 'studio' ? (selectedPrimitive?.primitiveIndex ?? null) : null
                }
                gizmoMode={gizmoMode}
                gizmoEnabled={activeTab === 'studio'}
                onSelectPrimitive={
                  activeTab === 'studio' ? handleSelectPrimitiveFrom3D : undefined
                }
                onCommitGizmoTransform={
                  activeTab === 'studio' ? handleCommitGizmoTransform : undefined
                }
                onMetricsUpdate={setMetrics}
              />

              {/* Minimal Top-Left Specimen Title & Unboxed Tabular Metadata (Zero Pills) */}
              <div className="absolute top-4 left-5 z-10 pointer-events-none">
                <div className="font-display text-base font-semibold text-[#F8FAFC] tracking-tight">
                  {activeTab === 'pack'
                    ? `Pack Sync: ${V3_RIG_TAXONOMY[packKind].label}`
                    : activeAsset.nameId}
                </div>
                <div className="mt-0.5 text-xs text-[#9AA6B8] font-mono-tabular">
                  {activeTab === 'pack'
                    ? `${stageAssets.length} variasi serempak`
                    : V3_RIG_TAXONOMY[activeAsset.rigKind]?.label ?? activeAsset.rigKind}
                  {metrics && (
                    <>
                      {' · '}
                      {metrics.primitiveCount} prim · {metrics.triangleCount} tris ·{' '}
                      {metrics.boneCount} bones · {metrics.buildMs} ms
                    </>
                  )}
                </div>
              </div>

              {/* Subtle Export Confirmation Toast */}
              {exportNotice && (
                <div className="absolute top-4 right-5 z-20 px-3.5 py-2 rounded-lg bg-[#161B24] border border-[#E59A3C]/50 text-xs text-[#F5D09B]">
                  {exportNotice}
                </div>
              )}

              {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion, Solid Tinted Surface - No backdrop-blur over WebGL) */}
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center max-w-[94%] w-fit">
                <button
                  type="button"
                  onClick={() => setDockExpanded((prev) => !prev)}
                  className="mb-1.5 flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#141820]/95 border border-[#252D3C] text-[11px] font-medium text-[#9AA6B8] hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {dockExpanded ? (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" /> Sembunyikan Kontrol
                    </>
                  ) : (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" /> Tampilkan Kontrol
                    </>
                  )}
                </button>

                {dockExpanded && (
                  <div className="bg-[#141820]/96 border border-[#252D3C] rounded-xl px-3.5 py-2.5 shadow-xl space-y-2 max-w-full">
                    {/* Active 3D Object Transform Gizmo Controls (Translate / Rotate / Scale + Undo) */}
                    {activeTab === 'studio' && selectedPrimitive && (
                      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 pb-2 border-b border-[#1F2533] text-[11px]">
                        <span className="flex items-center gap-1.5 font-mono-tabular text-[#FBBF24] whitespace-nowrap">
                          <Crosshair className="w-3 h-3" />#{selectedPrimitive.primitiveIndex} ·{' '}
                          {selectedPrimitive.kind} · {selectedPrimitive.part}
                        </span>

                        <div className="flex items-center gap-0.5 p-0.5 bg-[#0F1115] rounded-md border border-[#232A38]">
                          {(
                            [
                              { id: 'translate', label: 'Geser (G)', icon: Move },
                              { id: 'rotate', label: 'Putar (R)', icon: RotateCw },
                              { id: 'scale', label: 'Skala (S)', icon: Maximize2 },
                            ] as const
                          ).map((gm) => {
                            const Icon = gm.icon;
                            return (
                              <button
                                key={gm.id}
                                type="button"
                                onClick={() => setGizmoMode(gm.id)}
                                className={`flex items-center gap-1 px-2 py-0.5 rounded font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                  gizmoMode === gm.id
                                    ? 'bg-[#E59A3C] text-[#111318]'
                                    : 'text-[#8C98AB] hover:text-[#F8FAFC]'
                                }`}
                              >
                                <Icon className="w-3 h-3" />
                                {gm.label}
                              </button>
                            );
                          })}
                        </div>

                        {undoStack.length > 0 && (
                          <button
                            type="button"
                            onClick={handleUndoTransform}
                            title="Urungkan perubahan terakhir (Ctrl+Z)"
                            className="flex items-center gap-1 px-2 py-0.5 text-[#D5DDE8] bg-[#1C222E] hover:bg-[#262E3E] border border-[#2C3546] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Undo2 className="w-3 h-3" />
                            Undo
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setSelectedPrimitive(null)}
                          title="Lepas seleksi (Esc)"
                          className="p-1 text-[#8C98AB] hover:text-[#F8FAFC] rounded transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Compact Mars Poly V4 Sliders: Poly Density + Fixed Joint Blend + Generic Blend Slider + Gouraud Tone */}
                    {meshPanelOpen && (
                      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pb-2 border-b border-[#1F2533] text-[11px]">
                        {/* Poly Density Slider (0.6x Ultra Low -> 1.5x Smooth) */}
                        <label className="flex items-center gap-2 text-[#9AA6B8] whitespace-nowrap">
                          <span>Poly</span>
                          <input
                            type="range"
                            min={0.6}
                            max={1.5}
                            step={0.1}
                            value={meshSettings.polyScale}
                            onChange={(e) =>
                              setMeshSettings((s) => ({
                                ...s,
                                polyScale: Number(e.target.value),
                              }))
                            }
                            className="w-16 accent-[#E59A3C] cursor-pointer"
                          />
                          <span className="font-mono-tabular text-[#E8ECF2] w-7 text-right">
                            {meshSettings.polyScale.toFixed(1)}×
                          </span>
                        </label>

                        {/* Generic Proximity Normal-Only Blend Slider (Fixed Joint Blend stays always ON) */}
                        <label
                          className="flex items-center gap-2 text-[#9AA6B8] whitespace-nowrap"
                          title="Blend Normal Sendi selalu aktif; slider ini mengatur radius Generik Blend normal-only antar titik berdekatan (hingga 35cm)"
                        >
                          <span>Generik Blend</span>
                          <input
                            type="range"
                            min={0}
                            max={0.35}
                            step={0.005}
                            value={meshSettings.genericBlendRadius}
                            onChange={(e) =>
                              setMeshSettings((s) => ({
                                ...s,
                                genericBlendRadius: Number(e.target.value),
                              }))
                            }
                            className="w-24 accent-[#E59A3C] cursor-pointer"
                          />
                          <span className="font-mono-tabular text-[#E8ECF2] w-12 text-right">
                            {meshSettings.genericBlendRadius === 0
                              ? 'OFF'
                              : `${(meshSettings.genericBlendRadius * 100).toFixed(1)}cm`}
                          </span>
                        </label>

                        {/* Gouraud AO Top/Bot Contrast */}
                        <label className="flex items-center gap-2 text-[#9AA6B8] whitespace-nowrap">
                          <span>Gouraud AO</span>
                          <input
                            type="range"
                            min={0}
                            max={1.4}
                            step={0.05}
                            value={meshSettings.gouraudContrast}
                            onChange={(e) =>
                              setMeshSettings((s) => ({
                                ...s,
                                gouraudContrast: Number(e.target.value),
                              }))
                            }
                            className="w-16 accent-[#E59A3C] cursor-pointer"
                          />
                          <span className="font-mono-tabular text-[#E8ECF2] w-8 text-right">
                            {Math.round(meshSettings.gouraudContrast * 100)}%
                          </span>
                        </label>

                        {/* Gouraud Vertex Color Tone Preset */}
                        <div className="flex items-center gap-0.5 p-0.5 bg-[#0F1115] rounded-md border border-[#232A38]">
                          {(
                            [
                              { id: 'mars_sun', label: 'Mars Sun' },
                              { id: 'neutral', label: 'Neutral' },
                              { id: 'vibrant', label: 'Vibrant' },
                              { id: 'clay', label: 'Clay' },
                            ] as Array<{ id: GouraudTonePreset; label: string }>
                          ).map((tone) => (
                            <button
                              key={tone.id}
                              type="button"
                              onClick={() =>
                                setMeshSettings((s) => ({ ...s, tonePreset: tone.id }))
                              }
                              className={`px-2 py-0.5 rounded font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                meshSettings.tonePreset === tone.id
                                  ? 'bg-[#252D3D] text-[#F8FAFC]'
                                  : 'text-[#8C98AB] hover:text-[#E8ECF2]'
                              }`}
                            >
                              {tone.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Row 1: Pack Kind Selector (in Pack mode) + Shared V3 Animations + Play/Speed */}
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {activeTab === 'pack' && (
                        <select
                          aria-label="Pilih Pack Rig Kind"
                          value={packKind}
                          onChange={(e) => setPackKind(e.target.value as RigKind)}
                          className="bg-[#0F1115] border border-[#2C3546] text-xs text-[#F8FAFC] rounded-md px-2.5 py-1.5 focus:outline-none focus:border-[#E59A3C]"
                        >
                          {ALL_RIG_KINDS.map((k) => {
                            const cnt = assets.filter((a) => a.rigKind === k).length;
                            return (
                              <option key={k} value={k}>
                                {V3_RIG_TAXONOMY[k].label} ({cnt})
                              </option>
                            );
                          })}
                        </select>
                      )}

                      <button
                        type="button"
                        onClick={() => setPlaying((p) => !p)}
                        aria-label={playing ? 'Pause' : 'Play'}
                        className="p-1.5 rounded-md bg-[#1E2430] hover:bg-[#283040] text-[#F8FAFC] transition-colors shrink-0 cursor-pointer"
                      >
                        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>

                      <div className="flex flex-wrap items-center gap-1 p-0.5 bg-[#0F1115] rounded-md border border-[#232A38]">
                        {availableAnims.map((anim) => (
                          <button
                            key={anim}
                            type="button"
                            onClick={() => {
                              setAnimationName(anim);
                              setPlaying(true);
                            }}
                            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              animationName === anim
                                ? 'bg-[#E59A3C] text-[#111318]'
                                : 'text-[#9AA6B8] hover:text-[#F8FAFC]'
                            }`}
                          >
                            {ANIMATION_LABELS[anim] ?? anim}
                          </button>
                        ))}
                        {activeCustomClips.map((clip) => {
                          const isSelected = animationName === clip.id;
                          return (
                            <div
                              key={clip.id}
                              className={`flex items-center rounded transition-colors shrink-0 ${
                                isSelected
                                  ? 'bg-[#E59A3C] text-[#111318]'
                                  : 'bg-[#171C27] text-[#F5D09B] border border-[#E59A3C]/30 hover:border-[#E59A3C]/70'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setAnimationName(clip.id);
                                  setPlaying(true);
                                }}
                                title={`${clip.label} (${clip.duration.toFixed(1)}s · ${clip.keyframes.length} kf)`}
                                className="pl-2.5 pr-1 py-1 text-xs font-medium whitespace-nowrap cursor-pointer"
                              >
                                {clip.label}
                              </button>
                              <button
                                type="button"
                                aria-label={`Hapus animasi ${clip.label}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteCustomAnim(clip.id);
                                }}
                                className={`pr-1.5 pl-0.5 py-1 rounded-r transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'text-[#111318]/75 hover:text-[#111318]'
                                    : 'text-[#8C98AB] hover:text-[#FCA5A5]'
                                }`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setSpeed((s) => (s === 1 ? 1.5 : s === 1.5 ? 0.5 : 1))
                        }
                        className="px-2 py-1 text-xs font-mono-tabular text-[#9AA6B8] hover:text-[#F8FAFC] bg-[#1A1F2A] border border-[#262E3D] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {speed.toFixed(1)}×
                      </button>
                    </div>

                    {/* Row 2: Display Mode + Mesh Sliders Toggle + Camera Presets + Direct Exports */}
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1.5 border-t border-[#1F2533]">
                      <div className="flex items-center gap-0.5 p-0.5 bg-[#0F1115] rounded-md border border-[#232A38]">
                        {DISPLAY_MODES.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setDisplayMode(m.id)}
                            className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              displayMode === m.id
                                ? 'bg-[#252D3D] text-[#F8FAFC]'
                                : 'text-[#8C98AB] hover:text-[#E8ECF2]'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setMeshPanelOpen((v) => !v)}
                        className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          meshPanelOpen
                            ? 'bg-[#242C3B] border-[#E59A3C]/60 text-[#E59A3C]'
                            : 'bg-[#191E28] border-[#252D3C] text-[#8C98AB] hover:text-[#F8FAFC]'
                        }`}
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        Mesh & Gouraud
                      </button>

                      <div className="flex items-center gap-1">
                        {CAMERA_PRESETS.map((cp) => (
                          <button
                            key={cp.id}
                            type="button"
                            onClick={() => {
                              setCameraPreset(cp.id);
                              setCameraPresetVersion((v) => v + 1);
                            }}
                            className="px-2 py-1 text-[11px] text-[#8C98AB] hover:text-[#F8FAFC] bg-[#191E28] hover:bg-[#232A38] border border-[#252D3C] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {cp.label}
                          </button>
                        ))}
                      </div>

                      {activeTab === 'pack' ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() =>
                              handleBatchGenerate(
                                packKind,
                                `Variasi RPG ${V3_RIG_TAXONOMY[packKind].label}`,
                              )
                            }
                            className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#E59A3C] bg-[#1E232E] hover:bg-[#272E3D] border border-[#343E52] rounded whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                          >
                            {isGenerating ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Layers className="w-3 h-3" />
                            )}
                            +3 Variasi AI
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const f = exportKindPackV3JSON(packKind, stageAssets, meshSettings);
                              flashNotice(`Pack diekspor: ${f}`);
                            }}
                            className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#D5DDE8] bg-[#1E232E] hover:bg-[#272E3D] border border-[#343E52] rounded whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            Export Pack JSON
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isExportingGlb}
                          onClick={() => handleExportGLB(activeAsset)}
                          className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#D5DDE8] bg-[#1E232E] hover:bg-[#272E3D] border border-[#343E52] rounded whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                        >
                          {isExportingGlb ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Download className="w-3 h-3" />
                          )}
                          Export GLB
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Docked Studio Panel: Switch cleanly between AI Chat & Live JSON Editor */}
            {activeTab === 'studio' && (
              <div className="w-[400px] xl:w-[440px] shrink-0 h-full flex flex-col border-l border-[#222834] bg-[#13161D]">
                <div className="h-10 px-3 border-b border-[#1E2430] bg-[#101319] flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setRightPanelTab('chat')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        rightPanelTab === 'chat'
                          ? 'bg-[#1D2330] text-[#F8FAFC]'
                          : 'text-[#8C98AB] hover:text-[#E8ECF2]'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      AI Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightPanelTab('json')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        rightPanelTab === 'json'
                          ? 'bg-[#1D2330] text-[#F8FAFC]'
                          : 'text-[#8C98AB] hover:text-[#E8ECF2]'
                      }`}
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      JSON Editor
                    </button>
                  </div>

                  {undoStack.length > 0 && rightPanelTab === 'json' && (
                    <button
                      type="button"
                      onClick={handleUndoTransform}
                      title="Urungkan perubahan (Ctrl+Z)"
                      className="flex items-center gap-1 px-2 py-1 text-[11px] text-[#9AA6B8] hover:text-[#F8FAFC] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Undo2 className="w-3 h-3" />
                      Undo
                    </button>
                  )}
                </div>

                <div className="flex-1 min-h-0 overflow-hidden">
                  {rightPanelTab === 'chat' ? (
                    <ChatSculptorPanel
                      assets={assets}
                      activeAssetId={activeAsset.id}
                      activeAssetRigKind={activeAsset.rigKind}
                      activeAnimationName={animationName}
                      messages={messages}
                      isGenerating={isGenerating}
                      chatMode={chatMode}
                      rigKindHint={rigKindHint}
                      providerConfig={providerConfig}
                      providerPanelOpen={providerPanelOpen}
                      onChatModeChange={setChatMode}
                      onProviderPanelOpenChange={setProviderPanelOpen}
                      onProviderConfigChange={setProviderConfig}
                      onRigKindHintChange={setRigKindHint}
                      onSendMessage={handleSendMessage}
                      onBatchGenerate={handleBatchGenerate}
                      onSelectAsset={(id) => {
                        setActiveAssetId(id);
                        const found = assets.find((a) => a.id === id);
                        if (found) {
                          setAnimationName(V3_RIG_TAXONOMY[found.rigKind]?.defaultAnimation ?? 'idle');
                        }
                      }}
                      onPlayAnimation={(animId) => {
                        setAnimationName(animId);
                        setPlaying(true);
                      }}
                      onDeleteAsset={handleDeleteAsset}
                      onExportJSON={handleExportJSON}
                    />
                  ) : (
                    <StudioJsonInspector
                      asset={activeAsset}
                      meshSettings={meshSettings}
                      selectedPrimitive={selectedPrimitive}
                      selectionNonce={selectionNonce}
                      onSelectPrimitiveIndex={handleSelectPrimitiveIndex}
                      onApplyAsset={handleApplyEditedAsset}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        ) : activeTab === 'json' ? (
          <JsonBlueprintView
            asset={activeAsset}
            meshSettings={meshSettings}
            selectedPrimitive={selectedPrimitive}
            onSelectPrimitiveIndex={handleSelectPrimitiveIndex}
            onApplyAsset={handleApplyEditedAsset}
            onExportJSON={handleExportJSON}
            onExportGLB={handleExportGLB}
          />
        ) : (
          <FormatDocsView />
        )}
      </main>
    </div>
  );
}
