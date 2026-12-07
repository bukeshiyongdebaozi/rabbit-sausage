import * as THREE from 'three';
import {
  BodyPartHit,
  CharacterExpression,
  CharacterMotionState,
  OutfitSelection,
  PlayableCharacter,
} from './CharacterTypes';
import { FaceTextureController } from './FaceTexture';
import { WardrobeManager } from './Wardrobe';
import { buildRabbitSDFGeometry } from './RabbitSDFGeometry';
import {
  AccessoryDeformMatrices,
  JellySharedUniforms,
  RABBIT_SALMON_PINK,
  createJellyCoreMaterial,
  createJellyOutlineMaterial,
  createJellyShellMaterial,
  createSharedJellyUniforms,
} from './JellyToonMaterial';

export const RABBIT_BASE_COLOR = RABBIT_SALMON_PINK;

export class RabbitCharacter implements PlayableCharacter {
  public readonly id = 'fat-rabbit';
  public readonly displayName = '肥美兔子';
  public readonly root = new THREE.Group();
  public readonly hitTargets: THREE.Object3D[] = [];

  private readonly bodyPivot = new THREE.Group();
  private readonly coreMesh: THREE.Mesh;
  private readonly shellMesh: THREE.Mesh;
  private readonly outlineMesh: THREE.Mesh;
  private readonly emanataSprite: THREE.Sprite;

  public readonly headSocket = new THREE.Group();
  public readonly faceSocket = new THREE.Group();
  public readonly bodySocket = new THREE.Group();
  public readonly backSocket = new THREE.Group();
  public readonly tailSocket = new THREE.Group();
  // 刚体/关节锚点挂点（CPU 实时求解形变后锚点位置与旋转，防止刚体道具被拉扯扭曲）
  public readonly rigidHeadTopSocket = new THREE.Group();
  public readonly rigidBackSocket = new THREE.Group();
  public readonly rigidHandSocket = new THREE.Group();

  private readonly faceController: FaceTextureController;
  private readonly wardrobe: WardrobeManager;
  private readonly jellyUniforms: JellySharedUniforms;
  private readonly bodyMatrices: AccessoryDeformMatrices = {
    uBodyMatrix: { value: new THREE.Matrix4() },
    uBodyInvMatrix: { value: new THREE.Matrix4() },
  };

  private time = 0;
  private walkCycle = 0;
  private squashY = 1;
  private squashVel = 0;
  private jigglePos = new THREE.Vector3();
  private jiggleVel = new THREE.Vector3();
  private earWiggle = 0;
  private tailWiggle = 0;
  private spinRemain = 0;
  private hopProgress = -1;
  private expressionTimer = 0;
  private pokeCount = 0;
  private lastPokeTime = 0;
  private idleBoredTimer = 0;
  private pokeWaveStrength = 0;
  private pokeWaveTime = 0;

