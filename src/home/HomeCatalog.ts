import * as THREE from 'three';
import { addToonOutline, createSimpleJellyToonMaterial } from '../rabbit/JellyToonMaterial';

export const GRID_SIZE = 1.2;

export type HomeItemCategory = 'block' | 'furniture' | 'plant';

export interface HomeItemDef {
  id: string;
  name: string;
  icon: string;
  category: HomeItemCategory;
  /** 实体支撑高度（兔子跳上去后可站立的高度，单位：世界米） */
  supportHeight: number;
  /** 是否允许在其顶部/侧面继续叠加方块（MC 建造感） */
  stackable: boolean;
  /** 是否阻挡水平行走（地毯/薄地板不阻挡） */
  solid: boolean;
  /** 同种方块拼接时是否自动去掉内部接缝，仅保留整体外边缘描边 */
  seamless?: boolean;
  /** 占用的网格尺寸 [宽X, 长Z]（默认 [1, 1]，大床为 [1, 2]） */
  footprint?: [number, number];
  /** 互动类型：可坐（沙发/椅子/豆袋）或可躺（双格大床） */
  interact?: 'sit' | 'lie';
}

export const HOME_CATALOG: HomeItemDef[] = [
  // 现代建材（支持自由堆叠搭墙盖二楼，同种无缝拼接）
  { id: 'floor_wood', name: '原木地板', icon: '🪵', category: 'block', supportHeight: 0.16, stackable: true, solid: false, seamless: true },
  { id: 'floor_tile', name: '现代灰砖', icon: '⬜', category: 'block', supportHeight: 0.16, stackable: true, solid: false, seamless: true },
  { id: 'wall_cream', name: '奶油白墙', icon: '🧱', category: 'block', supportHeight: GRID_SIZE, stackable: true, solid: true, seamless: true },
  { id: 'glass_window', name: '落地玻璃', icon: '🪟', category: 'block', supportHeight: GRID_SIZE, stackable: true, solid: true },
  { id: 'pillar_wood', name: '原木立柱', icon: '🏛', category: 'block', supportHeight: GRID_SIZE, stackable: true, solid: true },
  { id: 'stairs_wood', name: '原木楼梯', icon: '🪜', category: 'block', supportHeight: GRID_SIZE, stackable: true, solid: false },
  { id: 'roof_warm', name: '暖杏屋顶', icon: '🏠', category: 'block', supportHeight: 0.55, stackable: true, solid: true },
  { id: 'rug_pastel', name: '奶油地毯', icon: '🧶', category: 'block', supportHeight: 0.05, stackable: false, solid: false },

  // 现代家具（大幅扩充）
  { id: 'sofa', name: '北欧沙发', icon: '🛋', category: 'furniture', supportHeight: 0.62, stackable: false, solid: true, interact: 'sit' },
  { id: 'beanbag', name: '懒人豆袋', icon: '🫧', category: 'furniture', supportHeight: 0.48, stackable: false, solid: true, interact: 'sit' },
  { id: 'chair', name: '现代餐椅', icon: '🪑', category: 'furniture', supportHeight: 0.54, stackable: false, solid: true, interact: 'sit' },
  { id: 'bed', name: '双格大床', icon: '🛏', category: 'furniture', supportHeight: 0.62, stackable: false, solid: true, footprint: [1, 2], interact: 'lie' },
  { id: 'desk_pc', name: '电脑书桌', icon: '🖥', category: 'furniture', supportHeight: 0.88, stackable: false, solid: true },
  { id: 'dining_table', name: '简约餐桌', icon: '🍽', category: 'furniture', supportHeight: 0.84, stackable: false, solid: true },
  { id: 'coffee_table', name: '圆茶几', icon: '☕', category: 'furniture', supportHeight: 0.52, stackable: false, solid: true },
  { id: 'lamp', name: '落地台灯', icon: '💡', category: 'furniture', supportHeight: 0.1, stackable: false, solid: true },
  { id: 'tv_unit', name: '电视柜', icon: '📺', category: 'furniture', supportHeight: 0.62, stackable: false, solid: true },
  { id: 'bookshelf', name: '贴墙书架', icon: '📚', category: 'furniture', supportHeight: GRID_SIZE, stackable: true, solid: true },
  { id: 'wardrobe_cab', name: '现代衣柜', icon: '🚪', category: 'furniture', supportHeight: GRID_SIZE * 1.6, stackable: false, solid: true },
  { id: 'fridge', name: '奶油冰箱', icon: '🧊', category: 'furniture', supportHeight: GRID_SIZE * 1.5, stackable: false, solid: true },
  { id: 'bathtub', name: '双格大浴缸', icon: '🛁', category: 'furniture', supportHeight: 0.65, stackable: false, solid: true, footprint: [1, 2], interact: 'sit' },
  { id: 'mirror', name: '全身穿衣镜', icon: '🪞', category: 'furniture', supportHeight: 0.1, stackable: false, solid: true },

  // 可自由放置的植物与庭院景观
  { id: 'plant', name: '绿植盆栽', icon: '🪴', category: 'plant', supportHeight: 0.4, stackable: false, solid: true },
  { id: 'tree_round', name: '果冻圆树', icon: '🌳', category: 'plant', supportHeight: 0.2, stackable: false, solid: true },
  { id: 'tree_pine', name: '卡通松树', icon: '🌲', category: 'plant', supportHeight: 0.2, stackable: false, solid: true },
  { id: 'bush', name: '圆润灌木', icon: '🌿', category: 'plant', supportHeight: 0.65, stackable: false, solid: true },
  { id: 'flower_bed', name: '彩色花坛', icon: '🌷', category: 'plant', supportHeight: 0.34, stackable: false, solid: false },
  { id: 'cactus', name: '盆栽仙人掌', icon: '🌵', category: 'plant', supportHeight: 0.35, stackable: false, solid: true },
];

