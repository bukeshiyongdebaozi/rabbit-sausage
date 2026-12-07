import { EXPRESSIONS, drawEmanata, drawFace } from '../rabbit/faceArt';

const W = 320;
const H = 400;
const BODY_W = 300; // 身体宽度（像素）
const SCALE = BODY_W / 587; // 冷漠脸五官宽 229 单位 = 身体宽 39% → 身体宽 ≈ 587 单位
const BODY_TOP = 130;
const FACE_CY = BODY_TOP + 0.35 * BODY_W; // 参考图：五官中心在身体顶部往下 18% 身高 ≈ 0.35 倍身宽

function drawRabbitHead(ctx: CanvasRenderingContext2D): void {
  const cx = W / 2;
  const r = BODY_W / 2;
  const earH = 0.39 * BODY_W;
  const earW = 0.215 * BODY_W;

  const grad = ctx.createRadialGradient(cx - 50, BODY_TOP + 90, 20, cx, BODY_TOP + 160, 260);
  grad.addColorStop(0, '#ffc9c2');
  grad.addColorStop(1, '#f39d95');
  ctx.fillStyle = grad;

  // 并在一起、略微外撇的两只短厚耳朵
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(cx + side * (earW / 2 - 4), BODY_TOP + 20);
    ctx.rotate(side * 0.1);
    ctx.beginPath();
    ctx.roundRect(-earW / 2, -earH, earW, earH + 20, [earW / 2, earW / 2, 8, 8]);
    ctx.fill();
    ctx.restore();
  }

  // 身体：顶部半球 + 竖直侧边
  ctx.beginPath();
  ctx.moveTo(cx - r, H + 10);
  ctx.lineTo(cx - r, BODY_TOP + r);
  ctx.arc(cx, BODY_TOP + r, r, Math.PI, 0);
  ctx.lineTo(cx + r, H + 10);
  ctx.closePath();
  ctx.fill();

  // 扁三角小鳍手
  for (const side of [-1, 1]) {
    ctx.beginPath();
    const ax = cx + side * (r - 4);
    ctx.moveTo(ax, 322);
    ctx.quadraticCurveTo(ax + side * 34, 340, ax + side * 30, 372);
    ctx.quadraticCurveTo(ax + side * 12, 378, ax, 368);
    ctx.closePath();
    ctx.fill();
  }

  // 耳根捏褶
  ctx.strokeStyle = 'rgba(200, 100, 100, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 10, BODY_TOP + 2);
  ctx.quadraticCurveTo(cx, BODY_TOP + 12, cx + 10, BODY_TOP + 2);
  ctx.stroke();
}

function render(): void {
  const grid = document.getElementById('grid');
  if (!grid) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  for (const meta of EXPRESSIONS) {
    const card = document.createElement('div');
    card.className = 'card';
    const canvas = document.createElement('canvas');
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    drawRabbitHead(ctx);

    // 脸部空间 (256, 259) 对齐到 FACE_CY
    ctx.save();
    ctx.translate(W / 2, FACE_CY);
    ctx.scale(SCALE, SCALE);
    ctx.translate(-256, -259);
    drawFace(ctx, meta.id);
    meta.emanata.forEach((e) => drawEmanata(ctx, e));
    ctx.restore();

    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = meta.label;
    const trig = document.createElement('div');
    trig.className = 'trigger';
    trig.textContent = meta.trigger;

    card.append(canvas, name, trig);
    grid.append(card);
  }
}

render();
