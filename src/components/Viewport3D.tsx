import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  CustomAnimationClip,
  MarsPolyV3Asset,
  MeshGouraudSettings,
  SelectedPrimitiveInfo,
  V3PipelineMetrics,
  ViewportDisplayMode,
} from '../types/marsPolyV3';
import { applyV3AnimationFrame } from '../engine/v3AnimationEngine';
import {
  applySelectedPrimitiveHighlight,
  applyViewportDisplayMode,
  compileV3Asset,
  disposeCompiledV3Rig,
  updateCompiledEmissives,
  type CompiledV3Rig,
} from '../engine/v3AutoRigger';
import type { GizmoMode, GizmoTransformDelta } from '../engine/primitiveTransformPatch';

export type CameraPreset = 'three_quarter' | 'side' | 'front' | 'top';

interface Viewport3DProps {
  /** 1 asset in Studio mode, or 1..5 assets in Pack Sync mode */
  assets: MarsPolyV3Asset[];
  meshSettings: MeshGouraudSettings;
  animationName: string;
  activeCustomClip?: CustomAnimationClip | null;
  playing: boolean;
  speed: number;
  displayMode: ViewportDisplayMode;
  cameraPreset: CameraPreset;
  cameraPresetVersion: number;
  selectedPrimitiveIndex?: number | null;
  gizmoMode?: GizmoMode;
  gizmoEnabled?: boolean;
  onSelectPrimitive?: (selection: SelectedPrimitiveInfo | null) => void;
  onCommitGizmoTransform?: (primitiveIndex: number, delta: GizmoTransformDelta) => void;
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

interface DragMeshSnapshot {
  mesh: THREE.Mesh;
  startPos: THREE.Vector3;
  startQuat: THREE.Quaternion;
  startScale: THREE.Vector3;
  startWorldMat: THREE.Matrix4;
  parentWorldInv: THREE.Matrix4;
  parentWorldQuat: THREE.Quaternion;
}

const _targetCamPos = new THREE.Vector3();
const _targetCtrlPos = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _tmpBox = new THREE.Box3();
const _tmpMeshBox = new THREE.Box3();
const _tmpCenter = new THREE.Vector3();
const _matNegStart = new THREE.Matrix4();
const _matTransform = new THREE.Matrix4();
const _matDelta = new THREE.Matrix4();
const _matTargetWorld = new THREE.Matrix4();
const _matTargetLocal = new THREE.Matrix4();
const _tmpVec = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpQuatInv = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();

export default function Viewport3D({
  assets,
  meshSettings,
  animationName,
  activeCustomClip = null,
  playing,
  speed,
  displayMode,
  cameraPreset,
  cameraPresetVersion,
  selectedPrimitiveIndex = null,
  gizmoMode = 'translate',
  gizmoEnabled = true,
  onSelectPrimitive,
  onCommitGizmoTransform,
  onMetricsUpdate,
}: Viewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const lastAssetsKeyRef = useRef<string>('');

  // Mutable live refs so React state updates never recreate WebGLRenderer
  const animStateRef = useRef({
    animationName,
    activeCustomClip,
    playing,
    speed,
    displayMode,
    selectedPrimitiveIndex,
    gizmoMode,
    gizmoEnabled,
  });
  animStateRef.current = {
    animationName,
    activeCustomClip,
    playing,
    speed,
    displayMode,
    selectedPrimitiveIndex,
    gizmoMode,
    gizmoEnabled,
  };

  const compiledRigsRef = useRef<CompiledV3Rig[]>([]);
  const stageGroupRef = useRef<THREE.Group | null>(null);
  const shadowGroupRef = useRef<THREE.Group | null>(null);
  const shadowTexRef = useRef<THREE.CanvasTexture | null>(null);
  const gizmoAnchorRef = useRef<THREE.Object3D | null>(null);
  const transformControlsRef = useRef<TransformControls | null>(null);
  const gizmoDraggingRef = useRef(false);
  const justDraggedGizmoRef = useRef(false);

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
  const onSelectRef = useRef(onSelectPrimitive);
  onSelectRef.current = onSelectPrimitive;
  const onCommitGizmoRef = useRef(onCommitGizmoTransform);
  onCommitGizmoRef.current = onCommitGizmoTransform;

  const computeSelectedWorldCenter = (
    rig: CompiledV3Rig,
    primIdx: number,
    out: THREE.Vector3,
  ): THREE.Mesh[] => {
    const meshes: THREE.Mesh[] = [];
    _tmpBox.makeEmpty();
    rig.rootGroup.updateMatrixWorld(true);
    for (const d of rig.detailMeshes) {
      if (d.primitiveIndex === primIdx) {
        meshes.push(d.mesh);
        _tmpMeshBox.setFromObject(d.mesh);
        if (!_tmpMeshBox.isEmpty()) _tmpBox.union(_tmpMeshBox);
      }
    }
    if (meshes.length > 0 && !_tmpBox.isEmpty()) {
      _tmpBox.getCenter(out);
    } else {
      out.set(0, 0.5, 0);
    }
    return meshes;
  };

  const syncGizmoToSelection = () => {
    const tc = transformControlsRef.current;
    const anchor = gizmoAnchorRef.current;
    if (!tc || !anchor) return;
    if (gizmoDraggingRef.current) return;

    const st = animStateRef.current;
    const rigs = compiledRigsRef.current;
    if (!st.gizmoEnabled || st.selectedPrimitiveIndex === null || rigs.length !== 1) {
      tc.detach();
      return;
    }

    const meshes = computeSelectedWorldCenter(rigs[0], st.selectedPrimitiveIndex, _tmpCenter);
    if (meshes.length === 0) {
      tc.detach();
      return;
    }

    anchor.position.copy(_tmpCenter);
    anchor.quaternion.identity();
    anchor.scale.set(1, 1, 1);
    anchor.updateMatrixWorld(true);
    tc.setMode(st.gizmoMode);
    if (tc.object !== anchor) {
      tc.attach(anchor);
    }
  };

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
    renderer.domElement.style.cursor = 'grab';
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

    // Balanced 3-Point Gouraud Studio Lighting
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

    // Ground floor + precision studio grid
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

    // 3D TransformControls Gizmo (Translate / Rotate / Scale)
    const gizmoAnchor = new THREE.Object3D();
    gizmoAnchor.name = 'GizmoAnchor';
    scene.add(gizmoAnchor);
    gizmoAnchorRef.current = gizmoAnchor;

    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.75);
    transformControls.setSpace('world');
    const gizmoHelper = transformControls.getHelper();
    scene.add(gizmoHelper);
    transformControlsRef.current = transformControls;

