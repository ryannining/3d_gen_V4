import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { ALL_RIG_KINDS, V3_RIG_TAXONOMY } from '../engine/v3RigTaxonomy';

const V4_NORMAL_POST_SNIPPET = `// Mars Poly V4 Two-Stage Spatial-Hash Normal Post-Processing
// 1. Blend Normal Sendi (Tetap): menyatukan normal & kontinuitas gradasi di sendi parent <-> child
// 2. Generik Blend (Slider): normal-only proximity smoothing tanpa melunturkan warna material
import { applyV3NormalPostProcess } from './engine/v3NormalPostProcess';

// Jalankan 1x setelah semua BufferGeometry primitif dibangun (sebelum translate ke pivot bone):
applyV3NormalPostProcess(stagedEntries, {
  jointRadius: 0.048,          // Stage 1 (Tetap): radius weld khusus sendi parent <-> child
  genericRadius: 0.1,          // Stage 2 (Slider): 0 = OFF .. 0.35m (normal-only, default 10cm)
  minNormalDot: 0.32,          // Guard sudut ~71°: tepi armor/kotak 90° & flat cap tetap tajam
  jointColorMatchThreshold: 0.17, // Hanya samakan gradasi sendi untuk warna material senada
  boneParentMap,               // Map boneName -> parentBoneName
});`;

const V4_LOADER_SNIPPET = `// Integrasi Cepat Mars Poly V4 (.mars-v4.json / .glb) ke Three.js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Opsi A: Langsung pakai file .glb hasil ekspor (sudah berisi normal halus + Skeleton + AnimationClips)
const loader = new GLTFLoader();
const gltf = await loader.loadAsync('/assets/chr_primus_ranger_biped_v4.glb');
scene.add(gltf.scene);

const mixer = new THREE.AnimationMixer(gltf.scene);
const walkClip = THREE.AnimationClip.findByName(gltf.animations, 'walk');
if (walkClip) mixer.clipAction(walkClip).play();

// Opsi B: Load file .mars-v4.json langsung dengan compiler Mars V4 (kompatibel 100% dengan mars-poly-v3)
const asset = await fetch('/assets/chr_primus_ranger.mars-v4.json').then(r => r.json());
// asset.primitives[] -> 10 jenis primitif Gouraud + asset.normalPostProcess`;

const PRIMITIVE_ROWS = [
  { kind: 'lathe', params: 'cx, cz, radialSegs, rings:[{y, rx, rz}]', desc: 'Badan, jaket, leher, pinggang, atau jubah simetris dengan dinding & tutup terpisah.' },
  { kind: 'tube', params: 'smooth, subdivisions, radialSegs, points:[{x,y,z,rx,rz}]', desc: 'Ekor melengkung, tali harness, tanduk, antena, atau selang respirator.' },
  { kind: 'beveledBox', params: 'cx, cy, cz, sx, sy, sz, bevel', desc: 'Zirah, sepatu bot, ransel, pelindung lutut, gesper sabuk, dan panel instrumen.' },
  { kind: 'cylinder', params: 'x0..z1, rBot, rTop, radialSegs', desc: 'Lengan atas/bawah, paha/betis, tabung respirator, dan segmen kaki.' },
  { kind: 'ellipsoid', params: 'cx, cy, cz, rx, ry, rz, radialSegs, heightRings', desc: 'Kepala, bahu/pauldron, otot, sarung tangan, mata, dan pod cahaya.' },
  { kind: 'cone', params: 'x0..z1, r, radialSegs', desc: 'Ujung tudung, telinga runcing, taring, tanduk, paruh, dan cakar tajam.' },
  { kind: 'taperedBox', params: 'cx, y0, cz, wBot, dBot, wTop, dTop, h', desc: 'Baju zirah menyempit, menara, atau bagian kendaraan low-poly.' },
  { kind: 'box / extrude / frond', params: 'contour / arch / rotX..Z', desc: 'Detail mekanis presisi, kontur sirip/sayap, serta daun/vegetasi melengkung.' },
  { kind: 'svgSweep', params: 'profileId, pathPoints:[{x,y,z,scale,twist}] / pathSketchId', desc: 'Tanduk spiral melengkung, ekor, taring, pedang melengkung dengan scale & twist tiap titik.' },
  { kind: 'svgExtrude', params: 'sketchId, axis, depth, bevel, taper, holes', desc: 'Sayap, perisai, jambul helm, dan panel datar dari kontur SVG 2D (mendukung lubang).' },
  { kind: 'svgRevolve', params: 'sketchId, axis, radialSegs, phiStart, phiLength', desc: 'Helm, pelindung bahu, kubah, dan bentuk putar dari kurva profil SVG 2D.' },
  { kind: 'mirror / copy / array', params: 'sourceId, axis, transform, mode:linear|radial, count', desc: 'Simetri kiri-kanan otomatis (flip normal & bone), duplikasi ID/grup, serta pola duri/bulu.' },
];

