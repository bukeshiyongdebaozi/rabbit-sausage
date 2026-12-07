import * as THREE from 'three';
import { OutfitSelection } from './CharacterTypes';
import { FaceTextureController } from './FaceTexture';
import {
  AccessoryDeformMatrices,
  JellySharedUniforms,
  addDeformableToonOutline,
  addToonOutline,
  createDeformableAccessoryMaterial,
  createSimpleJellyToonMaterial,
} from './JellyToonMaterial';

export interface WardrobeOption {
  id: string;
  label: string;
  icon: string;
}

export const WARDROBE_CATALOG: Record<keyof OutfitSelection, WardrobeOption[]> = {
  head: [
    { id: 'none', label: '无头饰', icon: '✖' },
    { id: 'halo', label: '天使光圈', icon: '😇' },
    { id: 'devil-horns', label: '恶魔角', icon: '😈' },
    { id: 'maid-headband', label: '女仆发箍', icon: '🎀' },
    { id: 'crown', label: '小皇冠', icon: '👑' },
    { id: 'bow', label: '红蝴蝶结', icon: '🎀' },
    { id: 'cap', label: '棒球帽', icon: '🧢' },
    { id: 'beret', label: '贝雷帽', icon: '🎨' },
  ],
  face: [
    { id: 'none', label: '素颜', icon: '😐' },
    { id: 'mustache', label: '管家胡子', icon: '🥸' },
    { id: 'black-glasses', label: '黑框眼镜', icon: '🤓' },
    { id: 'sunglasses', label: '黑超墨镜', icon: '🕶' },
    { id: 'round-glasses', label: '金丝圆镜', icon: '👓' },
    { id: 'blush', label: '微醺腮红', icon: '🌸' },
  ],
  body: [
    { id: 'none', label: '不穿衣服', icon: '✖' },
    { id: 'hospital', label: '病号服', icon: '🏥' },
    { id: 'crotch-fire', label: '裤裆着火', icon: '🔥' },
    { id: 'maid', label: '女仆裙', icon: '👗' },
    { id: 'butler', label: '管家服', icon: '🤵' },
    { id: 'scarf', label: '红白围巾', icon: '🧣' },
    { id: 'tie', label: '社畜领带', icon: '👔' },
    { id: 'hoodie', label: '奶蓝卫衣', icon: '🧥' },
  ],
  back: [
    { id: 'none', label: '无背饰', icon: '✖' },
    { id: 'angel-wings', label: '天使翅膀', icon: '🕊' },
    { id: 'devil-wings', label: '恶魔翅膀', icon: '🦇' },
    { id: 'backpack', label: '双肩背包', icon: '🎒' },
  ],
  hand: [
    { id: 'none', label: '空手', icon: '✖' },
    { id: 'knife', label: '小刀', icon: '🔪' },
    { id: 'boba', label: '奶茶', icon: '🧋' },
    { id: 'book', label: '书本', icon: '📖' },
    { id: 'broom', label: '扫把', icon: '🧹' },
    { id: 'mug', label: '马克杯', icon: '☕' },
  ],
  tail: [
    { id: 'round', label: '经典圆尾', icon: '⚪' },
    { id: 'fluffy', label: '蓬松大尾', icon: '☁' },
    { id: 'bow-tail', label: '蝴蝶结尾', icon: '🎀' },
    { id: 'long', label: '软萌长尾', icon: '〰' },
  ],
};

export const DEFAULT_OUTFIT: OutfitSelection = {
  head: 'none',
  face: 'none',
  body: 'none',
  back: 'none',
  hand: 'none',
  tail: 'round',
};

interface WardrobeConfig {
  baseColorHex: number;
  sharedUniforms: JellySharedUniforms;
  bodyMatrices: AccessoryDeformMatrices;
  headSocket: THREE.Group;
  faceSocket: THREE.Group;
  bodySocket: THREE.Group;
  backSocket: THREE.Group;
  tailSocket: THREE.Group;
  rigidHeadTopSocket: THREE.Group;
  rigidBackSocket: THREE.Group;
  rigidHandSocket: THREE.Group;
  faceController: FaceTextureController;
  onTailMeshCreated: (mesh: THREE.Object3D) => void;
}

export class WardrobeManager {
  private readonly config: WardrobeConfig;
  private current: OutfitSelection = { ...DEFAULT_OUTFIT };
  private readonly hospitalStripeTex: THREE.CanvasTexture;

  // 动态小动画引用（翅膀扑扇、光圈悬浮、火焰微跳）
  private leftWingPivot: THREE.Group | null = null;
  private rightWingPivot: THREE.Group | null = null;
  private haloGroup: THREE.Group | null = null;
  private fireGroup: THREE.Group | null = null;
  private animTime = 0;

  constructor(config: WardrobeConfig) {
    this.config = config;
    this.hospitalStripeTex = this.createHospitalStripeTexture();
    this.applyOutfit(DEFAULT_OUTFIT);
  }

