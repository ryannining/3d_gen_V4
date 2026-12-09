import 'dotenv/config';
import express from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const PORT = 3000;
const MODEL = 'gemini-4-hydrogen';

interface ProviderConfigInput {
  provider?: 'gemini' | 'openai_compat';
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

function isPrivateOrReservedIp(rawIp: string): boolean {
  let ip = rawIp.trim().toLowerCase();
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (ip === '::1' || ip === '::' || ip === '0:0:0:0:0:0:0:1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true;
    }
    if (ip.startsWith('ff')) return true;
    return false;
  }
  return true;
}

async function validateAndNormalizeOpenAIBaseUrl(rawUrl: string): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) {
    throw new Error('URL API OpenAI-compatible tidak valid atau terlalu panjang.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Format URL API tidak valid. Gunakan format https://api.provider.com/v1');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('URL API wajib menggunakan HTTPS yang aman.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URL API tidak boleh berisi kredensial langsung di dalam URL.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Host tujuan tidak diizinkan. Gunakan alamat API publik (HTTPS).');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Alamat IP privat/lokal tidak diizinkan.');
    }
  } else {
    let records: Array<{ address: string }>;
    try {
      records = await dns.lookup(host, { all: true });
    } catch {
      throw new Error(`Domain API "${host}" tidak dapat ditemukan (DNS lookup gagal).`);
    }
    if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new Error('Host tujuan mengarah ke jaringan privat/lokal dan diblokir demi keamanan.');
    }
  }

  let cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (cleanPath.endsWith('/chat/completions')) {
    cleanPath = cleanPath.slice(0, -'/chat/completions'.length);
  } else if (cleanPath.endsWith('/models')) {
    cleanPath = cleanPath.slice(0, -'/models'.length);
  }

  return `${parsed.origin}${cleanPath}`;
}

function resolveOpenAIConfig(input?: ProviderConfigInput) {
  const baseUrl = (input?.baseUrl?.trim() || process.env.OPENAI_COMPAT_BASE_URL || '').trim();
  const apiKey = (input?.apiKey?.trim() || process.env.OPENAI_COMPAT_API_KEY || '').trim();
  const model = (input?.model?.trim() || process.env.OPENAI_COMPAT_MODEL || 'gpt-4o-mini').trim();
  return { baseUrl, apiKey, model };
}

function extractOpenAIMessageText(data: Record<string, unknown>): string {
  const choices = Array.isArray(data.choices) ? data.choices : [];
  const first = choices[0] as { message?: { content?: unknown } } | undefined;
  const content = first?.message?.content;
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && 'text' in part && typeof part.text === 'string') {
          return part.text;
        }
        return '';
      })
      .join('\n');
  }
  return '';
}

async function callOpenAICompatible(params: {
  providerConfig?: ProviderConfigInput;
  systemInstruction: string;
  textPrompt: string;
  images?: Array<{ mimeType: string; data: string }>;
}): Promise<string> {
  const { baseUrl, apiKey, model } = resolveOpenAIConfig(params.providerConfig);
  if (!baseUrl) {
    throw new Error('Base URL API OpenAI-compatible belum diisi.');
  }
  if (!apiKey) {
    throw new Error('API Key OpenAI-compatible belum diisi.');
  }
  if (!model || model.length > 160) {
    throw new Error('Nama model AI tidak valid.');
  }

  const normalizedBase = await validateAndNormalizeOpenAIBaseUrl(baseUrl);
  const endpoint = `${normalizedBase}/chat/completions`;

  const validImages = Array.isArray(params.images)
    ? params.images
        .slice(0, 3)
        .filter((img) => img?.data && img?.mimeType && ALLOWED_IMAGE_MIME.has(img.mimeType))
    : [];

  const userContent =
    validImages.length > 0
      ? [
          { type: 'text', text: params.textPrompt },
          ...validImages.map((img) => ({
            type: 'image_url',
            image_url: {
              url: `data:${img.mimeType};base64,${img.data}`,
            },
          })),
        ]
      : params.textPrompt;

  const baseBody = {
    model,
    temperature: 0.4,
    messages: [
      { role: 'system', content: params.systemInstruction },
      { role: 'user', content: userContent },
    ],
  };

  const doRequest = async (withJsonFormat: boolean) => {
    const body = withJsonFormat
      ? { ...baseBody, response_format: { type: 'json_object' } }
      : baseBody;

    return fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(90_000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
  };

  let resp = await doRequest(true);
  // Some OpenAI-compatible proxies/models reject response_format: json_object with 400/422
  if (resp.status === 400 || resp.status === 422) {
    resp = await doRequest(false);
  }

  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const errJson = (await resp.json()) as { error?: { message?: string } | string; message?: string };
      if (typeof errJson?.error === 'string') {
        detail = errJson.error;
      } else if (errJson?.error && typeof errJson.error.message === 'string') {
        detail = errJson.error.message;
      } else if (typeof errJson?.message === 'string') {
        detail = errJson.message;
      }
    } catch {
      // keep status code
    }
    throw new Error(`Provider OpenAI-compatible mengembalikan error: ${detail}`);
  }

  const json = (await resp.json()) as Record<string, unknown>;
  return extractOpenAIMessageText(json);
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ARTICULATED_TAXONOMY_GUIDE = `
=== COORDINATES (Right-Handed World Meters) ===
+Y = UP (Y=0.0 is ground), +Z = FRONT (facing camera), -X = LEFT, +X = RIGHT.

=== ARTICULATED MULTI-SEGMENT V3 RIG KINDS ("rigKind") & PART NAMES ===
Always use multi-segment parts so the spine bends/arches, limbs bend at knees/elbows, wings fold, and tails whip naturally:

1. "quadruped" (Wolf, Boar, Stag, Bear, Tiger, Beast):
   - Spine chain: "pelvis", "spine", "chest", "neck", "head", optional "jaw"
   - Multi-segment tail: "tail1", "tail2", "tail3"
   - 2-segment legs: "frontLeftUpper" (-X,+Z), "frontLeftLower", "frontRightUpper" (+X,+Z), "frontRightLower", "backLeftUpper" (-X,-Z), "backLeftLower", "backRightUpper" (+X,-Z), "backRightLower"
2. "reptile" (Lizard, Monitor, Crocodile, Komodo):
   - Low-slung spine chain: "pelvis", "spine", "chest", "neck", "head", "jaw"
   - 3-segment whipping tail: "tail1", "tail2", "tail3"
   - Sprawled 2-segment legs: "frontLeftUpper", "frontLeftLower", "frontRightUpper", "frontRightLower", "backLeftUpper", "backLeftLower", "backRightUpper", "backRightLower"
3. "biped" (Humans, Rangers, Apes, Robots, Humanoid Monsters, Height ~1.36m):
   - Bendable torso: "pelvis", "spine", "torso", optional "backpack", "neck", "head", optional "tail1", "tail2"
   - 3-segment arms: "leftUpperArm", "leftForearm", "leftHand", "rightUpperArm", "rightForearm", "rightHand"
   - 3-segment legs: "leftThigh", "leftShin", "leftFoot", "rightThigh", "rightShin", "rightFoot"
4. "insect_hexapod" (Beetle, Scarab, Ant, Mantis — 6-leg tripod gait):
   - Body: "head", "thorax", "abdomen", optional "abdomen2", "antennaL", "antennaR", optional "leftWing", "rightWing"
   - 6 Legs (2-seg or 1-seg): "legL1"/"legL1Lower", "legL2"/"legL2Lower", "legL3"/"legL3Lower", "legR1"/"legR1Lower", "legR2"/"legR2Lower", "legR3"/"legR3Lower"
5. "bird_flying" (Eagle, Hawk, Raven, Bat, Wyvern — wings along ±X):
   - Body: "body", "chest", "neck", "head", "tail1", "tail2"
   - 2-segment wings: "leftWingInner" (-X), "leftWingOuter" (-X tip), "rightWingInner" (+X), "rightWingOuter" (+X tip)
   - Legs: "leftLeg", "rightLeg"
6. "bird_ground" (Ostrich, Chicken, Quail, Runner Bird):
   - Body: "body", "neck", "head", "tail", "leftWing", "rightWing"
   - 2-segment legs: "leftLegUpper", "leftLegLower", "rightLegUpper", "rightLegLower"
7. "serpent" (Snake, Cobra, Sandworm — along Z, head at +Z, tail at -Z):
   - "head", optional "jaw", "seg1", "seg2", "seg3", "seg4", "tail"
8. "vegetation" (Trees, Mars Pines, Glowing Mushrooms, Ferns):
   - "trunk" (rooted Y=0), "trunkMid", "canopy", optional "branch1", "branch2", "branch3", "fronds"
9. "prop_static" (Weapons, Turrets, Crystals, Beacons, Vehicles):
   - "base", optional "turret", "rotor", "beacon"
`;

