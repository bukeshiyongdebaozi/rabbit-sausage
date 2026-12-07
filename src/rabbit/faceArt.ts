/**
 * 肥美粉兔表情绘制库（纯 Canvas 2D，游戏与预览页共用）
 * 风格原则：全员保持默认脸那种极简细黑手绘线的“屌丝/松弛感”，
 * 情绪丰富（得意、淡淡开心、懵了、斜眼、犯困、敷衍笑、被捏扁、甩晕），但绝不浮夸油腻。
 */

export type ExpressionId =
  | 'calm'
  | 'smug'
  | 'happy_chill'
  | 'huh'
  | 'side_eye'
  | 'tired'
  | 'fake_smile'
  | 'squish'
  | 'dizzy_spin'
  | 'mercy'
  | 'dot_question'
  | 'quiet_tears';

export type EmanataType = 'sweat' | 'question' | 'dot_question' | 'zzz' | 'dizzy' | 'sparkle';

export interface EmanataSpec {
  type: EmanataType;
  x: number;
  y: number;
  scale?: number;
  rotation?: number;
}

export interface ExpressionMeta {
  id: ExpressionId;
  label: string;
  trigger: string;
  emanata: EmanataSpec[];
}

export const EXPRESSIONS: ExpressionMeta[] = [
  { id: 'calm', label: '冷漠', trigger: '默认待机 / 家园散步', emanata: [] },
  { id: 'smug', label: '暗爽', trigger: '摸头 / 放好家具', emanata: [] },
  {
    id: 'happy_chill',
    label: '淡淡开心',
    trigger: '跳跃 / 换上新衣服',
    emanata: [{ type: 'sparkle', x: 430, y: 82, scale: 0.75 }],
  },
  {
    id: 'huh',
    label: '懵了',
    trigger: '戳尾巴 / 潜行被戳',
    emanata: [{ type: 'question', x: 84, y: 46, scale: 0.9 }],
  },
  { id: 'side_eye', label: '斜眼无语', trigger: '戳肚子', emanata: [] },
  {
    id: 'tired',
    label: '犯困',
    trigger: '发呆太久',
    emanata: [{ type: 'zzz', x: 430, y: 60, scale: 0.9 }],
  },
  {
    id: 'fake_smile',
    label: '好的收到',
    trigger: '连续戳一戳',
    emanata: [{ type: 'sweat', x: 424, y: 112, scale: 0.85 }],
  },
  { id: 'squish', label: '随便捏吧', trigger: '捏捏模式拖拽拉扯', emanata: [] },
  {
    id: 'dizzy_spin',
    label: '脑浆摇匀',
    trigger: '高速甩动兔肠',
    emanata: [{ type: 'dizzy', x: 256, y: 24, scale: 1.0 }],
  },
  { id: 'mercy', label: '淡淡慈悲', trigger: '换装随机 / 摸头', emanata: [] },
  {
    id: 'dot_question',
    label: '…？',
    trigger: '戳肚子 / 怀疑人生',
    emanata: [{ type: 'dot_question', x: 66, y: 88, scale: 0.95 }],
  },
  { id: 'quiet_tears', label: '默默流泪', trigger: '连续戳多了', emanata: [] },
];

const INK = '#261d1e';
const EYE_BAG = 'rgba(130, 82, 92, 0.36)';

type P = [number, number];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleSpline(pts: P[], closed: boolean, perSeg = 10): P[] {
  if (pts.length < 2) return pts.slice();
  const n = pts.length;
  const get = (i: number): P => {
    if (closed) return pts[((i % n) + n) % n];
    return pts[Math.max(0, Math.min(n - 1, i))];
  };
  const segCount = closed ? n : n - 1;
  const out: P[] = [];
  for (let i = 0; i < segCount; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  out.push(closed ? out[0] : pts[n - 1]);
  return out;
}

class Pen {
  private readonly rand: () => number;
  constructor(private readonly ctx: CanvasRenderingContext2D, seed: number) {
    this.rand = mulberry32(seed);
  }

  line(pts: P[], width: number, color = INK, closed = false): void {
    const ctx = this.ctx;
    const samples = sampleSpline(pts, closed).map(
      ([x, y]) => [x + (this.rand() - 0.5) * 1.2, y + (this.rand() - 0.5) * 1.2] as P
    );
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const n = samples.length;
    for (let i = 0; i < n - 1; i++) {
      const t = i / Math.max(1, n - 2);
      const taper = closed ? 1 : 0.65 + 0.35 * Math.sin(Math.PI * t);
      const wobble = 0.9 + 0.2 * this.rand();
      ctx.lineWidth = width * taper * wobble;
      ctx.beginPath();
      ctx.moveTo(samples[i][0], samples[i][1]);
      ctx.lineTo(samples[i + 1][0], samples[i + 1][1]);
      ctx.stroke();
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, fill: string | null, width = 0, rotation = 0): void {
    const ctx = this.ctx;
    if (fill) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, rotation, 0, Math.PI * 2);
      ctx.fill();
    }
    if (width > 0) {
      const pts: P[] = [];
      const steps = 10;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const x = Math.cos(a) * rx;
        const y = Math.sin(a) * ry;
        pts.push([
          cx + x * Math.cos(rotation) - y * Math.sin(rotation),
          cy + x * Math.sin(rotation) + y * Math.cos(rotation),
        ]);
      }
      this.line(pts, width, INK, true);
    }
  }

  pupilUnderLid(cx: number, cy: number, rx: number, ry: number, lidY: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - rx - 4, lidY, rx * 2 + 8, ry * 3);
    ctx.clip();
    this.ellipse(cx, cy, rx, ry, INK);
    ctx.restore();
  }
}

