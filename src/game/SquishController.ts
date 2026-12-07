import * as THREE from 'three';
import { PlayableCharacter } from '../rabbit/CharacterTypes';
import { SoundManager } from '../audio/SoundManager';

export interface SquishFeedback {
  line: string;
  screenX: number;
  screenY: number;
}

/**
 * 捏捏 & 甩动兔肠物理控制器：
 * - 按住兔子任意部位拖拽：局部高斯果冻拉扯变形（随意捏脸、捏肚子、拉耳朵）
 * - 快速左右/上下甩动：整根长条“兔肠”柔性弯曲 + 离心拉长，松手剧烈 Q 弹回弹
 * - 按住空白处左右拖拽：360° 旋转兔子
 */
export class SquishController {
  private readonly canvas: HTMLCanvasElement;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly character: PlayableCharacter;
  private readonly sound: SoundManager;
  private readonly onFeedback: (fb: SquishFeedback) => void;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly dragPlane = new THREE.Plane();
  private readonly intersectPt = new THREE.Vector3();

  private enabled = false;
  private mode: 'none' | 'grab' | 'rotate' = 'none';
  private grabLocalPos = new THREE.Vector3(0, 1.1, 0.4);
  private grabStartWorld = new THREE.Vector3();

  // 局部抓捏二阶弹簧
  private grabDelta = new THREE.Vector3();
  private grabTarget = new THREE.Vector3();
  private grabVel = new THREE.Vector3();

  // 甩动兔肠二阶弹簧（弯曲 X/Z + 拉长）
  private whipBend = new THREE.Vector2();
  private whipBendVel = new THREE.Vector2();
  private whipStretch = 0;
  private whipStretchVel = 0;

  private lastX = 0;
  private lastY = 0;
  private targetYaw = 0;
  private lastWhipTime = 0;
  private flingEnergy = 0;

  constructor(
    canvas: HTMLCanvasElement,
    camera: THREE.PerspectiveCamera,
    character: PlayableCharacter,
    sound: SoundManager,
    onFeedback: (fb: SquishFeedback) => void
  ) {
    this.canvas = canvas;
    this.camera = camera;
    this.character = character;
    this.sound = sound;
    this.onFeedback = onFeedback;
    this.bindEvents();
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.mode = 'none';
    if (!enabled) {
      this.grabTarget.set(0, 0, 0);
      this.grabDelta.set(0, 0, 0);
      this.grabVel.set(0, 0, 0);
      this.whipBend.set(0, 0);
      this.whipBendVel.set(0, 0);
      this.whipStretch = 0;
      this.whipStretchVel = 0;
      this.character.setGrabDeform(this.grabLocalPos, this.grabDelta);
      this.character.setWhipDeform(0, 0, 0);
    } else {
      this.targetYaw = 0;
    }
  }

  public resetRotation(showBack = false): void {
    this.targetYaw = showBack ? Math.PI : 0;
  }

  /** 一键玩具：压成大饼 */
  public triggerFlatten(): void {
    this.sound.playBoing(0.68);
    this.whipStretchVel -= 8.8;
    this.character.triggerSquash(-5.8);
    this.character.setExpression('squish', 1.8);
    this.emitCenterLine('压成兔饼了…');
  }

  /** 一键玩具：拉成面条 */
  public triggerNoodle(): void {
    this.sound.playBoing(1.42);
    this.whipStretchVel += 10.5;
    this.character.triggerSquash(4.2);
    this.character.setExpression('squish', 1.8);
    this.emitCenterLine('要拉成兔肠面条了…');
  }

  /** 一键玩具：左右狂甩兔肠（大幅度 + 连点可叠加越甩越疯！） */
  public triggerWhipFling(): void {
    this.sound.playBoing(1.12);
    const dir = this.whipBend.x >= 0 ? -1 : 1;
    this.whipBendVel.x += dir * 27.0;
    this.whipBendVel.y += (Math.random() - 0.5) * 9.0;
    this.whipStretchVel += 6.8;
    this.character.setExpression('dizzy_spin', 2.6);
    const lines = ['脑浆摇匀了……', '别甩了！要断成两截了！', '已进入离心脱水模式。', '救命要甩出火星子了！'];
    this.emitCenterLine(lines[Math.floor(Math.random() * lines.length)]);
  }

  private emitCenterLine(line: string): void {
    this.onFeedback({
      line,
      screenX: window.innerWidth * 0.5,
      screenY: window.innerHeight * 0.34,
    });
  }

