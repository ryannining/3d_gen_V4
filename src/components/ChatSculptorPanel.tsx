import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Send,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import type { AiProviderConfig, MarsPolyV3Asset, RigKind } from '../types/marsPolyV3';
import { ALL_RIG_KINDS, V3_RIG_TAXONOMY } from '../engine/v3RigTaxonomy';

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  images?: string[];
  generatedAssetId?: string;
  generatedAssetName?: string;
  generatedRigKind?: RigKind;
  generatedBatchIds?: string[];
  generatedAnimId?: string;
  generatedAnimLabel?: string;
  generatedAnimMeta?: string;
  error?: boolean;
}

interface AttachedImage {
  dataUrl: string;
  mimeType: string;
  base64: string;
  name: string;
}

interface ChatSculptorPanelProps {
  assets: MarsPolyV3Asset[];
  activeAssetId: string;
  activeAssetRigKind: RigKind;
  activeAnimationName: string;
  messages: ChatMessageItem[];
  isGenerating: boolean;
  chatMode: 'sculpt' | 'animate';
  rigKindHint: RigKind | 'auto';
  providerConfig: AiProviderConfig;
  providerPanelOpen: boolean;
  onChatModeChange: (mode: 'sculpt' | 'animate') => void;
  onProviderPanelOpenChange: (open: boolean) => void;
  onProviderConfigChange: (next: AiProviderConfig) => void;
  onRigKindHintChange: (kind: RigKind | 'auto') => void;
  onSendMessage: (
    text: string,
    images: Array<{ mimeType: string; data: string; previewUrl: string }>,
  ) => void;
  onBatchGenerate: (rigKind: RigKind, theme: string) => void;
  onSelectAsset: (id: string) => void;
  onPlayAnimation: (animId: string) => void;
  onDeleteAsset: (id: string) => void;
  onExportJSON: (asset: MarsPolyV3Asset) => void;
}

const OPENAI_PRESETS = [
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
];

const STARTER_PROMPTS = [
  'Buatkan iblis pasir bertanduk spiral (svgSweep) dan sayap berlubang simetris (svgExtrude + mirror)',
  'Tambahkan jubah gurun & visor bercahaya biru pada model aktif ini',
  'Buatkan burung hantu mekanik dengan sayap SVG extrude simetris dan mata emas',
  'Buatkan ksatria pasir berhelm revolve dengan perisai energi di punggung',
];

const ANIMATION_STARTER_PROMPTS = [
  'Bikin animasi push up yang halus dan ritmis',
  'Bikin animasi duduk santai sambil menoleh kiri kanan',
  'Bikin animasi melambai menyapa dengan tangan kanan',
  'Bikin animasi menari kemenangan (victory dance)',
];

