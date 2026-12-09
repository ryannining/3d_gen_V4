import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Check, Copy, Crosshair, Download, FileUp, RefreshCw } from 'lucide-react';
import type {
  MarsPolyV3Asset,
  MeshGouraudSettings,
  SelectedPrimitiveInfo,
} from '../types/marsPolyV3';
import { toCleanMarsPolyV3JSON } from '../engine/v3Exporter';
import {
  extractJsonErrorLine,
  findItemRangeAtLine,
  locateTopLevelArrayItemRanges,
} from '../engine/jsonLineLocator';
import SvgSketchPreviewPanel from './SvgSketchPreviewPanel';
import JsonCodeEditor, { type JsonJumpTarget } from './JsonCodeEditor';

interface JsonBlueprintViewProps {
  asset: MarsPolyV3Asset;
  meshSettings: MeshGouraudSettings;
  selectedPrimitive?: SelectedPrimitiveInfo | null;
  onSelectPrimitiveIndex?: (index: number | null) => void;
  onApplyAsset: (updated: MarsPolyV3Asset) => void;
  onExportJSON: (asset: MarsPolyV3Asset) => void;
  onExportGLB: (asset: MarsPolyV3Asset) => void;
}

export default function JsonBlueprintView({
  asset,
  meshSettings,
  selectedPrimitive = null,
  onSelectPrimitiveIndex,
  onApplyAsset,
  onExportJSON,
  onExportGLB,
}: JsonBlueprintViewProps) {
  const [rawJson, setRawJson] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errorLine, setErrorLine] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [appliedToast, setAppliedToast] = useState(false);
  const [jumpTarget, setJumpTarget] = useState<JsonJumpTarget | null>(null);
  const jumpNonceRef = useRef(0);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setRawJson(JSON.stringify(toCleanMarsPolyV3JSON(asset, true, meshSettings), null, 2));
    setError(null);
    setErrorLine(null);
  }, [asset, meshSettings]);

  const primitiveRanges = useMemo(
    () => locateTopLevelArrayItemRanges(rawJson, 'primitives'),
    [rawJson],
  );

  const selectedRange = useMemo(() => {
    if (!selectedPrimitive) return null;
    return primitiveRanges[selectedPrimitive.primitiveIndex] ?? null;
  }, [primitiveRanges, selectedPrimitive]);

  // Auto-jump to selected primitive when opening the Blueprint JSON tab
  useEffect(() => {
    if (!selectedRange) return;
    jumpNonceRef.current += 1;
    setJumpTarget({
      startLine: selectedRange.startLine,
      endLine: selectedRange.endLine,
      startChar: selectedRange.startChar,
      endChar: selectedRange.endChar,
      nonce: jumpNonceRef.current,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPrimitive?.primitiveIndex]);

  const handleApply = () => {
    try {
      const parsed = JSON.parse(rawJson) as MarsPolyV3Asset;
      if (!parsed || !Array.isArray(parsed.primitives) || parsed.primitives.length === 0) {
        setError('JSON harus memiliki array "primitives" dengan minimal 1 bentuk 3D.');
        setErrorLine(null);
        return;
      }
      setError(null);
      setErrorLine(null);
      onApplyAsset({
        ...parsed,
        schemaVersion: 'mars-poly-v4',
        id: parsed.id || asset.id,
        rigKind: parsed.rigKind || asset.rigKind,
        primitives: parsed.primitives,
        _meta: { source: 'ai_sculptor', createdAt: new Date().toISOString() },
      });
      setAppliedToast(true);
      setTimeout(() => setAppliedToast(false), 1800);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Format JSON tidak valid.';
      setError(msg);
      setErrorLine(extractJsonErrorLine(rawJson, msg));
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(rawJson);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        const parsed = JSON.parse(text) as MarsPolyV3Asset;
        if (!Array.isArray(parsed.primitives) || parsed.primitives.length === 0) {
          setError('File JSON bukan format mars-poly-v4 / mars-poly-v3 yang valid.');
          setErrorLine(null);
          return;
        }
        setRawJson(JSON.stringify(parsed, null, 2));
        setError(null);
        setErrorLine(null);
        onApplyAsset({
          ...parsed,
          schemaVersion: 'mars-poly-v4',
          id: parsed.id || `import_${Date.now()}`,
          primitives: parsed.primitives,
          _meta: { source: 'ai_sculptor', createdAt: new Date().toISOString() },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal membaca file JSON.';
        setError(msg);
        setErrorLine(extractJsonErrorLine(rawJson, msg));
      }
    };
    reader.readAsText(file);
    if (fileRef.current) fileRef.current.value = '';
  };

  const liveParsed = useMemo(() => {
    try {
      const p = JSON.parse(rawJson) as Partial<MarsPolyV3Asset>;
      if (p && typeof p === 'object') {
        return {
          sketches: Array.isArray(p.sketches) ? p.sketches : asset.sketches ?? [],
          primitives: Array.isArray(p.primitives) ? p.primitives : asset.primitives,
        };
      }
    } catch {
      // keep last valid asset while user is typing JSON
    }
    return {
      sketches: asset.sketches ?? [],
      primitives: asset.primitives,
    };
  }, [rawJson, asset]);

  const partDistribution = Array.from(
    liveParsed.primitives.reduce((map, p) => {
      if (p?.part) map.set(p.part, (map.get(p.part) ?? 0) + 1);
      return map;
    }, new Map<string, number>()),
  );

  const kindDistribution = Array.from(
    liveParsed.primitives.reduce((map, p) => {
      if (p?.kind) map.set(p.kind, (map.get(p.kind) ?? 0) + 1);
      return map;
    }, new Map<string, number>()),
  );

  return (
    <div className="h-full overflow-y-auto bg-[#0F1115] px-6 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#222834] pb-5">
          <div>
            <h1 className="text-2xl font-semibold text-[#F8FAFC] tracking-tight">
              Blueprint Mars Poly V4 JSON
            </h1>
            <p className="text-sm text-[#8C98AB] mt-1 font-mono-tabular">
              {asset.nameId} ({asset.nameEn}) · {asset.rigKind}
              {liveParsed.sketches.length > 0 ? ` · ${liveParsed.sketches.length} SVG sketches` : ''}
              {' · '}
              {liveParsed.primitives.length} primitives
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#D5DDE8] bg-[#161A22] hover:bg-[#1E2430] border border-[#272F3E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" />
              Import JSON
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#D5DDE8] bg-[#161A22] hover:bg-[#1E2430] border border-[#272F3E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Tersalin' : 'Salin JSON'}
            </button>
            <button
              type="button"
              onClick={() => onExportJSON(asset)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#D5DDE8] bg-[#161A22] hover:bg-[#1E2430] border border-[#272F3E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download V4 .json
            </button>
            <button
              type="button"
              onClick={() => onExportGLB(asset)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#111318] bg-[#E59A3C] hover:bg-[#EEA952] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export .glb
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Editable Line-Numbered Mars Poly V4 JSON Editor */}
          <div className="lg:col-span-8 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-[#9AA6B8]">
                <span>
                  Editor Blueprint <code className="font-mono-tabular text-[#E59A3C]">mars-poly-v4</code>
                </span>
                {selectedPrimitive && selectedRange && (
                  <span className="flex items-center gap-1 font-mono-tabular text-[#FBBF24]">
                    <Crosshair className="w-3 h-3" />#{selectedPrimitive.primitiveIndex}{' '}
                    {selectedPrimitive.kind} · Baris {selectedRange.startLine}–{selectedRange.endLine}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleApply}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F8FAFC] bg-[#202736] hover:bg-[#2A3346] border border-[#343E52] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {appliedToast ? 'Terkompilasi!' : 'Terapkan ke 3D (Ctrl+S)'}
              </button>
            </div>

            {error && (
              <div className="px-3.5 py-2.5 text-xs text-[#F7B6BE] bg-[#2B171A] border border-[#5B252C] rounded-lg">
                {errorLine ? `Baris ${errorLine}: ` : ''}
                {error}
              </div>
            )}

            <JsonCodeEditor
              value={rawJson}
              onChange={setRawJson}
              highlightRange={
                selectedRange
                  ? { startLine: selectedRange.startLine, endLine: selectedRange.endLine }
                  : null
              }
              jumpTarget={jumpTarget}
              errorLine={errorLine}
              onCursorLineChange={(lineNum) => {
                const hit = findItemRangeAtLine(primitiveRanges, lineNum);
                if (hit && onSelectPrimitiveIndex) {
                  onSelectPrimitiveIndex(hit.index);
                }
              }}
              onShortcutApply={handleApply}
              className="h-[560px]"
            />
          </div>

          {/* Right Summary: Live 2D SVG Sketch Preview + Bone Parts & Primitive Breakdown */}
          <div className="lg:col-span-4 space-y-5">
            <SvgSketchPreviewPanel
              sketches={liveParsed.sketches}
              primitives={liveParsed.primitives}
              polyScale={meshSettings.polyScale}
            />

            <div className="bg-[#13161C] border border-[#222834] rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-medium text-[#F8FAFC]">Distribusi Bone Parts</h3>
              <div className="divide-y divide-[#1E2430]">
                {partDistribution.map(([part, count]) => (
                  <div
                    key={part}
                    className="py-2 flex items-center justify-between text-xs"
                  >
                    <span className="font-mono-tabular text-[#D5DDE8]">{part}</span>
                    <span className="font-mono-tabular text-[#8C98AB]">{count} prim</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#13161C] border border-[#222834] rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-medium text-[#F8FAFC]">Komposisi Primitif V4</h3>
              <div className="divide-y divide-[#1E2430]">
                {kindDistribution.map(([kind, count]) => (
                  <div
                    key={kind}
                    className="py-2 flex items-center justify-between text-xs"
                  >
                    <span className="font-mono-tabular text-[#E59A3C]">{kind}</span>
                    <span className="font-mono-tabular text-[#8C98AB]">{count}×</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