  constructor() {
    this.root.name = 'FatRabbitRoot';
    this.bodyPivot.position.set(0, 0, 0);
    this.root.add(this.bodyPivot);

    this.faceController = new FaceTextureController();
    this.jellyUniforms = createSharedJellyUniforms();

    const sdfGeo = buildRabbitSDFGeometry(68);

    const coreMat = createJellyCoreMaterial(this.jellyUniforms, this.faceController.texture);
    this.coreMesh = new THREE.Mesh(sdfGeo, coreMat);
    this.coreMesh.castShadow = true;
    this.coreMesh.receiveShadow = true;
    this.coreMesh.userData.isRabbitBody = true;
    this.bodyPivot.add(this.coreMesh);
    this.hitTargets.push(this.coreMesh);

    const shellMat = createJellyShellMaterial(this.jellyUniforms);
    this.shellMesh = new THREE.Mesh(sdfGeo, shellMat);
    this.shellMesh.renderOrder = 2;
    this.bodyPivot.add(this.shellMesh);

    const outlineMat = createJellyOutlineMaterial(this.jellyUniforms);
    this.outlineMesh = new THREE.Mesh(sdfGeo, outlineMat);
    this.outlineMesh.renderOrder = 1;
    this.bodyPivot.add(this.outlineMesh);

    const emanataMat = new THREE.SpriteMaterial({
      map: this.faceController.emanataTexture,
      transparent: true,
      depthTest: false,
    });
    this.emanataSprite = new THREE.Sprite(emanataMat);
    this.emanataSprite.position.set(0, 1.72, 0.25);
    this.emanataSprite.scale.set(1.22, 1.22, 1);
    this.emanataSprite.renderOrder = 5;
    this.emanataSprite.visible = false;
    this.bodyPivot.add(this.emanataSprite);

    this.headSocket.position.set(0, 1.85, 0.0);
    this.faceSocket.position.set(0, 1.652, 0.335);
    this.bodySocket.position.set(0, 1.25, 0.0);
    this.backSocket.position.set(0, 1.28, -0.365);
    this.tailSocket.position.set(0, 0.44, -0.34);

    this.bodyPivot.add(
      this.headSocket,
      this.faceSocket,
      this.bodySocket,
      this.backSocket,
      this.tailSocket,
      this.rigidHeadTopSocket,
      this.rigidBackSocket,
      this.rigidHandSocket
    );

    this.wardrobe = new WardrobeManager({
      baseColorHex: RABBIT_BASE_COLOR,
      sharedUniforms: this.jellyUniforms,
      bodyMatrices: this.bodyMatrices,
      headSocket: this.headSocket,
      faceSocket: this.faceSocket,
      bodySocket: this.bodySocket,
      backSocket: this.backSocket,
      tailSocket: this.tailSocket,
      rigidHeadTopSocket: this.rigidHeadTopSocket,
      rigidBackSocket: this.rigidBackSocket,
      rigidHandSocket: this.rigidHandSocket,
      faceController: this.faceController,
      onTailMeshCreated: (mesh) => {
        mesh.userData.hitPart = 'tail' satisfies BodyPartHit;
        this.hitTargets.push(mesh);
      },
    });
  }

  public getBaseColorHex(): number {
    return RABBIT_BASE_COLOR;
  }

  public applyOutfit(outfit: OutfitSelection): void {
    for (let i = this.hitTargets.length - 1; i >= 0; i--) {
      if (this.hitTargets[i].userData.hitPart === 'tail') {
        this.hitTargets.splice(i, 1);
      }
    }
    this.wardrobe.applyOutfit(outfit);
  }

  public getOutfit(): OutfitSelection {
    return this.wardrobe.getOutfit();
  }

  public setExpression(expr: CharacterExpression, durationSec = 0): void {
    this.faceController.setExpression(expr);
    this.expressionTimer = durationSec;
    this.emanataSprite.visible = this.faceController.hasEmanata;
  }

  public triggerSquash(impulse: number): void {
    this.squashVel += impulse;
  }

  public triggerJiggle(ix: number, iy: number, iz: number): void {
    this.jiggleVel.x += ix;
    this.jiggleVel.y += iy;
    this.jiggleVel.z += iz;
  }

  public setGrabDeform(localPos: THREE.Vector3, delta: THREE.Vector3): void {
    this.jellyUniforms.uGrabPos.value.copy(localPos);
    this.jellyUniforms.uGrabDelta.value.copy(delta);
  }

  public setWhipDeform(bendX: number, bendZ: number, stretch: number): void {
    this.jellyUniforms.uWhipBend.value.set(bendX, bendZ);
    this.jellyUniforms.uWhipStretch.value = stretch;

    // 衣服与饰品已通过着色器共享形变场精确绑定，只需同步漫符 Sprite 位置
    const bendMag = Math.hypot(bendX, bendZ);
    const hNorm = THREE.MathUtils.clamp(1.74 / 2.2, 0, 1);
    const bend = hNorm * hNorm;
    const slim = 1 / Math.sqrt(Math.max(0.45, 1 + stretch));
    this.emanataSprite.position.set(
      bendX * bend,
      1.74 * (1 + stretch) - bendMag * bendMag * 0.24 * bend,
      0.25 * slim + bendZ * bend
    );
  }

