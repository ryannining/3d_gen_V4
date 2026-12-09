import * as THREE from 'three';
import type { CustomAnimationClip, RigKind } from '../types/marsPolyV3';
import type { CompiledV3Rig } from './v3AutoRigger';
import { V3_RIG_TAXONOMY } from './v3RigTaxonomy';

type RotMap = Record<string, [number, number, number]>;
interface PoseFrame {
  rootPos?: [number, number, number];
  rootRot?: [number, number, number];
  parts: RotMap;
}

const s = (p: number, off = 0) => Math.sin((p + off) * Math.PI * 2);
const c = (p: number, off = 0) => Math.cos((p + off) * Math.PI * 2);

/**
 * Compact, high-performance multi-segment procedural pose evaluator for all 9 V3 RigKinds.
 * Drives BOTH real-time preview AND baked THREE.AnimationClips for GLB export.
 * Coordinate system: +Y up, +Z front, -X left, +X right.
 */
export function evaluateV3Pose(kind: RigKind, anim: string, p: number): PoseFrame {
  const parts: RotMap = {};
  let rootPos: [number, number, number] = [0, 0, 0];
  let rootRot: [number, number, number] = [0, 0, 0];

  if (kind === 'quadruped') {
    if (anim === 'idle' || anim === 'idle_look') {
      const look = anim === 'idle_look' ? s(p) * 0.42 : s(p * 0.5) * 0.14;
      rootPos = [0, s(p) * 0.015, 0];
      parts.spine = [s(p) * 0.025, 0, 0];
      parts.chest = [-s(p) * 0.03, 0, 0];
      parts.neck = [s(p, 0.1) * 0.04, look * 0.55, 0];
      parts.head = [-s(p, 0.15) * 0.04, look * 0.65, look * 0.12];
      parts.jaw = [Math.max(0, s(p)) * 0.06, 0, 0];
      parts.tail = [0.06, s(p * 2) * 0.24, 0];
      parts.tail1 = [0.06, s(p * 2) * 0.2, 0];
      parts.tail2 = [0.04, s(p * 2, -0.14) * 0.26, 0];
      parts.tail3 = [0.03, s(p * 2, -0.28) * 0.3, 0];
    } else if (anim === 'walk') {
      const fl = s(p, 0.0), fr = s(p, 0.5), bl = s(p, 0.45), br = s(p, 0.95);
      rootPos = [0, Math.abs(s(p * 2)) * 0.03 - 0.01, 0];
      rootRot = [0, 0, s(p) * 0.03];
      parts.pelvis = [s(p * 2) * 0.04, s(p) * 0.07, 0];
      parts.spine = [-s(p * 2) * 0.035, -s(p) * 0.08, 0];
      parts.chest = [s(p * 2, 0.2) * 0.03, -s(p) * 0.05, 0];
      parts.neck = [-s(p * 2, 0.1) * 0.06, s(p) * 0.04, 0];
      parts.head = [s(p * 2, 0.15) * 0.05, 0, 0];
      parts.tail = [0.08, s(p, 0.2) * 0.22, 0];
      parts.tail1 = [0.08, s(p, 0.2) * 0.18, 0];
      parts.tail2 = [0.05, s(p, 0.05) * 0.24, 0];
      parts.tail3 = [0.04, s(p, -0.1) * 0.28, 0];
      parts.frontLeftLeg = parts.frontLeftUpper = [-fl * 0.44, 0, 0];
      parts.frontLeftLower = [Math.max(0, c(p, 0.0)) * 0.58, 0, 0];
      parts.frontRightLeg = parts.frontRightUpper = [-fr * 0.44, 0, 0];
      parts.frontRightLower = [Math.max(0, c(p, 0.5)) * 0.58, 0, 0];
      parts.backLeftLeg = parts.backLeftUpper = [-bl * 0.42, 0, 0];
      parts.backLeftLower = [Math.max(0, -c(p, 0.45)) * 0.52, 0, 0];
      parts.backRightLeg = parts.backRightUpper = [-br * 0.42, 0, 0];
      parts.backRightLower = [Math.max(0, -c(p, 0.95)) * 0.52, 0, 0];
    } else if (anim === 'run') {
      const fl = s(p, 0.0), fr = s(p, 0.12), bl = s(p, 0.52), br = s(p, 0.64);
      const flex = c(p, 0.05) * 0.2;
      rootPos = [0, s(p) * 0.09 + 0.035, 0];
      rootRot = [flex * 0.45, 0, 0];
      parts.pelvis = [flex * 0.55, 0, 0];
      parts.spine = [-flex * 0.95, 0, 0];
      parts.chest = [-flex * 0.55, 0, 0];
      parts.neck = [0.16 + flex * 0.45, 0, 0];
      parts.head = [-0.14 - flex * 0.3, 0, 0];
      parts.tail = [-0.15 - flex * 0.6, 0, 0];
      parts.tail1 = [-0.12 - flex * 0.5, 0, 0];
      parts.tail2 = [-0.1 - flex * 0.65, s(p) * 0.14, 0];
      parts.tail3 = [-0.08 - flex * 0.75, s(p, -0.15) * 0.18, 0];
      parts.frontLeftLeg = parts.frontLeftUpper = [-fl * 0.8 - 0.12, 0, 0];
      parts.frontLeftLower = [Math.max(0, c(p, 0.0)) * 0.95 + 0.12, 0, 0];
      parts.frontRightLeg = parts.frontRightUpper = [-fr * 0.8 - 0.12, 0, 0];
      parts.frontRightLower = [Math.max(0, c(p, 0.12)) * 0.95 + 0.12, 0, 0];
      parts.backLeftLeg = parts.backLeftUpper = [-bl * 0.84 + 0.14, 0, 0];
      parts.backLeftLower = [Math.max(0, -c(p, 0.52)) * 0.85, 0, 0];
      parts.backRightLeg = parts.backRightUpper = [-br * 0.84 + 0.14, 0, 0];
      parts.backRightLower = [Math.max(0, -c(p, 0.64)) * 0.85, 0, 0];
    } else if (anim === 'jump') {
      const air = Math.sin(p * Math.PI);
      const pitch = c(p * 0.5) * 0.35;
      rootPos = [0, air * 0.36, 0];
      rootRot = [-pitch * 0.6, 0, 0];
      parts.spine = [-air * 0.25, 0, 0];
      parts.frontLeftLeg = parts.frontLeftUpper = [-air * 0.85, 0, 0];
      parts.frontLeftLower = [air * 0.75, 0, 0];
      parts.frontRightLeg = parts.frontRightUpper = [-air * 0.85, 0, 0];
      parts.frontRightLower = [air * 0.75, 0, 0];
      parts.backLeftLeg = parts.backLeftUpper = [air * 0.8, 0, 0];
      parts.backRightLeg = parts.backRightUpper = [air * 0.8, 0, 0];
      parts.tail1 = [-air * 0.3, 0, 0];
      parts.tail2 = [-air * 0.35, 0, 0];
    } else if (anim === 'attack') {
      const wind = p < 0.32 ? Math.sin((p / 0.32) * (Math.PI / 2)) : p < 0.55 ? 1 - (p - 0.32) / 0.23 : 0;
      const lunge = p >= 0.32 && p < 0.62 ? Math.sin(((p - 0.32) / 0.3) * Math.PI) : 0;
      rootPos = [0, -wind * 0.1 + lunge * 0.1, -wind * 0.14 + lunge * 0.26];
      rootRot = [-wind * 0.18 + lunge * 0.16, 0, 0];
      parts.spine = [-wind * 0.24 + lunge * 0.24, 0, 0];
      parts.chest = [-wind * 0.16 + lunge * 0.22, 0, 0];
      parts.neck = [-wind * 0.25 + lunge * 0.42, 0, 0];
      parts.head = [-wind * 0.15 + lunge * 0.28, 0, 0];
      parts.jaw = [lunge * 0.58, 0, 0];
      parts.frontLeftLeg = parts.frontLeftUpper = [-wind * 0.35 - lunge * 0.68, 0, 0];
      parts.frontLeftLower = [wind * 0.5 + lunge * 0.45, 0, 0];
      parts.frontRightLeg = parts.frontRightUpper = [-wind * 0.35 - lunge * 0.58, 0, 0];
      parts.frontRightLower = [wind * 0.5 + lunge * 0.4, 0, 0];
      parts.tail1 = [0.35 + lunge * 0.3, 0, 0];
      parts.tail2 = [0.25, lunge * 0.35, 0];
    }
  } else if (kind === 'reptile') {
    const speed = anim === 'run' ? 1.45 : anim === 'idle' ? 0.35 : 1.0;
    const sw = s(p);
    if (anim === 'attack') {
      const strike = p > 0.28 && p < 0.64 ? Math.sin(((p - 0.28) / 0.36) * Math.PI) : 0;
      rootPos = [0, strike * 0.04, strike * 0.26];
      parts.spine = [0, strike * 0.22, 0];
      parts.chest = [-strike * 0.14, -strike * 0.18, 0];
      parts.neck = [-strike * 0.18, 0, 0];
      parts.head = [-strike * 0.12, 0, 0];
      parts.jaw = [strike * 0.68, 0, 0];
      parts.tail1 = [0, -strike * 0.55, 0];
      parts.tail2 = [0, -strike * 0.72, 0];
      parts.tail3 = [0, -strike * 0.85, 0];
    } else {
      const amp = anim === 'idle' ? 0.08 : 0.24 * speed;
      rootPos = [sw * 0.018 * (anim === 'idle' ? 0 : 1), Math.abs(sw) * 0.012, 0];
      parts.pelvis = [0, sw * amp * 0.7, 0];
      parts.spine = [0, -sw * amp * 1.1, 0];
      parts.chest = [0, sw * amp * 0.9, 0];
      parts.neck = [0, -sw * amp * 0.5, 0];
      parts.head = [s(p * 0.5) * 0.03, -sw * amp * 0.35, 0];
      parts.jaw = [Math.max(0, s(p)) * 0.07, 0, 0];
      // Multi-segment traveling S-wave lizard tail!
      parts.tail = [0, s(p, -0.15) * amp * 1.4, 0];
      parts.tail1 = [0, s(p, -0.12) * amp * 1.15, 0];
      parts.tail2 = [0, s(p, -0.28) * amp * 1.45, 0];
      parts.tail3 = [0, s(p, -0.44) * amp * 1.75, 0];
      if (anim !== 'idle') {
        const fl = s(p, 0), fr = s(p, 0.5), bl = s(p, 0.5), br = s(p, 0);
        parts.frontLeftLeg = parts.frontLeftUpper = [0, fl * 0.52, Math.max(0, c(p, 0)) * 0.26];
        parts.frontLeftLower = [0, -fl * 0.25, -Math.max(0, c(p, 0)) * 0.22];
        parts.frontRightLeg = parts.frontRightUpper = [0, -fr * 0.52, -Math.max(0, c(p, 0.5)) * 0.26];
        parts.frontRightLower = [0, fr * 0.25, Math.max(0, c(p, 0.5)) * 0.22];
        parts.backLeftLeg = parts.backLeftUpper = [0, bl * 0.5, Math.max(0, c(p, 0.5)) * 0.24];
        parts.backLeftLower = [0, -bl * 0.25, -Math.max(0, c(p, 0.5)) * 0.2];
        parts.backRightLeg = parts.backRightUpper = [0, -br * 0.5, -Math.max(0, c(p, 0)) * 0.24];
        parts.backRightLower = [0, br * 0.25, Math.max(0, c(p, 0)) * 0.2];
      }
    }
  } else if (kind === 'insect_hexapod') {
    // Authentic 6-leg alternating tripod gait: Tripod A = (L1, R2, L3), Tripod B = (R1, L2, R3)
    const active = anim === 'skitter' || anim === 'run';
    const mult = anim === 'run' ? 1.35 : 1.0;
    const tA = s(p, 0.0), lA = Math.max(0, c(p, 0.0));
    const tB = s(p, 0.5), lB = Math.max(0, c(p, 0.5));
    rootPos = [0, active ? Math.abs(s(p * 2)) * 0.022 : s(p) * 0.008, anim === 'attack' ? Math.sin(p * Math.PI) * 0.14 : 0];
    rootRot = [anim === 'attack' ? -Math.sin(p * Math.PI) * 0.25 : 0, 0, active ? tA * 0.045 : 0];
    parts.abdomen = [s(p * 2) * 0.055, 0, 0];
    parts.abdomen2 = [s(p * 2, -0.15) * 0.07, 0, 0];
    parts.head = [s(p) * 0.05, s(p * 0.5) * 0.14, 0];
    parts.antennaL = [s(p * 2) * 0.18, s(p, 0.2) * 0.24, 0];
    parts.antennaR = [s(p * 2, 0.4) * 0.18, -s(p, 0.3) * 0.24, 0];
    parts.leftWing = [0.06, -0.1, active ? -0.1 + s(p * 4) * 0.28 : 0];
    parts.rightWing = [0.06, 0.1, active ? 0.1 - s(p * 4) * 0.28 : 0];
    if (active) {
      parts.legL1 = [0, tA * 0.36 * mult, -lA * 0.24 * mult];
      parts.legR2 = [0, -tA * 0.34 * mult, lA * 0.24 * mult];
      parts.legL3 = [0, tA * 0.36 * mult, -lA * 0.24 * mult];
      parts.legR1 = [0, -tB * 0.36 * mult, lB * 0.24 * mult];
      parts.legL2 = [0, tB * 0.34 * mult, -lB * 0.24 * mult];
      parts.legR3 = [0, -tB * 0.36 * mult, lB * 0.24 * mult];
      parts.legL1Lower = [0, 0, lA * 0.3];
      parts.legR2Lower = [0, 0, -lA * 0.3];
      parts.legL3Lower = [0, 0, lA * 0.3];
      parts.legR1Lower = [0, 0, -lB * 0.3];
      parts.legL2Lower = [0, 0, lB * 0.3];
      parts.legR3Lower = [0, 0, -lB * 0.3];
    } else if (anim === 'attack') {
      const st = Math.sin(p * Math.PI);
      parts.legL1 = [-st * 0.5, st * 0.3, -st * 0.4];
      parts.legR1 = [-st * 0.5, -st * 0.3, st * 0.4];
    }
  } else if (kind === 'bird_flying') {
    // -X is leftWing (+Z roll flaps down, -Z roll flaps up -> wait: (-1,0,0) rotated by -rz around Z -> (-cos, +sin, 0) UP!)
    // +X is rightWing: (+1,0,0) rotated by +rz around Z -> (+cos, +sin, 0) UP!
    const flap = s(p, 0);
    const outerLag = s(p, -0.16);
    if (anim === 'dive') {
      rootPos = [0, 0.25 + s(p) * 0.05, 0];
      rootRot = [0.46, 0, s(p) * 0.08];
      parts.leftWing = parts.leftWingInner = [0, 0.45, -0.25];
      parts.leftWingOuter = [0, 0.35, -0.15];
      parts.rightWing = parts.rightWingInner = [0, -0.45, 0.25];
      parts.rightWingOuter = [0, -0.35, 0.15];
      parts.tail = parts.tail1 = [-0.25, 0, 0];
    } else if (anim === 'attack') {
      const dive = Math.sin(p * Math.PI);
      rootPos = [0, 0.18 + dive * 0.14, dive * 0.28];
      rootRot = [dive * 0.35, 0, 0];
      parts.leftWing = parts.leftWingInner = [0, 0, -dive * 0.72 + 0.15];
      parts.leftWingOuter = [0, 0, -dive * 0.42];
      parts.rightWing = parts.rightWingInner = [0, 0, dive * 0.72 - 0.15];
      parts.rightWingOuter = [0, 0, dive * 0.42];
      parts.leftLeg = [-dive * 0.7, 0, 0];
      parts.rightLeg = [-dive * 0.7, 0, 0];
    } else {
      const amp = anim === 'fly' ? 0.72 : 0.42;
      rootPos = [0, (anim === 'fly' ? 0.24 : 0.14) - flap * 0.085, 0];
      rootRot = [anim === 'fly' ? 0.16 + flap * 0.08 : 0.05, 0, 0];
      parts.neck = [-0.14, 0, 0];
      parts.head = [-0.06, anim === 'idle' ? s(p * 0.5) * 0.2 : 0, 0];
      parts.leftWing = parts.leftWingInner = [0.06, 0.06 * c(p), -flap * amp - 0.08];
      parts.leftWingOuter = [0, 0.08, -outerLag * amp * 0.78];
      parts.rightWing = parts.rightWingInner = [0.06, -0.06 * c(p), flap * amp + 0.08];
      parts.rightWingOuter = [0, -0.08, outerLag * amp * 0.78];
      parts.tail = parts.tail1 = [-0.12 - flap * 0.15, 0, 0];
      parts.tail2 = [-0.08 - outerLag * 0.14, 0, 0];
      parts.leftLeg = [0.45, 0, 0];
      parts.rightLeg = [0.45, 0, 0];
    }
  } else if (kind === 'bird_ground') {
    if (anim === 'peck') {
      const pk = Math.pow(Math.max(0, s(p * 2)), 2);
      rootRot = [pk * 0.42, 0, 0];
      parts.neck = [pk * 0.65, 0, 0];
      parts.head = [pk * 0.35, 0, 0];
      parts.tail = [-pk * 0.35, 0, 0];
    } else if (anim === 'hop') {
      const air = Math.sin(p * Math.PI);
      rootPos = [0, air * 0.24, 0];
      parts.leftWing = [0, 0, -air * 0.65];
      parts.rightWing = [0, 0, air * 0.65];
      parts.leftLeg = parts.leftLegUpper = [air * 0.45, 0, 0];
      parts.rightLeg = parts.rightLegUpper = [air * 0.45, 0, 0];
    } else if (anim === 'walk' || anim === 'run') {
      const l = s(p, 0), r = s(p, 0.5), m = anim === 'run' ? 1.4 : 1.0;
      rootPos = [0, Math.abs(s(p * 2)) * 0.04 * m, 0];
      rootRot = [anim === 'run' ? 0.2 : 0.06, 0, s(p) * 0.07];
      parts.neck = [-0.1 + s(p * 2) * 0.18, 0, 0];
      parts.head = [0.08 - s(p * 2, 0.1) * 0.15, 0, 0];
      parts.leftLeg = parts.leftLegUpper = [-l * 0.55 * m, 0, 0];
      parts.leftLegLower = [Math.max(0, c(p, 0)) * 0.65, 0, 0];
      parts.rightLeg = parts.rightLegUpper = [-r * 0.55 * m, 0, 0];
      parts.rightLegLower = [Math.max(0, c(p, 0.5)) * 0.65, 0, 0];
      parts.leftWing = [0, 0, -Math.abs(l) * 0.22];
      parts.rightWing = [0, 0, Math.abs(r) * 0.22];
    } else {
      rootPos = [0, s(p) * 0.015, 0];
      parts.head = [0, s(p * 0.5) * 0.28, 0];
      parts.tail = [s(p) * 0.08, 0, 0];
    }
  } else if (kind === 'serpent') {
    const amp = anim === 'run' ? 0.52 : anim === 'slither' ? 0.4 : 0.16;
    if (anim === 'attack') {
      const st = p > 0.25 && p < 0.65 ? Math.sin(((p - 0.25) / 0.4) * Math.PI) : 0;
      rootPos = [0, st * 0.12, st * 0.34];
      rootRot = [-st * 0.25, 0, 0];
      parts.jaw = [st * 0.72, 0, 0];
      parts.seg1 = [st * 0.25, -st * 0.3, 0];
      parts.seg2 = [0, st * 0.4, 0];
      parts.seg3 = [0, -st * 0.35, 0];
    } else {
      rootPos = [s(p) * amp * 0.14, 0, 0];
      rootRot = [0, -c(p) * amp * 0.55, 0];
      parts.seg1 = [0, s(p, -0.15) * amp, 0];
      parts.seg2 = [0, s(p, -0.32) * amp * 1.15, 0];
      parts.seg3 = [0, s(p, -0.49) * amp * 1.25, 0];
      parts.seg4 = [0, s(p, -0.66) * amp * 1.35, 0];
      parts.tail = [0, s(p, -0.83) * amp * 1.5, 0];
    }
  } else if (kind === 'biped') {
    if (anim === 'walk' || anim === 'run') {
      const l = s(p, 0), r = s(p, 0.5), isRun = anim === 'run', m = isRun ? 1.45 : 1.0;
      rootPos = [0, Math.abs(s(p * 2)) * (isRun ? 0.075 : 0.036) - 0.015, 0];
      rootRot = [isRun ? 0.18 : 0.04, 0, l * 0.04];
      parts.spine = [isRun ? 0.14 : 0.05, -l * 0.12, 0];
      parts.torso = [0.04, -l * 0.12, 0];
      parts.head = [-0.08, l * 0.08, 0];
      parts.leftUpperArm = [l * 0.58 * m, 0, 0.1];
      parts.leftForearm = [-0.28 - Math.max(0, -l) * (isRun ? 0.85 : 0.38), 0, 0];
      parts.leftHand = [-0.1, 0, 0];
      parts.rightUpperArm = [r * 0.58 * m, 0, -0.1];
      parts.rightForearm = [-0.28 - Math.max(0, -r) * (isRun ? 0.85 : 0.38), 0, 0];
      parts.rightHand = [-0.1, 0, 0];
      parts.leftThigh = [-l * 0.56 * m, 0, 0];
      parts.leftShin = [Math.max(0, c(p, 0)) * (isRun ? 1.05 : 0.65), 0, 0];
      parts.leftFoot = [-Math.max(0, c(p, 0)) * 0.25, 0, 0];
      parts.rightThigh = [-r * 0.56 * m, 0, 0];
      parts.rightShin = [Math.max(0, c(p, 0.5)) * (isRun ? 1.05 : 0.65), 0, 0];
      parts.rightFoot = [-Math.max(0, c(p, 0.5)) * 0.25, 0, 0];
      parts.tail1 = [0.06, -l * 0.2, 0];
      parts.tail2 = [0.04, -s(p, -0.15) * 0.25, 0];
    } else if (anim === 'crouch') {
      rootPos = [0, -0.22 + s(p) * 0.015, 0];
      parts.spine = [0.36, 0, 0];
      parts.torso = [0.22, 0, 0];
      parts.head = [-0.42, s(p * 0.5) * 0.16, 0];
      parts.leftThigh = [-0.72, 0, 0];
      parts.leftShin = [1.28, 0, 0];
      parts.leftFoot = [-0.55, 0, 0];
      parts.rightThigh = [-0.72, 0, 0];
      parts.rightShin = [1.28, 0, 0];
      parts.rightFoot = [-0.55, 0, 0];
      parts.leftUpperArm = [-0.35, 0, 0.2];
      parts.leftForearm = [-0.65, 0, 0];
      parts.rightUpperArm = [-0.35, 0, -0.2];
      parts.rightForearm = [-0.65, 0, 0];
    } else if (anim === 'jump') {
      const air = Math.sin(p * Math.PI);
      rootPos = [0, air * 0.4, 0];
      parts.spine = [air * 0.15, 0, 0];
      parts.leftUpperArm = [-air * 1.1, 0, 0.35];
      parts.rightUpperArm = [-air * 1.1, 0, -0.35];
      parts.leftThigh = [-air * 0.6, 0, 0];
      parts.leftShin = [air * 0.9, 0, 0];
      parts.rightThigh = [-air * 0.4, 0, 0];
      parts.rightShin = [air * 0.7, 0, 0];
    } else if (anim === 'battle_slash' || anim === 'work') {
      const swing = Math.sin(p * Math.PI * 2);
      parts.spine = [0.16, swing * 0.34, 0];
      parts.torso = [0.1, swing * 0.28, 0];
      parts.head = [-0.12, -swing * 0.24, 0];
      parts.rightUpperArm = [-1.15 - swing * 0.72, 0, -0.35];
      parts.rightForearm = [-0.55 - Math.max(0, swing) * 0.45, 0, 0];
      parts.leftUpperArm = [-0.45 + swing * 0.35, 0, 0.3];
      parts.leftForearm = [-0.55, 0, 0];
    } else {
      const look = anim === 'idle_look' ? s(p) * 0.45 : s(p * 0.5) * 0.14;
      rootPos = [0, s(p) * 0.015, 0];
      parts.spine = [0.04 + s(p) * 0.025, 0, 0];
      parts.torso = [s(p, 0.1) * 0.025, 0, 0];
      parts.head = [0, look, 0];
      parts.leftUpperArm = [s(p) * 0.05, 0, 0.12 + s(p) * 0.03];
      parts.leftForearm = [-0.22, 0, 0];
      parts.rightUpperArm = [-s(p) * 0.05, 0, -0.12 - s(p) * 0.03];
      parts.rightForearm = [-0.22, 0, 0];
    }
  } else if (kind === 'vegetation') {
    const gust = anim === 'sway_wind' ? 1.0 : anim === 'idle' ? 0.35 : 0;
    const sw = s(p) * 0.09 * gust;
    parts.trunkMid = [sw * 0.4, 0, c(p, 0.2) * 0.05 * gust];
    parts.canopy = [sw * 0.9, 0, c(p, 0.1) * 0.08 * gust];
    parts.branch1 = [sw * 1.1, 0, s(p, 0.3) * 0.08 * gust];
    parts.branch2 = [-sw * 0.9, 0, c(p, 0.4) * 0.09 * gust];
    parts.branch3 = [sw * 0.8, 0, s(p, 0.6) * 0.1 * gust];
    parts.fronds = [s(p * 2) * 0.14 * gust, 0, c(p * 2) * 0.12 * gust];
  } else if (kind === 'prop_static') {
    if (anim === 'work' || anim === 'static') {
      parts.rotor = [0, p * Math.PI * 2, 0];
      parts.turret = [0, s(p * 0.5) * 0.5, 0];
    } else if (anim === 'idle' || anim === 'pulse') {
      parts.rotor = [0, p * Math.PI * 2 * 0.5, 0];
      parts.turret = [0, s(p) * 0.22, 0];
    }
  }

  return { rootPos, rootRot, parts };
}

