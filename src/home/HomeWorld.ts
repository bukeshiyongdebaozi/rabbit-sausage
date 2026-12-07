import * as THREE from 'three';
import {
  BodyPartHit,
  CharacterMotionState,
  PlayableCharacter,
} from '../rabbit/CharacterTypes';
import { SoundManager } from '../audio/SoundManager';
import { createSimpleJellyToonMaterial } from '../rabbit/JellyToonMaterial';
import {
  GRID_SIZE,
  createHomeItemMesh,
  getHomeItemDef,
} from './HomeCatalog';

const HOME_STORAGE_KEY = 'fat_rabbit_home_blocks_v1';
const GRID_MIN = -6;
const GRID_MAX = 5; // 12 x 12 温馨庭院地块
const MAX_LEVEL_Y = 5;

export interface PlacedItemRecord {
  id: string;
  gx: number;
  gy: number;
  gz: number;
  rot: number; // 0, 1, 2, 3 (90 deg steps)
}

interface PlacedEntity extends PlacedItemRecord {
  key: string;
  group: THREE.Group;
  collider: THREE.Mesh;
  seamEdgeLines?: THREE.LineSegments;
}

type UndoEntry =
  | { kind: 'place'; record: PlacedItemRecord }
  | { kind: 'remove'; record: PlacedItemRecord }
  | { kind: 'snapshot'; records: PlacedItemRecord[] };

export type BuildToolMode = 'place' | 'remove';

export interface HomeInteractionFeedback {
  line: string;
  screenX: number;
  screenY: number;
}

/**
 * MC 风格现代家园建造引擎 + 兔子自由行走/跳跃/潜行物理
 */
export class HomeWorld {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly canvas: HTMLCanvasElement;
  private readonly character: PlayableCharacter;
  private readonly sound: SoundManager;
  private readonly onFeedback: (fb: HomeInteractionFeedback) => void;

  private readonly worldGroup = new THREE.Group();
  private readonly groundMesh: THREE.Mesh;
  private gridHelper!: THREE.GridHelper;
  private readonly placedMap = new Map<string, PlacedEntity>();
  private readonly undoStack: UndoEntry[] = [];
  private readonly buildTargets: THREE.Object3D[] = [];
  private readonly seamEdgeMat = new THREE.LineBasicMaterial({
    color: 0x6f5a66,
    transparent: true,
    opacity: 0.48,
  });

  // 建造预览虚影（仅编辑模式可见）
  private ghostGroup: THREE.Group | null = null;
  private removeBox: THREE.LineSegments;
  private selectedItemId = 'wall_cream';
  private buildRotation = 0;
  private editing = false; // 默认第三人称游玩模式，点「编辑家园」进入第一人称 MC 创造模式
  private active = true;
  private inventoryOpen = false;
  private editSnapshot: PlacedItemRecord[] = [];
  private onHotbarStep?: (delta: number) => void;
  private onHotbarIndex?: (idx: number) => void;
  private onToggleInventory?: () => void;

  // 第一人称 MC 编辑模式相机状态
  public readonly fpPos = new THREE.Vector3(2.4, 3.2, 5.8);
  public fpYaw = 0.35;
  public fpPitch = -0.32;
  private longPressTimer: number | null = null;
  private longPressFired = false;

  // 兔子家园操控（WASD / 摇杆 + Space 跳跃 + Shift 潜行 + 坐沙发/躺床）
  private readonly keys = new Set<string>();
  private playerPos = new THREE.Vector3(0, 0, 1.8);
  private playerVelY = 0;
  private playerYaw = 0;
  private grounded = true;
  private sneakButtonHeld = false;
  private posture: 'normal' | 'sit' | 'lie' = 'normal';
  private stickInput = { x: 0, y: 0 };
  private flyVertInput: -1 | 0 | 1 = 0;

  // 鼠标射线与镜头拖拽/双指缩放状态
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly activeTouches = new Map<number, { x: number; y: number }>();
  private lastPinchDist: number | null = null;
  private isPinching = false;
  private pointerDownPos = { x: 0, y: 0 };
  private pointerMoved = false;
  private isRightDrag = false;
  private isLeftDrag = false;
  private lastPointer = { x: 0, y: 0 };