export function getHomeItemDef(id: string): HomeItemDef {
  return HOME_CATALOG.find((item) => item.id === id) ?? HOME_CATALOG[0];
}

const edgeLineMat = new THREE.LineBasicMaterial({
  color: 0x6f5a66,
  transparent: true,
  opacity: 0.45,
});

function box(
  w: number,
  h: number,
  d: number,
  color: number,
  shadow?: number,
  withEdges = true
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = createSimpleJellyToonMaterial(color, shadow);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  if (withEdges) {
    const line = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), edgeLineMat);
    m.add(line);
  }
  return m;
}

function roundMesh(geo: THREE.BufferGeometry, color: number, shadow?: number, outline = 0.015): THREE.Mesh {
  const m = new THREE.Mesh(geo, createSimpleJellyToonMaterial(color, shadow));
  m.castShadow = true;
  m.receiveShadow = true;
  if (outline > 0) addToonOutline(m, outline);
  return m;
}

/**
 * 程序化构建现代建材与家具 3D 模型（全部统一二次元果冻描边质感）
 * 原点位于当前体素格底部中心 (0, 0, 0)
 */
export function createHomeItemMesh(id: string): THREE.Group {
  const g = new THREE.Group();
  const S = GRID_SIZE;

  switch (id) {
    case 'floor_wood': {
      // 无缝建材：自身不画固定边线，由 HomeWorld 动态只画外边缘轮廓
      const m = box(S, 0.16, S, 0xefd3b0, 0xd4ae82, false);
      m.position.y = 0.08;
      g.add(m);
      break;
    }
    case 'floor_tile': {
      const m = box(S, 0.16, S, 0xdbe3ee, 0xb8c5d9, false);
      m.position.y = 0.08;
      g.add(m);
      break;
    }
    case 'wall_cream': {
      const m = box(S, S, S, 0xfff7ec, 0xe8d9c8, false);
      m.position.y = S / 2;
      g.add(m);
      break;
    }
    case 'glass_window': {
      // 上下左右白窗框 + 半透明淡蓝玻璃
      const frameColor = 0xffffff;
      const frameShadow = 0xdbe3ee;
      const top = box(S, 0.14, 0.22, frameColor, frameShadow);
      top.position.set(0, S - 0.07, 0);
      const bot = box(S, 0.16, 0.24, frameColor, frameShadow);
      bot.position.set(0, 0.08, 0);
      const left = box(0.14, S, 0.22, frameColor, frameShadow);
      left.position.set(-S / 2 + 0.07, S / 2, 0);
      const right = box(0.14, S, 0.22, frameColor, frameShadow);
      right.position.set(S / 2 - 0.07, S / 2, 0);

      const glassMat = new THREE.MeshBasicMaterial({
        color: 0xa5dcff,
        transparent: true,
        opacity: 0.42,
      });
      const glass = new THREE.Mesh(new THREE.BoxGeometry(S - 0.22, S - 0.24, 0.08), glassMat);
      glass.position.set(0, S / 2, 0);
      g.add(top, bot, left, right, glass);
      break;
    }
    case 'pillar_wood': {
      const p = roundMesh(new THREE.CylinderGeometry(0.24, 0.24, S, 14), 0xdcb48a, 0xb88b5e, 0.016);
      p.position.y = S / 2;
      g.add(p);
      break;
    }
    case 'stairs_wood': {
      // 4 级现代原木阶梯：从 +Z 低端逐级升到 -Z 高端 (总高 GRID_SIZE)，R 键可旋转四向
      const steps = 4;
      const stepH = S / steps;
      const stepD = S / steps;
      for (let i = 0; i < steps; i++) {
        const h = (i + 1) * stepH;
        const m = box(S, h, stepD, 0xefd3b0, 0xd4ae82);
        // i=0 在 +Z (最低), i=3 在 -Z (最高)
        const z = S / 2 - stepD * (i + 0.5);
        m.position.set(0, h / 2, z);
        g.add(m);
      }
      break;
    }
    case 'roof_warm': {
      const base = box(S * 1.04, 0.34, S * 1.04, 0xffb4a2, 0xe28d79);
      base.position.y = 0.17;
      const cap = box(S * 0.82, 0.22, S * 0.82, 0xffc8b8, 0xe28d79);
      cap.position.y = 0.44;
      g.add(base, cap);
      break;
    }
    case 'rug_pastel': {
      const rug = roundMesh(new THREE.CylinderGeometry(0.56, 0.56, 0.05, 24), 0xffe4ec, 0xe8b7c6, 0.01);
      rug.position.y = 0.025;
      const inner = roundMesh(new THREE.CylinderGeometry(0.38, 0.38, 0.056, 20), 0xfff8f0, 0xe6d7c8, 0);
      inner.position.y = 0.028;
      g.add(rug, inner);
      break;
    }
    case 'sofa': {
      // 北欧布艺沙发
      const seat = box(1.12, 0.36, 0.88, 0xf2ebe3, 0xd8cec2);
      seat.position.set(0, 0.34, 0.04);
      const back = box(1.12, 0.54, 0.22, 0xe8dfd5, 0xcbc0b4);
      back.position.set(0, 0.68, -0.32);
      const armL = box(0.18, 0.48, 0.88, 0xe8dfd5, 0xcbc0b4);
      armL.position.set(-0.48, 0.46, 0.04);
      const armR = box(0.18, 0.48, 0.88, 0xe8dfd5, 0xcbc0b4);
      armR.position.set(0.48, 0.46, 0.04);
      // 4 条原木小脚
      for (const sx of [-0.44, 0.44]) {
        for (const sz of [-0.3, 0.36]) {
          const leg = roundMesh(new THREE.CylinderGeometry(0.045, 0.035, 0.18, 8), 0xc89968, 0x9e7144, 0.008);
          leg.position.set(sx, 0.09, sz);
          g.add(leg);
        }
      }
      // 两个撞色小抱枕
      const p1 = roundMesh(new THREE.BoxGeometry(0.28, 0.26, 0.12), 0xffb3c1, 0xe08295, 0.01);
      p1.position.set(-0.24, 0.64, -0.14);
      p1.rotation.set(-0.18, 0.18, 0.12);
      const p2 = roundMesh(new THREE.BoxGeometry(0.28, 0.26, 0.12), 0xa8dadc, 0x7ab8bd, 0.01);
      p2.position.set(0.24, 0.64, -0.14);
      p2.rotation.set(-0.18, -0.18, -0.12);
      g.add(seat, back, armL, armR, p1, p2);
      break;
    }
    case 'bed': {
      // 真正 2 格长贴地现代大床（沿 +Z 占 2 格：z ∈ [-0.55, +1.75]，带 4 条落地床腿绝不浮空！）
      const len = S * 2 - 0.12; // 2.28m
      const zCenter = S * 0.5; // 覆盖当前格 (0) 与前方格 (+S)
      const frame = box(1.12, 0.22, len, 0xdeb887, 0xb88f5c);
      frame.position.set(0, 0.25, zCenter);

      // 4 条稳稳踩在 y = 0 的原木床腿
      for (const sx of [-0.48, 0.48]) {
        for (const sz of [-0.48, zCenter + len / 2 - 0.08]) {
          const leg = box(0.11, 0.16, 0.11, 0xc89968, 0x9e7144);
          leg.position.set(sx, 0.08, sz);
          g.add(leg);
        }
      }

      const headboard = box(1.14, 0.86, 0.12, 0xd4a974, 0xb08450);
      headboard.position.set(0, 0.45, -0.50);

      const mattress = box(1.04, 0.22, len - 0.12, 0xffffff, 0xe2e8f0);
      mattress.position.set(0, 0.46, zCenter + 0.02);

      const blanket = box(1.08, 0.25, len * 0.66, 0xbde0fe, 0x8ec5f5);
      blanket.position.set(0, 0.48, zCenter + len * 0.16);

      const pillow = roundMesh(new THREE.BoxGeometry(0.76, 0.15, 0.34), 0xfff8f0, 0xe5d9cc, 0.01);
      pillow.position.set(0, 0.62, -0.22);

      g.add(frame, headboard, mattress, blanket, pillow);
      break;
    }
    case 'desk_pc': {
      // 打工人现代电脑书桌
      const top = box(1.14, 0.1, 0.78, 0xf2d7b6, 0xd4b28a);
      top.position.set(0, 0.82, 0);
      for (const sx of [-0.5, 0.5]) {
        for (const sz of [-0.32, 0.32]) {
          const leg = box(0.08, 0.78, 0.08, 0xffffff, 0xd8e0eb);
          leg.position.set(sx, 0.39, sz);
          g.add(leg);
        }
      }
      // 超薄显示器 + 亮蓝屏幕
      const stand = box(0.1, 0.18, 0.08, 0x64748b, 0x475569);
      stand.position.set(0, 0.96, -0.18);
      const monitor = box(0.68, 0.42, 0.05, 0x334155, 0x1e293b);
      monitor.position.set(0, 1.18, -0.18);
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.60, 0.34),
        new THREE.MeshBasicMaterial({ color: 0x9bd7ff })
      );
      screen.position.set(0, 1.18, -0.152);
      // 键盘 + 马克杯
      const kb = box(0.38, 0.03, 0.14, 0xf8fafc, 0xcbd5e1);
      kb.position.set(-0.04, 0.89, 0.12);
      const mug = roundMesh(new THREE.CylinderGeometry(0.055, 0.05, 0.11, 12), 0xffb3c1, 0xe08295, 0.008);
      mug.position.set(0.38, 0.92, 0.1);
      g.add(top, stand, monitor, screen, kb, mug);
      break;
    }
    case 'coffee_table': {
      const top = roundMesh(new THREE.CylinderGeometry(0.48, 0.48, 0.08, 22), 0xf2d7b6, 0xd4b28a, 0.015);
      top.position.y = 0.48;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = roundMesh(new THREE.CylinderGeometry(0.04, 0.03, 0.46, 8), 0xc89968, 0x9e7144, 0.008);
        leg.position.set(Math.cos(a) * 0.26, 0.23, Math.sin(a) * 0.26);
        g.add(leg);
      }
      g.add(top);
      break;
    }
    case 'lamp': {
      const base = roundMesh(new THREE.CylinderGeometry(0.2, 0.22, 0.06, 16), 0x475569, 0x2d3748, 0.01);
      base.position.y = 0.03;
      const pole = roundMesh(new THREE.CylinderGeometry(0.032, 0.032, 1.45, 10), 0x64748b, 0x475569, 0.008);
      pole.position.y = 0.76;
      const shade = roundMesh(new THREE.CylinderGeometry(0.18, 0.30, 0.34, 18), 0xfff3b0, 0xebd378, 0.014);
      shade.position.y = 1.48;
      g.add(base, pole, shade);
      break;
    }
    case 'plant': {
      const pot = roundMesh(new THREE.CylinderGeometry(0.24, 0.18, 0.36, 16), 0xfff8f0, 0xdfd3c6, 0.014);
      pot.position.y = 0.18;
      const soil = roundMesh(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 14), 0x8d6e63, 0x6d4c41, 0);
      soil.position.y = 0.35;
      const leaf1 = roundMesh(new THREE.SphereGeometry(0.24, 14, 12), 0x7ee081, 0x4db86b, 0.014);
      leaf1.position.set(0, 0.64, 0);
      const leaf2 = roundMesh(new THREE.SphereGeometry(0.18, 12, 10), 0x95ea98, 0x5cc474, 0.012);
      leaf2.position.set(-0.16, 0.56, 0.08);
      const leaf3 = roundMesh(new THREE.SphereGeometry(0.17, 12, 10), 0x6cd470, 0x43a85f, 0.012);
      leaf3.position.set(0.16, 0.58, -0.06);
      g.add(pot, soil, leaf1, leaf2, leaf3);
      break;
    }
    case 'tv_unit': {
      const cabinet = box(1.14, 0.44, 0.56, 0xfff8f0, 0xe0d4c6);
      cabinet.position.set(0, 0.30, 0);
      const drawerLine = box(1.06, 0.04, 0.04, 0xd4b28a, 0xb88f5c, false);
      drawerLine.position.set(0, 0.30, 0.275);
      for (const sx of [-0.46, 0.46]) {
        const leg = roundMesh(new THREE.CylinderGeometry(0.04, 0.03, 0.12, 8), 0xc89968, 0x9e7144, 0.008);
        leg.position.set(sx, 0.06, 0);
        g.add(leg);
      }
      const tv = box(0.92, 0.54, 0.06, 0x2d3748, 0x1a202c);
      tv.position.set(0, 0.86, -0.06);
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.84, 0.46),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
      );
      screen.position.set(0, 0.86, -0.028);
      g.add(cabinet, drawerLine, tv, screen);
      break;
    }
    case 'bookshelf': {
      // 严丝合缝贴紧后墙（后背贴在 z = -S/2 = -0.60）
      const depth = 0.42;
      const zOff = -S / 2 + depth / 2; // -0.39
      const frame = box(1.14, S, depth, 0xefd3b0, 0xd4ae82);
      frame.position.set(0, S / 2, zOff);
      const bookColors = [0xff8fab, 0x8ecae6, 0xffd166, 0x95d5b2];
      for (let row = 0; row < 2; row++) {
        for (let b = 0; b < 4; b++) {
          const bk = box(0.16, 0.32, 0.24, bookColors[(row * 3 + b) % bookColors.length], undefined, false);
          bk.position.set(-0.32 + b * 0.22, 0.30 + row * 0.52, zOff + 0.14);
          g.add(bk);
        }
      }
      g.add(frame);
      break;
    }
    case 'beanbag': {
      // 软萌马卡龙懒人豆袋沙发
      const base = roundMesh(new THREE.SphereGeometry(0.54, 18, 14), 0xffc8dd, 0xe095b3, 0.016);
      base.scale.set(1.0, 0.68, 1.0);
      base.position.set(0, 0.32, 0);
      const backPuff = roundMesh(new THREE.SphereGeometry(0.36, 14, 12), 0xffc8dd, 0xe095b3, 0.014);
      backPuff.position.set(0, 0.56, -0.22);
      g.add(base, backPuff);
      break;
    }
    case 'chair': {
      // 现代简约餐椅
      const seat = box(0.66, 0.09, 0.64, 0xf2d7b6, 0xd4b28a);
      seat.position.set(0, 0.48, 0);
      const cushion = box(0.58, 0.07, 0.56, 0xfff8f0, 0xe2d6c8);
      cushion.position.set(0, 0.54, 0.01);
      const back = box(0.64, 0.56, 0.08, 0xdeb887, 0xb88f5c);
      back.position.set(0, 0.80, -0.28);
      for (const sx of [-0.26, 0.26]) {
        for (const sz of [-0.24, 0.24]) {
          const leg = roundMesh(new THREE.CylinderGeometry(0.036, 0.03, 0.46, 8), 0xc89968, 0x9e7144, 0.007);
          leg.position.set(sx, 0.23, sz);
          g.add(leg);
        }
      }
      g.add(seat, cushion, back);
      break;
    }
    case 'dining_table': {
      // 简约原木餐桌
      const top = box(1.16, 0.1, 1.12, 0xf2d7b6, 0xd4b28a);
      top.position.set(0, 0.80, 0);
      for (const sx of [-0.48, 0.48]) {
        for (const sz of [-0.44, 0.44]) {
          const leg = box(0.09, 0.76, 0.09, 0xdcb48a, 0xb5895e);
          leg.position.set(sx, 0.38, sz);
          g.add(leg);
        }
      }
      g.add(top);
      break;
    }
    case 'wardrobe_cab': {
      // 贴墙现代双门大衣柜
      const depth = 0.56;
      const zOff = -S / 2 + depth / 2;
      const body = box(1.14, 1.92, depth, 0xfff8f0, 0xe2d6c6);
      body.position.set(0, 0.96, zOff);
      const split = box(0.03, 1.82, 0.03, 0xd4b28a, 0xb88f5c, false);
      split.position.set(0, 0.96, zOff + depth / 2);
      for (const sx of [-0.09, 0.09]) {
        const handle = box(0.035, 0.26, 0.04, 0xd4a373, 0xa87648, false);
        handle.position.set(sx, 1.02, zOff + depth / 2 + 0.02);
        g.add(handle);
      }
      g.add(body, split);
      break;
    }
    case 'fridge': {
      // 马卡龙奶油复古双门冰箱（贴墙）
      const depth = 0.66;
      const zOff = -S / 2 + depth / 2;
      const body = box(0.86, 1.80, depth, 0xd8f3dc, 0xb0dec0);
      body.position.set(0, 0.90, zOff);
      const line = box(0.87, 0.03, 0.03, 0x95c7a8, 0x74a888, false);
      line.position.set(0, 1.24, zOff + depth / 2);
      const h1 = box(0.04, 0.22, 0.05, 0xf8fafc, 0xcbd5e1, false);
      h1.position.set(-0.30, 1.46, zOff + depth / 2 + 0.03);
      const h2 = box(0.04, 0.28, 0.05, 0xf8fafc, 0xcbd5e1, false);
      h2.position.set(-0.30, 0.96, zOff + depth / 2 + 0.03);
      g.add(body, line, h1, h2);
      break;
    }
    case 'bathtub': {
      // 2 格长宽敞白陶瓷泡泡大浴缸（沿 +Z 占 2 格，可整只泡进去！）
      const len = S * 2 - 0.14; // 2.26m
      const zCenter = S * 0.5;
      const outer = box(1.12, 0.58, len, 0xffffff, 0xdde5f0);
      outer.position.set(0, 0.29, zCenter);
      const water = box(0.94, 0.06, len - 0.18, 0x9bd7ff, 0x6cb8f5, false);
      water.position.set(0, 0.56, zCenter);
      const faucet = roundMesh(new THREE.CylinderGeometry(0.038, 0.038, 0.26, 10), 0xcbd5e1, 0x94a3b8, 0.006);
      faucet.position.set(0, 0.66, zCenter + len / 2 - 0.06);
      const spout = roundMesh(new THREE.BoxGeometry(0.05, 0.04, 0.16), 0xcbd5e1, 0x94a3b8, 0.005);
      spout.position.set(0, 0.74, zCenter + len / 2 - 0.14);
      for (const [bx, bz, r] of [
        [-0.26, zCenter - 0.55, 0.12],
        [0.24, zCenter - 0.2, 0.14],
        [-0.18, zCenter + 0.35, 0.11],
        [0.22, zCenter + 0.68, 0.13],
        [0.02, zCenter + 0.12, 0.10],
      ] as [number, number, number][]) {
        const bubble = roundMesh(new THREE.SphereGeometry(r, 10, 8), 0xffffff, 0xe2efff, 0.006);
        bubble.position.set(bx, 0.60, bz);
        g.add(bubble);
      }
      g.add(outer, water, faucet, spout);
      break;
    }
    case 'mirror': {
      // 现代落地全身穿衣镜（贴墙斜立）
      const frame = box(0.76, 1.72, 0.08, 0xdeb887, 0xb88f5c);
      frame.position.set(0, 0.86, -0.32);
      frame.rotation.x = -0.10;
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(0.64, 1.60),
        new THREE.MeshBasicMaterial({ color: 0xdcf0ff })
      );
      glass.position.set(0, 0.86, -0.275);
      glass.rotation.x = -0.10;
      g.add(frame, glass);
      break;
    }
    case 'tree_round': {
      // 可自由种植的二次元果冻圆树
      const trunk = roundMesh(new THREE.CylinderGeometry(0.18, 0.24, 1.35, 12), 0xc88a65, 0x9c6244, 0.016);
      trunk.position.y = 0.675;
      const crown = roundMesh(new THREE.SphereGeometry(0.88, 18, 14), 0x7ee081, 0x4db86b, 0.022);
      crown.position.y = 1.9;
      crown.scale.set(1.0, 0.92, 1.0);
      g.add(trunk, crown);
      break;
    }
    case 'tree_pine': {
      // 三层叠塔卡通小松树
      const trunk = roundMesh(new THREE.CylinderGeometry(0.14, 0.18, 0.7, 10), 0xb87a56, 0x8c5538, 0.014);
      trunk.position.y = 0.35;
      const c1 = roundMesh(new THREE.ConeGeometry(0.68, 0.95, 14), 0x52c47c, 0x34965a, 0.018);
      c1.position.y = 1.0;
      const c2 = roundMesh(new THREE.ConeGeometry(0.54, 0.85, 14), 0x6ad68f, 0x3ea866, 0.016);
      c2.position.y = 1.55;
      const c3 = roundMesh(new THREE.ConeGeometry(0.38, 0.7, 14), 0x82e6a4, 0x4db874, 0.014);
      c3.position.y = 2.02;
      g.add(trunk, c1, c2, c3);
      break;
    }
    case 'bush': {
      // 蓬松圆润灌木丛
      const b1 = roundMesh(new THREE.SphereGeometry(0.42, 14, 12), 0x7ee081, 0x4db86b, 0.016);
      b1.position.set(0, 0.36, 0);
      const b2 = roundMesh(new THREE.SphereGeometry(0.32, 12, 10), 0x95ea98, 0x5cc474, 0.014);
      b2.position.set(-0.28, 0.28, 0.14);
      const b3 = roundMesh(new THREE.SphereGeometry(0.30, 12, 10), 0x6cd470, 0x43a85f, 0.014);
      b3.position.set(0.28, 0.26, -0.12);
      g.add(b1, b2, b3);
      break;
    }
    case 'flower_bed': {
      // 原木小花坛 + 马卡龙小花
      const border = box(1.06, 0.24, 1.06, 0xdcb48a, 0xb5895e);
      border.position.y = 0.12;
      const soil = box(0.92, 0.22, 0.92, 0x9c745c, 0x7a5642, false);
      soil.position.y = 0.14;
      g.add(border, soil);
      const flowerCoords: [number, number, number][] = [
        [-0.24, 0.34, -0.22],
        [0.22, 0.36, -0.18],
        [0.0, 0.35, 0.04],
        [-0.22, 0.33, 0.24],
        [0.24, 0.35, 0.22],
      ];
      const flowerColors = [0xff8fab, 0xffd166, 0xffffff, 0xbdb2ff, 0xff9f68];
      flowerCoords.forEach(([fx, fy, fz], idx) => {
        const stem = roundMesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 6), 0x52c47c, 0x34965a, 0);
        stem.position.set(fx, 0.26, fz);
        const head = roundMesh(new THREE.SphereGeometry(0.085, 10, 8), flowerColors[idx], undefined, 0.009);
        head.position.set(fx, fy, fz);
        g.add(stem, head);
      });
      break;
    }
    case 'cactus': {
      // 陶瓷小盆 + 双臂仙人掌
      const pot = roundMesh(new THREE.CylinderGeometry(0.22, 0.17, 0.30, 14), 0xffccb3, 0xd99e82, 0.013);
      pot.position.y = 0.15;
      const main = roundMesh(new THREE.CapsuleGeometry(0.11, 0.38, 8, 12), 0x59c97b, 0x389c58, 0.012);
      main.position.y = 0.50;
      const armL = roundMesh(new THREE.CapsuleGeometry(0.065, 0.14, 6, 10), 0x59c97b, 0x389c58, 0.01);
      armL.position.set(-0.14, 0.50, 0);
      armL.rotation.z = 0.5;
      const armR = roundMesh(new THREE.CapsuleGeometry(0.065, 0.12, 6, 10), 0x59c97b, 0x389c58, 0.01);
      armR.position.set(0.14, 0.56, 0);
      armR.rotation.z = -0.5;
      const topFlower = roundMesh(new THREE.SphereGeometry(0.055, 8, 8), 0xff6b8b, 0xd63b60, 0.007);
      topFlower.position.y = 0.82;
      g.add(pot, main, armL, armR, topFlower);
      break;
    }
  }

  return g;
}