  private createHospitalStripeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#f8fbff';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#8ec5fc';
    const stripeW = 16;
    for (let x = 0; x < 256; x += stripeW * 2) {
      ctx.fillRect(x, 0, stripeW, 128);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 1);
    return tex;
  }

  public getOutfit(): OutfitSelection {
    return { ...this.current };
  }

  public applyOutfit(outfit: OutfitSelection): void {
    const valid = (slot: keyof OutfitSelection, id: string) =>
      WARDROBE_CATALOG[slot].some((o) => o.id === id) ? id : DEFAULT_OUTFIT[slot];

    const sanitized: OutfitSelection = {
      head: valid('head', outfit.head),
      face: valid('face', outfit.face),
      body: valid('body', outfit.body),
      back: valid('back', outfit.back),
      hand: valid('hand', outfit.hand),
      tail: valid('tail', outfit.tail),
    };
    this.current = sanitized;
    this.rebuildHead(sanitized.head);
    this.rebuildFace(sanitized.face);
    this.rebuildBody(sanitized.body);
    this.rebuildBack(sanitized.back);
    this.rebuildHand(sanitized.hand);
    this.rebuildTail(sanitized.tail);
  }

  public updateDynamicAccessories(dt: number, activity = 1): void {
    this.animTime += dt * (2.6 + activity * 1.4);

    if (this.leftWingPivot && this.rightWingPivot) {
      // wave ∈ [0, 1]：左翼负旋、右翼正旋，100% 始终在背后优雅向后扑扇，绝不往前穿模！
      const wave = (Math.sin(this.animTime * 1.8) + 1) * 0.5;
      const angle = 0.28 + wave * (0.34 + activity * 0.08);
      this.leftWingPivot.rotation.y = -angle;
      this.rightWingPivot.rotation.y = angle;
    }

    if (this.haloGroup) {
      this.haloGroup.position.y = 0.08 + Math.sin(this.animTime * 0.9) * 0.035;
    }

    if (this.fireGroup) {
      const flicker = 1 + Math.sin(this.animTime * 4.5) * 0.07;
      this.fireGroup.scale.set(1 + Math.cos(this.animTime * 3.8) * 0.04, flicker, 1);
    }
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  /** 软体蒙皮贴身网格（随兔肉抓捏/弯曲/摆袖 100% 同步变形） */
  private jellyMesh(
    geo: THREE.BufferGeometry,
    colorHex: number,
    shadowHex?: number,
    outlineWidth = 0.012,
    map?: THREE.Texture
  ): THREE.Mesh {
    const mat = createDeformableAccessoryMaterial(
      this.config.sharedUniforms,
      this.config.bodyMatrices,
      colorHex,
      shadowHex,
      map
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    if (outlineWidth > 0) {
      addDeformableToonOutline(
        mesh,
        this.config.sharedUniforms,
        this.config.bodyMatrices,
        outlineWidth
      );
    }
    return mesh;
  }

  /** 刚体挂点网格（用于手持物、翅膀、悬浮光圈：跟随锚点运动但自身绝不拉变形！） */
  private rigidMesh(
    geo: THREE.BufferGeometry,
    colorHex: number,
    shadowHex?: number,
    outlineWidth = 0.011
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, createSimpleJellyToonMaterial(colorHex, shadowHex));
    mesh.castShadow = true;
    if (outlineWidth > 0) {
      addToonOutline(mesh, outlineWidth);
    }
    return mesh;
  }

  /** 头饰 */
  private rebuildHead(id: string): void {
    const socket = this.config.headSocket;
    this.clearGroup(socket);
    this.clearGroup(this.config.rigidHeadTopSocket);
    this.haloGroup = null;

    if (id === 'halo') {
      // 天使光圈：挂在 rigidHeadTopSocket（悬浮刚体，永远保持完美圆环不拉扁）
      const halo = new THREE.Group();
      const ring = this.rigidMesh(
        new THREE.TorusGeometry(0.28, 0.036, 14, 36),
        0xffe566,
        0xffc300,
        0.009
      );
      ring.rotation.x = Math.PI / 2;
      halo.add(ring);
      halo.position.set(0, 0.08, 0);
      this.config.rigidHeadTopSocket.add(halo);
      this.haloGroup = halo;
    } else if (id === 'devil-horns') {
      // 俏皮弯曲暗红恶魔小尖角（贴合头顶左右两侧）
      const horns = new THREE.Group();
      for (const side of [-1, 1]) {
        const horn = new THREE.Group();
        const base = this.jellyMesh(new THREE.ConeGeometry(0.075, 0.19, 12), 0xb91c3c, 0x730e24, 0.01);
        base.position.y = 0.08;
        const tip = this.jellyMesh(new THREE.ConeGeometry(0.044, 0.13, 10), 0x881337, 0x4c0519, 0.008);
        tip.position.set(side * -0.025, 0.18, 0.01);
        tip.rotation.z = side * 0.45;
        horn.add(base, tip);
        horn.position.set(side * 0.25, -0.08, 0.06);
        horn.rotation.set(0.18, 0, side * -0.45);
        horns.add(horn);
      }
      socket.add(horns);
    } else if (id === 'maid-headband') {
      const band = new THREE.Group();
      const centerY = -0.47;
      const radius = 0.468;
      const segs = 13;
      for (let i = 0; i < segs; i++) {
        const t = i / (segs - 1);
        const angle = THREE.MathUtils.lerp(Math.PI * 0.76, Math.PI * 0.24, t);
        const x = Math.cos(angle) * radius;
        const y = centerY + Math.sin(angle) * radius;
        const z = 0.145 * Math.sin(angle) + 0.035;

        const puff = this.jellyMesh(new THREE.SphereGeometry(0.056, 12, 10), 0xffffff, 0xe2e8f0, 0.007);
        puff.scale.set(1.05, 0.85, 0.72);
        puff.position.set(x, y, z);
        band.add(puff);
      }
      for (const side of [-1, 1]) {
        const angle = side < 0 ? Math.PI * 0.77 : Math.PI * 0.23;
        const bx = Math.cos(angle) * (radius + 0.012);
        const by = centerY + Math.sin(angle) * (radius + 0.012);
        const bz = 0.145 * Math.sin(angle) + 0.03;
        const sideBow = new THREE.Group();
        const wing1 = this.jellyMesh(new THREE.CapsuleGeometry(0.036, 0.05, 8, 10), 0x26262b, 0x121216, 0.008);
        wing1.position.set(0, 0.025, 0);
        wing1.scale.set(1.0, 1.0, 0.55);
        const wing2 = this.jellyMesh(new THREE.CapsuleGeometry(0.034, 0.045, 8, 10), 0x26262b, 0x121216, 0.008);
        wing2.position.set(0, -0.025, 0);
        wing2.scale.set(1.0, 1.0, 0.55);
        sideBow.add(wing1, wing2);
        sideBow.position.set(bx, by, bz);
        sideBow.rotation.set(0.15, side * -0.45, side * -0.58);
        band.add(sideBow);
      }
      socket.add(band);
    } else if (id === 'crown') {
      const crown = new THREE.Group();
      const base = this.jellyMesh(new THREE.CylinderGeometry(0.15, 0.12, 0.13, 18), 0xffd43b, 0xe89b1c, 0.011);
      base.position.y = 0.05;
      crown.add(base);
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2;
        const spike = this.jellyMesh(new THREE.ConeGeometry(0.042, 0.1, 8), 0xffd43b, 0xe89b1c, 0.008);
        spike.position.set(Math.cos(angle) * 0.12, 0.14, Math.sin(angle) * 0.12);
        crown.add(spike);
      }
      const gem = this.jellyMesh(new THREE.OctahedronGeometry(0.04), 0xff5a7a, 0xc92a4d, 0.008);
      gem.position.set(0, 0.06, 0.135);
      crown.add(gem);
      crown.position.set(0, 0.02, 0.145);
      crown.rotation.x = 0.28;
      socket.add(crown);
    } else if (id === 'bow') {
      const bow = new THREE.Group();
      const leftLoop = this.jellyMesh(new THREE.SphereGeometry(0.095, 16, 14), 0xff5c8a, 0xd43563, 0.011);
      leftLoop.scale.set(1.22, 0.82, 0.56);
      leftLoop.position.set(-0.092, 0, 0);
      leftLoop.rotation.z = 0.24;
      const rightLoop = this.jellyMesh(new THREE.SphereGeometry(0.095, 16, 14), 0xff5c8a, 0xd43563, 0.011);
      rightLoop.scale.set(1.22, 0.82, 0.56);
      rightLoop.position.set(0.092, 0, 0);
      rightLoop.rotation.z = -0.24;
      const knot = this.jellyMesh(new THREE.SphereGeometry(0.048, 12, 12), 0xff85a6, 0xd43563, 0.009);
      bow.add(leftLoop, rightLoop, knot);
      bow.position.set(0.17, 0.03, 0.135);
      bow.rotation.set(0.18, 0.28, -0.32);
      socket.add(bow);
    } else if (id === 'cap') {
      const cap = new THREE.Group();
      const dome = this.jellyMesh(
        new THREE.SphereGeometry(0.32, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.54),
        0x52a5ff,
        0x2e7bd6,
        0.013
      );
      dome.scale.set(1.02, 0.62, 0.94);
      dome.position.y = -0.14;
      const brim = this.jellyMesh(new THREE.CylinderGeometry(0.24, 0.26, 0.035, 20), 0x3b82f6, 0x1d4ed8, 0.01);
      brim.scale.set(0.95, 1, 1.15);
      brim.position.set(0, -0.11, 0.22);
      brim.rotation.x = 0.14;
      const btn = this.jellyMesh(new THREE.SphereGeometry(0.035, 10, 10), 0xffd43b, 0xe89b1c, 0.008);
      btn.position.set(0, 0.06, 0);
      cap.add(dome, brim, btn);
      cap.position.set(0, 0.02, 0.03);
      socket.add(cap);
    } else if (id === 'beret') {
      const beret = new THREE.Group();
      const top = this.jellyMesh(new THREE.SphereGeometry(0.26, 20, 14), 0xf4607a, 0xc73853, 0.013);
      top.scale.set(1.12, 0.36, 1.05);
      const stem = this.jellyMesh(new THREE.CylinderGeometry(0.014, 0.014, 0.08, 8), 0xc73853, 0x99253b, 0.006);
      stem.position.set(0, 0.11, 0);
      stem.rotation.z = 0.2;
      beret.add(top, stem);
      beret.position.set(-0.14, 0.03, 0.08);
      beret.rotation.set(0.16, -0.15, 0.36);
      socket.add(beret);
    }
  }

  /** 面饰 */
  private rebuildFace(id: string): void {
    const socket = this.config.faceSocket;
    this.clearGroup(socket);
    this.config.faceController.setBlush(id === 'blush');

    if (id === 'mustache') {
      const group = new THREE.Group();
      const leftHalf = this.jellyMesh(new THREE.CapsuleGeometry(0.044, 0.13, 8, 12), 0x242327, 0x101012, 0.008);
      leftHalf.position.set(-0.082, -0.175, 0.055);
      leftHalf.rotation.set(0, 0.18, Math.PI * 0.42);
      leftHalf.scale.set(1.0, 1.0, 0.55);
      const rightHalf = this.jellyMesh(new THREE.CapsuleGeometry(0.044, 0.13, 8, 12), 0x242327, 0x101012, 0.008);
      rightHalf.position.set(0.082, -0.175, 0.055);
      rightHalf.rotation.set(0, -0.18, -Math.PI * 0.42);
      rightHalf.scale.set(1.0, 1.0, 0.55);
      const tipL = this.jellyMesh(new THREE.ConeGeometry(0.035, 0.08, 8), 0x242327, 0x101012, 0.006);
      tipL.position.set(-0.175, -0.185, 0.035);
      tipL.rotation.z = 1.25;
      const tipR = this.jellyMesh(new THREE.ConeGeometry(0.035, 0.08, 8), 0x242327, 0x101012, 0.006);
      tipR.position.set(0.175, -0.185, 0.035);
      tipR.rotation.z = -1.25;
      group.add(leftHalf, rightHalf, tipL, tipR);
      socket.add(group);
    } else if (id === 'sunglasses') {
      const group = new THREE.Group();
      const leftLens = this.jellyMesh(new THREE.BoxGeometry(0.165, 0.098, 0.028, 3, 2, 1), 0x262938, 0x11131c, 0.008);
      leftLens.position.set(-0.115, 0, 0.025);
      const rightLens = this.jellyMesh(new THREE.BoxGeometry(0.165, 0.098, 0.028, 3, 2, 1), 0x262938, 0x11131c, 0.008);
      rightLens.position.set(0.115, 0, 0.025);
      const bridge = this.jellyMesh(new THREE.BoxGeometry(0.075, 0.024, 0.024), 0x1f2230, 0x11131c, 0.006);
      bridge.position.set(0, 0.018, 0.025);
      const leftTemple = this.jellyMesh(new THREE.BoxGeometry(0.02, 0.022, 0.26, 1, 1, 4), 0x1f2230, 0x11131c, 0.005);
      leftTemple.position.set(-0.20, 0.018, -0.10);
      leftTemple.rotation.y = 0.24;
      const rightTemple = this.jellyMesh(new THREE.BoxGeometry(0.02, 0.022, 0.26, 1, 1, 4), 0x1f2230, 0x11131c, 0.005);
      rightTemple.position.set(0.20, 0.018, -0.10);
      rightTemple.rotation.y = -0.24;
      group.add(leftLens, rightLens, bridge, leftTemple, rightTemple);
      socket.add(group);
    } else if (id === 'black-glasses') {
      const group = new THREE.Group();
      const makeFrame = (cx: number) => {
        const frame = new THREE.Group();
        const top = this.jellyMesh(new THREE.BoxGeometry(0.16, 0.022, 0.024), 0x24262e, 0x121318, 0.004);
        top.position.set(0, 0.044, 0);
        const bot = this.jellyMesh(new THREE.BoxGeometry(0.16, 0.022, 0.024), 0x24262e, 0x121318, 0.004);
        bot.position.set(0, -0.044, 0);
        const l = this.jellyMesh(new THREE.BoxGeometry(0.022, 0.1, 0.024), 0x24262e, 0x121318, 0.004);
        l.position.set(-0.07, 0, 0);
        const r = this.jellyMesh(new THREE.BoxGeometry(0.022, 0.1, 0.024), 0x24262e, 0x121318, 0.004);
        r.position.set(0.07, 0, 0);
        frame.add(top, bot, l, r);
        frame.position.set(cx, 0, 0.024);
        return frame;
      };
      const bridge = this.jellyMesh(new THREE.BoxGeometry(0.08, 0.02, 0.022), 0x24262e, 0x121318, 0.004);
      bridge.position.set(0, 0.014, 0.024);
      group.add(makeFrame(-0.115), makeFrame(0.115), bridge);
      socket.add(group);
    } else if (id === 'round-glasses') {
      const group = new THREE.Group();
      const leftRing = this.jellyMesh(new THREE.TorusGeometry(0.078, 0.013, 10, 24), 0xffcf40, 0xd49b17, 0.005);
      leftRing.position.set(-0.115, 0, 0.022);
      const rightRing = this.jellyMesh(new THREE.TorusGeometry(0.078, 0.013, 10, 24), 0xffcf40, 0xd49b17, 0.005);
      rightRing.position.set(0.115, 0, 0.022);
      const bridge = this.jellyMesh(new THREE.CylinderGeometry(0.01, 0.01, 0.075, 8), 0xffcf40, 0xd49b17, 0.004);
      bridge.rotation.z = Math.PI / 2;
      bridge.position.set(0, 0.005, 0.022);
      group.add(leftRing, rightRing, bridge);
      socket.add(group);
    }
  }

  /** 服装 */
  private rebuildBody(id: string): void {
    const bodySocket = this.config.bodySocket;
    this.clearGroup(bodySocket);
    this.fireGroup = null;

    if (id === 'hospital') {
      // 病号服：蓝白竖条纹宽松病号服 + 白色小翻领 + 正中一排白色纽扣 + 蓝白条纹短袖
      const gown = new THREE.Group();
      const torso = this.jellyMesh(
        new THREE.CylinderGeometry(0.494, 0.478, 0.86, 36, 16, false),
        0xffffff,
        0xdbeafe,
        0.014,
        this.hospitalStripeTex
      );
      torso.scale.set(1.0, 1.0, 0.88);
      torso.position.y = -0.39;

      // 左右条纹短袖（自动同步手臂摆动）
      for (const side of [-1, 1]) {
        const sleeve = this.jellyMesh(
          new THREE.CylinderGeometry(0.098, 0.092, 0.19, 16, 4),
          0xffffff,
          0xdbeafe,
          0.011,
          this.hospitalStripeTex
        );
        sleeve.position.set(side * 0.485, -0.145, 0.02);
        sleeve.rotation.z = side * 0.78;
        gown.add(sleeve);
      }

      // 白色病号服小翻领
      const collar = this.jellyMesh(new THREE.TorusGeometry(0.48, 0.044, 14, 36), 0xffffff, 0xdde5f0, 0.011);
      collar.rotation.x = Math.PI / 2;
      collar.scale.set(1.0, 0.88, 1.0);
      collar.position.y = 0.035;

      // 正中白色门襟条 + 4 颗精致白色圆纽扣
      const placket = this.jellyMesh(new THREE.BoxGeometry(0.085, 0.82, 0.026, 2, 12, 1), 0xf8fbff, 0xd8e4f5, 0.006);
      placket.position.set(0, -0.39, 0.425);

      for (let i = 0; i < 4; i++) {
        const btn = this.jellyMesh(new THREE.CylinderGeometry(0.03, 0.03, 0.024, 12), 0xffffff, 0xcbd5e1, 0.006);
        btn.rotation.x = Math.PI / 2;
        btn.position.set(0, -0.12 - i * 0.18, 0.442);
        gown.add(btn);
      }

      gown.add(torso, collar, placket);
      bodySocket.add(gown);
    } else if (id === 'crotch-fire') {
      // 严格还原参考图：光着的粉色兔子靠下裆部/小腹位置一团三瓣红橘外焰 + 亮黄内焰！
      const fire = new THREE.Group();

      const outerShape = new THREE.Shape();
      outerShape.moveTo(0, -0.19);
      outerShape.bezierCurveTo(-0.18, -0.19, -0.24, -0.02, -0.20, 0.11);
      outerShape.quadraticCurveTo(-0.16, 0.18, -0.10, 0.10);
      outerShape.quadraticCurveTo(-0.06, 0.28, 0, 0.30);
      outerShape.quadraticCurveTo(0.06, 0.28, 0.10, 0.10);
      outerShape.quadraticCurveTo(0.16, 0.18, 0.20, 0.11);
      outerShape.bezierCurveTo(0.24, -0.02, 0.18, -0.19, 0, -0.19);
      const outerGeo = new THREE.ExtrudeGeometry(outerShape, {
        depth: 0.075,
        bevelEnabled: true,
        bevelSize: 0.025,
        bevelThickness: 0.025,
        bevelSegments: 4,
      });
      const outerFlame = this.jellyMesh(outerGeo, 0xff4d2e, 0xd6281c, 0.011);
      outerFlame.position.set(0, 0, -0.03);

      const innerShape = new THREE.Shape();
      innerShape.moveTo(0, -0.15);
      innerShape.bezierCurveTo(-0.11, -0.15, -0.14, -0.02, -0.11, 0.06);
      innerShape.quadraticCurveTo(-0.07, 0.08, -0.05, 0.02);
      innerShape.quadraticCurveTo(-0.02, 0.17, 0, 0.18);
      innerShape.quadraticCurveTo(0.03, 0.16, 0.06, 0.02);
      innerShape.quadraticCurveTo(0.09, 0.08, 0.11, 0.05);
      innerShape.bezierCurveTo(0.14, -0.03, 0.11, -0.15, 0, -0.15);
      const innerGeo = new THREE.ExtrudeGeometry(innerShape, {
        depth: 0.05,
        bevelEnabled: true,
        bevelSize: 0.016,
        bevelThickness: 0.016,
        bevelSegments: 3,
      });
      const innerFlame = this.jellyMesh(innerGeo, 0xffe047, 0xf5b800, 0.007);
      innerFlame.position.set(0, -0.015, 0.022);

      fire.add(outerFlame, innerFlame);
      // 精准落在身体靠下裆部前方（bodySocket 在 y=1.25，故 y=-0.76 -> 世界 y=0.49）
      fire.position.set(0, -0.74, 0.38);
      bodySocket.add(fire);
      this.fireGroup = fire;
    } else if (id === 'maid') {
      const maid = new THREE.Group();
      const bodice = this.jellyMesh(
        new THREE.CylinderGeometry(0.482, 0.478, 0.36, 36, 10, false),
        0x26252b,
        0x131217,
        0.014
      );
      bodice.scale.set(1.0, 1.0, 0.875);
      bodice.position.y = -0.15;

      const skirtGeo = new THREE.CylinderGeometry(0.478, 0.76, 0.54, 44, 12, false);
      const pos = skirtGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const t = (0.27 - y) / 0.54;
        const ang = Math.atan2(pos.getZ(i), pos.getX(i));
        const pleat = 1 + Math.sin(ang * 12) * 0.032 * t;
        pos.setX(i, pos.getX(i) * pleat);
        pos.setZ(i, pos.getZ(i) * pleat * 0.88);
      }
      skirtGeo.computeVertexNormals();
      const skirt = this.jellyMesh(skirtGeo, 0x26252b, 0x131217, 0.015);
      skirt.position.y = -0.60;

      for (const side of [-1, 1]) {
        const sleeveGroup = new THREE.Group();
        const sleeve = this.jellyMesh(new THREE.CylinderGeometry(0.095, 0.088, 0.20, 16, 4), 0x26252b, 0x131217, 0.011);
        sleeveGroup.add(sleeve);
        const shoulderFrill = this.jellyMesh(new THREE.TorusGeometry(0.098, 0.024, 10, 18), 0xffffff, 0xdde5f0, 0.008);
        shoulderFrill.rotation.x = Math.PI / 2;
        shoulderFrill.position.y = 0.095;
        sleeveGroup.add(shoulderFrill);
        const cuff = this.jellyMesh(new THREE.TorusGeometry(0.088, 0.034, 12, 20), 0xffffff, 0xdde5f0, 0.009);
        cuff.rotation.x = Math.PI / 2;
        cuff.position.y = -0.095;
        sleeveGroup.add(cuff);
        sleeveGroup.position.set(side * 0.485, -0.145, 0.02);
        sleeveGroup.rotation.z = side * 0.78;
        maid.add(sleeveGroup);
      }

      const whiteCollar = this.jellyMesh(new THREE.TorusGeometry(0.478, 0.046, 14, 38), 0xffffff, 0xdde5f0, 0.011);
      whiteCollar.rotation.x = Math.PI / 2;
      whiteCollar.scale.set(1.0, 0.878, 1.0);
      whiteCollar.position.y = 0.03;

      const bibTopGeo = new THREE.CylinderGeometry(0.494, 0.492, 0.30, 24, 8, true, -0.52, 1.04);
      const bibTop = this.jellyMesh(bibTopGeo, 0xffffff, 0xe2e8f0, 0);
      bibTop.scale.set(1.0, 1.0, 0.885);
      bibTop.position.y = -0.16;

      const waist = this.jellyMesh(new THREE.TorusGeometry(0.492, 0.036, 12, 36), 0xffffff, 0xdde5f0, 0.01);
      waist.rotation.x = Math.PI / 2;
      waist.scale.set(1.0, 0.885, 1.0);
      waist.position.y = -0.33;

      const apronGeo = new THREE.CylinderGeometry(0.505, 0.745, 0.46, 28, 10, true, -0.56, 1.12);
      const apron = this.jellyMesh(apronGeo, 0xffffff, 0xe2e8f0, 0);
      apron.scale.set(1.0, 1.0, 0.905);
      apron.position.y = -0.56;

      const laceCount = 11;
      for (let i = 0; i < laceCount; i++) {
        const a = THREE.MathUtils.lerp(-0.56, 0.56, i / (laceCount - 1));
        const r = 0.755;
        const lace = this.jellyMesh(new THREE.SphereGeometry(0.044, 10, 8), 0xffffff, 0xdde5f0, 0.007);
        lace.scale.set(1.0, 0.85, 0.7);
        lace.position.set(Math.sin(a) * r, -0.79, Math.cos(a) * r * 0.905);
        maid.add(lace);
      }

      const pocketShape = new THREE.Shape();
      pocketShape.moveTo(-0.14, 0.08);
      pocketShape.lineTo(0.14, 0.08);
      pocketShape.lineTo(0.14, -0.02);
      pocketShape.absarc(0, -0.02, 0.14, 0, Math.PI, true);
      pocketShape.closePath();
      const pocketGeo = new THREE.ExtrudeGeometry(pocketShape, { depth: 0.025, bevelEnabled: false });
      const pocket = this.jellyMesh(pocketGeo, 0xf8fafc, 0xd8e2ee, 0.006);
      pocket.position.set(0, -0.54, 0.575);
      pocket.rotation.x = -0.42;

      const chestBow = new THREE.Group();
      const wingShape = new THREE.Shape();
      wingShape.moveTo(0, 0);
      wingShape.quadraticCurveTo(0.10, 0.10, 0.16, 0.05);
      wingShape.quadraticCurveTo(0.19, 0.0, 0.15, -0.06);
      wingShape.quadraticCurveTo(0.09, -0.10, 0, -0.01);
      wingShape.closePath();
      const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
        depth: 0.036,
        bevelEnabled: true,
        bevelSize: 0.012,
        bevelThickness: 0.012,
        bevelSegments: 3,
      });
      const wingR = this.jellyMesh(wingGeo, 0x222126, 0x101014, 0.008);
      wingR.position.set(0.01, 0, -0.018);
      const wingL = this.jellyMesh(wingGeo, 0x222126, 0x101014, 0.008);
      wingL.scale.x = -1;
      wingL.position.set(-0.01, 0, -0.018);
      const knot = this.jellyMesh(new THREE.SphereGeometry(0.046, 12, 10), 0x222126, 0x101014, 0.007);
      knot.scale.set(0.85, 1.0, 0.72);
      const ribL = this.jellyMesh(new THREE.BoxGeometry(0.048, 0.11, 0.024), 0x222126, 0x101014, 0.006);
      ribL.position.set(-0.048, -0.075, -0.005);
      ribL.rotation.z = -0.25;
      const ribR = this.jellyMesh(new THREE.BoxGeometry(0.048, 0.11, 0.024), 0x222126, 0x101014, 0.006);
      ribR.position.set(0.048, -0.075, -0.005);
      ribR.rotation.z = 0.25;
      chestBow.add(wingL, wingR, knot, ribL, ribR);
      chestBow.position.set(0, -0.08, 0.452);

      maid.add(bodice, skirt, whiteCollar, bibTop, waist, apron, pocket, chestBow);
      bodySocket.add(maid);
    } else if (id === 'butler') {
      const butler = new THREE.Group();
      const suit = this.jellyMesh(
        new THREE.CylinderGeometry(0.495, 0.462, 0.84, 36, 16, false),
        0x2a292e,
        0x151418,
        0.015
      );
      suit.scale.set(1.0, 1.0, 0.88);
      suit.position.y = -0.38;

      const vShape = new THREE.Shape();
      vShape.moveTo(-0.17, 0.04);
      vShape.lineTo(0.17, 0.04);
      vShape.lineTo(0, -0.25);
      vShape.closePath();
      const vGeo = new THREE.ExtrudeGeometry(vShape, { depth: 0.03, bevelEnabled: false });
      const vShirt = this.jellyMesh(vGeo, 0xffffff, 0xdde5f0, 0.006);
      vShirt.position.set(0, 0.0, 0.422);

      const bowTie = new THREE.Group();
      const tL = this.jellyMesh(new THREE.SphereGeometry(0.095, 14, 12), 0x1e1d22, 0x0d0d10, 0.01);
      tL.scale.set(1.25, 0.82, 0.48);
      tL.position.set(-0.09, 0, 0);
      tL.rotation.z = 0.16;
      const tR = this.jellyMesh(new THREE.SphereGeometry(0.095, 14, 12), 0x1e1d22, 0x0d0d10, 0.01);
      tR.scale.set(1.25, 0.82, 0.48);
      tR.position.set(0.09, 0, 0);
      tR.rotation.z = -0.16;
      const tC = this.jellyMesh(new THREE.SphereGeometry(0.048, 10, 10), 0x1e1d22, 0x0d0d10, 0.008);
      bowTie.add(tL, tR, tC);
      bowTie.position.set(0, 0.01, 0.468);

      for (const by of [-0.36, -0.52]) {
        const btn = this.jellyMesh(new THREE.CylinderGeometry(0.026, 0.026, 0.024, 10), 0x4b4c57, 0x26262e, 0.005);
        btn.rotation.x = Math.PI / 2;
        btn.position.set(0, by, 0.435);
        butler.add(btn);
      }

      butler.add(suit, vShirt, bowTie);
      bodySocket.add(butler);
    } else if (id === 'scarf') {
      const scarf = new THREE.Group();
      const ring = this.jellyMesh(new THREE.TorusGeometry(0.455, 0.072, 16, 36), 0xff5a67, 0xd63242, 0.013);
      ring.rotation.x = Math.PI / 2;
      ring.scale.set(1.0, 0.87, 1.0);
      ring.position.y = 0.04;
      const tail = this.jellyMesh(new THREE.BoxGeometry(0.15, 0.34, 0.055, 2, 8, 1), 0xff5a67, 0xd63242, 0.01);
      tail.position.set(0.17, -0.15, 0.405);
      tail.rotation.z = -0.14;
      const stripe = this.jellyMesh(new THREE.BoxGeometry(0.158, 0.06, 0.062, 2, 2, 1), 0xfff8f0, 0xe2d6ca, 0.006);
      stripe.position.set(0.185, -0.23, 0.407);
      stripe.rotation.z = -0.14;
      scarf.add(ring, tail, stripe);
      bodySocket.add(scarf);
    } else if (id === 'tie') {
      const outfit = new THREE.Group();
      const collarRing = this.jellyMesh(new THREE.TorusGeometry(0.455, 0.048, 14, 34), 0xffffff, 0xdde5f0, 0.011);
      collarRing.rotation.x = Math.PI / 2;
      collarRing.scale.set(1.0, 0.87, 1.0);
      collarRing.position.y = 0.04;
      const flapL = this.jellyMesh(new THREE.ConeGeometry(0.095, 0.16, 4), 0xffffff, 0xdde5f0, 0.008);
      flapL.scale.set(1.1, 1, 0.35);
      flapL.position.set(-0.12, -0.02, 0.395);
      flapL.rotation.set(0.18, 0.25, 2.75);
      const flapR = this.jellyMesh(new THREE.ConeGeometry(0.095, 0.16, 4), 0xffffff, 0xdde5f0, 0.008);
      flapR.scale.set(1.1, 1, 0.35);
      flapR.position.set(0.12, -0.02, 0.395);
      flapR.rotation.set(0.18, -0.25, -2.75);
      const knot = this.jellyMesh(new THREE.BoxGeometry(0.085, 0.075, 0.055), 0x3b4d7a, 0x222f52, 0.008);
      knot.position.set(0, -0.02, 0.415);
      const tieBlade = this.jellyMesh(new THREE.BoxGeometry(0.115, 0.42, 0.036, 2, 10, 1), 0x43578a, 0x26355c, 0.009);
      tieBlade.position.set(0.02, -0.25, 0.415);
      tieBlade.rotation.z = 0.07;
      const tieTip = this.jellyMesh(new THREE.ConeGeometry(0.078, 0.12, 4), 0x43578a, 0x26355c, 0.008);
      tieTip.scale.set(1.0, 1.0, 0.32);
      tieTip.position.set(0.036, -0.50, 0.415);
      tieTip.rotation.z = Math.PI + 0.07;
      const badge = this.jellyMesh(new THREE.BoxGeometry(0.13, 0.09, 0.024), 0xfff8dc, 0xe2d4a5, 0.006);
      badge.position.set(0.22, -0.18, 0.385);
      badge.rotation.y = 0.42;
      outfit.add(collarRing, flapL, flapR, knot, tieBlade, tieTip, badge);
      bodySocket.add(outfit);
    } else if (id === 'hoodie') {
      const hoodie = new THREE.Group();
      const torso = this.jellyMesh(
        new THREE.CylinderGeometry(0.472, 0.468, 0.64, 34, 14, false),
        0x8ecae6,
        0x5fa8d3,
        0.015
      );
      torso.scale.set(1.0, 1.0, 0.875);
      torso.position.y = -0.27;
      const neck = this.jellyMesh(new THREE.TorusGeometry(0.458, 0.055, 14, 34), 0xa8d8f0, 0x6cb2d8, 0.012);
      neck.rotation.x = Math.PI / 2;
      neck.scale.set(1.0, 0.875, 1.0);
      neck.position.y = 0.04;
      const hem = this.jellyMesh(new THREE.TorusGeometry(0.462, 0.045, 12, 34), 0xa8d8f0, 0x6cb2d8, 0.011);
      hem.rotation.x = Math.PI / 2;
      hem.scale.set(1.0, 0.875, 1.0);
      hem.position.y = -0.58;
      const pocket = this.jellyMesh(new THREE.BoxGeometry(0.36, 0.19, 0.055, 4, 4, 1), 0xa8d8f0, 0x6cb2d8, 0.009);
      pocket.position.set(0, -0.42, 0.40);
      const cordL = this.jellyMesh(new THREE.CapsuleGeometry(0.014, 0.15, 6, 10), 0xffffff, 0xdde5f0, 0.005);
      cordL.position.set(-0.075, -0.09, 0.425);
      const cordR = this.jellyMesh(new THREE.CapsuleGeometry(0.014, 0.15, 6, 10), 0xffffff, 0xdde5f0, 0.005);
      cordR.position.set(0.075, -0.09, 0.425);
      const hood = this.jellyMesh(new THREE.SphereGeometry(0.24, 16, 14), 0x8ecae6, 0x5fa8d3, 0.013);
      hood.scale.set(1.25, 0.72, 0.7);
      hood.position.set(0, 0.0, -0.41);
      hood.rotation.x = -0.25;
      hoodie.add(torso, neck, hem, pocket, cordL, cordR, hood);
      bodySocket.add(hoodie);
    }
  }

  /** 背饰：翅膀使用背部脊柱刚体锚点 + 独立扑扇关节；背包使用贴身软体绑定 */
  private rebuildBack(id: string): void {
    this.clearGroup(this.config.backSocket);
    this.clearGroup(this.config.rigidBackSocket);
    this.leftWingPivot = null;
    this.rightWingPivot = null;

    if (id === 'angel-wings') {
      const makeWing = (side: -1 | 1) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.17, 0.05, -0.06);

        const shape = new THREE.Shape();
        shape.moveTo(0, 0.14);
        shape.bezierCurveTo(0.26, 0.34, 0.56, 0.28, 0.62, 0.08);
        shape.quadraticCurveTo(0.56, -0.04, 0.44, -0.02);
        shape.quadraticCurveTo(0.46, -0.14, 0.32, -0.14);
        shape.quadraticCurveTo(0.32, -0.24, 0.16, -0.22);
        shape.quadraticCurveTo(0.04, -0.18, 0, -0.08);
        shape.closePath();

        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: 0.055,
          bevelEnabled: true,
          bevelSize: 0.022,
          bevelThickness: 0.022,
          bevelSegments: 3,
        });
        const wing = this.rigidMesh(geo, 0xffffff, 0xdde8f8, 0.012);
        if (side < 0) wing.scale.x = -1;
        wing.position.set(0, 0, -0.03);
        pivot.add(wing);
        return pivot;
      };
      this.leftWingPivot = makeWing(-1);
      this.rightWingPivot = makeWing(1);
      this.config.rigidBackSocket.add(this.leftWingPivot, this.rightWingPivot);
    } else if (id === 'devil-wings') {
      const makeWing = (side: -1 | 1) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.16, 0.06, -0.06);

        const shape = new THREE.Shape();
        shape.moveTo(0, 0.08);
        shape.lineTo(0.34, 0.34);
        shape.lineTo(0.62, 0.14);
        shape.quadraticCurveTo(0.46, 0.06, 0.44, -0.14);
        shape.quadraticCurveTo(0.30, -0.04, 0.22, -0.22);
        shape.quadraticCurveTo(0.10, -0.08, 0, -0.14);
        shape.closePath();

        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: 0.04,
          bevelEnabled: true,
          bevelSize: 0.014,
          bevelThickness: 0.014,
          bevelSegments: 2,
        });
        const wing = this.rigidMesh(geo, 0x3b1d4a, 0x1e0d28, 0.012);
        if (side < 0) wing.scale.x = -1;
        wing.position.set(0, 0, -0.02);
        pivot.add(wing);
        return pivot;
      };
      this.leftWingPivot = makeWing(-1);
      this.rightWingPivot = makeWing(1);
      this.config.rigidBackSocket.add(this.leftWingPivot, this.rightWingPivot);
    } else if (id === 'backpack') {
      // 双肩背包（挂在 backSocket，紧贴后背随身体软体变形）
      const pack = new THREE.Group();
      const mainBag = this.jellyMesh(new THREE.BoxGeometry(0.52, 0.56, 0.26, 4, 8, 2), 0xffd166, 0xe0a82e, 0.014);
      mainBag.position.set(0, -0.18, -0.15);
      const topFlap = this.jellyMesh(new THREE.SphereGeometry(0.26, 16, 12), 0xffd166, 0xe0a82e, 0.012);
      topFlap.scale.set(1.0, 0.42, 0.55);
      topFlap.position.set(0, 0.09, -0.15);
      const frontPocket = this.jellyMesh(new THREE.BoxGeometry(0.38, 0.24, 0.10, 3, 4, 1), 0xfff3b0, 0xe6cb6e, 0.01);
      frontPocket.position.set(0, -0.28, -0.30);
      const handle = this.jellyMesh(new THREE.TorusGeometry(0.08, 0.022, 8, 16, Math.PI), 0xd97706, 0x92400e, 0.007);
      handle.position.set(0, 0.18, -0.15);
      pack.add(mainBag, topFlap, frontPocket, handle);
      this.config.backSocket.add(pack);
    }
  }

  /** 手持物：全部挂在 rigidHandSocket（右手掌刚体锚点，跟手摆动甩飞但道具绝不被拉变形！） */
  private rebuildHand(id: string): void {
    const socket = this.config.rigidHandSocket;
    this.clearGroup(socket);

    if (id === 'knife') {
      const knife = new THREE.Group();
      const handle = this.rigidMesh(new THREE.CylinderGeometry(0.032, 0.035, 0.18, 10), 0x8d5524, 0x5c3412, 0.008);
      const guard = this.rigidMesh(new THREE.BoxGeometry(0.11, 0.025, 0.045), 0x475569, 0x1e293b, 0.006);
      guard.position.y = 0.095;
      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(-0.045, 0);
      bladeShape.lineTo(0.045, 0);
      bladeShape.lineTo(0.042, 0.34);
      bladeShape.quadraticCurveTo(0.02, 0.44, -0.045, 0.40);
      bladeShape.closePath();
      const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.018, bevelEnabled: false });
      const blade = this.rigidMesh(bladeGeo, 0xe2e8f0, 0x94a3b8, 0.008);
      blade.position.set(0, 0.105, -0.009);
      knife.add(handle, guard, blade);
      knife.position.set(0.05, 0.02, 0.06);
      knife.rotation.set(0.32, 0.2, -0.25);
      socket.add(knife);
    } else if (id === 'boba') {
      const boba = new THREE.Group();
      // 奶茶杯身
      const cup = this.rigidMesh(new THREE.CylinderGeometry(0.115, 0.088, 0.28, 18), 0xf3d5b5, 0xd4a373, 0.01);
      // 顶部白奶盖 + 透明弧盖
      const cream = this.rigidMesh(new THREE.CylinderGeometry(0.118, 0.115, 0.045, 18), 0xfffaf0, 0xe6d8c3, 0.008);
      cream.position.y = 0.14;
      // 粗吸管
      const straw = this.rigidMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.20, 10), 0x26262b, 0x111114, 0.006);
      straw.position.set(0.02, 0.22, 0);
      straw.rotation.z = -0.15;
      // 底部一圈可爱黑珍珠
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const pearl = this.rigidMesh(new THREE.SphereGeometry(0.022, 8, 8), 0x262121, 0x0f0c0c, 0);
        pearl.position.set(Math.cos(a) * 0.072, -0.10, Math.sin(a) * 0.072);
        boba.add(pearl);
      }
      boba.add(cup, cream, straw);
      boba.position.set(0.06, 0.02, 0.08);
      boba.rotation.set(0.15, 0, -0.12);
      socket.add(boba);
    } else if (id === 'book') {
      const book = new THREE.Group();
      const cover = this.rigidMesh(new THREE.BoxGeometry(0.24, 0.30, 0.068), 0x4f9cf9, 0x2563eb, 0.01);
      const pages = this.rigidMesh(new THREE.BoxGeometry(0.22, 0.28, 0.052), 0xfffdf7, 0xe2d9c8, 0.005);
      pages.position.x = 0.012;
      const spine = this.rigidMesh(new THREE.BoxGeometry(0.036, 0.305, 0.072), 0x2563eb, 0x1d4ed8, 0.006);
      spine.position.x = -0.11;
      book.add(cover, pages, spine);
      book.position.set(0.08, -0.02, 0.08);
      book.rotation.set(0.25, -0.45, -0.2);
      socket.add(book);
    } else if (id === 'broom') {
      const broom = new THREE.Group();
      const stick = this.rigidMesh(new THREE.CylinderGeometry(0.024, 0.024, 1.15, 10), 0xc88a55, 0x8f5b30, 0.008);
      stick.position.y = 0.12;
      const band = this.rigidMesh(new THREE.CylinderGeometry(0.055, 0.075, 0.08, 12), 0xff5a67, 0xc92a3b, 0.008);
      band.position.y = -0.44;
      const bristles = this.rigidMesh(new THREE.ConeGeometry(0.17, 0.36, 14), 0xf4d35e, 0xd4a82a, 0.011);
      bristles.position.y = -0.62;
      broom.add(stick, band, bristles);
      // 扫把头向外侧自然斜开，彻底避开蓬蓬女仆裙摆不穿模
      broom.position.set(0.11, 0.08, 0.08);
      broom.rotation.set(0.16, 0, 0.28);
      socket.add(broom);
    } else if (id === 'mug') {
      const mug = new THREE.Group();
      const body = this.rigidMesh(new THREE.CylinderGeometry(0.10, 0.095, 0.20, 18), 0xfff8f0, 0xdfd3c6, 0.01);
      const coffee = this.rigidMesh(new THREE.CylinderGeometry(0.088, 0.088, 0.02, 16), 0x6f4e37, 0x4b3222, 0);
      coffee.position.y = 0.085;
      const handle = this.rigidMesh(new THREE.TorusGeometry(0.058, 0.018, 8, 16, Math.PI), 0xfff8f0, 0xdfd3c6, 0.007);
      handle.rotation.z = -Math.PI / 2;
      handle.position.set(0.095, 0, 0);
      mug.add(body, coffee, handle);
      mug.position.set(0.06, 0.0, 0.08);
      mug.rotation.set(0.1, -0.3, -0.1);
      socket.add(mug);
    }
  }

  /** 尾巴 */
  private rebuildTail(id: string): void {
    const socket = this.config.tailSocket;
    this.clearGroup(socket);

    if (id === 'round') {
      const ball = this.jellyMesh(new THREE.SphereGeometry(0.165, 20, 16), this.config.baseColorHex, 0xe68482, 0.014);
      ball.position.set(0, 0, -0.075);
      socket.add(ball);
      this.config.onTailMeshCreated(ball);
    } else if (id === 'fluffy') {
      const puff = new THREE.Group();
      const offsets: [number, number, number, number][] = [
        [0, 0, -0.08, 0.165],
        [-0.085, 0.055, -0.11, 0.115],
        [0.085, 0.055, -0.11, 0.115],
        [0, -0.075, -0.12, 0.12],
        [0, 0.035, -0.17, 0.115],
      ];
      offsets.forEach(([x, y, z, r]) => {
        const m = this.jellyMesh(new THREE.SphereGeometry(r, 14, 12), this.config.baseColorHex, 0xe68482, 0.012);
        m.position.set(x, y, z);
        puff.add(m);
        this.config.onTailMeshCreated(m);
      });
      socket.add(puff);
    } else if (id === 'bow-tail') {
      const ball = this.jellyMesh(new THREE.SphereGeometry(0.165, 20, 16), this.config.baseColorHex, 0xe68482, 0.014);
      ball.position.set(0, 0, -0.075);
      socket.add(ball);
      this.config.onTailMeshCreated(ball);

      const bow = new THREE.Group();
      const l = this.jellyMesh(new THREE.SphereGeometry(0.07, 12, 10), 0xff5c8a, 0xd43563, 0.01);
      l.scale.set(1.2, 0.75, 0.52);
      l.position.set(-0.07, 0, 0);
      const r = this.jellyMesh(new THREE.SphereGeometry(0.07, 12, 10), 0xff5c8a, 0xd43563, 0.01);
      r.scale.set(1.2, 0.75, 0.52);
      r.position.set(0.07, 0, 0);
      const c = this.jellyMesh(new THREE.SphereGeometry(0.036, 10, 10), 0xff85a6, 0xd43563, 0.008);
      bow.add(l, r, c);
      bow.position.set(0, 0.145, -0.105);
      bow.rotation.x = -0.35;
      socket.add(bow);
    } else if (id === 'long') {
      const longTail = new THREE.Group();
      const seg1 = this.jellyMesh(new THREE.CapsuleGeometry(0.085, 0.21, 10, 14), this.config.baseColorHex, 0xe68482, 0.013);
      seg1.position.set(0, -0.03, -0.12);
      seg1.rotation.x = Math.PI * 0.42;
      const tip = this.jellyMesh(new THREE.SphereGeometry(0.11, 14, 12), this.config.baseColorHex, 0xe68482, 0.013);
      tip.position.set(0, 0.04, -0.28);
      longTail.add(seg1, tip);
      socket.add(longTail);
      this.config.onTailMeshCreated(seg1);
      this.config.onTailMeshCreated(tip);
    }
  }
}