function safeVec3(v?: [number, number, number]): [number, number, number] {
  if (!Array.isArray(v) || v.length < 3) return [0, 0, 0];
  return [
    Number.isFinite(v[0]) ? v[0] : 0,
    Number.isFinite(v[1]) ? v[1] : 0,
    Number.isFinite(v[2]) ? v[2] : 0,
  ];
}

function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  u: number,
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * u,
    a[1] + (b[1] - a[1]) * u,
    a[2] + (b[2] - a[2]) * u,
  ];
}

/**
 * Evaluates a CustomAnimationClip at normalized phase `p` (0..1) using Hermite smoothstep
 * interpolation across keyframes so AI-generated moves (push-ups, sit, dance, wave, etc.)
 * feel fluid and seamless.
 */
export function evaluateCustomAnimationPose(
  clip: CustomAnimationClip,
  phase: number,
): PoseFrame {
  const kfs = Array.isArray(clip.keyframes) ? clip.keyframes : [];
  if (kfs.length === 0) {
    return { rootPos: [0, 0, 0], rootRot: [0, 0, 0], parts: {} };
  }
  if (kfs.length === 1) {
    return {
      rootPos: safeVec3(kfs[0].rootPos),
      rootRot: safeVec3(kfs[0].rootRot),
      parts: kfs[0].parts ?? {},
    };
  }

  const p = THREE.MathUtils.clamp(Number.isFinite(phase) ? phase : 0, 0, 1);

  // Locate surrounding keyframes k0 <= p <= k1
  let idx0 = 0;
  let idx1 = kfs.length - 1;
  if (p <= kfs[0].t) {
    idx0 = 0;
    idx1 = 0;
  } else if (p >= kfs[kfs.length - 1].t) {
    idx0 = kfs.length - 1;
    idx1 = kfs.length - 1;
  } else {
    for (let i = 0; i < kfs.length - 1; i++) {
      if (p >= kfs[i].t && p <= kfs[i + 1].t) {
        idx0 = i;
        idx1 = i + 1;
        break;
      }
    }
  }

  const kf0 = kfs[idx0];
  const kf1 = kfs[idx1];
  const dt = Math.max(1e-5, kf1.t - kf0.t);
  const rawU = idx0 === idx1 ? 0 : THREE.MathUtils.clamp((p - kf0.t) / dt, 0, 1);
  // Smoothstep easing for natural acceleration/deceleration between key poses
  const u = rawU * rawU * (3 - 2 * rawU);

  const rootPos = lerpVec3(safeVec3(kf0.rootPos), safeVec3(kf1.rootPos), u);
  const rootRot = lerpVec3(safeVec3(kf0.rootRot), safeVec3(kf1.rootRot), u);

  const parts: RotMap = {};
  const partKeys = new Set<string>([
    ...Object.keys(kf0.parts ?? {}),
    ...Object.keys(kf1.parts ?? {}),
  ]);
  for (const key of partKeys) {
    parts[key] = lerpVec3(safeVec3(kf0.parts?.[key]), safeVec3(kf1.parts?.[key]), u);
  }

  return { rootPos, rootRot, parts };
}