    let dragStartAnchorPos = new THREE.Vector3();
    let dragSnapshots: DragMeshSnapshot[] = [];
    let dragVoxelScale = 1.0;
    let dragPrimitiveIdx: number | null = null;
    let dragActiveMode: GizmoMode = 'translate';

    const handleGizmoDraggingChanged = (event: { value: unknown }) => {
      const isDragging = Boolean(event.value);
      controls.enabled = !isDragging;
      gizmoDraggingRef.current = isDragging;

      const rigs = compiledRigsRef.current;
      const st = animStateRef.current;

      if (isDragging) {
        justDraggedGizmoRef.current = true;
        camTransitionRef.current.active = false;
        dragStartAnchorPos.copy(gizmoAnchor.position);
        dragActiveMode = st.gizmoMode;
        dragPrimitiveIdx = st.selectedPrimitiveIndex;
        dragSnapshots = [];

        if (rigs.length === 1 && dragPrimitiveIdx !== null) {
          const rig = rigs[0];
          const vs = rig.asset.voxelScale;
          dragVoxelScale = Number.isFinite(vs) && vs > 0 ? vs : 1.0;
          rig.rootGroup.updateMatrixWorld(true);

          for (const d of rig.detailMeshes) {
            if (d.primitiveIndex !== dragPrimitiveIdx) continue;
            const parent = d.mesh.parent;
            if (!parent) continue;
            parent.updateMatrixWorld(true);
            const parentWorldInv = parent.matrixWorld.clone().invert();
            const parentWorldQuat = new THREE.Quaternion();
            parent.getWorldQuaternion(parentWorldQuat);

            dragSnapshots.push({
              mesh: d.mesh,
              startPos: d.mesh.position.clone(),
              startQuat: d.mesh.quaternion.clone(),
              startScale: d.mesh.scale.clone(),
              startWorldMat: d.mesh.matrixWorld.clone(),
              parentWorldInv,
              parentWorldQuat,
            });
          }
        }
      } else {
        // Commit exact author-space transform delta on pointer release
        if (dragPrimitiveIdx !== null && dragSnapshots.length > 0 && onCommitGizmoRef.current) {
          const primary = dragSnapshots[0];
          _tmpQuatInv.copy(primary.parentWorldQuat).invert();

          // Un-rotate world translation into bone rest-frame and divide by voxelScale
          _tmpVec
            .copy(gizmoAnchor.position)
            .sub(dragStartAnchorPos)
            .applyQuaternion(_tmpQuatInv)
            .divideScalar(dragVoxelScale);

          // Un-rotate world rotation quaternion into bone rest-frame: qInv * qDelta * q
          _tmpQuat
            .copy(_tmpQuatInv)
            .multiply(gizmoAnchor.quaternion)
            .multiply(primary.parentWorldQuat)
            .normalize();

          const delta: GizmoTransformDelta = {
            mode: dragActiveMode,
            deltaPos: [_tmpVec.x, _tmpVec.y, _tmpVec.z],
            deltaQuat: [_tmpQuat.x, _tmpQuat.y, _tmpQuat.z, _tmpQuat.w],
            deltaScale: [gizmoAnchor.scale.x, gizmoAnchor.scale.y, gizmoAnchor.scale.z],
          };

          // Restore local matrices cleanly in case delta was negligible and doesn't trigger recompile
          for (const snap of dragSnapshots) {
            snap.mesh.position.copy(snap.startPos);
            snap.mesh.quaternion.copy(snap.startQuat);
            snap.mesh.scale.copy(snap.startScale);
          }

          onCommitGizmoRef.current(dragPrimitiveIdx, delta);
        }

        dragSnapshots = [];
        dragPrimitiveIdx = null;
        window.setTimeout(() => {
          justDraggedGizmoRef.current = false;
        }, 0);
      }
    };