export default function ChatSculptorPanel({
  assets,
  activeAssetId,
  activeAssetRigKind,
  activeAnimationName,
  messages,
  isGenerating,
  chatMode,
  rigKindHint,
  providerConfig,
  providerPanelOpen,
  onChatModeChange,
  onProviderPanelOpenChange,
  onProviderConfigChange,
  onRigKindHintChange,
  onSendMessage,
  onBatchGenerate,
  onSelectAsset,
  onPlayAnimation,
  onDeleteAsset,
  onExportJSON,
}: ChatSculptorPanelProps) {
  const [tab, setTab] = useState<'chat' | 'library'>('chat');
  const [input, setInput] = useState('');
  const [attachedImages, setAttachedImages] = useState<AttachedImage[]>([]);
  const [libraryFilter, setLibraryFilter] = useState<RigKind | 'all'>('all');
  const [showKey, setShowKey] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [providerFeedback, setProviderFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const handleLoadProviderModels = async () => {
    setLoadingModels(true);
    setProviderFeedback(null);
    try {
      const resp = await fetch('/api/provider/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: providerConfig.baseUrl,
          apiKey: providerConfig.apiKey,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        models?: string[];
        error?: string;
      };
      if (!resp.ok || data.error) {
        throw new Error(data.error || `Error HTTP ${resp.status}`);
      }
      const list = Array.isArray(data.models) ? data.models : [];
      setAvailableModels(list);
      if (list.length > 0 && !providerConfig.model.trim()) {
        onProviderConfigChange({ ...providerConfig, model: list[0] });
      }
      setProviderFeedback({
        ok: true,
        text:
          list.length > 0
            ? `Terhubung · ${list.length} model tersedia`
            : 'Terhubung · ketik nama model manual',
      });
    } catch (err) {
      setProviderFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal memuat daftar model.',
      });
    } finally {
      setLoadingModels(false);
    }
  };

  const handleImagePick = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 3 - attachedImages.length);
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result ?? '');
        const commaIdx = dataUrl.indexOf(',');
        if (commaIdx === -1) return;
        setAttachedImages((prev) =>
          [
            ...prev,
            {
              dataUrl,
              mimeType: file.type,
              base64: dataUrl.slice(commaIdx + 1),
              name: file.name,
            },
          ].slice(0, 3),
        );
      };
      reader.readAsDataURL(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && attachedImages.length === 0) || isGenerating) return;
    const textToSend =
      trimmed || 'Buat model low-poly Gouraud mars-poly-v3 dari gambar referensi ini.';
    onSendMessage(
      textToSend,
      attachedImages.map((img) => ({
        mimeType: img.mimeType,
        data: img.base64,
        previewUrl: img.dataUrl,
      })),
    );
    setInput('');
    setAttachedImages([]);
    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
  };

  const filteredAssets =
    libraryFilter === 'all' ? assets : assets.filter((a) => a.rigKind === libraryFilter);

  const batchKind: RigKind = rigKindHint === 'auto' ? 'quadruped' : rigKindHint;

  return (
    <aside className="flex flex-col h-full bg-[#13161C] border-l border-[#222834] text-[#E8ECF2] overflow-hidden">
      {/* Top Panel Switcher */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#222834] shrink-0">
        <div className="flex items-center gap-1 p-1 bg-[#0F1115] rounded-lg border border-[#222834]">
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'chat'
                ? 'bg-[#1D222D] text-[#F8FAFC]'
                : 'text-[#8C98AB] hover:text-[#E8ECF2]'
            }`}
          >
            Chat AI Sculptor
          </button>
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'library'
                ? 'bg-[#1D222D] text-[#F8FAFC]'
                : 'text-[#8C98AB] hover:text-[#E8ECF2]'
            }`}
          >
            Koleksi ({assets.length})
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setTab('chat');
              onProviderPanelOpenChange(!providerPanelOpen);
            }}
            title="Pengaturan Provider AI (Default atau OpenAI-Compatible)"
            className={`p-1.5 rounded-lg border transition-colors shrink-0 cursor-pointer ${
              providerPanelOpen || providerConfig.provider === 'openai_compat'
                ? 'bg-[#232938] border-[#E59A3C]/70 text-[#E59A3C]'
                : 'bg-[#1A1F29] hover:bg-[#232936] border-[#2B3342] text-[#9AA6B8] hover:text-[#F8FAFC]'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={isGenerating}
            onClick={() => {
              setTab('chat');
              onBatchGenerate(
                batchKind,
                `Variasi Fauna RPG ${V3_RIG_TAXONOMY[batchKind].label} Mars`,
              );
            }}
            title="Generate 3 variasi spesies sekaligus dengan rigKind dan animasi yang sama"
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#E59A3C] hover:text-[#F5B96B] bg-[#1A1F29] hover:bg-[#232936] border border-[#2B3342] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            Batch 3x
          </button>
        </div>
      </div>

      {tab === 'chat' ? (
        <>
          {/* Compact Mode Switcher (Model 3D vs Animasi AI) + Target Rig Bar */}
          <div className="px-4 py-2 border-b border-[#222834] bg-[#11141A] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-0.5 p-0.5 bg-[#0F1115] rounded-md border border-[#242B38]">
              <button
                type="button"
                onClick={() => onChatModeChange('sculpt')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  chatMode === 'sculpt'
                    ? 'bg-[#242C3B] text-[#F8FAFC]'
                    : 'text-[#8C98AB] hover:text-[#E8ECF2]'
                }`}
              >
                Model 3D
              </button>
              <button
                type="button"
                onClick={() => onChatModeChange('animate')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  chatMode === 'animate'
                    ? 'bg-[#E59A3C] text-[#111318]'
                    : 'text-[#8C98AB] hover:text-[#E8ECF2]'
                }`}
              >
                Animasi AI
              </button>
            </div>

            {chatMode === 'sculpt' ? (
              <select
                aria-label="Target Rig Kind"
                value={rigKindHint}
                onChange={(e) => onRigKindHintChange(e.target.value as RigKind | 'auto')}
                className="bg-[#0F1115] border border-[#262D3B] text-xs text-[#D5DDE8] rounded-md px-2 py-1 focus:outline-none focus:border-[#E59A3C] max-w-[165px]"
              >
                <option value="auto">Rig: Otomatis</option>
                {ALL_RIG_KINDS.map((k) => (
                  <option key={k} value={k}>
                    Rig: {V3_RIG_TAXONOMY[k].label}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-[11px] font-mono-tabular text-[#9AA6B8] truncate">
                {V3_RIG_TAXONOMY[activeAssetRigKind]?.label ?? activeAssetRigKind}
              </span>
            )}
          </div>

          {/* Collapsible AI Provider Config Drawer (Default Server vs OpenAI-Compatible) */}
          {providerPanelOpen && (
            <div className="px-4 py-3 border-b border-[#222834] bg-[#0F1218] space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9AA6B8]">
                  Provider AI
                </span>
                <div className="flex items-center gap-1 p-0.5 bg-[#151922] rounded-md border border-[#242B38]">
                  <button
                    type="button"
                    onClick={() => {
                      setProviderFeedback(null);
                      onProviderConfigChange({ ...providerConfig, provider: 'gemini' });
                    }}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                      providerConfig.provider === 'gemini'
                        ? 'bg-[#262F40] text-[#F8FAFC]'
                        : 'text-[#8C98AB] hover:text-[#E8ECF2]'
                    }`}
                  >
                    Default Server
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProviderFeedback(null);
                      onProviderConfigChange({ ...providerConfig, provider: 'openai_compat' });
                    }}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                      providerConfig.provider === 'openai_compat'
                        ? 'bg-[#E59A3C] text-[#111318]'
                        : 'text-[#8C98AB] hover:text-[#E8ECF2]'
                    }`}
                  >
                    OpenAI Compatible
                  </button>
                </div>
              </div>

              {providerConfig.provider === 'openai_compat' ? (
                <div className="space-y-2">
                  {/* Quick Endpoint Presets */}
                  <div className="flex flex-wrap items-center gap-1">
                    {OPENAI_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setProviderFeedback(null);
                          onProviderConfigChange({
                            ...providerConfig,
                            baseUrl: preset.baseUrl,
                            model: preset.model,
                          });
                        }}
                        className="px-2 py-0.5 text-[10px] font-medium text-[#9AA6B8] hover:text-[#F8FAFC] bg-[#161B24] hover:bg-[#202736] border border-[#262E3D] rounded transition-colors cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  {/* Base URL Input */}
                  <div className="space-y-1">
                    <label className="block text-[11px] text-[#8C98AB]">
                      Base URL API (HTTPS)
                    </label>
                    <input
                      type="url"
                      value={providerConfig.baseUrl}
                      onChange={(e) =>
                        onProviderConfigChange({ ...providerConfig, baseUrl: e.target.value })
                      }
                      placeholder="https://api.openai.com/v1"
                      className="w-full bg-[#131720] border border-[#283040] focus:border-[#E59A3C] rounded-md px-2.5 py-1.5 text-xs font-mono-tabular text-[#F1F5F9] placeholder-[#5B677B] focus:outline-none"
                    />
                  </div>

                  {/* API Key Input (Saved in browser localStorage for convenience) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block text-[11px] text-[#8C98AB]">API Key</label>
                      {providerConfig.apiKey.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setProviderFeedback(null);
                            onProviderConfigChange({ ...providerConfig, apiKey: '' });
                          }}
                          className="text-[10px] text-[#8C98AB] hover:text-[#F87171] transition-colors cursor-pointer"
                        >
                          Hapus Key
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={showKey ? 'text' : 'password'}
                        autoComplete="off"
                        spellCheck={false}
                        value={providerConfig.apiKey}
                        onChange={(e) =>
                          onProviderConfigChange({ ...providerConfig, apiKey: e.target.value })
                        }
                        placeholder="sk-..."
                        className="w-full bg-[#131720] border border-[#283040] focus:border-[#E59A3C] rounded-md pl-2.5 pr-8 py-1.5 text-xs font-mono-tabular text-[#F1F5F9] placeholder-[#5B677B] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((v) => !v)}
                        aria-label={showKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[#7D8A9E] hover:text-[#E8ECF2] cursor-pointer"
                      >
                        {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* Model Name + Fetch Models Button */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] text-[#8C98AB]">Nama Model</label>
                      <button
                        type="button"
                        disabled={loadingModels}
                        onClick={handleLoadProviderModels}
                        className="flex items-center gap-1 text-[10px] font-medium text-[#E59A3C] hover:text-[#F5B96B] disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`} />
                        Cek & Muat Model
                      </button>
                    </div>
                    <input
                      type="text"
                      list="openai-compat-models"
                      value={providerConfig.model}
                      onChange={(e) =>
                        onProviderConfigChange({ ...providerConfig, model: e.target.value })
                      }
                      placeholder="gpt-4o-mini / deepseek-chat / ..."
                      className="w-full bg-[#131720] border border-[#283040] focus:border-[#E59A3C] rounded-md px-2.5 py-1.5 text-xs font-mono-tabular text-[#F1F5F9] placeholder-[#5B677B] focus:outline-none"
                    />
                    {availableModels.length > 0 && (
                      <datalist id="openai-compat-models">
                        {availableModels.map((m) => (
                          <option key={m} value={m} />
                        ))}
                      </datalist>
                    )}
                  </div>

                  {providerFeedback && (
                    <div
                      className={`flex items-center gap-1.5 text-[11px] px-2.5 py-1.5 rounded-md border ${
                        providerFeedback.ok
                          ? 'bg-[#122620] border-[#1F4E3F] text-[#6EE7B7]'
                          : 'bg-[#2B171A] border-[#5B252C] text-[#F7B6BE]'
                      }`}
                    >
                      {providerFeedback.ok && <Check className="w-3 h-3 shrink-0" />}
                      <span className="truncate">{providerFeedback.text}</span>
                    </div>
                  )}

                  <p className="text-[10px] text-[#78859A] leading-snug">
                    Base URL, model, dan API Key otomatis diingat di browser ini agar tidak hilang
                    saat refresh, dan diteruskan aman lewat proxy server HTTPS.
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-[#8C98AB] leading-relaxed">
                  Menggunakan AI bawaan server tanpa perlu konfigurasi. Beralih ke{' '}
                  <span className="text-[#E59A3C]">OpenAI Compatible</span> untuk memakai endpoint &
                  API key Anda sendiri.
                </p>
              )}
            </div>
          )}

          {/* Conversation Feed */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#202736] text-[#F1F5F9]'
                      : msg.error
                        ? 'bg-[#2B171A] border border-[#5B252C] text-[#F7B6BE]'
                        : 'bg-[#181C24] border border-[#242B38] text-[#D8E0EB]'
                  }`}
                >
                  {msg.images && msg.images.length > 0 && (
                    <div className="flex gap-1.5 mb-2">
                      {msg.images.map((src, i) => (
                        <img
                          key={i}
                          src={src}
                          alt="Referensi 3D"
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 object-cover rounded-md border border-white/10"
                        />
                      ))}
                    </div>
                  )}
                  <p className="whitespace-pre-wrap">{msg.text}</p>

                  {msg.generatedAssetId && (
                    <button
                      type="button"
                      onClick={() => onSelectAsset(msg.generatedAssetId!)}
                      className={`mt-2.5 w-full text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                        activeAssetId === msg.generatedAssetId
                          ? 'bg-[#232A38] border-[#E59A3C]/70 text-[#F8FAFC]'
                          : 'bg-[#12151B] border-[#283040] text-[#CBD5E1] hover:border-[#3E4A60]'
                      }`}
                    >
                      <div className="text-xs font-medium text-[#F8FAFC] truncate">
                        {msg.generatedAssetName}
                      </div>
                      <div className="text-[11px] text-[#8C98AB] mt-0.5">
                        {msg.generatedRigKind
                          ? V3_RIG_TAXONOMY[msg.generatedRigKind].label
                          : 'mars-poly-v3'}{' '}
                        · Klik untuk inspeksi di 3D
                      </div>
                    </button>
                  )}

                  {msg.generatedAnimId && (
                    <button
                      type="button"
                      onClick={() => onPlayAnimation(msg.generatedAnimId!)}
                      className={`mt-2.5 w-full text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        activeAnimationName === msg.generatedAnimId
                          ? 'bg-[#232A38] border-[#E59A3C]/70 text-[#F8FAFC]'
                          : 'bg-[#12151B] border-[#283040] text-[#CBD5E1] hover:border-[#3E4A60]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#F8FAFC] truncate">
                          {msg.generatedAnimLabel || msg.generatedAnimId}
                        </div>
                        <div className="text-[11px] text-[#8C98AB] mt-0.5">
                          {msg.generatedAnimMeta || 'Custom Keyframe · Klik untuk putar di 3D'}
                        </div>
                      </div>
                      <Play className="w-3.5 h-3.5 text-[#E59A3C] shrink-0" />
                    </button>
                  )}

                  {msg.generatedBatchIds && msg.generatedBatchIds.length > 0 && (
                    <div className="mt-2.5 space-y-1.5">
                      {msg.generatedBatchIds.map((bid) => {
                        const found = assets.find((a) => a.id === bid);
                        if (!found) return null;
                        return (
                          <button
                            key={bid}
                            type="button"
                            onClick={() => onSelectAsset(bid)}
                            className={`w-full text-left px-2.5 py-1.5 rounded-md border text-xs transition-colors cursor-pointer flex items-center justify-between ${
                              activeAssetId === bid
                                ? 'bg-[#232A38] border-[#E59A3C]/70 text-[#F8FAFC]'
                                : 'bg-[#12151B] border-[#283040] text-[#CBD5E1] hover:border-[#3E4A60]'
                            }`}
                          >
                            <span className="truncate font-medium">{found.nameId}</span>
                            <span className="font-mono-tabular text-[11px] text-[#8C98AB] shrink-0 ml-2">
                              {found.primitives.length} prim
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {isGenerating && (
              <div className="flex items-center gap-2 text-xs text-[#9AA6B8] px-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E59A3C]" />
                <span>
                  {chatMode === 'animate'
                    ? 'Menyusun keyframe animasi AI untuk rig aktif...'
                    : 'Menyusun Gouraud primitives Mars Poly V4 & blend normal sendi...'}
                </span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Contextual Starter Prompt Shortcuts */}
          {(messages.length <= 2 || chatMode === 'animate') && (
            <div className="px-4 pb-2 flex flex-wrap gap-1.5 shrink-0">
              {(chatMode === 'animate' ? ANIMATION_STARTER_PROMPTS : STARTER_PROMPTS).map(
                (prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => setInput(prompt)}
                    className="text-left text-[11px] text-[#9AA6B8] hover:text-[#F8FAFC] bg-[#181C24] hover:bg-[#202634] border border-[#252C3A] rounded-md px-2.5 py-1.5 transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ),
              )}
            </div>
          )}

          {/* Chat Composer with Multi-Angle Reference Image Support */}
          <form
            onSubmit={handleSubmit}
            className="p-3.5 border-t border-[#222834] bg-[#11141A] shrink-0 space-y-2"
          >
            {attachedImages.length > 0 && (
              <div className="flex items-center gap-2">
                {attachedImages.map((img, idx) => (
                  <div key={idx} className="relative">
                    <img
                      src={img.dataUrl}
                      alt={img.name}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-md object-cover border border-[#313A4B]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setAttachedImages((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Hapus gambar"
                      className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#1C212C] border border-[#3B4457] text-[#E8ECF2] flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleImagePick}
                className="hidden"
              />
              {chatMode === 'sculpt' && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isGenerating || attachedImages.length >= 3}
                  title="Unggah gambar referensi (bisa turnaround multi-sudut)"
                  className="p-2.5 rounded-lg bg-[#181C24] hover:bg-[#212734] border border-[#283040] text-[#9AA6B8] hover:text-[#F8FAFC] transition-colors shrink-0 disabled:opacity-40 cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>
              )}

              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                placeholder={
                  chatMode === 'animate'
                    ? 'Minta animasi apa saja (mis. push up, duduk, hormat, salto, melambai)...'
                    : 'Deskripsikan model baru, revisi model aktif, atau minta animasi...'
                }
                className="flex-1 resize-none bg-[#0F1115] border border-[#283040] focus:border-[#E59A3C] rounded-lg px-3 py-2 text-[13px] text-[#F1F5F9] placeholder-[#68758A] focus:outline-none"
              />

              <button
                type="submit"
                disabled={isGenerating || (!input.trim() && attachedImages.length === 0)}
                aria-label="Kirim prompt"
                className="p-2.5 rounded-lg bg-[#E59A3C] hover:bg-[#EEA952] text-[#111318] font-medium transition-colors shrink-0 disabled:opacity-40 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </>
      ) : (
        /* Asset Library Tab */
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#222834] flex items-center gap-2 shrink-0">
            <select
              aria-label="Filter Rig Kind"
              value={libraryFilter}
              onChange={(e) => setLibraryFilter(e.target.value as RigKind | 'all')}
              className="w-full bg-[#0F1115] border border-[#262D3B] text-xs text-[#D5DDE8] rounded-md px-2.5 py-1.5 focus:outline-none focus:border-[#E59A3C]"
            >
              <option value="all">Semua Kind ({assets.length})</option>
              {ALL_RIG_KINDS.map((k) => {
                const cnt = assets.filter((a) => a.rigKind === k).length;
                return (
                  <option key={k} value={k}>
                    {V3_RIG_TAXONOMY[k].label} ({cnt})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#1E2430]">
            {filteredAssets.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#7D8A9E]">
                Belum ada model untuk kind ini. Gunakan Chat AI atau tombol Batch 3x.
              </div>
            ) : (
              filteredAssets.map((asset) => {
                const active = asset.id === activeAssetId;
                const isCustom = asset._meta?.source !== 'preset';
                return (
                  <div
                    key={asset.id}
                    onClick={() => onSelectAsset(asset.id)}
                    className={`px-4 py-3 transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                      active ? 'bg-[#1B212D]' : 'hover:bg-[#171B24]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#F1F5F9] truncate">
                        {asset.nameId}
                      </div>
                      <div className="text-[11px] text-[#8C98AB] mt-0.5 font-mono-tabular">
                        {V3_RIG_TAXONOMY[asset.rigKind]?.label ?? asset.rigKind} ·{' '}
                        {asset.primitives.length} prim · {asset.biome}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onExportJSON(asset);
                        }}
                        title="Download mars-poly-v3 JSON"
                        className="p-1.5 text-[#8C98AB] hover:text-[#F8FAFC] rounded hover:bg-[#252D3D] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteAsset(asset.id);
                          }}
                          title="Hapus aset custom"
                          className="p-1.5 text-[#8C98AB] hover:text-[#F87171] rounded hover:bg-[#2A1D22] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