export function getClipDuration(anim: string, customClip?: CustomAnimationClip): number {
  if (customClip && Number.isFinite(customClip.duration) && customClip.duration > 0.1) {
    return customClip.duration;
  }
  switch (anim) {
    case 'run':
    case 'skitter':
      return 0.62;
    case 'attack':
    case 'battle_slash':
    case 'peck':
      return 0.85;
    case 'jump':
    case 'hop':
      return 0.78;
    case 'walk':
    case 'fly':
    case 'slither':
      return 1.05;
    case 'sway_wind':
    case 'work':
      return 2.6;
    default:
      return 2.2;
  }
}

/**
 * Applies a V4/V3 animation frame (built-in procedural OR custom AI keyframe clip)
 * directly to a CompiledV3Rig.
 */
export function applyV3AnimationFrame(
  rig: CompiledV3Rig,
  animName: string,
  elapsedSec: number,
  externalCustomClip?: CustomAnimationClip | null,
): void {
  const customClip =
    (externalCustomClip && externalCustomClip.id === animName ? externalCustomClip : undefined) ??
    rig.asset.customAnimations?.find((c) => c.id === animName);

  const dur = getClipDuration(animName, customClip);
  const phase =
    customClip && customClip.loop === false
      ? THREE.MathUtils.clamp(elapsedSec / dur, 0, 1)
      : (((elapsedSec % dur) + dur) % dur) / dur;

  const pose = customClip
    ? evaluateCustomAnimationPose(customClip, phase)
    : evaluateV3Pose(rig.asset.rigKind, animName, phase);
  const sc = rig.heightScale;

  if (pose.rootPos) {
    rig.motionRoot.position.set(
      pose.rootPos[0] * sc,
      pose.rootPos[1] * sc,
      pose.rootPos[2] * sc,
    );
  } else {
    rig.motionRoot.position.set(0, 0, 0);
  }

  if (pose.rootRot) {
    rig.motionRoot.rotation.set(pose.rootRot[0], pose.rootRot[1], pose.rootRot[2]);
  } else {
    rig.motionRoot.rotation.set(0, 0, 0);
  }

  for (const [partName, bone] of rig.boneMap.entries()) {
    const r = pose.parts[partName];
    if (r) {
      bone.rotation.set(r[0], r[1], r[2]);
    } else {
      bone.rotation.set(0, 0, 0);
    }
  }
}