    const handleGizmoChange = () => {
      if (!gizmoDraggingRef.current || dragSnapshots.length === 0) return;

      // Live 60fps visual transform around dragStartAnchorPos:
      // M_delta = T(anchorPos) * R(anchorQuat) * S(anchorScale) * T(-dragStartAnchorPos)
      _matNegStart.makeTranslation(
        -dragStartAnchorPos.x,
        -dragStartAnchorPos.y,
        -dragStartAnchorPos.z,
      );
      _matTransform.compose(gizmoAnchor.position, gizmoAnchor.quaternion, gizmoAnchor.scale);
      _matDelta.multiplyMatrices(_matTransform, _matNegStart);

      for (const snap of dragSnapshots) {
        _matTargetWorld.multiplyMatrices(_matDelta, snap.startWorldMat);
        _matTargetLocal.multiplyMatrices(snap.parentWorldInv, _matTargetWorld);
        _matTargetLocal.decompose(_tmpVec, _tmpQuat, _tmpScale);
        snap.mesh.position.copy(_tmpVec);
        snap.mesh.quaternion.copy(_tmpQuat);
        snap.mesh.scale.copy(_tmpScale);
      }
    };

    transformControls.addEventListener('dragging-changed', handleGizmoDraggingChanged);
    transformControls.addEventListener('change', handleGizmoChange);

    // Click picking vs orbit drag discrimination + hover cursor feedback
    let downX = 0;
    let downY = 0;
    let pointerDownValid = false;
    let lastHoverCheck = 0;