const SCULPTOR_SYSTEM_PROMPT = `You are the Master Low-Poly Untextured Gouraud 3D Sculptor for "Red Shaft: Primus" — Mars Poly V4 Engine ("mars-poly-v4").
Return ONLY ONE raw JSON object with this exact envelope (no markdown fences):
{
  "reply": "Penjelasan singkat 1-2 kalimat dalam Bahasa Indonesia tentang model yang dibuat/direvisi.",
  "asset": {
    "schemaVersion": "mars-poly-v4",
    "id": "snake_case_id",
    "category": "fauna" | "character" | "flora" | "prop" | "building" | "vehicle",
    "rigKind": "quadruped" | "reptile" | "biped" | "insect_hexapod" | "bird_flying" | "bird_ground" | "serpent" | "vegetation" | "prop_static",
    "nameId": "Nama Bahasa Indonesia",
    "nameEn": "English Name",
    "biome": "dunes | canyon | crater | volcanic | forest | tundra | outpost",
    "voxelScale": 1.0,
    "occluder": false,
    "descriptionId": "Deskripsi singkat Indonesia",
    "descriptionEn": "Short English description",
    "sketches": [ ... optional named 2D SVG sketches for svgSweep / svgExtrude / svgRevolve ... ],
    "primitives": [ ... 14 to 42 sculpted Mars V4 + SVG-CAD primitives & copy/mirror/array ops ... ]
  }
}

=== MULTI-ANGLE REFERENCE IMAGE RULE ===
If reference image(s) show multiple turnaround angles side-by-side, ALWAYS fuse them into ONE SINGLE centered 3D object facing +Z.

=== PARAMETRIC SVG-CAD HYBRID SYSTEM (STRONGLY RECOMMENDED FOR HORNS, WINGS, BLADES, HELMS, SYMMETRY) ===
You can combine reusable 2D SVG sketches ("sketches[]") with 3D CAD operations AND Copy/Mirror/Array modifiers right alongside the 10 classic primitives!
1. "sketches": Array of named 2D SVG profiles/paths in meters (around 0,0):
   - { "id": "horn_sec", "kind": "path", "closed": true, "d": "M 0.03 0 L 0.015 0.025 L -0.02 0.02 L -0.03 0 L -0.02 -0.02 L 0.015 -0.025 Z" }
   - { "id": "wing_silhouette", "kind": "path", "closed": true, "curveSegs": 6, "d": "M 0 0 C 0.14 0.14 0.34 0.25 0.56 0.34 ... Z", "holes": ["M 0.14 0.04 L 0.30 0.12 L 0.24 0.02 Z"] }
   - Also supports kind: "circle" ({r}), "ellipse" ({rx,ry}), "rect" ({w,h,cornerRadius?}), "polygon" / "polyline" ({points:[[x,y],...]}).
2. 3D SVG-CAD Generative Primitives (every primitive may declare "id", "groupId", and "transform": { pos?, rot?, scale? }):
   - "svgSweep" (BEST for curved horns, tusks, tails, curved swords, tentacles, pipes — sweeps a 2D SVG profile along a 3D spline with per-point scale & twist!):
     { kind:"svgSweep", id:"horn_left", part:"head", shading:"smooth", profileId:"horn_sec", smooth:true, subdivisions:14, pathPoints:[{x:-0.12,y:1.20,z:0.02,scale:1.1,twist:0}, {x:-0.26,y:1.36,z:-0.02,scale:0.65,twist:0.9}, {x:-0.22,y:1.58,z:0.05,scale:0.05,twist:2.1}], color, topColor, botColor }
     (Or use pathSketchId + pathPlane:"xy"|"yz"|"xz" + scaleStops:[{t:0,scale:1},{t:1,scale:0.05}]).
   - "svgExtrude" (BEST for wings, shields, blades, crests, fins, flat architectural facades with optional cutout holes):
     { kind:"svgExtrude", id:"wing_left", part:"backpack", shading:"flat", sketchId:"wing_silhouette", axis:"z", cx:-0.1, cy:0.9, cz:-0.16, depth:0.022, bevel:0.004, taper:0.8, transform:{rot:[0,2.75,0]}, color, topColor, botColor }
   - "svgRevolve" (BEST for helmets, domes, goblets, pauldrons, vases — revolves 2D SVG profile X=radius, Y=height around Y/X/Z):
     { kind:"svgRevolve", id:"helm_dome", part:"head", shading:"smooth", sketchId:"helm_profile", axis:"y", cx:0, cy:1.02, cz:0, radialSegs:12, phiStart:0, phiLength:6.283, color, topColor, botColor }
3. Parametric Modifiers (ALWAYS use these to guarantee 100% symmetry and save tokens!):
   - "mirror": { kind:"mirror", sourceId:"horn_left" | ["id1","id2"] | "group_id", axis:"x"|"y"|"z", offset?:0, autoFlipPartSide:true, newPart?, part, color }
     * Mirrors geometry AND automatically flips triangle winding + remaps left* <-> right* bone names (e.g. leftUpperArm -> rightUpperArm, leftWing -> rightWing)!
   - "copy": { kind:"copy", sourceId:"...", transform:{pos:[x,y,z], rot:[rx,ry,rz], scale?:1}, newPart?, recolor?:false, part, color }
   - "array": { kind:"array", sourceId:"...", mode:"linear"|"radial", count:4, stepPos?:[dx,dy,dz], stepRot?:[rx,ry,rz], stepScale?:0.88, axis?:"y", center?:[x,y,z], radius?:0, angleSpan?:6.283, part, color }

=== MARS POLY V4 ARTISTIC, SHADING & JOINT NORMAL BLEND RULES ===
- CRITICAL AXIS RULE (NEVER USE "lathe" OR "svgRevolve" FOR TAILS, HORNS, NECKS, OR TENTACLES!):
  * "lathe" and "svgRevolve" ALWAYS revolve 360° symmetrically around the vertical Y axis centered at (cx, cz): x = cx + cos(a)*rx, z = cz + sin(a)*rz. If you put big "rz" on a tail "lathe", it shoots BOTH forward (+Z through the belly) AND backward (-Z) like a double-ended pancake!
  * Use "lathe" / "svgRevolve" ONLY for vertically upright symmetrical parts (torsos, helmets, domes, urns, barrels, tree canopies).
  * ALWAYS use "svgSweep" ("pathPoints") or "tube" ("points") with explicit [x, y, z] spine coordinates for tails (extending backward toward -Z, e.g. z = -0.25 -> -0.7 -> -1.2), curved horns, necks, tusks, and tentacles!
- Per-primitive surface lighting via "shading": "smooth" | "flat":
  * Set "shading": "flat" on crisp faceted/hard-surface geometry: boxes, wooden/bamboo walls, planks, flat/faceted roofs, svgExtrude wings/shields/fins, crates, crystals, angular rocks, sharp panels.
  * Set "shading": "smooth" on curved/organic geometry: bodies, limbs, heads, tails, svgSweep horns/tails, svgRevolve helmets/domes, cylindrical/lathe forms.
- ALWAYS overlap connected joint endpoints cleanly by 0.01–0.03m so joints bend cleanly with ZERO visible gaps and silky normal continuity!
- Every primitive MUST include "color", "topColor" (sunlit highlight), "botColor" (shaded underside), and "shading": "flat"|"smooth".
- Keep silhouettes grounded (lowest foot/paw/boot/floor bottom near Y = 0.0) and crisp low-poly counts: radialSegs 6..12, heightRings 4..7.
- Classic 10 Mars V4 primitives (also available alongside SVG-CAD):
  1. "ellipsoid": {kind, id?, groupId?, part, shading, cx, cy, cz, rx, ry, rz, radialSegs, heightRings, color, topColor, botColor}
  2. "cylinder": {kind, id?, groupId?, part, shading, x0, y0, z0, x1, y1, z1, rBot, rTop, radialSegs, color, topColor, botColor}
  3. "cone": {kind, id?, groupId?, part, shading, x0, y0, z0, x1, y1, z1, r, radialSegs, color, topColor, botColor}
  4. "tube": {kind, id?, groupId?, part, shading, smooth:true, subdivisions:8, radialSegs:6, points:[{x,y,z,rx,rz},...], color, topColor, botColor} (Use for tails along -Z, necks, curved limbs)
  5. "lathe": {kind, id?, groupId?, part, shading, cx, cz, radialSegs:10, rings:[{y,rx,rz},...], color, topColor, botColor} (STRICTLY vertical Y-stacked upright shells only — NEVER for horizontal tails!)
  6. "beveledBox": {kind, id?, groupId?, part, shading, cx, cy, cz, sx, sy, sz, bevel, color, topColor, botColor}
  7. "taperedBox": {kind, id?, groupId?, part, shading, cx, y0, cz, wBot, dBot, wTop, dTop, h, color, topColor, botColor}
  8. "box": {kind, id?, groupId?, part, shading, cx, cy, cz, sx, sy, sz, rotX?, rotY?, rotZ?, color, topColor, botColor}
  9. "extrude": {kind, id?, groupId?, part, shading, axis:"x"|"y"|"z", cx, cy, cz, depth, bevel, contour:[[u,v],...], color, topColor, botColor}
  10. "frond": {kind, id?, groupId?, part, shading, x0, y0, z0, dirX, dirZ, length, width, arch, color, topColor, botColor}
- Any glowing eye/visor/crystal/beacon/lantern can include "emissive": true and "emissiveAnim": { "mode": "blink"|"pulse"|"flicker"|"strobe"|"wave"|"steady", "freq": 2.0, "phase": 0, "min": 0.08, "max": 2.0 }.

${ARTICULATED_TAXONOMY_GUIDE}
`;