const _tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _tmpQuat = new THREE.Quaternion();

function bakePoseClip(params: {
  name: string;
  duration: number;
  rig: CompiledV3Rig;
  sampleCount: number;
  evalPose: (phase: number) => PoseFrame;
}): THREE.AnimationClip {
  const { name, duration, rig, sampleCount, evalPose } = params;
  const sc = rig.heightScale;
  const times: number[] = [];
  const rootPosVals: number[] = [];
  const rootQuatVals: number[] = [];
  const partBuffers = new Map<string, number[]>();

  for (const partName of rig.boneMap.keys()) {
    partBuffers.set(partName, []);
  }

  for (let i = 0; i <= sampleCount; i++) {
    const phase = i / sampleCount;
    times.push(phase * duration);
    const pose = evalPose(phase);

    const rp = pose.rootPos ?? [0, 0, 0];
    rootPosVals.push(rp[0] * sc, rp[1] * sc, rp[2] * sc);

    const rr = pose.rootRot ?? [0, 0, 0];
    _tmpEuler.set(rr[0], rr[1], rr[2], 'XYZ');
    _tmpQuat.setFromEuler(_tmpEuler);
    rootQuatVals.push(_tmpQuat.x, _tmpQuat.y, _tmpQuat.z, _tmpQuat.w);

    for (const [partName, buf] of partBuffers.entries()) {
      const pr = pose.parts[partName] ?? [0, 0, 0];
      _tmpEuler.set(pr[0], pr[1], pr[2], 'XYZ');
      _tmpQuat.setFromEuler(_tmpEuler);
      buf.push(_tmpQuat.x, _tmpQuat.y, _tmpQuat.z, _tmpQuat.w);
    }
  }

  const tracks: THREE.KeyframeTrack[] = [
    new THREE.VectorKeyframeTrack('Root.position', times, rootPosVals),
    new THREE.QuaternionKeyframeTrack('Root.quaternion', times, rootQuatVals),
  ];

  for (const [partName, buf] of partBuffers.entries()) {
    tracks.push(new THREE.QuaternionKeyframeTrack(`${partName}.quaternion`, times, buf));
  }

  const clip = new THREE.AnimationClip(name, duration, tracks);
  clip.optimize();
  return clip;
}