  public update(dt: number): void {
    if (!this.enabled) return;
    const safeDt = Math.min(dt, 0.05);

    this.character.root.rotation.y = THREE.MathUtils.lerp(
      this.character.root.rotation.y,
      this.targetYaw,
      Math.min(safeDt * 12, 1)
    );

    // 1. 局部抓捏弹簧（抓着时紧跟鼠标，松手后 Q 弹回弹震荡）
    const gK = this.mode === 'grab' ? 240 : 190;
    const gDamp = this.mode === 'grab' ? 16 : 6.2;
    this.grabVel.x += (this.grabTarget.x - this.grabDelta.x) * gK * safeDt;
    this.grabVel.y += (this.grabTarget.y - this.grabDelta.y) * gK * safeDt;
    this.grabVel.z += (this.grabTarget.z - this.grabDelta.z) * gK * safeDt;
    this.grabVel.multiplyScalar(Math.exp(-gDamp * safeDt));
    this.grabDelta.addScaledVector(this.grabVel, safeDt);
    this.grabDelta.clampLength(0, 0.72);

    // 2. 甩动兔肠柔性弯曲弹簧（更低阻尼、更大甩动幅度，回弹极其 Q 弹！）
    const wK = 98;
    const wDamp = 3.1;
    this.whipBendVel.x += -this.whipBend.x * wK * safeDt;
    this.whipBendVel.y += -this.whipBend.y * wK * safeDt;
    this.whipBendVel.multiplyScalar(Math.exp(-wDamp * safeDt));
    this.whipBend.addScaledVector(this.whipBendVel, safeDt);
    this.whipBend.clampLength(0, 2.35);

    // 3. 离心拉长弹簧（可大幅拉成面条或压成大兔饼）
    const sK = 105;
    const sDamp = 4.0;
    this.whipStretchVel += -this.whipStretch * sK * safeDt;
    this.whipStretchVel *= Math.exp(-sDamp * safeDt);
    this.whipStretch = THREE.MathUtils.clamp(this.whipStretch + this.whipStretchVel * safeDt, -0.48, 1.15);

    this.flingEnergy *= Math.exp(-3.0 * safeDt);

    this.character.setGrabDeform(this.grabLocalPos, this.grabDelta);
    this.character.setWhipDeform(this.whipBend.x, this.whipBend.y, this.whipStretch);
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.character.hitTargets, false);

      if (hits.length > 0) {
        this.mode = 'grab';
        const hit = hits[0];
        this.grabStartWorld.copy(hit.point);
        this.grabLocalPos.copy(this.character.root.worldToLocal(hit.point.clone()));
        // 创建垂直于相机视线的拖拽平面
        const camDir = new THREE.Vector3();
        this.camera.getWorldDirection(camDir);
        this.dragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), hit.point);
        this.character.setExpression('squish', 0);
        this.sound.playBoing(0.92 + Math.random() * 0.16);
      } else {
        this.mode = 'rotate';
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.enabled || this.mode === 'none') return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      if (this.mode === 'rotate') {
        this.targetYaw += dx * 0.013;
        this.whipBendVel.x += -dx * 0.05;
        return;
      }

      // 抓捏模式：计算世界拖拽位移 -> 局部拉扯向量
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);

      if (this.raycaster.ray.intersectPlane(this.dragPlane, this.intersectPt)) {
        const worldDelta = this.intersectPt.clone().sub(this.grabStartWorld);
        // 转到兔子局部坐标系（抵消旋转）
        const invQuat = this.character.root.quaternion.clone().invert();
        const localDelta = worldDelta.applyQuaternion(invQuat);
        localDelta.clampLength(0, 0.85);
        this.grabTarget.copy(localDelta);

        // 同时驱动整根兔肠大幅跟随弯曲 + 上下拉扯伸长
        this.whipBendVel.x += dx * 0.34;
        this.whipBendVel.y += dy * 0.12;
        this.whipStretchVel += -dy * 0.055;

        // 检测高速甩动兔肠！
        const speed = Math.hypot(dx, dy);
        this.flingEnergy += speed * 0.04;
        const now = performance.now();
        if (this.flingEnergy > 4.2 && now - this.lastWhipTime > 950) {
          this.lastWhipTime = now;
          this.flingEnergy = 0;
          this.sound.playBoing(1.25);
          this.character.setExpression('dizzy_spin', 2.2);
          const lines = ['脑浆摇匀了……', '甩得我耳朵打结了！', '请轻拿轻放这根兔肠。'];
          this.onFeedback({
            line: lines[Math.floor(Math.random() * lines.length)],
            screenX: e.clientX,
            screenY: e.clientY,
          });
        }
      }
    });

    window.addEventListener('pointerup', () => {
      if (!this.enabled) return;
      if (this.mode === 'grab') {
        // 松手瞬间 Q 弹回弹！
        if (this.grabTarget.length() > 0.12) {
          this.sound.playBoing(1.08);
        }
        this.grabTarget.set(0, 0, 0);
        this.character.setExpression('calm');
      }
      this.mode = 'none';
    });
  }
}