const V4_SVG_CAD_SNIPPET = `// Contoh Hybrid SVG-CAD: Tanduk Spiral (svgSweep + scale/twist per titik) & Simetri (mirror X)
{
  "sketches": [
    {
      "id": "horn_section",
      "kind": "path",
      "closed": true,
      "d": "M 0.036 0 L 0.02 0.028 L -0.024 0.024 L -0.038 0 L -0.024 -0.024 L 0.02 -0.028 Z"
    }
  ],
  "primitives": [
    {
      "kind": "svgSweep",
      "id": "horn_left",
      "part": "head",
      "profileId": "horn_section",
      "pathPoints": [
        { "x": -0.12, "y": 1.20, "z": 0.02, "scale": 1.15, "twist": 0.0 },
        { "x": -0.31, "y": 1.37, "z": -0.01, "scale": 0.65, "twist": 0.95 },
        { "x": -0.22, "y": 1.66, "z": 0.05, "scale": 0.04, "twist": 2.55 }
      ],
      "color": "#D4A559"
    },
    { "kind": "mirror", "sourceId": "horn_left", "axis": "x", "part": "head", "color": "#D4A559" }
  ]
}`;

export default function FormatDocsView() {
  const [copied, setCopied] = useState<'post' | 'loader' | 'svgcad' | null>(null);

  const handleCopySnippet = async (which: 'post' | 'loader' | 'svgcad') => {
    const text =
      which === 'post'
        ? V4_NORMAL_POST_SNIPPET
        : which === 'svgcad'
          ? V4_SVG_CAD_SNIPPET
          : V4_LOADER_SNIPPET;
    await navigator.clipboard.writeText(text);
    setCopied(which);
    setTimeout(() => setCopied(null), 1600);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#0F1115] px-6 py-8">
      <div className="max-w-5xl mx-auto space-y-10 pb-12">
        {/* Header */}
        <section className="space-y-2 border-b border-[#222834] pb-6">
          <h1 className="text-3xl font-semibold text-[#F8FAFC] tracking-tight">
            Dokumentasi Mars Poly V4 — Articulated Gouraud Engine
          </h1>
          <p className="text-sm text-[#98A4B8] max-w-3xl leading-relaxed">
            Evolusi langsung dari <code className="font-mono-tabular text-[#D5DDE8]">mars-poly-v3</code> yang tetap mempertahankan
            ketajaman siluet low-poly Gouraud non-texture, kini dilengkapi <strong className="text-[#F8FAFC]">Two-Stage Normal Post-Processing</strong>{' '}
            (Blend Normal Sendi tetap + slider Generik Blend), kontrol kepadatan poligon real-time, serta ekspor{' '}
            <code className="font-mono-tabular text-[#E59A3C]">.mars-v4.json</code> &amp;{' '}
            <code className="font-mono-tabular text-[#E59A3C]">.glb</code> beranimasi.
          </p>
        </section>

        {/* 1. Mars Poly V4 Pipeline */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-[#F8FAFC]">
            01. Arsitektur Mars Poly V4 (Cepat, Tajam, &amp; Sendi Mulus)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {[
              {
                step: '1. 10 Primitif Gouraud',
                body: 'Setiap bentuk (lathe, tube, beveledBox, cylinder, ellipsoid, cone, dll) langsung diberi gradasi vertex botColor → color → topColor dan kontrol Poly Scale real-time.',
              },
              {
                step: '2. Blend Normal Sendi (Tetap)',
                body: 'Pass spatial-hash O(N) khusus sambungan parent ↔ child (siku, lutut, pinggang, ekor) menyatukan normal vektor dan kontinuitas gradasi material senada agar bebas garis gelap.',
              },
              {
                step: '3. Generik Blend (Slider)',
                body: 'Slider radius kedekatan (OFF – 35.0cm) mem-blend HANYA normal vektor antar primitif bersentuhan tanpa melunturkan warna baju, sabuk, atau pelindung.',
              },
              {
                step: '4. Auto-Rig & Ekspor GLB',
                body: 'Hierarki 9 rigKind multi-segmen otomatis membangun pivot tulang, animasi seragam, emissiveAnim (blink/pulse/strobe/flicker), lalu ekspor ke .mars-v4.json atau .glb.',
              },
            ].map((card) => (
              <div
                key={card.step}
                className="bg-[#13161C] border border-[#222834] rounded-xl p-4 space-y-2"
              >
                <div className="text-sm font-semibold text-[#E59A3C]">{card.step}</div>
                <p className="text-xs text-[#9AA6B8] leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Primitive Schema */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-[#F8FAFC]">
            02. Daftar Primitif Gouraud &amp; Operasi SVG-CAD Hybrid
          </h2>
          <div className="overflow-x-auto bg-[#13161C] border border-[#222834] rounded-xl">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#222834] text-[#8C98AB]">
                  <th className="py-3 px-4 font-medium">kind</th>
                  <th className="py-3 px-4 font-medium">Parameter Utama</th>
                  <th className="py-3 px-4 font-medium">Penggunaan Optimal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2430]">
                {PRIMITIVE_ROWS.map((row) => (
                  <tr key={row.kind}>
                    <td className="py-2.5 px-4 font-mono-tabular text-[#E59A3C] font-medium whitespace-nowrap">
                      {row.kind}
                    </td>
                    <td className="py-2.5 px-4 font-mono-tabular text-[#D5DDE8] whitespace-nowrap">
                      {row.params}
                    </td>
                    <td className="py-2.5 px-4 text-[#9AA6B8]">{row.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-1.5 text-xs text-[#9AA6B8] leading-relaxed">
            <p>
              Kontrol permukaan per-primitif:{' '}
              <code className="font-mono-tabular text-[#D5DDE8]">
                shading: "flat" | "smooth"
              </code>{' '}
              — <code className="font-mono-tabular text-[#E59A3C]">box</code>,{' '}
              <code className="font-mono-tabular text-[#E59A3C]">taperedBox</code>, dan{' '}
              <code className="font-mono-tabular text-[#E59A3C]">extrude</code> otomatis memakai pencahayaan{' '}
              <strong className="text-[#F8FAFC]">flat</strong> (tajam &amp; tidak ikut normal blending), sedangkan bentuk organik/silinder memakai{' '}
              <strong className="text-[#F8FAFC]">smooth</strong> (bisa di-override kapan saja lewat AI atau Blueprint JSON).
            </p>
            <p>
              Dukungan cahaya dinamis:{' '}
              <code className="font-mono-tabular text-[#D5DDE8]">
                emissive: true, emissiveAnim: &#123; mode: "blink"|"pulse"|"flicker"|"strobe"|"wave"|"steady", freq, phase, min, max &#125;
              </code>
            </p>
            <p>
              Animasi Kustom AI:{' '}
              <code className="font-mono-tabular text-[#D5DDE8]">
                customAnimations: [&#123; id, label, duration, loop, keyframes: [&#123; t, rootPos, rootRot, parts &#125;] &#125;]
              </code>{' '}
              — klip keyframe yang dibuat lewat mode <strong className="text-[#F8FAFC]">Animasi AI</strong> tersimpan di{' '}
              <code className="font-mono-tabular text-[#E59A3C]">.mars-v4.json</code> dan otomatis di-bake menjadi{' '}
              <code className="font-mono-tabular text-[#D5DDE8]">THREE.AnimationClip</code> saat ekspor <code className="font-mono-tabular text-[#E59A3C]">.glb</code>.
            </p>
          </div>
        </section>

        {/* 3. Articulated 9-Kind Rig Taxonomy */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-[#F8FAFC]">
            03. Taksonomi 9 Rig Kind Multi-Segmen (+Y Atas, +Z Depan, -X Kiri, +X Kanan)
          </h2>
          <div className="overflow-x-auto bg-[#13161C] border border-[#222834] rounded-xl">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#222834] text-[#8C98AB]">
                  <th className="py-3 px-4 font-medium">rigKind</th>
                  <th className="py-3 px-4 font-medium">Hierarki Bone Multi-Segmen ("part")</th>
                  <th className="py-3 px-4 font-medium">Shared Animations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2430]">
                {ALL_RIG_KINDS.map((kind) => {
                  const meta = V3_RIG_TAXONOMY[kind];
                  const canonicalParts = meta.parts
                    .filter(
                      (p) =>
                        ![
                          'frontLeftLeg',
                          'frontRightLeg',
                          'backLeftLeg',
                          'backRightLeg',
                          'leftWing',
                          'rightWing',
                        ].includes(p.part) ||
                        kind === 'bird_ground' ||
                        kind === 'insect_hexapod',
                    )
                    .map((p) => p.part)
                    .join(', ');
                  return (
                    <tr key={kind} className="align-top">
                      <td className="py-3 px-4 font-mono-tabular font-medium text-[#E59A3C] whitespace-nowrap">
                        {kind}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#D5DDE8] leading-relaxed">
                        {canonicalParts}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#9AA6B8]">
                        {meta.animations.join(' · ')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 4. Two-Stage Normal Post-Processing Snippet */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#F8FAFC]">
              04. Cuplikan Post-Processing Normal V4 (Sendi Tetap + Generik Slider)
            </h2>
            <button
              type="button"
              onClick={() => handleCopySnippet('post')}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#D5DDE8] bg-[#161A22] hover:bg-[#1E2430] border border-[#272F3E] rounded-lg transition-colors cursor-pointer"
            >
              {copied === 'post' ? (
                <Check className="w-3.5 h-3.5 text-[#34D399]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied === 'post' ? 'Tersalin' : 'Salin Kode'}
            </button>
          </div>
          <pre className="bg-[#13161C] border border-[#222834] rounded-xl p-4 overflow-x-auto font-mono-tabular text-xs leading-relaxed text-[#CBD5E1]">
            {V4_NORMAL_POST_SNIPPET}
          </pre>
        </section>

        {/* 5. Three.js Integration Snippet */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#F8FAFC]">
              05. Integrasi Loader Three.js (.glb &amp; .mars-v4.json)
            </h2>
            <button
              type="button"
              onClick={() => handleCopySnippet('loader')}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#D5DDE8] bg-[#161A22] hover:bg-[#1E2430] border border-[#272F3E] rounded-lg transition-colors cursor-pointer"
            >
              {copied === 'loader' ? (
                <Check className="w-3.5 h-3.5 text-[#34D399]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied === 'loader' ? 'Tersalin' : 'Salin Kode'}
            </button>
          </div>
          <pre className="bg-[#13161C] border border-[#222834] rounded-xl p-4 overflow-x-auto font-mono-tabular text-xs leading-relaxed text-[#CBD5E1]">
            {V4_LOADER_SNIPPET}
          </pre>
        </section>

        {/* 6. Parametric SVG-CAD Hybrid Snippet */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#F8FAFC]">
              06. Contoh Parametric SVG-CAD (Sweep Tanduk + Mirror X)
            </h2>
            <button
              type="button"
              onClick={() => handleCopySnippet('svgcad')}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#D5DDE8] bg-[#161A22] hover:bg-[#1E2430] border border-[#272F3E] rounded-lg transition-colors cursor-pointer"
            >
              {copied === 'svgcad' ? (
                <Check className="w-3.5 h-3.5 text-[#34D399]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied === 'svgcad' ? 'Tersalin' : 'Salin Kode'}
            </button>
          </div>
          <pre className="bg-[#13161C] border border-[#222834] rounded-xl p-4 overflow-x-auto font-mono-tabular text-xs leading-relaxed text-[#CBD5E1]">
            {V4_SVG_CAD_SNIPPET}
          </pre>
        </section>
      </div>
    </div>
  );
}