  public triggerSpin(): void {
    this.spinRemain = Math.PI * 2;
    this.triggerSquash(2.2);
    this.triggerJiggle(0.8, 0.25, 0);
  }

  public triggerHop(): void {
    this.hopProgress = 0;
    this.triggerSquash(2.8);
    this.triggerJiggle(0, 0.45, 0);
  }

  public reactToHit(
    part: BodyPartHit,
    localPoint?: THREE.Vector3
  ): { line: string; mood: 'boing' | 'happy' } {
    const now = performance.now();
    this.idleBoredTimer = 0;

    if (now - this.lastPokeTime < 1800) {
      this.pokeCount += 1;
    } else {
      this.pokeCount = 1;
    }
    this.lastPokeTime = now;

    if (localPoint) {
      this.jellyUniforms.uPokePos.value.copy(localPoint);
    } else {
      this.jellyUniforms.uPokePos.value.set(0, 1.1, 0.42);
    }
    this.pokeWaveStrength = 1.0;
    this.pokeWaveTime = 0;
    this.triggerJiggle((Math.random() - 0.5) * 1.4, -0.35, -1.0);

    if (part === 'head') {
      this.setExpression(Math.random() < 0.5 ? 'smug' : 'mercy', 2.0);
      this.triggerSquash(-2.2);
      this.earWiggle = 0.7;
      const lines = ['嗯，手法还凑合。', '就这样吧，随便摸。', '头发要乱了（虽然没有）', '哼，一般般吧。'];
      return { line: lines[Math.floor(Math.random() * lines.length)], mood: 'happy' };
    }

    if (part === 'ear') {
      this.earWiggle = 1.6;
      this.triggerSquash(2.0);
      this.setExpression('huh', 1.7);
      const lines = ['？揪耳朵干嘛', '耳朵不是把手。', '再拉就变长耳兔了。'];
      return { line: lines[Math.floor(Math.random() * lines.length)], mood: 'boing' };
    }

    if (part === 'tail') {
      this.tailWiggle = 1.9;
      this.triggerSquash(1.8);
      this.setExpression('huh', 1.8);
      const lines = ['？你刚摸哪儿了', '尾巴是装饰，别薅。', '同色定制款，很贵的。'];
      return { line: lines[Math.floor(Math.random() * lines.length)], mood: 'boing' };
    }

    // 戳肚子：…？ -> 斜眼无语 -> 好的收到 -> 默默流泪（强反差丧萌！）
    this.triggerSquash(-3.5);
    if (this.pokeCount >= 4) {
      this.setExpression('quiet_tears', 2.6);
      const lines = ['……（默默流泪）', '已碎，勿cue。', '没事的，我很好。'];
      return { line: lines[Math.floor(Math.random() * lines.length)], mood: 'boing' };
    }
    if (this.pokeCount === 3) {
      this.setExpression('fake_smile', 2.0);
      const lines = ['好的收到，别戳了。', '行行行，你开心就好。'];
      return { line: lines[Math.floor(Math.random() * lines.length)], mood: 'boing' };
    }
    if (this.pokeCount === 2) {
      this.setExpression('dot_question', 1.9);
      return { line: '…？你很闲吗', mood: 'boing' };
    }
    this.setExpression('side_eye', 1.8);
    const lines = ['……手洗了吗？', '我只是丰满，不是捏捏乐。', '干嘛。'];
    return { line: lines[Math.floor(Math.random() * lines.length)], mood: 'boing' };
  }