    const getClickableMeshes = (): THREE.Mesh[] => {
      const out: THREE.Mesh[] = [];
      for (const rig of compiledRigsRef.current) {
        for (const d of rig.detailMeshes) {
          out.push(d.mesh);
        }
      }
      return out;
    };

    const updateNdcFromPointer = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      _pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || transformControls.axis !== null || gizmoDraggingRef.current) {
        pointerDownValid = false;
        return;
      }
      downX = e.clientX;
      downY = e.clientY;
      pointerDownValid = true;
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!pointerDownValid || e.button !== 0 || justDraggedGizmoRef.current || gizmoDraggingRef.current) {
        pointerDownValid = false;
        return;
      }
      pointerDownValid = false;
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 5) return; // User orbited/panned camera

      if (!onSelectRef.current) return;
      updateNdcFromPointer(e);
      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObjects(getClickableMeshes(), false);

      if (hits.length > 0) {
        const pickInfo = hits[0].object.userData?.pickInfo as SelectedPrimitiveInfo | undefined;
        if (pickInfo) {
          onSelectRef.current(pickInfo);
          return;
        }
      }
      onSelectRef.current(null);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (gizmoDraggingRef.current || transformControls.axis !== null) {
        renderer.domElement.style.cursor = 'grabbing';
        return;
      }
      if (e.buttons !== 0) {
        renderer.domElement.style.cursor = 'grabbing';
        return;
      }
      const now = performance.now();
      if (now - lastHoverCheck < 65) return;
      lastHoverCheck = now;

      updateNdcFromPointer(e);
      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObjects(getClickableMeshes(), false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);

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
    let lastAnimKey = '';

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
      const nextAnimKey = `${st.animationName}:${st.activeCustomClip?.keyframes.length ?? 0}`;
      if (nextAnimKey !== lastAnimKey) {
        lastAnimKey = nextAnimKey;
        simElapsed = 0;
      }
      emissiveElapsed += dt;
      if (st.playing && !gizmoDraggingRef.current) {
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

      // Update V4 animations & emissiveAnim lights (pause rig motion while dragging gizmo)
      const rigs = compiledRigsRef.current;
      for (let i = 0; i < rigs.length; i++) {
        const rig = rigs[i];
        if (!gizmoDraggingRef.current) {
          applyV3AnimationFrame(rig, st.animationName, simElapsed, st.activeCustomClip);
        }
        updateCompiledEmissives(rig, emissiveElapsed);
      }

      // Keep gizmo anchor smoothly synced with animated selected mesh when not actively dragging
      if (
        !gizmoDraggingRef.current &&
        st.gizmoEnabled &&
        st.selectedPrimitiveIndex !== null &&
        rigs.length === 1 &&
        transformControls.object === gizmoAnchor
      ) {
        const meshes = computeSelectedWorldCenter(rigs[0], st.selectedPrimitiveIndex, _tmpCenter);
        if (meshes.length > 0) {
          gizmoAnchor.position.copy(_tmpCenter);
        }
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
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      transformControls.removeEventListener('dragging-changed', handleGizmoDraggingChanged);
      transformControls.removeEventListener('change', handleGizmoChange);
      transformControls.detach();
      transformControls.dispose();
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

  // 2. Recompile staged assets whenever `assets` or `meshSettings` change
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
      applySelectedPrimitiveHighlight(
        rig,
        newRigs.length === 1 ? animStateRef.current.selectedPrimitiveIndex : null,
      );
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
    syncGizmoToSelection();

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

    // Only auto-frame camera when the staged assets actually change (not when tweaking sliders or gizmo!)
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

  // 4. Sync selection highlight & 3D TransformControls gizmo mode/attachment
  useEffect(() => {
    const rigs = compiledRigsRef.current;
    for (const rig of rigs) {
      applySelectedPrimitiveHighlight(rig, rigs.length === 1 ? selectedPrimitiveIndex : null);
    }
    syncGizmoToSelection();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPrimitiveIndex, gizmoMode, gizmoEnabled]);

  // 5. Camera preset transitions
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