  // 轨道相机参数（家园模式自由环绕缩放）
  public camYaw = 0.42;
  public camPitch = 0.48;
  public camDist = 11.5;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    canvas: HTMLCanvasElement,
    character: PlayableCharacter,
    sound: SoundManager,
    onFeedback: (fb: HomeInteractionFeedback) => void
  ) {
    this.scene = scene;
    this.camera = camera;
    this.canvas = canvas;
    this.character = character;
    this.sound = sound;
    this.onFeedback = onFeedback;

    this.scene.add(this.worldGroup);
    this.groundMesh = this.buildIslandEnvironment();
    this.buildTargets.push(this.groundMesh);

    // 拆除高亮框
    const boxGeo = new THREE.BoxGeometry(GRID_SIZE * 1.04, GRID_SIZE * 1.04, GRID_SIZE * 1.04);
    this.removeBox = new THREE.LineSegments(
      new THREE.EdgesGeometry(boxGeo),
      new THREE.LineBasicMaterial({ color: 0xff4757 })
    );
    this.removeBox.visible = false;
    this.worldGroup.add(this.removeBox);

    this.rebuildGhost();
    this.loadOrInitWorld();
    this.bindEvents();
  }

  private gridKey(gx: number, gy: number, gz: number): string {
    return `${gx},${gy},${gz}`;
  }

  private gridToWorld(gx: number, gy: number, gz: number): THREE.Vector3 {
    return new THREE.Vector3((gx + 0.5) * GRID_SIZE, gy * GRID_SIZE, (gz + 0.5) * GRID_SIZE);
  }

  private worldToGrid(x: number, y: number, z: number): { gx: number; gy: number; gz: number } {
    return {
      gx: Math.floor(x / GRID_SIZE),
      gy: Math.max(0, Math.floor(y / GRID_SIZE)),
      gz: Math.floor(z / GRID_SIZE),
    };
  }

  private buildIslandEnvironment(): THREE.Mesh {
    const span = (GRID_MAX - GRID_MIN + 1) * GRID_SIZE; // 14.4
    const grassMat = createSimpleJellyToonMaterial(0x9ce8a4, 0x72c97e);
    const grass = new THREE.Mesh(new THREE.BoxGeometry(span, 0.5, span), grassMat);
    grass.position.set(0, -0.25, 0);
    grass.receiveShadow = true;
    grass.userData.isGround = true;
    this.worldGroup.add(grass);

    // 浮空庭院柔和泥土底座
    const dirt = new THREE.Mesh(
      new THREE.BoxGeometry(span - 0.3, 1.2, span - 0.3),
      createSimpleJellyToonMaterial(0xe3b896, 0xc29370)
    );
    dirt.position.set(0, -1.1, 0);
    this.worldGroup.add(dirt);

    // 清爽淡白建造网格线（仅编辑模式显示）
    const gridHelper = new THREE.GridHelper(span, GRID_MAX - GRID_MIN + 1, 0xffffff, 0xffffff);
    gridHelper.position.set(0, 0.006, 0);
    const gMat = gridHelper.material as THREE.Material;
    gMat.transparent = true;
    gMat.opacity = 0.34;
    gridHelper.visible = false;
    this.gridHelper = gridHelper;
    this.worldGroup.add(gridHelper);

    // 飘浮在远空的果冻白云（不再放固定树，植物全部由玩家自由种植！）
    const cloudMat = createSimpleJellyToonMaterial(0xffffff, 0xe8f1ff);
    const cloudCoords: [number, number, number][] = [
      [-10, 8.5, -14],
      [11, 9.5, -12],
      [0, 10.5, -18],
    ];
    for (const [cx, cy, cz] of cloudCoords) {
      const cg = new THREE.Group();
      for (const [ox, oy, r] of [
        [0, 0, 1.1],
        [-0.95, -0.15, 0.8],
        [0.95, -0.1, 0.85],
      ] as [number, number, number][]) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), cloudMat);
        puff.position.set(ox, oy, 0);
        cg.add(puff);
      }
      cg.position.set(cx, cy, cz);
      this.worldGroup.add(cg);
    }

    return grass;
  }

  public setActive(active: boolean): void {
    this.active = active;
    if (!active) {
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.removeBox.visible = false;
      this.keys.clear();
      this.sneakButtonHeld = false;
    }
  }

  public setEditKeyCallbacks(cbs: {
    onHotbarStep: (delta: number) => void;
    onHotbarIndex: (idx: number) => void;
    onToggleInventory: () => void;
  }): void {
    this.onHotbarStep = cbs.onHotbarStep;
    this.onHotbarIndex = cbs.onHotbarIndex;
    this.onToggleInventory = cbs.onToggleInventory;
  }

  public setInventoryOpen(open: boolean): void {
    this.inventoryOpen = open;
    if (open) {
      this.keys.clear();
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock();
      }
    } else if (this.editing && window.matchMedia('(pointer: fine)').matches) {
      // 关闭背包后自动把鼠标重新锁定回屏幕准星！
      try {
        void this.canvas.requestPointerLock?.();
      } catch {
        // ignore
      }
    }
  }

  public setEditing(editing: boolean, save = true): void {
    if (editing && !this.editing) {
      // 进入第一人称编辑：拍快照以支持「不保存」撤销全部改动
      this.editSnapshot = this.exportRecords();
      this.editing = true;
      this.gridHelper.visible = true;
      this.character.root.visible = false;
      // 直接把相机放进兔子眼睛里（兔子隐形），朝向兔子正前方！
      this.fpPos.set(this.playerPos.x, this.playerPos.y + 1.62, this.playerPos.z);
      this.fpYaw = this.playerYaw + Math.PI;
      this.fpPitch = -0.12;
      // 桌面端自动锁定鼠标光标变成准星（纯正 MC 体验）
      if (window.matchMedia('(pointer: fine)').matches) {
        try {
          void this.canvas.requestPointerLock?.();
        } catch {
          // ignore
        }
      }
    } else if (!editing && this.editing) {
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock();
      }
      this.editing = false;
      this.gridHelper.visible = false;
      this.character.root.visible = true;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.removeBox.visible = false;
      this.clearLongPress();

      if (save) {
        this.saveWorld();
      } else {
        // 不保存：一键还原进入编辑前的快照
        this.restoreRecords(this.editSnapshot);
      }
    }
  }

  public isEditing(): boolean {
    return this.editing;
  }

  public exportRecords(): PlacedItemRecord[] {
    return Array.from(this.placedMap.values()).map((e) => ({
      id: e.id,
      gx: e.gx,
      gy: e.gy,
      gz: e.gz,
      rot: e.rot,
    }));
  }

  public restoreRecords(records: PlacedItemRecord[], save = false): void {
    for (const key of Array.from(this.placedMap.keys())) {
      this.removeBlockByKey(key, false);
    }
    this.undoStack.length = 0;
    for (const r of records) {
      this.placeBlock(r, false);
    }
    if (save) this.saveWorld();
  }

  public setToolMode(_mode: BuildToolMode): void {
    // 第一人称 MC 模式统一由左键销毁/右键放置（触屏长按销毁/点击放置）控制
  }

  public setSelectedItem(id: string): void {
    this.selectedItemId = id;
    this.rebuildGhost();
  }

  public getSelectedItem(): string {
    return this.selectedItemId;
  }

  public rotateSelection(): void {
    this.buildRotation = (this.buildRotation + 1) % 4;
    if (this.ghostGroup) {
      this.ghostGroup.rotation.y = (this.buildRotation * Math.PI) / 2;
    }
    this.sound.playPop();
  }

  public triggerJump(): void {
    if (!this.active) return;
    if (this.posture !== 'normal') {
      // 从沙发或床上直接跳起身
      this.posture = 'normal';
      this.playerVelY = 7.5;
      this.grounded = false;
      this.character.triggerSquash(2.6);
      this.sound.playJump();
      return;
    }
    if (!this.grounded) return;
    this.playerVelY = 10.4;
    this.grounded = false;
    this.character.triggerSquash(3.2);
    this.character.setExpression('happy_chill', 0.9);
    this.sound.playJump();
  }

  public setSneakHeld(held: boolean): void {
    this.sneakButtonHeld = held;
  }

  public setMoveStick(x: number, y: number): void {
    this.stickInput.x = x;
    this.stickInput.y = y;
  }

  public setFlyVertical(dir: -1 | 0 | 1): void {
    this.flyVertInput = dir;
  }

  private pushUndo(entry: UndoEntry): void {
    this.undoStack.push(entry);
    if (this.undoStack.length > 50) {
      this.undoStack.shift();
    }
  }

  public undoLast(): void {
    const entry = this.undoStack.pop();
    if (!entry) {
      this.sound.playSlide();
      return;
    }

    if (entry.kind === 'place') {
      const key = this.gridKey(entry.record.gx, entry.record.gy, entry.record.gz);
      if (this.placedMap.has(key)) {
        this.removeBlockByKey(key, false, false);
      }
    } else if (entry.kind === 'remove') {
      this.placeBlock(entry.record, false);
    } else if (entry.kind === 'snapshot') {
      this.restoreRecords(entry.records, false);
    }
    this.sound.playPop();
  }

  public clearAll(recordUndo = true): void {
    if (recordUndo && this.placedMap.size > 0) {
      this.pushUndo({ kind: 'snapshot', records: this.exportRecords() });
    }
    for (const key of Array.from(this.placedMap.keys())) {
      this.removeBlockByKey(key, false, false);
    }
    this.playerPos.set(0, 0, 1.8);
    this.playerVelY = 0;
    if (!this.editing) this.saveWorld();
    this.sound.playPop();
  }

  public loadStarterRoom(recordUndo = true): void {
    if (recordUndo && this.placedMap.size > 0) {
      this.pushUndo({ kind: 'snapshot', records: this.exportRecords() });
    }
    this.clearAll(false);
    const starter: PlacedItemRecord[] = [];
    // 5x5 现代温馨原木地板
    for (let gx = -3; gx <= 1; gx++) {
      for (let gz = -3; gz <= 1; gz++) {
        starter.push({ id: 'floor_wood', gx, gy: 0, gz, rot: 0 });
      }
    }
    // 后墙 + 落地玻璃窗（两层高）
    for (let gx = -3; gx <= 1; gx++) {
      const id = gx === -1 || gx === 0 ? 'glass_window' : 'wall_cream';
      starter.push({ id, gx, gy: 1, gz: -3, rot: 0 });
      starter.push({ id, gx, gy: 2, gz: -3, rot: 0 });
    }
    // 左侧墙
    for (let gz = -2; gz <= 0; gz++) {
      starter.push({ id: 'wall_cream', gx: -3, gy: 1, gz, rot: 0 });
      starter.push({ id: 'wall_cream', gx: -3, gy: 2, gz, rot: 0 });
    }
    // 现代家具布置
    starter.push({ id: 'sofa', gx: -1, gy: 1, gz: -2, rot: 0 });
    starter.push({ id: 'coffee_table', gx: -1, gy: 1, gz: -1, rot: 0 });
    starter.push({ id: 'rug_pastel', gx: 0, gy: 1, gz: -1, rot: 0 });
    starter.push({ id: 'desk_pc', gx: -2, gy: 1, gz: -1, rot: 1 });
    starter.push({ id: 'lamp', gx: 1, gy: 1, gz: -2, rot: 0 });
    starter.push({ id: 'plant', gx: 1, gy: 1, gz: 0, rot: 0 });
    starter.push({ id: 'bookshelf', gx: -2, gy: 1, gz: -2, rot: 0 });

    for (const rec of starter) {
      this.placeBlock(rec, false);
    }
    this.playerPos.set(0.6, 0.2, 1.5);
    this.playerVelY = 0;
    this.saveWorld();
  }

  public getPlayerPosition(): THREE.Vector3 {
    return this.playerPos;
  }

  public placeCharacterAtShowcase(): void {
    this.character.root.position.set(0, 0, 0);
  }

  public syncCharacterToHome(): void {
    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;
  }

  private rebuildGhost(): void {
    if (this.ghostGroup) {
      this.worldGroup.remove(this.ghostGroup);
    }
    const g = createHomeItemMesh(this.selectedItemId);
    g.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = false;
        m.receiveShadow = false;
        m.material = new THREE.MeshBasicMaterial({
          color: 0x60a5fa,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        });
      }
    });
    g.rotation.y = (this.buildRotation * Math.PI) / 2;
    g.visible = false;
    this.ghostGroup = g;
    this.worldGroup.add(g);
  }

  private placeBlock(rec: PlacedItemRecord, recordUndo = true): boolean {
    if (
      rec.gx < GRID_MIN ||
      rec.gx > GRID_MAX ||
      rec.gz < GRID_MIN ||
      rec.gz > GRID_MAX ||
      rec.gy < 0 ||
      rec.gy > MAX_LEVEL_Y
    ) {
      return false;
    }
    const key = this.gridKey(rec.gx, rec.gy, rec.gz);
    if (this.placedMap.has(key)) return false;

    const group = createHomeItemMesh(rec.id);
    const pos = this.gridToWorld(rec.gx, rec.gy, rec.gz);
    // 如果下方有已放置方块，严格贴紧其顶面（避免薄地板上的二层墙体浮空）
    if (rec.gy > 0) {
      const below = this.placedMap.get(this.gridKey(rec.gx, rec.gy - 1, rec.gz));
      if (below) {
        const belowDef = getHomeItemDef(below.id);
        pos.y = below.group.position.y + belowDef.supportHeight;
      }
    }
    group.position.copy(pos);
    group.rotation.y = (rec.rot * Math.PI) / 2;

    const def = getHomeItemDef(rec.id);
    const colH = Math.max(0.18, def.supportHeight);
    const fpZ = def.footprint?.[1] ?? 1;
    const collider = new THREE.Mesh(
      new THREE.BoxGeometry(GRID_SIZE, colH, GRID_SIZE * fpZ),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    collider.position.set(0, colH / 2, fpZ > 1 ? ((fpZ - 1) * GRID_SIZE) / 2 : 0);
    collider.userData.blockKey = key;
    group.add(collider);

    this.worldGroup.add(group);
    this.buildTargets.push(collider);
    this.placedMap.set(key, { ...rec, key, group, collider });
    this.refreshNeighborhoodSeams(rec.gx, rec.gy, rec.gz);
    if (recordUndo) {
      this.pushUndo({ kind: 'place', record: { ...rec } });
    }
    return true;
  }

  private removeBlockByKey(key: string, save = true, recordUndo = false): void {
    const ent = this.placedMap.get(key);
    if (!ent) return;
    const snapshot: PlacedItemRecord = {
      id: ent.id,
      gx: ent.gx,
      gy: ent.gy,
      gz: ent.gz,
      rot: ent.rot,
    };
    const { gx, gy, gz } = ent;
    this.worldGroup.remove(ent.group);
    const idx = this.buildTargets.indexOf(ent.collider);
    if (idx >= 0) this.buildTargets.splice(idx, 1);
    this.placedMap.delete(key);
    this.refreshNeighborhoodSeams(gx, gy, gz);
    if (recordUndo) {
      this.pushUndo({ kind: 'remove', record: snapshot });
    }
    if (save) this.saveWorld();
  }

  /**
   * 刷新指定坐标周围 3x3x3 邻域的同种无缝方块轮廓线：
   * 同种方块平接处彻底无接缝，只在整体外凸棱和内凹转角处绘制精致轮廓线！
   */
  private refreshNeighborhoodSeams(cx: number, cy: number, cz: number): void {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const ent = this.placedMap.get(this.gridKey(cx + dx, cy + dy, cz + dz));
          if (ent) this.rebuildEntitySeamEdges(ent);
        }
      }
    }
  }

  private rebuildEntitySeamEdges(ent: PlacedEntity): void {
    const def = getHomeItemDef(ent.id);
    if (!def.seamless) return;

    if (ent.seamEdgeLines) {
      ent.group.remove(ent.seamEdgeLines);
      ent.seamEdgeLines.geometry.dispose();
      ent.seamEdgeLines = undefined;
    }

    const halfX = GRID_SIZE / 2;
    const halfZ = GRID_SIZE / 2;
    const h = def.supportHeight;
    const { gx, gy, gz, id } = ent;
    const hasSame = (ox: number, oy: number, oz: number): boolean => {
      const n = this.placedMap.get(this.gridKey(gx + ox, gy + oy, gz + oz));
      return !!n && n.id === id;
    };

    const pts: number[] = [];
    const pushSeg = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
      pts.push(x1, y1, z1, x2, y2, z2);
    };

    // 12 条立方体棱：检查相邻两个正交面方向 (d1, d2) 与斜对角 (d1+d2)
    // 仅在外凸轮廓棱 (!s1 && !s2) 或 L 形内转角 (s1 && s2 && !s12) 时绘制！
    const shouldDraw = (
      d1: [number, number, number],
      d2: [number, number, number]
    ): boolean => {
      const s1 = hasSame(d1[0], d1[1], d1[2]);
      const s2 = hasSame(d2[0], d2[1], d2[2]);
      if (!s1 && !s2) return true;
      if (s1 && s2 && !hasSame(d1[0] + d2[0], d1[1] + d2[1], d1[2] + d2[2])) return true;
      return false;
    };

    // 4 条沿 X 轴的水平棱 (sy in {0, 1}, sz in {-1, 1})
    for (const sy of [-1, 1] as const) {
      const y = sy < 0 ? 0.002 : h + 0.002;
      for (const sz of [-1, 1] as const) {
        if (shouldDraw([0, sy, 0], [0, 0, sz])) {
          pushSeg(-halfX, y, sz * halfZ, halfX, y, sz * halfZ);
        }
      }
    }

    // 4 条沿 Z 轴的水平棱 (sy in {-1, 1}, sx in {-1, 1})
    for (const sy of [-1, 1] as const) {
      const y = sy < 0 ? 0.002 : h + 0.002;
      for (const sx of [-1, 1] as const) {
        if (shouldDraw([0, sy, 0], [sx, 0, 0])) {
          pushSeg(sx * halfX, y, -halfZ, sx * halfX, y, halfZ);
        }
      }
    }

    // 4 条沿 Y 轴的竖直棱 (sx in {-1, 1}, sz in {-1, 1})
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        if (shouldDraw([sx, 0, 0], [0, 0, sz])) {
          pushSeg(sx * halfX, 0, sz * halfZ, sx * halfX, h, sz * halfZ);
        }
      }
    }

    if (pts.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const lines = new THREE.LineSegments(geo, this.seamEdgeMat);
      ent.group.add(lines);
      ent.seamEdgeLines = lines;
    }
  }

  private saveWorld(): void {
    const list: PlacedItemRecord[] = Array.from(this.placedMap.values()).map((e) => ({
      id: e.id,
      gx: e.gx,
      gy: e.gy,
      gz: e.gz,
      rot: e.rot,
    }));
    try {
      localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify(list));
    } catch {
      // ignore
    }
  }

  private loadOrInitWorld(): void {
    try {
      const raw = localStorage.getItem(HOME_STORAGE_KEY);
      if (raw) {
        const list = JSON.parse(raw) as PlacedItemRecord[];
        if (Array.isArray(list) && list.length > 0) {
          list.forEach((r) => this.placeBlock(r, false));
          return;
        }
      }
    } catch {
      // ignore
    }
    this.loadStarterRoom();
  }

  /** 检查某个实体是否覆盖指定网格 (gx, gz)（支持 1x2 双格大床） */
  private entityCoversGrid(ent: PlacedEntity, gx: number, gz: number): boolean {
    if (ent.gx === gx && ent.gz === gz) return true;
    const def = getHomeItemDef(ent.id);
    if (def.footprint && def.footprint[1] === 2) {
      // rot: 0 -> +Z, 1 -> +X, 2 -> -Z, 3 -> -X
      const dx = ent.rot === 1 ? 1 : ent.rot === 3 ? -1 : 0;
      const dz = ent.rot === 0 ? 1 : ent.rot === 2 ? -1 : 0;
      return ent.gx + dx === gx && ent.gz + dz === gz;
    }
    return false;
  }

  /** 计算指定世界 (x, z) 坐标下、低于当前脚底高度 + stepHeight 的最高可站立支撑面 Y */
  private getGroundHeightAt(x: number, z: number, currentY: number): number {
    const halfSpan = ((GRID_MAX - GRID_MIN + 1) * GRID_SIZE) / 2;
    if (Math.abs(x) > halfSpan - 0.35 || Math.abs(z) > halfSpan - 0.35) {
      return -10;
    }

    const gx = Math.floor(x / GRID_SIZE);
    const gz = Math.floor(z / GRID_SIZE);
    let maxSupport = 0;

    for (const ent of this.placedMap.values()) {
      if (!this.entityCoversGrid(ent, gx, gz)) continue;
      const def = getHomeItemDef(ent.id);

      // 楼梯：按局部坡度连续计算脚底高度，不用跳跃即可丝滑走上二楼/三楼！
      if (ent.id === 'stairs_wood') {
        const dx = x - ent.group.position.x;
        const dz = z - ent.group.position.z;
        const rotY = (ent.rot * Math.PI) / 2;
        // 将世界偏移反旋回楼梯局部坐标系（局部 +Z 低，-Z 高）
        const localZ = -dx * Math.sin(rotY) + dz * Math.cos(rotY);
        const t = THREE.MathUtils.clamp((GRID_SIZE / 2 - localZ) / GRID_SIZE, 0, 1);
        const stairY = ent.group.position.y + t * GRID_SIZE;
        if (stairY <= currentY + 0.55) {
          maxSupport = Math.max(maxSupport, stairY);
        }
        continue;
      }

      const topY = ent.group.position.y + def.supportHeight;
      if (topY <= currentY + 0.42) {
        maxSupport = Math.max(maxSupport, topY);
      }
    }
    return maxSupport;
  }

  /** 检查水平移动目标点是否撞到高于脚底 0.42m 的实心墙体 */
  private isBlockedHorizontally(x: number, z: number, currentY: number): boolean {
    const halfSpan = ((GRID_MAX - GRID_MIN + 1) * GRID_SIZE) / 2;
    if (Math.abs(x) > halfSpan - 0.42 || Math.abs(z) > halfSpan - 0.42) {
      return true;
    }

    const gx = Math.floor(x / GRID_SIZE);
    const gz = Math.floor(z / GRID_SIZE);
    for (const ent of this.placedMap.values()) {
      if (!this.entityCoversGrid(ent, gx, gz)) continue;
      const def = getHomeItemDef(ent.id);
      if (!def.solid) continue;
      const botY = ent.group.position.y;
      const topY = botY + def.supportHeight;
      if (topY > currentY + 0.42 && botY < currentY + 1.85) {
        return true;
      }
    }
    return false;
  }

  public update(dt: number): { state: CharacterMotionState; speed: number } {
    if (!this.active) {
      return { state: 'idle', speed: 0 };
    }

    const safeDt = Math.min(dt, 0.05);

    // 第一人称 MC 创造模式：WASD/摇杆 水平飞行 + Space/上升按钮 升 + Shift/下降按钮 降
    if (this.editing) {
      if (this.inventoryOpen) {
        return { state: 'idle', speed: 0 };
      }
      let mf = -this.stickInput.y;
      let mr = this.stickInput.x;
      let my: number = this.flyVertInput;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mf += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mf -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mr += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mr -= 1;
      if (this.keys.has('Space')) my += 1;
      if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyC')) my -= 1;

      const flySpeed = 7.2;
      if (Math.hypot(mf, mr) > 0.05) {
        const fwd = new THREE.Vector3(-Math.sin(this.fpYaw), 0, -Math.cos(this.fpYaw));
        const rgt = new THREE.Vector3(Math.cos(this.fpYaw), 0, -Math.sin(this.fpYaw));
        const move = new THREE.Vector3().addScaledVector(fwd, mf).addScaledVector(rgt, mr);
        if (move.length() > 1) move.normalize();
        this.fpPos.addScaledVector(move, flySpeed * safeDt);
      }
      if (my !== 0) {
        this.fpPos.y += THREE.MathUtils.clamp(my, -1, 1) * 5.8 * safeDt;
      }
      this.fpPos.x = THREE.MathUtils.clamp(this.fpPos.x, -15, 15);
      this.fpPos.z = THREE.MathUtils.clamp(this.fpPos.z, -15, 15);
      this.fpPos.y = THREE.MathUtils.clamp(this.fpPos.y, 1.1, 14);

      // 锁定鼠标或触屏设备：每帧实时以屏幕正中央十字准星更新放置预览与高亮框（所见即所得！）
      const isCoarse = window.matchMedia('(pointer: coarse)').matches;
      if (document.pointerLockElement === this.canvas || isCoarse) {
        this.updateHoverPreview(window.innerWidth * 0.5, window.innerHeight * 0.5);
      }
      return { state: 'idle', speed: 0 };
    }

    const sneaking =
      this.sneakButtonHeld ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.keys.has('KeyC');

    // 根据相机朝向计算水平移动向量（兼容键盘 WASD + 手机虚拟摇杆）
    let moveForward = -this.stickInput.y;
    let moveRight = this.stickInput.x;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

    // 一旦主动移动，自动从坐/躺姿势起身
    if (Math.hypot(moveForward, moveRight) > 0.12 && this.posture !== 'normal') {
      this.posture = 'normal';
    }

    // 保持坐沙发/躺床姿势
    if (this.posture !== 'normal') {
      this.character.root.position.copy(this.playerPos);
      this.character.root.rotation.y = this.playerYaw;
      return { state: this.posture, speed: 0 };
    }

    let movingSpeed = 0;
    if (Math.hypot(moveForward, moveRight) > 0.05) {
      const forward = new THREE.Vector3(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
      const right = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
      const dir = new THREE.Vector3()
        .addScaledVector(forward, moveForward)
        .addScaledVector(right, moveRight);
      const mag = Math.min(1, dir.length());
      dir.normalize();

      const speed = (sneaking ? 2.4 : 5.2) * mag;
      movingSpeed = speed;
      const nextX = this.playerPos.x + dir.x * speed * safeDt;
      const nextZ = this.playerPos.z + dir.z * speed * safeDt;

      // MC 潜行防掉落：如果正在潜行且下一步脚下高度明显变低，阻止走出去
      const curGround = this.getGroundHeightAt(this.playerPos.x, this.playerPos.z, this.playerPos.y);
      const canStepX =
        !this.isBlockedHorizontally(nextX, this.playerPos.z, this.playerPos.y) &&
        (!sneaking || this.getGroundHeightAt(nextX, this.playerPos.z, this.playerPos.y) >= curGround - 0.25);
      const canStepZ =
        !this.isBlockedHorizontally(this.playerPos.x, nextZ, this.playerPos.y) &&
        (!sneaking || this.getGroundHeightAt(this.playerPos.x, nextZ, this.playerPos.y) >= curGround - 0.25);

      if (canStepX) this.playerPos.x = nextX;
      if (canStepZ) this.playerPos.z = nextZ;

      const targetYaw = Math.atan2(dir.x, dir.z);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(safeDt * 14, 1);
    }

    // 垂直跳跃与落地支撑物理
    const supportY = Math.max(0, this.getGroundHeightAt(this.playerPos.x, this.playerPos.z, this.playerPos.y));
    this.playerVelY += -27 * safeDt;
    this.playerPos.y += this.playerVelY * safeDt;

    if (this.playerPos.y <= supportY) {
      if (!this.grounded && this.playerVelY < -3) {
        this.character.triggerSquash(-2.4);
      }
      this.playerPos.y = supportY;
      this.playerVelY = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    this.character.root.position.copy(this.playerPos);
    this.character.root.rotation.y = this.playerYaw;

    let motionState: CharacterMotionState = 'idle';
    if (!this.grounded) {
      motionState = 'jump';
    } else if (sneaking) {
      motionState = 'sneak';
    } else if (movingSpeed > 0.1) {
      motionState = 'walk';
    }
    return { state: motionState, speed: movingSpeed };
  }

  private getHoverPlacement(clientX: number, clientY: number): {
    placeCoord?: { gx: number; gy: number; gz: number; worldY: number };
    hitKey?: string;
  } {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const hits = this.raycaster.intersectObjects(this.buildTargets, false);
    if (hits.length === 0) return {};

    const hit = hits[0];
    const hitKey = hit.object.userData.blockKey as string | undefined;

    if (hit.object.userData.isGround) {
      const c = this.worldToGrid(hit.point.x, 0.01, hit.point.z);
      return { placeCoord: { gx: c.gx, gy: 0, gz: c.gz, worldY: 0 } };
    }

    if (hitKey) {
      const ent = this.placedMap.get(hitKey);
      if (!ent) return { hitKey };
      const normal = hit.face?.normal.clone() ?? new THREE.Vector3(0, 1, 0);
      normal.transformDirection(hit.object.matrixWorld).round();
      const nx = ent.gx + Math.round(normal.x);
      const ny = ent.gy + Math.round(normal.y);
      const nz = ent.gz + Math.round(normal.z);

      // 计算预览实际 Y：贴紧下方方块顶面
      let worldY = ny * GRID_SIZE;
      if (normal.y > 0.5) {
        const belowDef = getHomeItemDef(ent.id);
        worldY = ent.group.position.y + belowDef.supportHeight;
      } else if (ny > 0) {
        const below = this.placedMap.get(this.gridKey(nx, ny - 1, nz));
        if (below) {
          worldY = below.group.position.y + getHomeItemDef(below.id).supportHeight;
        }
      }
      return { placeCoord: { gx: nx, gy: ny, gz: nz, worldY }, hitKey };
    }
    return {};
  }

  private updateHoverPreview(clientX: number, clientY: number): void {
    if (!this.active || !this.editing) {
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.removeBox.visible = false;
      return;
    }

    const res = this.getHoverPlacement(clientX, clientY);

    // MC 双高亮：同时用细框标出当前指向可销毁方块，并用蓝色半透明虚影标出右键放置位置
    if (res.hitKey) {
      const ent = this.placedMap.get(res.hitKey);
      if (ent) {
        this.removeBox.position.set(
          ent.group.position.x,
          ent.group.position.y + GRID_SIZE * 0.5,
          ent.group.position.z
        );
        this.removeBox.visible = true;
      } else {
        this.removeBox.visible = false;
      }
    } else {
      this.removeBox.visible = false;
    }

    if (this.ghostGroup && res.placeCoord) {
      const { gx, gy, gz, worldY } = res.placeCoord;
      if (gx >= GRID_MIN && gx <= GRID_MAX && gz >= GRID_MIN && gz <= GRID_MAX && gy >= 0 && gy <= MAX_LEVEL_Y) {
        const wpos = this.gridToWorld(gx, gy, gz);
        this.ghostGroup.position.set(wpos.x, worldY, wpos.z);
        this.ghostGroup.visible = !this.placedMap.has(this.gridKey(gx, gy, gz));
        return;
      }
    }
    if (this.ghostGroup) this.ghostGroup.visible = false;
  }

  private destroyAt(clientX: number, clientY: number): void {
    const res = this.getHoverPlacement(clientX, clientY);
    if (res.hitKey) {
      this.removeBlockByKey(res.hitKey, false, true);
      this.sound.playSlide();
      this.updateHoverPreview(clientX, clientY);
    }
  }

  private placeAt(clientX: number, clientY: number): void {
    const res = this.getHoverPlacement(clientX, clientY);
    if (res.placeCoord) {
      const ok = this.placeBlock(
        {
          id: this.selectedItemId,
          gx: res.placeCoord.gx,
          gy: res.placeCoord.gy,
          gz: res.placeCoord.gz,
          rot: this.buildRotation,
        },
        true
      );
      if (ok) {
        this.sound.playPop();
        this.updateHoverPreview(clientX, clientY);
      }
    }
  }

  private clearLongPress(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  private handlePlayModeClick(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // 1. 先检测是否点击了可互动家具（床/沙发/椅子/豆袋/浴缸，左键右键均可触发！）
    const furHits = this.raycaster.intersectObjects(this.buildTargets, false);
    if (furHits.length > 0) {
      const hitKey = furHits[0].object.userData.blockKey as string | undefined;
      if (hitKey) {
        const ent = this.placedMap.get(hitKey);
        if (ent) {
          const def = getHomeItemDef(ent.id);
          if (def.interact === 'lie') {
            // 脚底往前移半格 (1.86)，仰躺后头顶正好严丝合缝枕在床头枕头上！
            const rotY = (ent.rot * Math.PI) / 2;
            const fwdX = Math.sin(rotY);
            const fwdZ = Math.cos(rotY);
            this.playerPos.set(
              ent.group.position.x + fwdX * 1.86,
              ent.group.position.y + def.supportHeight,
              ent.group.position.z + fwdZ * 1.86
            );
            this.playerYaw = rotY;
            this.playerVelY = 0;
            this.posture = 'lie';
            this.sound.playHappy();
            this.character.setExpression('tired', 0);
            this.onFeedback({ line: '已躺平，勿 cue。', screenX: clientX, screenY: clientY });
            return;
          }
          if (def.interact === 'sit') {
            // 针对不同家具精确对齐坐/泡位置：浴缸居中下沉泡进水里，豆袋/餐椅/沙发适当往前不穿靠背
            const rotY = (ent.rot * Math.PI) / 2;
            const fwdX = Math.sin(rotY);
            const fwdZ = Math.cos(rotY);
            const isBath = ent.id === 'bathtub';
            const fwdOffset = isBath ? 0.52 : ent.id === 'chair' ? 0.19 : ent.id === 'beanbag' ? 0.18 : 0.17;
            const sitY = isBath
              ? ent.group.position.y + 0.06
              : ent.group.position.y + Math.max(0.18, def.supportHeight - 0.14);
            this.playerPos.set(
              ent.group.position.x + fwdX * fwdOffset,
              sitY,
              ent.group.position.z + fwdZ * fwdOffset
            );
            this.playerYaw = rotY;
            this.playerVelY = 0;
            this.posture = 'sit';
            this.sound.playBoing(1.05);
            this.character.triggerSquash(-2.2);
            this.character.setExpression('happy_chill', 2.4);
            this.onFeedback({
              line: ent.id === 'bathtub' ? '泡个暖水澡…' : '坐下了，不想上班。',
              screenX: clientX,
              screenY: clientY,
            });
            return;
          }
        }
      }
    }

    // 2. 否则检测是否直接点击兔子本身进行戳一戳互动
    const rabbitHits = this.raycaster.intersectObjects(this.character.hitTargets, false);
    if (rabbitHits.length > 0) {
      const hit = rabbitHits[0];
      const localPt = this.character.root.worldToLocal(hit.point.clone());
      const part: BodyPartHit =
        (hit.object.userData.hitPart as BodyPartHit | undefined) ??
        (localPt.y > 1.82 ? 'ear' : localPt.y > 1.38 ? 'head' : 'belly');
      const r = this.character.reactToHit(part, localPt);
      if (r.mood === 'happy') this.sound.playHappy();
      else this.sound.playBoing();
      this.onFeedback({ line: r.line, screenX: clientX, screenY: clientY });
    }
  }

  private bindEvents(): void {
    // 兜底保护：只要不在第一人称编辑态，绝不允许鼠标处于锁定状态
    document.addEventListener('pointerlockchange', () => {
      if (!this.editing && document.pointerLockElement === this.canvas) {
        document.exitPointerLock();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (!this.active) return;

      // 编辑模式下按 E 开关背包
      if (e.code === 'KeyE' && this.editing) {
        e.preventDefault();
        this.onToggleInventory?.();
        return;
      }

      if (this.inventoryOpen) return;

      this.keys.add(e.code);
      if (e.code === 'Space') {
        e.preventDefault();
        if (!this.editing) this.triggerJump();
      } else if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey) && this.editing) {
        e.preventDefault();
        this.undoLast();
      } else if (e.code === 'KeyR' && this.editing) {
        this.rotateSelection();
      } else if (e.code === 'KeyF' && this.editing) {
        if (document.pointerLockElement === this.canvas) {
          document.exitPointerLock();
        } else {
          void this.canvas.requestPointerLock?.();
        }
      } else if (this.editing && e.code.startsWith('Digit')) {
        const num = parseInt(e.code.replace('Digit', ''), 10);
        if (num >= 1 && num <= 9) {
          this.onHotbarIndex?.(num - 1);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      if (this.active) e.preventDefault();
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || this.inventoryOpen) return;

      // 多指触控追踪（支持家园游玩模式双指捏合缩放，且不干扰左下角摇杆/右下角跳跃）
      if (e.pointerType === 'touch') {
        this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.activeTouches.size >= 2) {
          this.isPinching = true;
          this.pointerMoved = true;
          this.clearLongPress();
          const pts = Array.from(this.activeTouches.values());
          this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          return;
        }
      }

      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.pointerMoved = false;
      this.longPressFired = false;

      // 桌面端第一人称编辑模式：
      // - 若已锁定指针：左键销毁准星目标，右键放置到准星目标
      // - 若按 ESC 解锁了指针：左键点画布立即重新锁定鼠标变成准星！
      if (this.editing && e.pointerType !== 'touch') {
        if (document.pointerLockElement === this.canvas) {
          const cx = window.innerWidth * 0.5;
          const cy = window.innerHeight * 0.5;
          if (e.button === 0) this.destroyAt(cx, cy);
          else if (e.button === 2) this.placeAt(cx, cy);
          return;
        } else if (e.button === 0) {
          try {
            void this.canvas.requestPointerLock?.();
          } catch {
            // ignore
          }
          return;
        }
      }

      if (e.button === 2) {
        this.isRightDrag = true;
      } else if (e.button === 0) {
        this.isLeftDrag = true;
        // 移动端触屏编辑模式：长按 >= 420ms 销毁屏幕正中央准星所指方块（所见即所得！）
        if (this.editing && e.pointerType === 'touch') {
          this.clearLongPress();
          this.longPressTimer = window.setTimeout(() => {
            if (!this.pointerMoved && !this.isPinching && this.isLeftDrag && this.editing) {
              this.longPressFired = true;
              this.destroyAt(window.innerWidth * 0.5, window.innerHeight * 0.5);
              if (navigator.vibrate) navigator.vibrate(25);
            }
          }, 420);
        }
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.active) return;

      // 双指捏合缩放家园镜头
      if (e.pointerType === 'touch' && this.activeTouches.has(e.pointerId)) {
        this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.activeTouches.size >= 2 && !this.editing) {
          const pts = Array.from(this.activeTouches.values());
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (this.lastPinchDist !== null) {
            const delta = this.lastPinchDist - dist;
            this.camDist = THREE.MathUtils.clamp(this.camDist + delta * 0.032, 5.5, 22);
          }
          this.lastPinchDist = dist;
          return;
        }
      }

      // Pointer Lock 沉浸第一人称鼠标转向
      if (this.editing && document.pointerLockElement === this.canvas) {
        this.fpYaw -= e.movementX * 0.0024;
        this.fpPitch = THREE.MathUtils.clamp(this.fpPitch - e.movementY * 0.0024, -1.35, 1.35);
        return;
      }

      if (this.isPinching) return;

      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer = { x: e.clientX, y: e.clientY };

      if (this.isRightDrag || this.isLeftDrag) {
        if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 7) {
          this.pointerMoved = true;
          this.clearLongPress();
        }
        if (this.pointerMoved) {
          if (this.editing) {
            this.fpYaw -= dx * 0.0055;
            this.fpPitch = THREE.MathUtils.clamp(this.fpPitch - dy * 0.005, -1.35, 1.35);
          } else {
            this.camYaw -= dx * 0.008;
            this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.006, 0.18, 1.18);
          }
        }
      } else if (this.editing) {
        this.updateHoverPreview(e.clientX, e.clientY);
      }
    });

    const handlePointerEnd = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        this.activeTouches.delete(e.pointerId);
        if (this.activeTouches.size < 2) {
          this.lastPinchDist = null;
        }
        if (this.activeTouches.size === 0) {
          this.isPinching = false;
        }
      }

      if (!this.active) return;
      this.clearLongPress();

      if (this.editing && document.pointerLockElement === this.canvas) {
        return;
      }

      const wasRight = this.isRightDrag;
      const wasLeft = this.isLeftDrag;
      if (this.activeTouches.size === 0) {
        this.isRightDrag = false;
        this.isLeftDrag = false;
      }

      if (!this.pointerMoved && !this.longPressFired && !this.isPinching) {
        if (!this.editing) {
          // 游玩模式下无论左键还是右键点击床/沙发，都能直接躺下或坐下！
          if (wasLeft || wasRight) this.handlePlayModeClick(e.clientX, e.clientY);
          return;
        }
        // 第一人称编辑模式：
        // - 移动端触屏：短按点击 = 精准放置到屏幕中央十字准星位置！
        // - 桌面端鼠标：左键 = 销毁，右键 = 放置
        if (e.pointerType === 'touch') {
          this.placeAt(window.innerWidth * 0.5, window.innerHeight * 0.5);
        } else if (wasLeft) {
          this.destroyAt(e.clientX, e.clientY);
        } else if (wasRight) {
          this.placeAt(e.clientX, e.clientY);
        }
      }
    };

    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.active || this.inventoryOpen) return;
        e.preventDefault();
        if (this.editing) {
          // 编辑模式滚轮直接切换 1~9 快捷栏物品（锁定鼠标时也丝滑可用！）
          const dir = e.deltaY > 0 ? 1 : -1;
          this.onHotbarStep?.(dir);
        } else {
          this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.008, 5.5, 22);
        }
      },
      { passive: false }
    );
  }
}