function softBlush(ctx: CanvasRenderingContext2D): void {
  for (const cx of [156, 356]) {
    const g = ctx.createRadialGradient(cx, 238, 4, cx, 238, 42);
    g.addColorStop(0, 'rgba(255, 96, 126, 0.45)');
    g.addColorStop(1, 'rgba(255, 96, 126, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, 238, 42, 24, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 标志性极简折线鼻（贯穿全员表情的灵魂锚点） */
function noseStd(pen: Pen): void {
  pen.line(
    [
      [261, 206],
      [253, 240],
      [244, 268],
      [250, 278],
      [263, 280],
    ],
    9
  );
}

type FaceDrawer = (ctx: CanvasRenderingContext2D, pen: Pen) => void;

const DRAWERS: Record<ExpressionId, FaceDrawer> = {
  // 1. 冷漠（默认原图同款）
  calm: (_ctx, pen) => {
    pen.line([[141, 180], [180, 177], [217, 179]], 9);
    pen.pupilUnderLid(181, 188, 13, 9.5, 178);
    pen.line([[291, 179], [330, 176], [370, 179]], 9);
    pen.pupilUnderLid(323, 187, 13, 9.5, 177);
    noseStd(pen);
    pen.line([[218, 319], [254, 306], [291, 317]], 10);
    pen.line([[233, 339], [257, 344], [280, 336]], 8);
  },

  // 2. 暗爽（摸头/放好家具：死鱼眼不变，一边微挑眉，嘴角淡淡斜挑一小勾）
  smug: (_ctx, pen) => {
    pen.line([[296, 152], [330, 144], [362, 150]], 6.5);
    pen.line([[142, 181], [180, 179], [217, 181]], 9.5);
    pen.pupilUnderLid(186, 188, 12.5, 9, 179);
    pen.line([[292, 180], [330, 177], [368, 181]], 9.5);
    pen.pupilUnderLid(334, 187, 12.5, 9, 178);
    noseStd(pen);
    pen.line([[222, 320], [256, 323], [290, 312], [302, 302]], 9.5);
    pen.line([[246, 341], [268, 339]], 7);
  },

  // 3. 淡淡开心（克制松弛的开心：极简微弯小眼缝 + 轻轻上扬的小嘴，不浮夸）
  happy_chill: (_ctx, pen) => {
    pen.line([[148, 186], [180, 174], [212, 186]], 9);
    pen.line([[298, 186], [330, 174], [362, 186]], 9);
    noseStd(pen);
    pen.line([[224, 314], [256, 331], [288, 314]], 9.5);
    pen.line([[244, 346], [266, 346]], 6.5);
  },

  // 4. 懵了（一大一小错位豆豆眼 + 极小 o 嘴，呆萌屌丝感）
  huh: (_ctx, pen) => {
    pen.line([[154, 156], [202, 152]], 6.5);
    pen.line([[308, 145], [356, 150]], 6.5);
    pen.ellipse(180, 184, 11, 11, INK);
    pen.ellipse(332, 180, 7.5, 7.5, INK);
    noseStd(pen);
    pen.ellipse(256, 322, 11, 13, null, 8.5);
  },

  // 5. 斜眼无语（原图眼皮，两颗小黑瞳齐齐瞟向右最边缘 + 一字平嘴）
  side_eye: (_ctx, pen) => {
    pen.line([[141, 180], [180, 179], [218, 180]], 9.5);
    pen.pupilUnderLid(205, 188, 12, 8.5, 179);
    pen.line([[291, 180], [330, 179], [369, 180]], 9.5);
    pen.pupilUnderLid(355, 188, 12, 8.5, 179);
    noseStd(pen);
    pen.line([[224, 322], [256, 321], [288, 322]], 9);
    pen.line([[242, 340], [268, 340]], 6.5);
  },

  // 6. 犯困（微垂死鱼眼 + 极淡黑眼圈/眼袋 + 嘴角微松）
  tired: (_ctx, pen) => {
    pen.line([[144, 179], [180, 185], [216, 181]], 9);
    pen.pupilUnderLid(180, 190, 12, 7.5, 183);
    pen.line([[294, 181], [330, 185], [366, 179]], 9);
    pen.pupilUnderLid(328, 190, 12, 7.5, 183);
    // 淡淡的眼袋弧线
    pen.line([[156, 206], [180, 212], [204, 206]], 5.5, EYE_BAG);
    pen.line([[306, 206], [330, 212], [354, 206]], 5.5, EYE_BAG);
    noseStd(pen);
    pen.line([[226, 324], [256, 318], [286, 325]], 9);
  },

  // 7. 好的收到（职场敷衍假笑：死鱼眼完全没笑，嘴角硬扯礼貌弧度）
  fake_smile: (_ctx, pen) => {
    pen.line([[141, 180], [180, 177], [217, 179]], 9);
    pen.pupilUnderLid(181, 188, 13, 9.5, 178);
    pen.line([[291, 179], [330, 176], [370, 179]], 9);
    pen.pupilUnderLid(323, 187, 13, 9.5, 177);
    noseStd(pen);
    // 礼貌但僵硬的小微笑
    pen.line([[216, 312], [256, 326], [296, 312]], 9.5);
    pen.line([[212, 306], [217, 318]], 6);
    pen.line([[300, 306], [295, 318]], 6);
  },

  // 8. 随便捏吧（被捏扁/拉扯：两眼挤成短短平线 + 抿嘴一点，生无可恋的淡定）
  squish: (_ctx, pen) => {
    pen.line([[152, 184], [180, 187], [210, 183]], 9.5);
    pen.line([[302, 183], [332, 187], [360, 184]], 9.5);
    pen.line([[162, 198], [198, 198]], 4.5, EYE_BAG);
    pen.line([[314, 198], [350, 198]], 4.5, EYE_BAG);
    noseStd(pen);
    pen.line([[238, 322], [256, 317], [274, 322]], 9);
    pen.line([[248, 336], [264, 336]], 6.5);
  },

  // 9. 脑浆摇匀（甩动兔肠：淡淡的大小错位小圈眼 + 微微歪嘴）
  dizzy_spin: (_ctx, pen) => {
    // 左眼小圈 + 小点（偏高）
    pen.ellipse(180, 178, 18, 16, null, 7.5);
    pen.ellipse(183, 179, 5, 5, INK);
    // 右眼小圈 + 小点（偏低略大）
    pen.ellipse(332, 192, 22, 19, null, 7.5);
    pen.ellipse(326, 190, 5.5, 5.5, INK);
    noseStd(pen);
    // 淡淡波浪小嘴
    pen.line([[222, 324], [240, 316], [258, 326], [276, 316], [290, 322]], 8.5);
  },

  // 10. 淡淡慈悲（参考图 1：八字微扬细眉 + 半眯带下眼睑与灰黑虹膜的死鱼眼 + 双短唇）
  mercy: (ctx, pen) => {
    // 淡淡八字细眉
    pen.line([[150, 146], [182, 139], [214, 142]], 6.5);
    pen.line([[298, 142], [330, 139], [362, 146]], 6.5);
    // 左眼：微拱上眼睑 + 灰黑半圆虹膜 + 细下眼睑
    ctx.fillStyle = '#4f4a4c';
    ctx.beginPath();
    ctx.ellipse(182, 188, 22, 14, 0, 0, Math.PI);
    ctx.fill();
    pen.line([[140, 186], [182, 176], [220, 184]], 8.5);
    pen.line([[160, 200], [182, 204], [204, 199]], 6.5);
    pen.ellipse(182, 191, 9, 8, INK);
    // 右眼
    ctx.fillStyle = '#4f4a4c';
    ctx.beginPath();
    ctx.ellipse(330, 188, 22, 14, 0, 0, Math.PI);
    ctx.fill();
    pen.line([[292, 184], [330, 176], [372, 186]], 8.5);
    pen.line([[308, 199], [330, 204], [352, 200]], 6.5);
    pen.ellipse(330, 191, 9, 8, INK);

    noseStd(pen);
    pen.line([[224, 320], [256, 318], [288, 320]], 9);
    pen.line([[236, 339], [256, 342], [276, 339]], 7.5);
  },

  // 11. …？（参考图 2：眯成极窄细缝的怀疑鄙视眼 + 严肃平嘴，配左侧竖排 …？）
  dot_question: (_ctx, pen) => {
    // 左眼极窄眯缝
    pen.line([[146, 177], [182, 176], [218, 177]], 8.5);
    pen.line([[152, 191], [182, 192], [214, 191]], 7);
    pen.ellipse(180, 184, 11, 5.5, INK);
    // 右眼极窄眯缝
    pen.line([[294, 177], [330, 176], [366, 177]], 8.5);
    pen.line([[298, 191], [330, 192], [360, 191]], 7);
    pen.ellipse(328, 184, 11, 5.5, INK);
    noseStd(pen);
    pen.line([[222, 322], [256, 320], [290, 322]], 9.5);
    pen.line([[242, 342], [268, 342]], 6.5);
  },

  // 12. 默默流泪（参考图 3：毫无波澜的冷漠死鱼眼 + 两条笔直垂到下巴的淡蓝清泪！）
  quiet_tears: (ctx, pen) => {
    // 两条柔和淡蓝长泪痕（画在五官底层，笔直从眼角流下）
    const drawTearStream = (x: number) => {
      const grad = ctx.createLinearGradient(x, 192, x, 398);
      grad.addColorStop(0, 'rgba(135, 210, 255, 0.85)');
      grad.addColorStop(0.75, 'rgba(135, 210, 255, 0.65)');
      grad.addColorStop(1, 'rgba(135, 210, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x - 10, 190, 20, 206, 10);
      ctx.fill();
    };
    drawTearStream(164);
    drawTearStream(348);

    // 与默认完全一致的冷漠死鱼眼（强反差丧萌灵魂！）
    pen.line([[141, 180], [180, 177], [217, 179]], 9);
    pen.pupilUnderLid(181, 188, 13, 9.5, 178);
    pen.line([[291, 179], [330, 176], [370, 179]], 9);
    pen.pupilUnderLid(323, 187, 13, 9.5, 177);
    noseStd(pen);
    pen.line([[222, 319], [256, 314], [288, 319]], 9.5);
    pen.line([[236, 338], [256, 341], [276, 337]], 7.5);
  },
};

export function drawFace(ctx: CanvasRenderingContext2D, id: ExpressionId, opts: { blush?: boolean } = {}): void {
  const seed = id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
  const pen = new Pen(ctx, seed);
  if (opts.blush) {
    softBlush(ctx);
  }
  DRAWERS[id](ctx, pen);
}

export function drawEmanata(ctx: CanvasRenderingContext2D, spec: EmanataSpec): void {
  const s = spec.scale ?? 1;
  const pen = new Pen(ctx, Math.floor(spec.x * 13 + spec.y * 7));
  ctx.save();
  ctx.translate(spec.x, spec.y);
  ctx.rotate(spec.rotation ?? 0);
  ctx.scale(s, s);

  switch (spec.type) {
    case 'sweat': {
      const path = new Path2D();
      path.moveTo(0, -30);
      path.quadraticCurveTo(18, -2, 14, 14);
      path.quadraticCurveTo(0, 26, -14, 14);
      path.quadraticCurveTo(-18, -2, 0, -30);
      ctx.fillStyle = '#a8e0ff';
      ctx.fill(path);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.stroke(path);
      break;
    }
    case 'question':
      pen.line([[-14, -22], [-4, -38], [12, -38], [20, -24], [10, -8], [2, 4], [2, 14]], 8);
      pen.ellipse(2, 32, 5.5, 5.5, INK);
      break;
    case 'dot_question':
      // 参考图 2 左侧经典竖排 “…？”
      pen.ellipse(2, -74, 4.5, 4.5, INK);
      pen.ellipse(2, -56, 4.5, 4.5, INK);
      pen.ellipse(2, -38, 4.5, 4.5, INK);
      pen.line([[-14, -12], [-4, -24], [12, -24], [18, -12], [8, 2], [2, 12], [2, 20]], 8);
      pen.ellipse(2, 38, 5.5, 5.5, INK);
      break;
    case 'zzz':
      pen.line([[-24, 10], [-4, 10], [-24, 30], [-4, 30]], 6.5);
      pen.line([[8, -16], [30, -16], [8, 6], [30, 6]], 7.5);
      break;
    case 'dizzy':
      pen.ellipse(0, 0, 58, 16, null, 6);
      pen.ellipse(0, -12, 34, 9, null, 5);
      break;
    case 'sparkle':
      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.quadraticCurveTo(3, -3, 24, 0);
      ctx.quadraticCurveTo(3, 3, 0, 24);
      ctx.quadraticCurveTo(-3, 3, -24, 0);
      ctx.quadraticCurveTo(-3, -3, 0, -24);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.stroke();
      break;
  }
  ctx.restore();
}