function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Model tidak mengembalikan objek JSON yang valid.');
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
}

function sNum(val: unknown, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function sOptNum(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function sanitizeServerPrimitive(
  raw: unknown,
  fallbackPart: string,
): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const rawKind = typeof p.kind === 'string' ? p.kind.trim().toLowerCase() : '';
  const aliasMap: Record<string, string> = {
    ellipsoid: 'ellipsoid',
    sphere: 'ellipsoid',
    cylinder: 'cylinder',
    capsule: 'cylinder',
    pillar: 'cylinder',
    cone: 'cone',
    box: 'box',
    cube: 'box',
    beveledbox: 'beveledBox',
    roundedbox: 'beveledBox',
    taperedbox: 'taperedBox',
    pyramid: 'taperedBox',
    frustum: 'taperedBox',
    lathe: 'lathe',
    tube: 'tube',
    extrude: 'extrude',
    frond: 'frond',
    svgextrude: 'svgExtrude',
    svg_extrude: 'svgExtrude',
    svgsweep: 'svgSweep',
    svg_sweep: 'svgSweep',
    sweep: 'svgSweep',
    svgrevolve: 'svgRevolve',
    svg_revolve: 'svgRevolve',
    revolve: 'svgRevolve',
    copy: 'copy',
    clone: 'copy',
    mirror: 'mirror',
    reflect: 'mirror',
    array: 'array',
    repeat: 'array',
  };
  const kind = aliasMap[rawKind] ?? (rawKind ? 'box' : '');
  if (!kind) return null;

  const part = typeof p.part === 'string' && p.part.trim() ? p.part.trim() : fallbackPart;
  const color = typeof p.color === 'string' && p.color.trim() ? p.color.trim() : '#94A3B8';
  const rawShading = typeof p.shading === 'string' ? p.shading.trim().toLowerCase() : '';
  const defaultFlat =
    kind === 'box' || kind === 'taperedBox' || kind === 'extrude' || kind === 'svgExtrude';
  const shading =
    rawShading === 'flat' || p.flatShading === true
      ? 'flat'
      : rawShading === 'smooth' || p.flatShading === false
        ? 'smooth'
        : defaultFlat
          ? 'flat'
          : 'smooth';

  const base: Record<string, unknown> = {
    kind,
    ...(typeof p.id === 'string' && p.id.trim() ? { id: p.id.trim().slice(0, 48) } : {}),
    ...(typeof p.groupId === 'string' && p.groupId.trim()
      ? { groupId: p.groupId.trim().slice(0, 48) }
      : {}),
    part,
    shading,
    color,
    ...(typeof p.topColor === 'string' && p.topColor.trim() ? { topColor: p.topColor.trim() } : {}),
    ...(typeof p.botColor === 'string' && p.botColor.trim() ? { botColor: p.botColor.trim() } : {}),
    ...(p.emissive ? { emissive: true } : {}),
    ...(p.emissiveAnim && typeof p.emissiveAnim === 'object' ? { emissiveAnim: p.emissiveAnim } : {}),
    ...(sOptNum(p.rotX) !== undefined ? { rotX: sOptNum(p.rotX) } : {}),
    ...(sOptNum(p.rotY) !== undefined ? { rotY: sOptNum(p.rotY) } : {}),
    ...(sOptNum(p.rotZ) !== undefined ? { rotZ: sOptNum(p.rotZ) } : {}),
    ...(p.transform && typeof p.transform === 'object' && !Array.isArray(p.transform)
      ? { transform: p.transform }
      : {}),
  };

  if (kind === 'box' || kind === 'beveledBox') {
    const sx = Math.max(0.008, Math.abs(sNum(p.sx ?? p.w ?? p.width, 0.25)));
    const sy = Math.max(0.008, Math.abs(sNum(p.sy ?? p.h ?? p.height, 0.25)));
    const sz = Math.max(0.008, Math.abs(sNum(p.sz ?? p.d ?? p.depth, 0.25)));
    return {
      ...base,
      cx: sNum(p.cx ?? p.x, 0),
      cy: sNum(p.cy ?? p.y, 0.2),
      cz: sNum(p.cz ?? p.z, 0),
      sx,
      sy,
      sz,
      ...(kind === 'beveledBox'
        ? { bevel: Math.max(0.001, Math.min(Math.min(sx, sy, sz) * 0.35, sNum(p.bevel, Math.min(sx, sy, sz) * 0.14))) }
        : {}),
    };
  }

  if (kind === 'taperedBox') {
    const h = Math.max(0.008, Math.abs(sNum(p.h ?? p.height ?? p.sy, 0.4)));
    const cyFallback = sNum(p.cy ?? p.y, h * 0.5);
    const wBot = Math.max(0.008, Math.abs(sNum(p.wBot ?? p.w ?? p.sx, 0.4)));
    const dBot = Math.max(0.008, Math.abs(sNum(p.dBot ?? p.d ?? p.sz, wBot)));
    return {
      ...base,
      cx: sNum(p.cx ?? p.x, 0),
      y0: sOptNum(p.y0) !== undefined ? sNum(p.y0, 0) : cyFallback - h * 0.5,
      cz: sNum(p.cz ?? p.z, 0),
      wBot,
      dBot,
      wTop: Math.max(0.004, Math.abs(sNum(p.wTop, wBot * 0.5))),
      dTop: Math.max(0.004, Math.abs(sNum(p.dTop, dBot * 0.5))),
      h,
    };
  }

  if (kind === 'ellipsoid') {
    const uR = sOptNum(p.r ?? p.radius);
    return {
      ...base,
      cx: sNum(p.cx ?? p.x, 0),
      cy: sNum(p.cy ?? p.y, 0.2),
      cz: sNum(p.cz ?? p.z, 0),
      rx: Math.max(0.004, Math.abs(sNum(p.rx, uR ?? 0.12))),
      ry: Math.max(0.004, Math.abs(sNum(p.ry, uR ?? 0.12))),
      rz: Math.max(0.004, Math.abs(sNum(p.rz, uR ?? 0.12))),
      radialSegs: sNum(p.radialSegs, 10),
      heightRings: sNum(p.heightRings, 6),
    };
  }

  if (kind === 'cylinder' || kind === 'cone') {
    const hasPts = sOptNum(p.x0) !== undefined || sOptNum(p.y0) !== undefined || sOptNum(p.y1) !== undefined;
    const h = Math.max(0.02, Math.abs(sNum(p.h ?? p.height ?? p.sy, 0.5)));
    const cx = sNum(p.cx ?? p.x, 0);
    const cy = sNum(p.cy ?? p.y, h * 0.5);
    const cz = sNum(p.cz ?? p.z, 0);
    const x0 = hasPts ? sNum(p.x0, cx) : cx;
    const y0 = hasPts ? sNum(p.y0, 0) : cy - h * 0.5;
    const z0 = hasPts ? sNum(p.z0, cz) : cz;
    const x1 = hasPts ? sNum(p.x1, x0) : cx;
    let y1 = hasPts ? sNum(p.y1, y0 + h) : cy + h * 0.5;
    const z1 = hasPts ? sNum(p.z1, z0) : cz;
    if (Math.hypot(x1 - x0, y1 - y0, z1 - z0) < 0.004) y1 = y0 + 0.05;

    if (kind === 'cone') {
      return {
        ...base,
        x0,
        y0,
        z0,
        x1,
        y1,
        z1,
        r: Math.max(0.003, Math.abs(sNum(p.r ?? p.rBot ?? p.radius, 0.18))),
        radialSegs: sNum(p.radialSegs, 8),
      };
    }
    const rFallback = Math.max(0.002, Math.abs(sNum(p.r ?? p.radius, 0.06)));
    const rBot = Math.max(0.002, Math.abs(sNum(p.rBot, rFallback)));
    const rTop = Math.max(0.002, Math.abs(sNum(p.rTop, rBot)));
    return {
      ...base,
      x0,
      y0,
      z0,
      x1,
      y1,
      z1,
      rBot,
      rTop,
      radialSegs: sNum(p.radialSegs, 8),
    };
  }

  if (kind === 'array') {
    const count = Math.max(1, Math.min(32, Math.round(sNum(p.count, 3))));
    return { ...p, ...base, count };
  }

  // Guard against LLM misusing radial Y-axis `lathe` for a horizontal directional tail (`rz` mistaken for Z offset)
  if (kind === 'lathe' && Array.isArray(p.rings) && p.rings.length >= 2) {
    const isTailPart = /^(tail|ekor)/i.test(part) || /(tail|ekor)/i.test(String(p.id ?? ''));
    const ringsRaw = p.rings as Array<Record<string, unknown>>;
    const ys = ringsRaw.map((r, idx) => sNum(r?.y, idx * 0.1));
    const rxs = ringsRaw.map((r) => Math.max(0.004, Math.abs(sNum(r?.rx ?? r?.r, 0.08))));
    const rzs = ringsRaw.map((r) => Math.max(0.004, Math.abs(sNum(r?.rz ?? r?.rx ?? r?.r, 0.08))));
    const ySpan = Math.max(...ys) - Math.min(...ys);
    const maxRz = Math.max(...rzs);
    const ratio = maxRz / Math.max(0.01, rxs[rxs.length - 1] ?? 0.08);
    if (isTailPart && (ySpan < Math.max(0.35, maxRz * 0.45) || ratio > 2.4)) {
      const cx = sNum(p.cx ?? p.x, 0);
      const cz = sNum(p.cz ?? p.z, 0);
      const pts = ringsRaw.map((_, idx) => {
        const rad = Math.max(0.008, rxs[idx]);
        return {
          x: cx,
          y: ys[idx],
          z: Number((cz - rzs[idx]).toFixed(3)),
          rx: rad,
          rz: rad,
        };
      });
      return {
        ...base,
        kind: 'tube',
        shading: 'smooth',
        smooth: true,
        subdivisions: 10,
        radialSegs: Math.max(6, Math.min(12, Math.round(sNum(p.radialSegs, 8)))),
        points: pts,
      };
    }
  }

  // lathe, tube, extrude, frond, svgExtrude, svgSweep, svgRevolve, copy, mirror pass through with sanitized base + client normalizer safety net
  return { ...p, ...base };
}

function sanitizeServerSketches(rawSketches: unknown): Array<Record<string, unknown>> | undefined {
  if (!Array.isArray(rawSketches) || rawSketches.length === 0) return undefined;
  const allowedKinds = new Set(['path', 'circle', 'ellipse', 'rect', 'polygon', 'polyline']);
  const out: Array<Record<string, unknown>> = [];
  for (const item of rawSketches.slice(0, 24)) {
    if (!item || typeof item !== 'object') continue;
    const sk = item as Record<string, unknown>;
    const id = typeof sk.id === 'string' ? sk.id.trim().slice(0, 48) : '';
    if (!id) continue;
    const rawK = typeof sk.kind === 'string' ? sk.kind.trim().toLowerCase() : 'path';
    const kind = allowedKinds.has(rawK) ? rawK : 'path';
    const clean: Record<string, unknown> = { id, kind };
    if (typeof sk.label === 'string' && sk.label.trim()) {
      clean.label = sk.label.trim().slice(0, 64);
    }
    if (typeof sk.d === 'string' && sk.d.trim()) {
      clean.d = sk.d.trim().slice(0, 2000);
    }
    if (Array.isArray(sk.holes)) {
      const validHoles = sk.holes
        .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
        .slice(0, 8)
        .map((h) => h.trim().slice(0, 1000));
      if (validHoles.length > 0) clean.holes = validHoles;
    }
    if (typeof sk.closed === 'boolean') clean.closed = sk.closed;
    if (sOptNum(sk.cx) !== undefined) clean.cx = sOptNum(sk.cx);
    if (sOptNum(sk.cy) !== undefined) clean.cy = sOptNum(sk.cy);
    if (sOptNum(sk.r) !== undefined) clean.r = Math.max(0.002, Math.abs(sNum(sk.r, 0.05)));
    if (sOptNum(sk.rx) !== undefined) clean.rx = Math.max(0.002, Math.abs(sNum(sk.rx, 0.05)));
    if (sOptNum(sk.ry) !== undefined) clean.ry = Math.max(0.002, Math.abs(sNum(sk.ry, 0.05)));
    if (sOptNum(sk.w) !== undefined) clean.w = Math.max(0.004, Math.abs(sNum(sk.w, 0.1)));
    if (sOptNum(sk.h) !== undefined) clean.h = Math.max(0.004, Math.abs(sNum(sk.h, 0.1)));
    if (sOptNum(sk.cornerRadius) !== undefined) clean.cornerRadius = Math.max(0, sNum(sk.cornerRadius, 0));
    if (sOptNum(sk.curveSegs) !== undefined) {
      clean.curveSegs = Math.max(2, Math.min(20, Math.round(sNum(sk.curveSegs, 6))));
    }
    if (Array.isArray(sk.points)) {
      const pts = sk.points
        .filter((pt) => Array.isArray(pt) && pt.length >= 2)
        .slice(0, 128)
        .map((pt) => [sNum((pt as unknown[])[0], 0), sNum((pt as unknown[])[1], 0)]);
      if (pts.length >= 2) clean.points = pts;
    }
    out.push(clean);
  }
  return out.length > 0 ? out : undefined;
}

function sanitizeAsset(raw: Record<string, unknown>, fallbackRigKind: string): Record<string, unknown> {
  const validKinds = new Set([
    'biped',
    'quadruped',
    'reptile',
    'serpent',
    'bird_flying',
    'bird_ground',
    'insect_hexapod',
    'vegetation',
    'prop_static',
  ]);
  const rawRig = typeof raw.rigKind === 'string' ? raw.rigKind.trim() : '';
  const rigKind = validKinds.has(rawRig)
    ? rawRig
    : validKinds.has(fallbackRigKind)
      ? fallbackRigKind
      : 'prop_static';
  const fallbackPart = rigKind === 'prop_static' ? 'base' : rigKind === 'vegetation' ? 'trunk' : 'pelvis';

  const rawPrims = Array.isArray(raw.primitives) ? raw.primitives : [];
  const prims = rawPrims
    .map((entry) => sanitizeServerPrimitive(entry, fallbackPart))
    .filter((entry): entry is Record<string, unknown> => entry !== null);
  if (prims.length === 0) {
    throw new Error('Asset yang dihasilkan tidak memiliki primitive 3D.');
  }
  const sketches = sanitizeServerSketches(raw.sketches);
  return {
    schemaVersion: 'mars-poly-v4',
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `ai_asset_${Date.now()}`,
    category: typeof raw.category === 'string' ? raw.category : 'fauna',
    rigKind,
    nameId: typeof raw.nameId === 'string' ? raw.nameId : 'Aset Mars V4',
    nameEn: typeof raw.nameEn === 'string' ? raw.nameEn : 'Mars V4 Asset',
    biome: typeof raw.biome === 'string' ? raw.biome : 'dunes',
    voxelScale:
      typeof raw.voxelScale === 'number' && Number.isFinite(raw.voxelScale) && raw.voxelScale > 0
        ? raw.voxelScale
        : 1.0,
    occluder: Boolean(raw.occluder),
    descriptionId:
      typeof raw.descriptionId === 'string'
        ? raw.descriptionId
        : 'Model low-poly Gouraud Mars V4 hasil AI.',
    descriptionEn:
      typeof raw.descriptionEn === 'string'
        ? raw.descriptionEn
        : 'AI-generated Mars Poly V4 Gouraud model.',
    ...(sketches ? { sketches } : {}),
    primitives: prims,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      model: MODEL,
      hasServerGemini: Boolean(process.env.GEMINI_API_KEY),
      hasServerOpenAICompat: Boolean(
        process.env.OPENAI_COMPAT_BASE_URL && process.env.OPENAI_COMPAT_API_KEY,
      ),
    });
  });

  /**
   * Lists models from a user-supplied OpenAI-compatible API endpoint (GET /models)
   * through our server-side proxy so browser CORS never blocks testing/model selection.
   */
  app.post('/api/provider/models', async (req, res) => {
    try {
      const { baseUrl, apiKey } = req.body as ProviderConfigInput;
      const resolved = resolveOpenAIConfig({ baseUrl, apiKey });
      if (!resolved.baseUrl) {
        res.status(400).json({ error: 'Base URL API wajib diisi.' });
        return;
      }
      if (!resolved.apiKey) {
        res.status(400).json({ error: 'API Key wajib diisi.' });
        return;
      }

      const normalizedBase = await validateAndNormalizeOpenAIBaseUrl(resolved.baseUrl);
      const resp = await fetch(`${normalizedBase}/models`, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(12_000),
        headers: {
          Authorization: `Bearer ${resolved.apiKey}`,
        },
      });

      if (!resp.ok) {
        let detail = `HTTP ${resp.status}`;
        try {
          const errBody = (await resp.json()) as { error?: { message?: string } | string };
          if (typeof errBody?.error === 'string') detail = errBody.error;
          else if (errBody?.error?.message) detail = errBody.error.message;
        } catch {
          // keep status
        }
        res.status(resp.status >= 400 && resp.status < 500 ? 400 : 502).json({
          error: `Gagal terhubung ke endpoint /models: ${detail}`,
        });
        return;
      }

      const payload = (await resp.json()) as { data?: Array<{ id?: string }> };
      const ids = Array.isArray(payload.data)
        ? payload.data
            .map((m) => (typeof m?.id === 'string' ? m.id.trim() : ''))
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b))
            .slice(0, 120)
        : [];

      res.json({ ok: true, models: ids });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memeriksa endpoint OpenAI-compatible.';
      res.status(400).json({ error: msg });
    }
  });

  /**
   * Main Mars Poly V4 AI Chat-to-Sculpt endpoint (iterative refinement of currentAsset,
   * multi-angle reference image uploads, and OpenAI-compatible provider support).
   */
  app.post('/api/chat-sculpt', async (req, res) => {
    try {
      const {
        message,
        rigKindHint,
        currentAsset,
        selectedPrimitive,
        history = [],
        images = [],
        providerConfig,
      } = req.body as {
        message?: string;
        rigKindHint?: string;
        currentAsset?: Record<string, unknown> | null;
        selectedPrimitive?: Record<string, unknown> | null;
        history?: Array<{ role: string; text: string }>;
        images?: Array<{ mimeType: string; data: string }>;
        providerConfig?: ProviderConfigInput;
      };

      if (!message || typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Pesan prompt tidak boleh kosong.' });
        return;
      }

      const useOpenAICompat = providerConfig?.provider === 'openai_compat';

      if (!useOpenAICompat && !process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY belum terkonfigurasi di server.' });
        return;
      }

      const recentContext = Array.isArray(history)
        ? history
            .slice(-4)
            .map((h) => `${h.role === 'user' ? 'User' : 'AI'}: ${h.text}`)
            .join('\n')
        : '';

      const currentContextBlock = currentAsset
        ? `\n[CURRENT MODEL IN VIEWPORT — modify/refine this if the user asks for edits, or create a brand new model if they request a different subject]:\n${JSON.stringify({
            nameId: currentAsset.nameId,
            rigKind: currentAsset.rigKind,
            ...(Array.isArray(currentAsset.sketches) && currentAsset.sketches.length > 0
              ? { sketches: currentAsset.sketches }
              : {}),
            primitives: Array.isArray(currentAsset.primitives)
              ? currentAsset.primitives.slice(0, 42)
              : [],
          })}\n`
        : '';

      const selectedBlock =
        selectedPrimitive && typeof selectedPrimitive.primitiveIndex === 'number'
          ? `\n[USER SELECTED PRIMITIVE IN 3D VIEWPORT]: index #${selectedPrimitive.primitiveIndex}, kind="${selectedPrimitive.kind}", part="${selectedPrimitive.part}"${selectedPrimitive.id ? `, id="${selectedPrimitive.id}"` : ''}. Prioritize fixing/modifying this primitive if the user refers to "ini" / "bagian ini".\n`
          : '';

      const hintBlock =
        rigKindHint && rigKindHint !== 'auto'
          ? `\n[TARGET RIG KIND]: Strictly use rigKind="${rigKindHint}" and its multi-segment articulated part names.\n`
          : '';

      const textPrompt = `${recentContext ? `[RECENT CHAT]:\n${recentContext}\n` : ''}${hintBlock}${selectedBlock}${currentContextBlock}\n[USER REQUEST]:\n${message.trim()}`;

      let rawText = '';
      if (useOpenAICompat) {
        rawText = await callOpenAICompatible({
          providerConfig,
          systemInstruction: SCULPTOR_SYSTEM_PROMPT,
          textPrompt,
          images,
        });
      } else {
        const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
        if (Array.isArray(images)) {
          for (const img of images.slice(0, 3)) {
            if (img?.data && img?.mimeType && ALLOWED_IMAGE_MIME.has(img.mimeType)) {
              parts.push({
                inlineData: {
                  mimeType: img.mimeType,
                  data: img.data,
                },
              });
            }
          }
        }
        parts.push({ text: textPrompt });

        const response = await ai.models.generateContent({
          model: MODEL,
          contents: { parts },
          config: {
            systemInstruction: SCULPTOR_SYSTEM_PROMPT,
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        rawText = response.text ?? '';
      }

      const parsed = extractJsonObject(rawText);
      const rawAsset = (parsed.asset ?? parsed) as Record<string, unknown>;
      const asset = sanitizeAsset(rawAsset, rigKindHint || 'quadruped');

      res.json({
        reply:
          typeof parsed.reply === 'string'
            ? parsed.reply
            : 'Model Gouraud Mars Poly V4 berhasil dibuat dan di-rig otomatis.',
        asset,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi AI Sculptor.';
      res.status(500).json({ error: msg });
    }
  });

  /**
   * Batch RPG Kind Variation Factory (Pure Mars Poly V4):
   * Generates 3 distinct sculpted Gouraud variations of the SAME rigKind so all 3 share identical animations!
   */
  app.post('/api/batch-kind', async (req, res) => {
    try {
      const {
        rigKind = 'quadruped',
        theme = 'Fauna RPG Padang Pasir Mars',
        providerConfig,
      } = req.body as {
        rigKind?: string;
        theme?: string;
        providerConfig?: ProviderConfigInput;
      };

      const useOpenAICompat = providerConfig?.provider === 'openai_compat';

      if (!useOpenAICompat && !process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY belum terkonfigurasi di server.' });
        return;
      }

      const batchPrompt = `Generate 3 DISTINCT Mars Poly V4 sculpted Gouraud assets that ALL strictly share rigKind="${rigKind}" under the theme: "${theme}".
Each variation must have distinct silhouettes, armor/horns/crests/tails/wings, colors, and RPG roles (e.g., Agile Scout, Heavy Bruiser, Mystic) with 18..28 clean overlapping Gouraud primitives strictly using the articulated part names of rigKind="${rigKind}".
Return ONLY ONE raw JSON object:
{
  "reply": "Ringkasan singkat 3 variasi Mars V4 yang dibuat dalam Bahasa Indonesia.",
  "assets": [
    { "schemaVersion": "mars-poly-v4", "id": "...", "category": "fauna", "rigKind": "${rigKind}", "nameId": "...", "nameEn": "...", "biome": "...", "voxelScale": 1.0, "occluder": false, "descriptionId": "...", "descriptionEn": "...", "primitives": [...] },
    { ... },
    { ... }
  ]
}`;

      let rawText = '';
      if (useOpenAICompat) {
        rawText = await callOpenAICompatible({
          providerConfig,
          systemInstruction: SCULPTOR_SYSTEM_PROMPT,
          textPrompt: batchPrompt,
        });
      } else {
        const response = await ai.models.generateContent({
          model: MODEL,
          contents: batchPrompt,
          config: {
            systemInstruction: SCULPTOR_SYSTEM_PROMPT,
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        rawText = response.text ?? '';
      }

      const parsed = extractJsonObject(rawText);
      const rawAssets = Array.isArray(parsed.assets)
        ? parsed.assets
        : Array.isArray(parsed.items)
          ? parsed.items
          : [];
      const sanitized: Array<Record<string, unknown>> = [];
      for (const entry of rawAssets) {
        if (entry && typeof entry === 'object') {
          try {
            sanitized.push(sanitizeAsset(entry as Record<string, unknown>, rigKind));
          } catch {
            // skip malformed entry
          }
        }
      }
      if (sanitized.length === 0) {
        throw new Error('Batch generator tidak mengembalikan variasi Mars V4 yang valid.');
      }

      res.json({
        reply:
          typeof parsed.reply === 'string'
            ? parsed.reply
            : `Berhasil membuat ${sanitized.length} variasi Mars V4 untuk kind ${rigKind}.`,
        assets: sanitized,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan batch generator.';
      res.status(500).json({ error: msg });
    }
  });

  const ANIMATOR_SYSTEM_PROMPT = `You are the Master Keyframe Character & Creature Animator for "Guroud V4" (Mars Poly V4 Three.js Skeleton Engine).
Return ONLY ONE raw JSON object with this exact envelope (no markdown fences):
{
  "reply": "Penjelasan singkat 1-2 kalimat dalam Bahasa Indonesia tentang animasi yang dibuat.",
  "animation": {
    "id": "snake_case_id",
    "label": "Nama Pendek (1-3 kata)",
    "duration": 1.6,
    "loop": true,
    "keyframes": [
      { "t": 0.0, "rootPos": [0, 0, 0], "rootRot": [0, 0, 0], "parts": { "boneName": [rx, ry, rz] } },
      ...
      { "t": 1.0, "rootPos": [0, 0, 0], "rootRot": [0, 0, 0], "parts": { "boneName": [rx, ry, rz] } }
    ]
  }
}

=== EXACT THREE.JS RIG & ROTATION MATH (ALL ANGLES IN RADIANS, Euler XYZ) ===
- World axes: +Y = UP (Y=0 is ground), +Z = FRONT (facing camera), -X = LEFT, +X = RIGHT.
- rootRot = [rx, ry, rz] pivots the whole character around the GROUND (0,0,0):
  * +rx pitches the whole body FORWARD toward the floor (+Z). Example: rootRot: [1.26, 0, 0] puts a standing biped in high plank/push-up posture with feet staying planted on the ground!
  * -rx leans/falls BACKWARD (-Z).
  * +ry spins left, -ry spins right; +rz tilts right, -rz tilts left.
- rootPos = [x, y, z] moves the root in normalized height units (e.g. y = -0.32 lowers hips to sit/crouch, y = +0.35 jumps).
- Biped bone conventions (only use bone names present in the model's AVAILABLE BONES list):
  * leftUpperArm / rightUpperArm: -rx swings arm FORWARD/UP (-1.35 points straight forward/down to floor during push-up; -2.8 raises straight overhead), +rx swings arm backward. Outward spread: leftUpperArm uses +rz (+0.35 spreads outward), rightUpperArm uses -rz (-0.35 spreads outward).
  * leftForearm / rightForearm: -rx bends elbow forward/inward (-0.18 nearly straight, -1.45 deeply bent).
  * leftThigh / rightThigh: -rx raises knee forward (-1.45 = sitting), +rx extends leg back.
  * leftShin / rightShin: +rx bends knee backward (+1.45 = sitting with shins vertical).
  * leftFoot / rightFoot: +rx points toes down, -rx flexes toes up.
  * spine / torso: +rx bends forward, -rx arches back; ry twists torso.
  * neck / head: -rx looks UP (important in push-up!), +rx looks down; +ry turns left, -ry turns right.
- Quadruped / Reptile / Bird / Insect / Serpent: follow the same right-hand rule around each bone's pivot.

=== QUALITY & SEAMLESS LOOP RULES ===
- Generate 5 to 9 rich, expressive keyframes spanning t=0.0 to t=1.0.
- For looping animations (loop: true), the final keyframe at t=1.0 MUST match t=0.0 so the loop never snaps!
- Keep poses grounded and readable from a 3/4 camera angle.
- Reference example for a crisp "Push Up" on a biped:
  * t=0.0 (arms extended plank): rootPos:[0, 0.04, -0.35], rootRot:[1.18, 0, 0], parts:{ spine:[-0.08,0,0], head:[-0.85,0,0], leftUpperArm:[-1.25,0,0.28], leftForearm:[-0.18,0,0], rightUpperArm:[-1.25,0,-0.28], rightForearm:[-0.18,0,0], leftFoot:[0.55,0,0], rightFoot:[0.55,0,0] }
  * t=0.5 (chest lowered near floor): rootPos:[0, 0.02, -0.35], rootRot:[1.42, 0, 0], parts:{ spine:[-0.05,0,0], head:[-0.95,0,0], leftUpperArm:[-0.62,0,0.55], leftForearm:[-1.42,0,0], rightUpperArm:[-0.62,0,-0.55], rightForearm:[-1.42,0,0], leftFoot:[0.72,0,0], rightFoot:[0.72,0,0] }
  * t=1.0 (back to t=0.0 plank).
`;

  function sanitizeVec3Tuple(raw: unknown): [number, number, number] {
    if (!Array.isArray(raw) || raw.length < 3) return [0, 0, 0];
    return [
      sNum(raw[0], 0),
      sNum(raw[1], 0),
      sNum(raw[2], 0),
    ];
  }

  function sanitizeCustomAnimation(raw: Record<string, unknown>): Record<string, unknown> {
    const rawId = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `anim_${Date.now()}`;
    const cleanId =
      rawId
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32) || `anim_${Date.now().toString(36).slice(-4)}`;
    const label =
      typeof raw.label === 'string' && raw.label.trim()
        ? raw.label.trim().slice(0, 28)
        : cleanId.replace(/_/g, ' ');
    const duration = Math.max(0.35, Math.min(10.0, sNum(raw.duration, 1.6)));
    const loop = raw.loop !== false;

    const rawKfs = Array.isArray(raw.keyframes) ? raw.keyframes : [];
    const keyframes = rawKfs
      .filter((k): k is Record<string, unknown> => Boolean(k && typeof k === 'object'))
      .map((kf, idx) => {
        const t = Math.max(
          0,
          Math.min(1, sNum(kf.t, rawKfs.length > 1 ? idx / (rawKfs.length - 1) : 0)),
        );
        const partsOut: Record<string, [number, number, number]> = {};
        if (kf.parts && typeof kf.parts === 'object' && !Array.isArray(kf.parts)) {
          for (const [bName, val] of Object.entries(kf.parts as Record<string, unknown>)) {
            if (!bName || typeof bName !== 'string') continue;
            partsOut[bName] = sanitizeVec3Tuple(val);
          }
        }
        return {
          t,
          rootPos: sanitizeVec3Tuple(kf.rootPos),
          rootRot: sanitizeVec3Tuple(kf.rootRot),
          parts: partsOut,
        };
      })
      .sort((a, b) => a.t - b.t);

    if (keyframes.length < 2) {
      throw new Error('AI tidak menghasilkan keyframe animasi yang cukup (minimal 2 keyframe).');
    }

    // Ensure span covers t=0 .. t=1 cleanly
    if (keyframes[0].t > 0.001) {
      keyframes.unshift({ ...keyframes[0], t: 0 });
    }
    if (keyframes[keyframes.length - 1].t < 0.999) {
      const endKf = loop ? keyframes[0] : keyframes[keyframes.length - 1];
      keyframes.push({ ...endKf, t: 1 });
    }

    return {
      id: cleanId,
      label,
      duration,
      loop,
      keyframes,
    };
  }

  /**
   * AI Custom Keyframe Animation Generator (Default Server Gemini + OpenAI-Compatible):
   * Generates any requested movement (push-up, sit, wave, salute, dance, etc.) for the active rig.
   */
  app.post('/api/chat-animate', async (req, res) => {
    try {
      const {
        message,
        asset,
        existingAnimations = [],
        history = [],
        providerConfig,
      } = req.body as {
        message?: string;
        asset?: {
          id?: string;
          nameId?: string;
          rigKind?: string;
          boneNames?: string[];
        };
        existingAnimations?: Array<{ id?: string; label?: string }>;
        history?: Array<{ role: string; text: string }>;
        providerConfig?: ProviderConfigInput;
      };

      if (!message || typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Prompt animasi tidak boleh kosong.' });
        return;
      }

      const useOpenAICompat = providerConfig?.provider === 'openai_compat';
      if (!useOpenAICompat && !process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY belum terkonfigurasi di server.' });
        return;
      }

      const rigKind = typeof asset?.rigKind === 'string' ? asset.rigKind : 'biped';
      const boneNames = Array.isArray(asset?.boneNames)
        ? asset.boneNames.filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
        : [];
      const recentContext = Array.isArray(history)
        ? history
            .slice(-4)
            .map((h) => `${h.role === 'user' ? 'User' : 'AI'}: ${h.text}`)
            .join('\n')
        : '';

      const existingList = Array.isArray(existingAnimations)
        ? existingAnimations
            .map((a) => `${a.id} (${a.label})`)
            .filter(Boolean)
            .join(', ')
        : '';

      const textPrompt = `${recentContext ? `[RECENT CHAT]:\n${recentContext}\n` : ''}[ACTIVE MODEL]: ${asset?.nameId || 'Karakter 3D'}
[RIG KIND]: ${rigKind}
[AVAILABLE BONES]: ${boneNames.length > 0 ? boneNames.join(', ') : 'pelvis, spine, torso, neck, head, leftUpperArm, leftForearm, leftHand, rightUpperArm, rightForearm, rightHand, leftThigh, leftShin, leftFoot, rightThigh, rightShin, rightFoot'}
${existingList ? `[EXISTING CUSTOM ANIMATIONS]: ${existingList}\n` : ''}
[ANIMATION REQUEST]:
${message.trim()}

Create a smooth, expressive keyframe animation using ONLY bone names from [AVAILABLE BONES] plus rootPos/rootRot.`;

      let rawText = '';
      if (useOpenAICompat) {
        rawText = await callOpenAICompatible({
          providerConfig,
          systemInstruction: ANIMATOR_SYSTEM_PROMPT,
          textPrompt,
        });
      } else {
        const response = await ai.models.generateContent({
          model: MODEL,
          contents: textPrompt,
          config: {
            systemInstruction: ANIMATOR_SYSTEM_PROMPT,
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        rawText = response.text ?? '';
      }

      const parsed = extractJsonObject(rawText);
      const rawAnim = (parsed.animation ?? parsed) as Record<string, unknown>;
      const animation = sanitizeCustomAnimation(rawAnim);

      res.json({
        reply:
          typeof parsed.reply === 'string'
            ? parsed.reply
            : `Animasi "${animation.label}" berhasil dibuat dan siap diputar di preview!`,
        animation,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat animasi AI.';
      res.status(500).json({ error: msg });
    }
  });

  // Mount Vite dev middleware or static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Guroud V4 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
