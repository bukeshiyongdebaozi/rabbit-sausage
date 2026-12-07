import * as THREE from 'three';
import { EXPRESSIONS, ExpressionId, drawEmanata, drawFace } from './faceArt';

/**
 * 表情贴图与 3D 漫符（汗滴、冒气、问号、星星、怒筋、闪光）控制器
 * 直接复用经过审核的 faceArt.ts 手绘库，确保游戏内与预览单 100% 一致
 */
export class FaceTextureController {
  private readonly faceCanvas: HTMLCanvasElement;
  private readonly faceCtx: CanvasRenderingContext2D;
  public readonly texture: THREE.CanvasTexture;

  private readonly emanataCanvas: HTMLCanvasElement;
  private readonly emanataCtx: CanvasRenderingContext2D;
  public readonly emanataTexture: THREE.CanvasTexture;
  public hasEmanata = false;

  private currentExpression: ExpressionId = 'calm';
  private blushEnabled = false;

  constructor() {
    this.faceCanvas = document.createElement('canvas');
    this.faceCanvas.width = 512;
    this.faceCanvas.height = 512;
    const fCtx = this.faceCanvas.getContext('2d');
    if (!fCtx) throw new Error('Failed to create 2D context for face texture');
    this.faceCtx = fCtx;

    this.texture = new THREE.CanvasTexture(this.faceCanvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;

    // 漫符独立高分辨率画布（居中悬浮在兔子头部周围的 Sprite 上）
    this.emanataCanvas = document.createElement('canvas');
    this.emanataCanvas.width = 512;
    this.emanataCanvas.height = 512;
    const eCtx = this.emanataCanvas.getContext('2d');
    if (!eCtx) throw new Error('Failed to create 2D context for emanata texture');
    this.emanataCtx = eCtx;

    this.emanataTexture = new THREE.CanvasTexture(this.emanataCanvas);
    this.emanataTexture.colorSpace = THREE.SRGBColorSpace;
    this.emanataTexture.anisotropy = 4;

    this.redraw();
  }

  public setExpression(expr: ExpressionId): void {
    if (this.currentExpression === expr) return;
    this.currentExpression = expr;
    this.redraw();
  }

  public setBlush(enabled: boolean): void {
    if (this.blushEnabled === enabled) return;
    this.blushEnabled = enabled;
    this.redraw();
  }

  public getExpression(): ExpressionId {
    return this.currentExpression;
  }

  private redraw(): void {
    // 1. 绘制五官贴图
    this.faceCtx.clearRect(0, 0, 512, 512);
    drawFace(this.faceCtx, this.currentExpression, { blush: this.blushEnabled });
    this.texture.needsUpdate = true;

    // 2. 绘制对应漫符（映射到 512x512 的宽阔画布，避免靠近边缘被裁剪）
    const meta = EXPRESSIONS.find((e) => e.id === this.currentExpression);
    this.emanataCtx.clearRect(0, 0, 512, 512);
    if (meta && meta.emanata.length > 0) {
      this.hasEmanata = true;
      this.emanataCtx.save();
      // 缩小到 0.72 居中，让头顶和两侧的漫符都有充足留白
      this.emanataCtx.translate(256, 256);
      this.emanataCtx.scale(0.72, 0.72);
      this.emanataCtx.translate(-256, -256);
      for (const spec of meta.emanata) {
        drawEmanata(this.emanataCtx, spec);
      }
      this.emanataCtx.restore();
    } else {
      this.hasEmanata = false;
    }
    this.emanataTexture.needsUpdate = true;
  }
}
