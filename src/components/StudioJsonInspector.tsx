import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Code2, Crosshair, RefreshCw, Wand2 } from 'lucide-react';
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
import JsonCodeEditor, {
  type JsonJumpTarget,
  type JsonLineRangeHighlight,
} from './JsonCodeEditor';

interface StudioJsonInspectorProps {
  asset: MarsPolyV3Asset;
  meshSettings: MeshGouraudSettings;
  selectedPrimitive: SelectedPrimitiveInfo | null;
  selectionNonce: number;
  onSelectPrimitiveIndex: (index: number | null) => void;
  onApplyAsset: (updated: MarsPolyV3Asset) => void;
}

export default function StudioJsonInspector({
  asset,
  meshSettings,
  selectedPrimitive,
  selectionNonce,
  onSelectPrimitiveIndex,
  onApplyAsset,
}: StudioJsonInspectorProps) {
  const [rawJson, setRawJson] = useState('');
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorLine, setErrorLine] = useState<number | null>(null);
  const [appliedToast, setAppliedToast] = useState(false);
  const [manualHighlight, setManualHighlight] = useState<JsonLineRangeHighlight | null>(null);
  const [jumpTarget, setJumpTarget] = useState<JsonJumpTarget | null>(null);
  const jumpNonceRef = useRef(0);

  // Sync editor JSON whenever the active asset changes (AI edit, preset switch, or 3D gizmo drag)
  useEffect(() => {
    const formatted = JSON.stringify(toCleanMarsPolyV3JSON(asset, true, meshSettings), null, 2);
    setRawJson(formatted);
    setDirty(false);
    setError(null);
    setErrorLine(null);
  }, [asset, meshSettings]);

  const primitiveRanges = useMemo(
    () => locateTopLevelArrayItemRanges(rawJson, 'primitives'),
    [rawJson],
  );

  const sketchRanges = useMemo(
    () => locateTopLevelArrayItemRanges(rawJson, 'sketches'),
    [rawJson],
  );

  const selectedRange = useMemo(() => {
    if (!selectedPrimitive) return null;
    return primitiveRanges[selectedPrimitive.primitiveIndex] ?? null;
  }, [primitiveRanges, selectedPrimitive]);

  // Auto-jump and highlight whenever the user clicks a 3D mesh (selectionNonce increments)
  useEffect(() => {
    if (!selectedPrimitive || selectionNonce === 0) return;
    const range = primitiveRanges[selectedPrimitive.primitiveIndex];
    if (!range) return;
    setManualHighlight(null);
    jumpNonceRef.current += 1;
    setJumpTarget({
      startLine: range.startLine,
      endLine: range.endLine,
      startChar: range.startChar,
      endChar: range.endChar,
      nonce: jumpNonceRef.current,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionNonce, selectedPrimitive?.primitiveIndex]);

  const activeHighlight: JsonLineRangeHighlight | null =
    manualHighlight ??
    (selectedRange
      ? { startLine: selectedRange.startLine, endLine: selectedRange.endLine }
      : null);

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
      setDirty(false);
      onApplyAsset({
        ...parsed,
        schemaVersion: 'mars-poly-v4',
        id: parsed.id || asset.id,
        rigKind: parsed.rigKind || asset.rigKind,
        primitives: parsed.primitives,
        _meta: asset._meta ?? { source: 'ai_sculptor', createdAt: new Date().toISOString() },
      });
      setAppliedToast(true);
      setTimeout(() => setAppliedToast(false), 1500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Format JSON tidak valid.';
      setError(msg);
      setErrorLine(extractJsonErrorLine(rawJson, msg));
    }
  };

  const handleFormat = () => {
    try {
      const parsed = JSON.parse(rawJson);
      setRawJson(JSON.stringify(parsed, null, 2));
      setError(null);
      setErrorLine(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Format JSON tidak valid.';
      setError(msg);
      setErrorLine(extractJsonErrorLine(rawJson, msg));
    }
  };

  const handleJumpToSketch = (sketchId: string) => {
    const found = sketchRanges.find((s) => s.id === sketchId);
    if (!found) return;
    setManualHighlight({ startLine: found.startLine, endLine: found.endLine });
    jumpNonceRef.current += 1;
    setJumpTarget({
      startLine: found.startLine,
      endLine: found.endLine,
      startChar: found.startChar,
      endChar: found.endChar,
      nonce: jumpNonceRef.current,
    });
  };

  const handleJumpToPrimitiveIndex = (idx: number) => {
    setManualHighlight(null);
    onSelectPrimitiveIndex(idx);
    const range = primitiveRanges[idx];
    if (!range) return;
    jumpNonceRef.current += 1;
    setJumpTarget({
      startLine: range.startLine,
      endLine: range.endLine,
      startChar: range.startChar,
      endChar: range.endChar,
      nonce: jumpNonceRef.current,
    });
  };

  const handleCursorLineChange = (lineNum: number) => {
    setManualHighlight(null);
    const hit = findItemRangeAtLine(primitiveRanges, lineNum);
    if (hit && hit.index !== selectedPrimitive?.primitiveIndex) {
      onSelectPrimitiveIndex(hit.index);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#13161D]">
      {/* Selected Object & Line Status Strip */}
      <div className="px-4 py-2.5 border-b border-[#1E2430] bg-[#11141B] space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            {selectedPrimitive ? (
              <div className="flex items-center gap-1.5 text-xs text-[#F8FAFC] font-mono-tabular truncate">
                <Crosshair className="w-3.5 h-3.5 text-[#E59A3C] shrink-0" />
                <span className="font-semibold text-[#FBBF24]">
                  #{selectedPrimitive.primitiveIndex}
                </span>
                <span className="text-[#64748B]">·</span>
                <span className="truncate">{selectedPrimitive.kind}</span>
                <span className="text-[#64748B]">·</span>
                <span className="text-[#9AA6B8] truncate">{selectedPrimitive.part}</span>
                {selectedRange && (
                  <>
                    <span className="text-[#64748B]">·</span>
                    <span className="text-[#E59A3C] shrink-0">
                      Baris {selectedRange.startLine}–{selectedRange.endLine}
                    </span>
                  </>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-xs text-[#8C98AB]">
                <Code2 className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                <span>Klik objek di 3D untuk loncat ke baris JSON-nya</span>
              </div>
            )}
          </div>
        </div>

        {/* Compact Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedPrimitive?.originPrimitiveIndex !== undefined &&
              selectedPrimitive.originPrimitiveIndex !== selectedPrimitive.primitiveIndex && (
                <button
                  type="button"
                  onClick={() =>
                    handleJumpToPrimitiveIndex(selectedPrimitive.originPrimitiveIndex!)
                  }
                  className="px-2 py-1 text-[11px] font-medium text-[#D5DDE8] bg-[#1A202C] hover:bg-[#242C3D] border border-[#2B3447] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ke Sumber #{selectedPrimitive.originPrimitiveIndex}
                </button>
              )}
            {selectedPrimitive?.sketchId && (
              <button
                type="button"
                onClick={() => handleJumpToSketch(selectedPrimitive.sketchId!)}
                className="px-2 py-1 text-[11px] font-medium text-[#D5DDE8] bg-[#1A202C] hover:bg-[#242C3D] border border-[#2B3447] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sketch: {selectedPrimitive.sketchId}
              </button>
            )}
            <button
              type="button"
              onClick={handleFormat}
              title="Rapikan format JSON"
              className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#9AA6B8] hover:text-[#F8FAFC] bg-[#171C26] border border-[#252D3D] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Wand2 className="w-3 h-3" />
              Rapikan
            </button>
          </div>

          <button
            type="button"
            onClick={handleApply}
            className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              appliedToast
                ? 'bg-[#1D3B2E] text-[#6EE7B7] border border-[#2C6B50]'
                : dirty
                  ? 'bg-[#E59A3C] hover:bg-[#EEA952] text-[#111318]'
                  : 'bg-[#202736] hover:bg-[#2A3346] text-[#F8FAFC] border border-[#343E52]'
            }`}
          >
            {appliedToast ? (
              <>
                <Check className="w-3 h-3" /> Terkompilasi
              </>
            ) : (
              <>
                <RefreshCw className="w-3 h-3" /> Terapkan ke 3D
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="px-2.5 py-1.5 text-[11px] text-[#FCA5A5] bg-[#2B171A] border border-[#5B252C] rounded-md">
            {errorLine ? `Baris ${errorLine}: ` : ''}
            {error}
          </div>
        )}
      </div>

      {/* Synchronized Line-Numbered JSON Editor */}
      <div className="flex-1 min-h-0 p-3">
        <JsonCodeEditor
          value={rawJson}
          onChange={(next) => {
            setRawJson(next);
            setDirty(true);
          }}
          highlightRange={activeHighlight}
          jumpTarget={jumpTarget}
          errorLine={errorLine}
          onCursorLineChange={handleCursorLineChange}
          onShortcutApply={handleApply}
          className="h-full"
        />
      </div>

      <div className="px-4 py-2 border-t border-[#1E2430] text-[11px] text-[#6F7C91] flex items-center justify-between shrink-0">
        <span>Ctrl+S untuk langsung terapkan ke 3D</span>
        <span className="font-mono-tabular">{primitiveRanges.length} prim</span>
      </div>
    </div>
  );
}
