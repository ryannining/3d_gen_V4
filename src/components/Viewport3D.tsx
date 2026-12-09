import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  MarsPolyV3Asset,
  MeshGouraudSettings,
  V3PipelineMetrics,
  ViewportDisplayMode,
} from '../types/marsPolyV3';
import { applyV3AnimationFrame } from '../engine/v3AnimationEngine';
import {
  applyViewportDisplayMode,
  compileV3Asset,
  disposeCompiledV3Rig,
  updateCompiledEmissives,
  type CompiledV3Rig,
} from '../engine/v3AutoRigger';

export type CameraPreset = 'three_quarter' | 'side' | 'front' | 'top';

interface Viewport3DProps {
  /** 1 asset in Studio mode, or 1..5 assets in Pack Sync mode */
  assets: MarsPolyV3Asset[];
  meshSettings: MeshGouraudSettings;
  animationName: string;
  playing: boolean;
  speed: number;
  displayMode: ViewportDisplayMode;
  cameraPreset: CameraPreset;
  cameraPresetVersion: number;
  onMetricsUpdate?: (metrics: V3PipelineMetrics) => void;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _targetCamPos = new THREE.Vector3();
const _targetCtrlPos = new THREE.Vector3();

export default function Viewport3D({
  assets,
  meshSettings,
  animationName,
  playing,
  speed,
  displayMode,
  cameraPreset,
  cameraPresetVersion,
  onMetricsUpdate,
}: Viewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const lastAssetsKeyRef = useRef<string>('');

  // Mutable live refs so React state updates never recreate WebGLRenderer
  const animStateRef = useRef({ animationName, playing, speed, displayMode });
  animStateRef.current = { animationName, playing, speed, displayMode };

  const compiledRigsRef = useRef<CompiledV3Rig[]>([]);
  const stageGroupRef = useRef<THREE.Group | null>(null);
  const shadowGroupRef = useRef<THREE.Group | null>(null);
  const shadowTexRef = useRef<THREE.CanvasTexture | null>(null);

  // Smooth camera transition ref
  const camTransitionRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(2.2, 1.55, 2.55),
    target: new THREE.Vector3(0, 0.55, 0),
  });

  const onMetricsRef = useRef(onMetricsUpdate);
  onMetricsRef.current = onMetricsUpdate;

  // 1. Initialize WebGL Scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0F1115');
    scene.fog = new THREE.FogExp2('#0F1115', 0.022);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 180);
    camera.position.set(2.15, 1.45, 2.45);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // Studio Environment Map (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    // Balanced 3-Point Gouraud Studio Lighting (Warm Key + Cool Hemisphere Fill + Crisp Rim)
    const hemiLight = new THREE.HemisphereLight('#DCE8FF', '#282420', 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF1DC', 1.85);
    keyLight.position.set(4.5, 7.2, 5.4);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 22;
      keyLight.shadow.camera.left = -4.5;
      keyLight.shadow.camera.right = 4.5;
      keyLight.shadow.camera.top = 4.5;
      keyLight.shadow.camera.bottom = -4.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#8CC2FF', 0.72);
    rimLight.position.set(-4.2, 3.4, -4.8);
    scene.add(rimLight);

    // Ground floor + precision studio grid (offset Y to avoid Z-fighting)
    const floorGeo = new THREE.CircleGeometry(14, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshLambertMaterial({ color: '#151921' });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.004;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(16, 32, '#2B3342', '#1C222D');
    grid.position.y = 0.0;
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const gm of gridMats) {
      gm.polygonOffset = true;
      gm.polygonOffsetFactor = -1;
      gm.polygonOffsetUnits = -1;
    }
    scene.add(grid);

    const stageGroup = new THREE.Group();
    stageGroup.name = 'AssetStage';
    scene.add(stageGroup);
    stageGroupRef.current = stageGroup;

    const shadowGroup = new THREE.Group();
    shadowGroup.name = 'ContactShadows';
    scene.add(shadowGroup);
    shadowGroupRef.current = shadowGroup;

    shadowTexRef.current = createContactShadowTexture();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.55, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.75;
    controls.maxDistance = 45;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.addEventListener('start', () => {
      camTransitionRef.current.active = false;
    });
    controls.update();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Resize observer
    const resizeObs = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObs.observe(container);

    // Render loop (with proper afterDraw pacing for software WebGL)
    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();
    let simElapsed = 0;
    let emissiveElapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) return;
        const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const st = animStateRef.current;
      emissiveElapsed += dt;
      if (st.playing) {
        simElapsed += dt * st.speed;
      }

      // Smooth exponential camera preset damping
      const tr = camTransitionRef.current;
      if (tr.active) {
        const alpha = 1 - Math.exp(-7.5 * dt);
        camera.position.lerp(tr.pos, alpha);
        controls.target.lerp(tr.target, alpha);
        if (
          camera.position.distanceToSquared(tr.pos) < 0.0004 &&
          controls.target.distanceToSquared(tr.target) < 0.0004
        ) {
          camera.position.copy(tr.pos);
          controls.target.copy(tr.target);
          tr.active = false;
        }
      }

      // Update V3 animations & emissiveAnim lights for every asset on stage
      const rigs = compiledRigsRef.current;
      for (let i = 0; i < rigs.length; i++) {
        const rig = rigs[i];
        applyV3AnimationFrame(rig, st.animationName, simElapsed);
        updateCompiledEmissives(rig, emissiveElapsed);
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();

      for (const r of compiledRigsRef.current) {
        disposeCompiledV3Rig(r);
      }
      compiledRigsRef.current = [];
      shadowTexRef.current?.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // 2. Recompile staged assets whenever `assets` change
  useEffect(() => {
    const stage = stageGroupRef.current;
    const shadowGroup = shadowGroupRef.current;
    if (!stage || !shadowGroup) return;

    // Clean old rigs
    for (const old of compiledRigsRef.current) {
      stage.remove(old.rootGroup);
      disposeCompiledV3Rig(old);
    }
    compiledRigsRef.current = [];

    while (shadowGroup.children.length > 0) {
      const ch = shadowGroup.children.pop()!;
      if (ch instanceof THREE.Mesh) {
        ch.geometry.dispose();
        (ch.material as THREE.Material).dispose();
      }
    }

    const list = assets.slice(0, 5);
    const count = list.length;

    let maxHeight = 1.0;
    let maxExtent = 1.0;
    const newRigs: CompiledV3Rig[] = [];

    for (let i = 0; i < count; i++) {
      const rig = compileV3Asset(list[i], meshSettings);
      const rigSpan = Math.max(rig.boundsSize.x, rig.boundsSize.y, rig.boundsSize.z, 0.5);
      maxHeight = Math.max(maxHeight, rig.metrics.heightMeters);
      maxExtent = Math.max(maxExtent, rigSpan);
      newRigs.push(rig);
    }

    const spacing = count > 1 ? Math.max(2.15, maxExtent * 1.35) : 0;
    const startX = -((count - 1) * spacing) / 2;

    for (let i = 0; i < newRigs.length; i++) {
      const rig = newRigs[i];
      const offsetX = startX + i * spacing;
      rig.rootGroup.position.set(offsetX, 0, 0);
      applyViewportDisplayMode(rig, animStateRef.current.displayMode);
      stage.add(rig.rootGroup);

      // Soft contact shadow plane directly beneath each asset (Y = 0.003 avoids Z-fighting)
      const footprint = Math.max(rig.boundsSize.x, rig.boundsSize.z, rig.metrics.heightMeters * 0.85);
      const shadowScale = Math.max(0.9, footprint * 1.3);
      const sGeo = new THREE.PlaneGeometry(shadowScale, shadowScale);
      sGeo.rotateX(-Math.PI / 2);
      const sMat = new THREE.MeshBasicMaterial({
        map: shadowTexRef.current,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      });
      const sMesh = new THREE.Mesh(sGeo, sMat);
      sMesh.position.set(
        offsetX + (count === 1 ? rig.boundsCenter.x : 0),
        0.003,
        count === 1 ? rig.boundsCenter.z : 0,
      );
      shadowGroup.add(sMesh);
    }

    compiledRigsRef.current = newRigs;

    if (newRigs.length > 0 && onMetricsRef.current) {
      if (newRigs.length === 1) {
        onMetricsRef.current(newRigs[0].metrics);
      } else {
        onMetricsRef.current({
          primitiveCount: newRigs.reduce((a, r) => a + r.metrics.primitiveCount, 0),
          partCount: newRigs[0].metrics.partCount,
          boneCount: newRigs[0].metrics.boneCount,
          triangleCount: newRigs.reduce((a, r) => a + r.metrics.triangleCount, 0),
          vertexCount: newRigs.reduce((a, r) => a + r.metrics.vertexCount, 0),
          emissiveCount: newRigs.reduce((a, r) => a + r.metrics.emissiveCount, 0),
          heightMeters: Number(maxHeight.toFixed(2)),
          buildMs: Number(newRigs.reduce((a, r) => a + r.metrics.buildMs, 0).toFixed(1)),
        });
      }
    }

    // Only auto-frame camera when the staged assets actually change (not when tweaking mesh quality sliders)
    const assetsKey = list.map((a) => a.id).join('|');
    if (assetsKey !== lastAssetsKeyRef.current) {
      lastAssetsKeyRef.current = assetsKey;
      const focusX = newRigs.length === 1 ? newRigs[0].boundsCenter.x : 0;
      const focusZ = newRigs.length === 1 ? newRigs[0].boundsCenter.z : 0;
      const focusY = Math.max(
        0.32,
        newRigs.length === 1 ? newRigs[0].boundsCenter.y : maxHeight * 0.48,
      );
      const span = Math.max(1.25, maxExtent * 1.45, count > 1 ? count * spacing * 0.52 : 0);
      _targetCtrlPos.set(focusX, focusY, focusZ);
      _targetCamPos.set(
        focusX + span * 1.05,
        Math.max(0.85, focusY + span * 0.58),
        focusZ + span * 1.32,
      );
      camTransitionRef.current = {
        active: true,
        pos: _targetCamPos.clone(),
        target: _targetCtrlPos.clone(),
      };
    }
  }, [assets, meshSettings]);

  // 3. Apply displayMode updates instantly without recompiling
  useEffect(() => {
    for (const rig of compiledRigsRef.current) {
      applyViewportDisplayMode(rig, displayMode);
    }
  }, [displayMode]);

  // 4. Camera preset transitions
  useEffect(() => {
    if (cameraPresetVersion === 0) return;
    const rigs = compiledRigsRef.current;
    const count = Math.max(1, rigs.length);
    const maxH = rigs.reduce((m, r) => Math.max(m, r.metrics.heightMeters), 1.0);
    const maxExtent = rigs.reduce(
      (m, r) => Math.max(m, r.boundsSize.x, r.boundsSize.y, r.boundsSize.z),
      1.0,
    );
    const dist = Math.max(1.5, maxExtent * 1.65, count * 1.25);
    const focusX = rigs.length === 1 ? rigs[0].boundsCenter.x : 0;
    const focusZ = rigs.length === 1 ? rigs[0].boundsCenter.z : 0;
    const centerY = Math.max(0.32, rigs.length === 1 ? rigs[0].boundsCenter.y : maxH * 0.48);

    const nextTarget = new THREE.Vector3(focusX, centerY, focusZ);
    const nextPos = new THREE.Vector3();

    if (cameraPreset === 'side') {
      nextPos.set(focusX + dist * 1.45, centerY + 0.14, focusZ + 0.01);
    } else if (cameraPreset === 'front') {
      nextPos.set(focusX + 0.01, centerY + 0.14, focusZ + dist * 1.45);
    } else if (cameraPreset === 'top') {
      nextPos.set(focusX + 0.01, centerY + dist * 1.65, focusZ + 0.45);
    } else {
      nextPos.set(focusX + dist * 0.98, Math.max(0.8, centerY + dist * 0.55), focusZ + dist * 1.24);
    }

    camTransitionRef.current = {
      active: true,
      pos: nextPos,
      target: nextTarget,
    };
  }, [cameraPreset, cameraPresetVersion]);

  return (
    <div className="relative w-full h-full bg-[#0F1115] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full" />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0F1115]/95 text-sm text-slate-300 z-20">
          Konteks WebGL terhenti sementara. Memulihkan tampilan 3D...
        </div>
      )}
    </div>
  );
}
