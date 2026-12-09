import { useMemo, useState } from 'react';
import { CircleDot, Eye } from 'lucide-react';
import type { MarsPrimitive, SvgSketchDef } from '../types/marsPolyV3';
import { parseSvgSketch, type ParsedSvgSketch } from '../engine/svgPathParser';

interface SvgSketchPreviewPanelProps {
  sketches: SvgSketchDef[];
  primitives: MarsPrimitive[];
  polyScale: number;
}

interface CadUsageEntry {
  kind: MarsPrimitive['kind'];
  id?: string;
  part: string;
  detail: string;
}

export default function SvgSketchPreviewPanel({
  sketches,
  primitives,
  polyScale,
}: SvgSketchPreviewPanelProps) {
  const [selectedId, setSelectedId] = useState<string>('');
  const [showVertices, setShowVertices] = useState(true);

  const parsedSketches = useMemo(() => {
    const list: Array<{ def: SvgSketchDef; parsed: ParsedSvgSketch }> = [];
    for (const sk of sketches) {
      if (!sk || typeof sk.id !== 'string' || !sk.id.trim()) continue;
      list.push({ def: sk, parsed: parseSvgSketch(sk, polyScale) });
    }
    return list;
  }, [sketches, polyScale]);

  const activeEntry = useMemo(() => {
    if (parsedSketches.length === 0) return null;
    return parsedSketches.find((s) => s.def.id === selectedId) ?? parsedSketches[0];
  }, [parsedSketches, selectedId]);

  const { usagesBySketch, modifiers, cadOpCount } = useMemo(() => {
    const map = new Map<string, CadUsageEntry[]>();
    const mods: Array<{
      kind: 'copy' | 'mirror' | 'array';
      sourceLabel: string;
      summary: string;
      part: string;
    }> = [];
    let ops = 0;

    const addUsage = (skId: string | undefined, entry: CadUsageEntry) => {
      if (!skId) return;
      const arr = map.get(skId) ?? [];
      arr.push(entry);
      map.set(skId, arr);
    };

    for (const p of primitives) {
      if (p.kind === 'svgExtrude') {
        ops++;
        addUsage(p.sketchId, {
          kind: p.kind,
          id: p.id,
          part: p.part,
          detail: `depth ${(p.depth * 100).toFixed(1)}cm · axis ${p.axis ?? 'z'}`,
        });
      } else if (p.kind === 'svgSweep') {
        ops++;
        const pts = p.pathPoints?.length ?? 0;
        addUsage(p.profileId, {
          kind: p.kind,
          id: p.id,
          part: p.part,
          detail: `profile · ${pts > 0 ? `${pts} pts` : p.pathSketchId ?? 'path'}`,
        });
        if (p.pathSketchId) {
          addUsage(p.pathSketchId, {
            kind: p.kind,
            id: p.id,
            part: p.part,
            detail: `path (${p.pathPlane ?? 'xy'})`,
          });
        }
      } else if (p.kind === 'svgRevolve') {
        ops++;
        addUsage(p.sketchId, {
          kind: p.kind,
          id: p.id,
          part: p.part,
          detail: `axis ${p.axis ?? 'y'} · ${p.radialSegs ?? 12} segs`,
        });
      } else if (p.kind === 'mirror') {
        const src = Array.isArray(p.sourceId) ? p.sourceId.join(', ') : p.sourceId;
        mods.push({
          kind: 'mirror',
          sourceLabel: src,
          summary: `sumbu ${p.axis.toUpperCase()}${p.offset ? ` @ ${p.offset}m` : ''}`,
          part: p.newPart || p.part,
        });
      } else if (p.kind === 'copy') {
        const src = Array.isArray(p.sourceId) ? p.sourceId.join(', ') : p.sourceId;
        mods.push({
          kind: 'copy',
          sourceLabel: src,
          summary: p.transform?.pos ? `pos [${p.transform.pos.join(', ')}]` : 'clone',
          part: p.newPart || p.part,
        });
      } else if (p.kind === 'array') {
        const src = Array.isArray(p.sourceId) ? p.sourceId.join(', ') : p.sourceId;
        mods.push({
          kind: 'array',
          sourceLabel: src,
          summary: `${p.mode} ×${p.count}`,
          part: p.newPart || p.part,
        });
      }
    }
    return { usagesBySketch: map, modifiers: mods, cadOpCount: ops };
  }, [primitives]);

  if (parsedSketches.length === 0 && modifiers.length === 0) {
    return (
      <div className="bg-[#13161C] border border-[#222834] rounded-xl p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-[#F8FAFC]">Preview 2D SVG Sketch</h3>
          <span className="text-xs font-mono-tabular text-[#8C98AB]">0 sketsa</span>
        </div>
        <p className="text-xs text-[#8C98AB] leading-relaxed">
          Aset ini belum memakai sketsa SVG-CAD. Tambahkan array{' '}
          <code className="font-mono-tabular text-[#E59A3C]">sketches</code> pada JSON atau minta AI
          Sculptor membuat tanduk melengkung, sayap, helm, dan simetri{' '}
          <code className="font-mono-tabular text-[#D5DDE8]">mirror / array</code>.
        </p>
      </div>
    );
  }

  // Compute crisp padded 2D Cartesian viewport for the active SVG sketch (+Y UP!)
  let viewBoxStr = '-0.2 -0.2 0.4 0.4';
  let strokeW = 0.004;
  let dotR = 0.007;
  let gridLines: number[] = [];
  let gridExtent = 0.25;

  if (activeEntry) {
    const b = activeEntry.parsed.bounds;
    const span = Math.max(b.width, b.height, 0.04);
    const pad = span * 0.26;
    const minX = b.cx - span * 0.5 - pad;
    const maxYFlipped = -(b.cy + span * 0.5 + pad);
    const size = span + pad * 2;
    viewBoxStr = `${minX} ${maxYFlipped} ${size} ${size}`;
    strokeW = Math.max(0.0008, size * 0.011);
    dotR = Math.max(0.0014, size * 0.016);

    const rawStep = size / 6;
    const pow10 = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / pow10;
    const step = (norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10) * pow10;
    gridExtent = Math.max(Math.abs(b.minX), Math.abs(b.maxX), Math.abs(b.minY), Math.abs(b.maxY)) + size;
    const maxN = Math.min(18, Math.ceil(gridExtent / step));
    const lines: number[] = [];
    for (let k = -maxN; k <= maxN; k++) {
      if (k !== 0) lines.push(k * step);
    }
    gridLines = lines;
  }

  const activeUsages = activeEntry ? usagesBySketch.get(activeEntry.def.id) ?? [] : [];
  const totalVerts = activeEntry
    ? activeEntry.parsed.subpaths.reduce((sum, sp) => sum + sp.points.length, 0)
    : 0;

  // Build combined evenodd path (outer + holes) when closed
  const combinedPathD = activeEntry
    ? [activeEntry.parsed.svgPathD, ...activeEntry.parsed.holePathDs].filter(Boolean).join(' ')
    : '';

  return (
    <div className="bg-[#13161C] border border-[#222834] rounded-xl p-4 space-y-3.5">
      {/* Header + Unboxed Tabular Summary */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium text-[#F8FAFC]">Preview 2D SVG Sketch</h3>
          <div className="text-[11px] font-mono-tabular text-[#8C98AB] mt-0.5">
            {parsedSketches.length} sketsa · {cadOpCount} ops CAD · {modifiers.length} modifier
          </div>
        </div>

        {activeEntry && (
          <button
            type="button"
            onClick={() => setShowVertices((v) => !v)}
            className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showVertices
                ? 'bg-[#202736] border-[#E59A3C]/50 text-[#F5D09B]'
                : 'bg-[#161A22] border-[#272F3E] text-[#8C98AB] hover:text-[#F8FAFC]'
            }`}
          >
            <CircleDot className="w-3 h-3" />
            Simpul
          </button>
        )}
      </div>

      {/* Sketch Selector Buttons */}
      {parsedSketches.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {parsedSketches.map(({ def }) => {
            const isActive = activeEntry?.def.id === def.id;
            return (
              <button
                key={def.id}
                type="button"
                onClick={() => setSelectedId(def.id)}
                className={`px-2.5 py-1 text-[11px] font-mono-tabular rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#E59A3C] text-[#111318] border-[#E59A3C] font-semibold'
                    : 'bg-[#0F1115] text-[#CBD5E1] border-[#242C3B] hover:border-[#3A465C]'
                }`}
              >
                {def.id}
              </button>
            );
          })}
        </div>
      )}

      {/* Interactive 2D Cartesian SVG Grid Canvas (+Y UP!) */}
      {activeEntry && (
        <div className="space-y-2">
          <div className="relative w-full aspect-square max-h-[250px] bg-[#0B0D11] border border-[#222834] rounded-lg overflow-hidden">
            <svg
              viewBox={viewBoxStr}
              className="w-full h-full"
              role="img"
              aria-label={`Preview 2D SVG ${activeEntry.def.id}`}
            >
              {/* Flip Y so +Y points UP exactly matching Guroud V4 3D coordinates */}
              <g transform="scale(1, -1)">
                {/* Technical grid lines */}
                {gridLines.map((pos, idx) => (
                  <g key={idx}>
                    <line
                      x1={pos}
                      y1={-gridExtent}
                      x2={pos}
                      y2={gridExtent}
                      stroke="#1B212E"
                      strokeWidth={strokeW * 0.45}
                    />
                    <line
                      x1={-gridExtent}
                      y1={pos}
                      x2={gridExtent}
                      y2={pos}
                      stroke="#1B212E"
                      strokeWidth={strokeW * 0.45}
                    />
                  </g>
                ))}

                {/* Origin Axes: X (subtle red-amber) & Y (subtle slate-blue) */}
                <line
                  x1={-gridExtent}
                  y1={0}
                  x2={gridExtent}
                  y2={0}
                  stroke="#384457"
                  strokeWidth={strokeW * 0.75}
                />
                <line
                  x1={0}
                  y1={-gridExtent}
                  x2={0}
                  y2={gridExtent}
                  stroke="#384457"
                  strokeWidth={strokeW * 0.75}
                />

                {/* Filled Closed Surface (with holes via evenodd) or Open Path */}
                {activeEntry.parsed.closed ? (
                  <path
                    d={combinedPathD}
                    fill="#E59A3C"
                    fillOpacity={0.22}
                    fillRule="evenodd"
                    stroke="#E59A3C"
                    strokeWidth={strokeW}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ) : (
                  <path
                    d={activeEntry.parsed.svgPathD}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth={strokeW * 1.15}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}

                {/* Sampled Vertex Markers */}
                {showVertices &&
                  activeEntry.parsed.subpaths.map((sp, spIdx) =>
                    sp.points.map(([x, y], ptIdx) => (
                      <circle
                        key={`${spIdx}_${ptIdx}`}
                        cx={x}
                        cy={y}
                        r={ptIdx === 0 ? dotR * 1.3 : dotR}
                        fill={ptIdx === 0 ? '#F8FAFC' : activeEntry.parsed.closed ? '#F5D09B' : '#7DD3FC'}
                      />
                    )),
                  )}
              </g>
            </svg>

            {/* Minimal Corner Axis Legend */}
            <div className="absolute top-2 left-2.5 text-[10px] font-mono-tabular text-[#8C98AB] pointer-events-none">
              +Y ↑ · +X →
            </div>
            <div className="absolute bottom-2 right-2.5 text-[10px] font-mono-tabular text-[#9AA6B8] pointer-events-none">
              {activeEntry.parsed.closed ? 'Closed Face' : 'Open Path'}
            </div>
          </div>

          {/* Unboxed Tabular Dimensions & Metadata */}
          <div className="space-y-1 text-xs">
            {activeEntry.def.label && (
              <div className="text-[#E8ECF2] font-medium">{activeEntry.def.label}</div>
            )}
            <div className="text-[11px] font-mono-tabular text-[#8C98AB]">
              {(activeEntry.parsed.bounds.width * 100).toFixed(1)}×
              {(activeEntry.parsed.bounds.height * 100).toFixed(1)} cm · {totalVerts} simpul
              {activeEntry.parsed.holes.length > 0
                ? ` · ${activeEntry.parsed.holes.length} lubang`
                : ''}
            </div>
          </div>

          {/* Operations referencing this sketch */}
          {activeUsages.length > 0 && (
            <div className="pt-2 border-t border-[#1E2430] space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] text-[#9AA6B8]">
                <Eye className="w-3 h-3 text-[#E59A3C]" />
                <span>Dipakai oleh operasi 3D</span>
              </div>
              <div className="divide-y divide-[#1E2430]">
                {activeUsages.map((u, idx) => (
                  <div
                    key={`${u.kind}_${idx}`}
                    className="py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono-tabular"
                  >
                    <span className="text-[#E59A3C] truncate">
                      {u.kind}
                      {u.id ? ` #${u.id}` : ''}
                    </span>
                    <span className="text-[#8C98AB] whitespace-nowrap shrink-0">
                      {u.part} · {u.detail}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Copy / Mirror / Array Modifier Registry */}
      {modifiers.length > 0 && (
        <div className="pt-2.5 border-t border-[#1E2430] space-y-1.5">
          <div className="text-xs font-medium text-[#F8FAFC]">
            Modifier Aktif (Mirror / Copy / Array)
          </div>
          <div className="divide-y divide-[#1E2430]">
            {modifiers.map((m, i) => (
              <div
                key={`${m.kind}_${i}`}
                className="py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono-tabular"
              >
                <span className="text-[#D5DDE8] truncate">
                  <span className="text-[#E59A3C]">{m.kind}</span>({m.sourceLabel})
                </span>
                <span className="text-[#8C98AB] whitespace-nowrap shrink-0">
                  {m.summary} · {m.part}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