/**
 * Bakes all shared V4/V3 animations for the asset's `rigKind` PLUS any AI-generated
 * `customAnimations` into genuine `THREE.AnimationClip`s targeting the real THREE.Bone
 * skeleton for `.glb` export (Unity / Godot / Unreal / Three.js).
 */
export function bakeV3AnimationClips(rig: CompiledV3Rig): THREE.AnimationClip[] {
  const taxonomy = V3_RIG_TAXONOMY[rig.asset.rigKind] ?? V3_RIG_TAXONOMY.prop_static;
  const clips: THREE.AnimationClip[] = [];

  for (const animName of taxonomy.animations) {
    clips.push(
      bakePoseClip({
        name: animName,
        duration: getClipDuration(animName),
        rig,
        sampleCount: 20,
        evalPose: (phase) => evaluateV3Pose(rig.asset.rigKind, animName, phase),
      }),
    );
  }

  if (Array.isArray(rig.asset.customAnimations)) {
    for (const custom of rig.asset.customAnimations) {
      if (!custom?.id || !Array.isArray(custom.keyframes) || custom.keyframes.length === 0) continue;
      clips.push(
        bakePoseClip({
          name: custom.id,
          duration: getClipDuration(custom.id, custom),
          rig,
          sampleCount: 28,
          evalPose: (phase) => evaluateCustomAnimationPose(custom, phase),
        }),
      );
    }
  }

  return clips;
}
