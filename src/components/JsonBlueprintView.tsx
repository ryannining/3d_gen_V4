import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Check, Copy, Download, FileUp, RefreshCw } from 'lucide-react';
import type { MarsPolyV3Asset, MeshGouraudSettings } from '../types/marsPolyV3';
import { toCleanMarsPolyV3JSON } from '../engine/v3Exporter';

interface JsonBlueprintViewProps {
  asset: MarsPolyV3Asset;
  meshSettings: MeshGouraudSettings;
  onApplyAsset: (updated: MarsPolyV3Asset) => void;
  onExportJSON: (asset: MarsPolyV3Asset) => void;
  onExportGLB: (asset: MarsPolyV3Asset) => void;
}

export default function JsonBlueprintView({
  asset,
  meshSettings,
  onApplyAsset,
  onExportJSON,
  onExportGLB,
}: JsonBlueprintViewProps) {
  const [rawJson, setRawJson] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [appliedToast, setAppliedToast] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setRawJson(JSON.stringify(toCleanMarsPolyV3JSON(asset, true, meshSettings), null, 2));
    setError(null);
  }, [asset, meshSettings]);

  const handleApply = () => {
    try {
      const parsed = JSON.parse(rawJson) as MarsPolyV3Asset;
      if (!parsed || !Array.isArray(parsed.primitives) || parsed.primitives.length === 0) {
        setError('JSON harus memiliki array "primitives" dengan minimal 1 bentuk 3D.');
        return;
      }
      setError(null);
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
      setError(err instanceof Error ? err.message : 'Format JSON tidak valid.');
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
          return;
        }
        setRawJson(JSON.stringify(parsed, null, 2));
        setError(null);
        onApplyAsset({
          ...parsed,
          schemaVersion: 'mars-poly-v4',
          id: parsed.id || `import_${Date.now()}`,
          primitives: parsed.primitives,
          _meta: { source: 'ai_sculptor', createdAt: new Date().toISOString() },
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal membaca file JSON.');
      }
    };
    reader.readAsText(file);
    if (fileRef.current) fileRef.current.value = '';
  };

  const partDistribution = Array.from(
    asset.primitives.reduce((map, p) => {
      map.set(p.part, (map.get(p.part) ?? 0) + 1);
      return map;
    }, new Map<string, number>()),
  );

  const kindDistribution = Array.from(
    asset.primitives.reduce((map, p) => {
      map.set(p.kind, (map.get(p.kind) ?? 0) + 1);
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
            <p className="text-sm text-[#8C98AB] mt-1">
              {asset.nameId} ({asset.nameEn}) · {asset.rigKind} · {asset.primitives.length} primitives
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
          {/* Editable Mars Poly V4 JSON Editor */}
          <div className="lg:col-span-8 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#9AA6B8]">
                Editor Blueprint <code className="font-mono-tabular text-[#E59A3C]">mars-poly-v4</code> (Kompatibel V3)
              </span>

              <button
                type="button"
                onClick={handleApply}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F8FAFC] bg-[#202736] hover:bg-[#2A3346] border border-[#343E52] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {appliedToast ? 'Terkompilasi!' : 'Terapkan ke 3D'}
              </button>
            </div>

            {error && (
              <div className="px-3.5 py-2.5 text-xs text-[#F7B6BE] bg-[#2B171A] border border-[#5B252C] rounded-lg">
                {error}
              </div>
            )}

            <textarea
              spellCheck={false}
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              className="w-full h-[540px] bg-[#13161C] border border-[#242B38] focus:border-[#E59A3C] rounded-xl p-4 font-mono-tabular text-xs leading-relaxed text-[#D8E1EE] focus:outline-none"
            />
          </div>

          {/* Right Summary: Bone Parts & Primitive Breakdown */}
          <div className="lg:col-span-4 space-y-5">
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
