import * as THREE from 'three';
import { ExpressionId } from './faceArt';

export type CharacterExpression = ExpressionId;

export type CharacterMotionState = 'idle' | 'walk' | 'jump' | 'sneak' | 'squish' | 'sit' | 'lie';

export type BodyPartHit = 'head' | 'belly' | 'ear' | 'tail' | 'limb';

export interface OutfitSelection {
  head: string;
  face: string;
  body: string;
  back: string;
  hand: string;
  tail: string;
}

/**
 * 通用可玩角色接口：与家园建造、捏捏模式、换装系统解耦，方便未来接入其他角色。
 */
export interface PlayableCharacter {
  readonly id: string;
  readonly displayName: string;
  readonly root: THREE.Group;
  readonly hitTargets: THREE.Object3D[];

  update(dt: number, state: CharacterMotionState, moveSpeed: number): void;
  setExpression(expr: CharacterExpression, durationSec?: number): void;
  triggerSquash(impulse: number): void;
  triggerJiggle(ix: number, iy: number, iz: number): void;
  setGrabDeform(localPos: THREE.Vector3, delta: THREE.Vector3): void;
  setWhipDeform(bendX: number, bendZ: number, stretch: number): void;
  triggerSpin(): void;
  triggerHop(): void;
  reactToHit(part: BodyPartHit, localPoint?: THREE.Vector3): { line: string; mood: 'boing' | 'happy' };
  applyOutfit(outfit: OutfitSelection): void;
  getOutfit(): OutfitSelection;
  getBaseColorHex(): number;
}