  public update(dt: number, state: CharacterMotionState, moveSpeed: number): void {
    const safeDt = Math.min(dt, 0.05);
    this.time += safeDt;

    if (this.expressionTimer > 0) {
      this.expressionTimer -= safeDt;
      if (this.expressionTimer <= 0 && state !== 'squish') {
        this.setExpression('calm');
      }
    }

    // 待机发呆太久犯困
    if (state === 'idle' && this.expressionTimer <= 0) {
      this.idleBoredTimer += safeDt;
      if (this.idleBoredTimer > 14) {
        this.idleBoredTimer = 0;
        this.setExpression('tired', 2.8);
      }
    } else {
      this.idleBoredTimer = 0;
    }

    // 二阶弹簧压扁/拉伸（潜行时压扁到 0.72 弓身，坐沙发时微压 0.92 软乎乎窝着）
    const targetSquash = state === 'sneak' ? 0.72 : state === 'sit' ? 0.92 : 1.0;
    const stiffness = state === 'sneak' ? 105 : 125;
    const damping = 10.5;
    this.squashVel += (targetSquash - this.squashY) * stiffness * safeDt;
    this.squashVel *= Math.exp(-damping * safeDt);
    this.squashY = THREE.MathUtils.clamp(this.squashY + this.squashVel * safeDt, 0.44, 1.45);
    const xzScale = 1 / Math.sqrt(this.squashY);
    this.bodyPivot.scale.set(xzScale, this.squashY, xzScale);

    // 上半身果冻弹性晃动弹簧
    const jiggleK = 140;
    const jiggleDamp = 8.0;
    this.jiggleVel.addScaledVector(this.jigglePos, -jiggleK * safeDt);
    this.jiggleVel.multiplyScalar(Math.exp(-jiggleDamp * safeDt));
    this.jigglePos.addScaledVector(this.jiggleVel, safeDt);
    this.jigglePos.clampLength(0, 0.35);
    this.jellyUniforms.uJiggle.value.copy(this.jigglePos);

    // 戳击波纹衰减
    if (this.pokeWaveStrength > 0.002) {
      this.pokeWaveTime += safeDt;
      this.pokeWaveStrength *= Math.exp(-4.2 * safeDt);
    } else {
      this.pokeWaveStrength = 0;
    }
    this.jellyUniforms.uPokeStrength.value = this.pokeWaveStrength;
    this.jellyUniforms.uPokeTime.value = this.pokeWaveTime;

    // 快捷转圈 & 蹦一下
    if (this.spinRemain > 0) {
      const step = Math.min(this.spinRemain, safeDt * 12);
      this.bodyPivot.rotation.y += step;
      this.spinRemain -= step;
    } else {
      this.bodyPivot.rotation.y = THREE.MathUtils.lerp(this.bodyPivot.rotation.y, 0, safeDt * 10);
    }

    let extraY = 0;
    if (this.hopProgress >= 0) {
      this.hopProgress += safeDt * 2.6;
      if (this.hopProgress >= 1) {
        this.hopProgress = -1;
        this.triggerSquash(-2.6);
        this.triggerJiggle(0, -0.35, 0);
      } else {
        extraY = Math.sin(this.hopProgress * Math.PI) * 0.65;
      }
    }

    // 动作状态
    if (state === 'lie') {
      // 舒舒服服仰躺在双格大床上（头枕在枕头上，脸朝天花板）
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0.36, safeDt * 12);
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, -Math.PI / 2, safeDt * 12);
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, 0, safeDt * 10);
      this.jellyUniforms.uRunAmp.value = THREE.MathUtils.lerp(this.jellyUniforms.uRunAmp.value, 0, safeDt * 10);
    } else if (state === 'sit') {
      // 直接稳稳放在沙发/椅子/豆袋上，像软绵绵的大抱枕一样微微后靠
      const breath = Math.sin(this.time * 2.2);
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, breath * 0.016, safeDt * 12);
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, -0.07, safeDt * 10);
      this.bodyPivot.rotation.z = Math.sin(this.time * 1.1) * 0.015;
      this.jellyUniforms.uRunAmp.value = THREE.MathUtils.lerp(this.jellyUniforms.uRunAmp.value, 0, safeDt * 10);
    } else if (state === 'walk' || (state === 'sneak' && moveSpeed > 0.1)) {
      const isSneak = state === 'sneak';
      this.walkCycle += safeDt * (isSneak ? 6.5 : 10.5);
      const swing = Math.sin(this.walkCycle);
      const bounce = Math.abs(Math.cos(this.walkCycle));

      this.bodyPivot.position.y = bounce * (isSneak ? 0.04 : 0.11) + extraY;
      this.bodyPivot.rotation.z = swing * (isSneak ? 0.05 : 0.07);
      this.bodyPivot.rotation.x = isSneak ? 0.24 : 0.06;
      this.tailSocket.rotation.y = swing * 0.28;

      this.jellyUniforms.uRunPhase.value = this.walkCycle;
      this.jellyUniforms.uRunAmp.value = THREE.MathUtils.lerp(
        this.jellyUniforms.uRunAmp.value,
        isSneak ? 0.55 : 0.95,
        safeDt * 10
      );
    } else if (state === 'sneak') {
      // 原地潜行蹲姿
      this.bodyPivot.position.y = extraY;
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, 0, safeDt * 10);
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0.26, safeDt * 10);
      this.jellyUniforms.uRunAmp.value = THREE.MathUtils.lerp(this.jellyUniforms.uRunAmp.value, 0, safeDt * 10);
    } else if (state === 'jump') {
      this.bodyPivot.position.y = extraY;
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, 0, safeDt * 8);
      this.bodyPivot.rotation.x = -0.08;
      this.jellyUniforms.uRunAmp.value = THREE.MathUtils.lerp(this.jellyUniforms.uRunAmp.value, 0.2, safeDt * 8);
    } else {
      const breath = Math.sin(this.time * 2.4);
      this.bodyPivot.position.y = extraY + breath * 0.022;
      this.bodyPivot.rotation.z = Math.sin(this.time * 1.2) * 0.016;
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0, safeDt * 10);
      this.jellyUniforms.uRunAmp.value = THREE.MathUtils.lerp(this.jellyUniforms.uRunAmp.value, 0, safeDt * 8);
    }

    if (this.earWiggle > 0.01) {
      this.earWiggle *= Math.exp(-4.5 * safeDt);
    } else {
      this.earWiggle = 0;
    }
    this.jellyUniforms.uEarWiggle.value = this.earWiggle;

    if (this.tailWiggle > 0.01) {
      this.tailSocket.rotation.y = Math.sin(this.time * 38) * this.tailWiggle * 0.55;
      this.tailWiggle *= Math.exp(-5.0 * safeDt);
    } else if (state !== 'walk') {
      this.tailSocket.rotation.y = Math.sin(this.time * 2.2) * 0.08;
    }

    if (this.emanataSprite.visible) {
      const s = 1.2 + Math.sin(this.time * 7.0) * 0.05;
      this.emanataSprite.scale.set(s, s, 1);
    }

    // 实时求解刚体/关节锚点（手掌、背部翅膀、头顶光圈）——与 Shader 形变场 100% 同步但刚体不拉变形！
    this.updateRigidAnchors();
    this.wardrobe.updateDynamicAccessories(safeDt, state === 'walk' || state === 'jump' ? 2.2 : 1.0);

    // 每帧同步身体矩阵，确保所有贴身衣服/饰品在任意移动/捏捏/甩动时严丝合缝变形
    this.root.updateMatrixWorld(true);
    this.bodyMatrices.uBodyMatrix.value.copy(this.bodyPivot.matrixWorld);
    this.bodyMatrices.uBodyInvMatrix.value.copy(this.bodyPivot.matrixWorld).invert();
  }

  /** 与 GLSL 完全同步的 CPU 单点形变求解器（用于手掌/背部/头顶刚体锚点绑骨） */
  private evalDeformedPoint(bx: number, by: number, bz: number): THREE.Vector3 {
    let x = bx;
    let y = by;
    let z = bz;

    // 1. 手臂摆动
    const side = bx >= 0 ? 1 : -1;
    const armMaskX = THREE.MathUtils.clamp((Math.abs(bx) - 0.39) / 0.14, 0, 1);
    const armMaskY = 1 - THREE.MathUtils.clamp(Math.abs(by - 1.12) / 0.24, 0, 1);
    const armW = armMaskX * armMaskY;
    const runPhase = this.jellyUniforms.uRunPhase.value;
    const runAmp = this.jellyUniforms.uRunAmp.value;
    const swing = Math.sin(runPhase);
    z -= armW * swing * side * 0.13 * runAmp;
    y += armW * Math.sin(runPhase * 2) * 0.028 * runAmp;

    // 2. 甩动兔肠弯曲 + 离心拉长 + 果冻晃动
    const hNorm = THREE.MathUtils.clamp(y / 2.2, 0, 1);
    const bend = hNorm * hNorm;
    const stretch = this.jellyUniforms.uWhipStretch.value;
    const whip = this.jellyUniforms.uWhipBend.value;
    const jiggle = this.jellyUniforms.uJiggle.value;

    y *= 1 + stretch;
    const slim = 1 / Math.sqrt(Math.max(0.38, 1 + stretch));
    x *= slim;
    z *= slim;
    x += (jiggle.x + whip.x) * bend;
    z += (jiggle.z + whip.y) * bend;
    y += jiggle.y * hNorm;
    const bendMag = Math.hypot(whip.x, whip.y);
    y -= Math.min(bendMag * bendMag * 0.14, 0.52) * bend;

    // 3. 捏捏模式局部高斯抓捏位移
    const grabDelta = this.jellyUniforms.uGrabDelta.value;
    if (grabDelta.lengthSq() > 0.000001) {
      const gp = this.jellyUniforms.uGrabPos.value;
      const d2 = (bx - gp.x) ** 2 + (by - gp.y) ** 2 + (bz - gp.z) ** 2;
      const influence = Math.exp(-d2 * 3.8);
      x += grabDelta.x * influence;
      y += grabDelta.y * influence;
      z += grabDelta.z * influence;
    }

    return new THREE.Vector3(x, y, z);
  }

  private updateRigidAnchors(): void {
    const whip = this.jellyUniforms.uWhipBend.value;
    const jiggle = this.jellyUniforms.uJiggle.value;
    const runPhase = this.jellyUniforms.uRunPhase.value;
    const runAmp = this.jellyUniforms.uRunAmp.value;

    // 1. 头顶悬浮锚点（天使光圈：跟随头顶弯曲倾斜，始终保持完美圆环！）
    const headTop = this.evalDeformedPoint(0, 2.24, 0.0);
    this.rigidHeadTopSocket.position.copy(headTop);
    this.rigidHeadTopSocket.rotation.set(
      (whip.y + jiggle.z) * 0.42,
      0,
      -(whip.x + jiggle.x) * 0.42
    );

    // 2. 背部脊柱锚点（天使/恶魔翅膀：稳稳贴在后背外侧，绝不穿模）
    const backMid = this.evalDeformedPoint(0, 1.24, -0.40);
    this.rigidBackSocket.position.copy(backMid);
    this.rigidBackSocket.rotation.set(
      (whip.y + jiggle.z) * 0.28,
      0,
      -(whip.x + jiggle.x) * 0.28
    );

    // 3. 右手掌锚点（小刀/奶茶/书本/扫把/杯子：牢牢握在右手心，随走路摆手+甩兔肠飞舞，自身刚体绝不扭曲！）
    const handPos = this.evalDeformedPoint(0.585, 0.99, 0.06);
    this.rigidHandSocket.position.copy(handPos);
    this.rigidHandSocket.rotation.set(
      -Math.sin(runPhase) * 0.42 * runAmp + (whip.y + jiggle.z) * 0.35,
      0,
      -(whip.x + jiggle.x) * 0.45
    );
  }
}
