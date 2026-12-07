import { OutfitSelection } from '../rabbit/CharacterTypes';
import { DEFAULT_OUTFIT, WARDROBE_CATALOG } from '../rabbit/Wardrobe';
import { HOME_CATALOG, HomeItemCategory, getHomeItemDef } from '../home/HomeCatalog';

export type AppMode = 'home' | 'squish' | 'wardrobe';

export interface UIHandlers {
  onSwitchMode: (mode: AppMode) => void;
  onToggleMute: () => boolean;
  // 家园建造（保存 / 不保存 / 背包开关）
  onBeginEditHome: () => void;
  onFinishEditHome: (save: boolean) => void;
  onSelectHomeItem: (id: string) => void;
  onInventoryOpenChange: (open: boolean) => void;
  onRotateBlock: () => void;
  onUndoBlock: () => void;
  onLoadStarter: () => void;
  onClearHome: () => void;
  onJump: () => void;
  onSneakChange: (held: boolean) => void;
  onMoveStick: (x: number, y: number) => void;
  onFlyVertical: (dir: -1 | 0 | 1) => void;
  // 存档数据管理
  onExportData: () => void;
  onImportData: (jsonText: string) => boolean;
  onClearAllData: () => void;
  // 捏捏甩兔肠
  onFlatten: () => void;
  onNoodle: () => void;
  onWhipFling: () => void;
  // 换装（实时预览 + 保存/不保存/清空）
  onPreviewOutfit: (outfit: OutfitSelection) => void;
  onFinishWardrobe: (save: boolean) => void;
  onWardrobeTabChange: (slot: keyof OutfitSelection) => void;
}

const SLOT_LABELS: Record<keyof OutfitSelection, string> = {
  head: '头饰',
  face: '面饰',
  body: '服装',
  back: '背饰',
  hand: '手持',
  tail: '尾巴',
};

const HOTBAR_STORAGE_KEY = 'fat_rabbit_hotbar_v1';
const DEFAULT_HOTBAR: string[] = [
  'wall_cream',
  'floor_wood',
  'glass_window',
  'roof_warm',
  'sofa',
  'bed',
  'desk_pc',
  'plant',
  'lamp',
];

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export class UIManager {
  private readonly root: HTMLElement;
  private readonly handlers: UIHandlers;
  private readonly fxLayer: HTMLElement;

  private mode: AppMode = 'home';
  private muted = false;

  // 家园 9 格快捷栏 + E 键背包 + 弹窗状态
  private isEditingHome = false;
  private inventoryOpen = false;
  private dataModalOpen = false;
  private helpModalOpen = false;
  private installModalOpen = false;
  private deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
  private confirmClearStep = false;
  private isPortraitMobile = false;
  private isFullscreen = false;
  private mobileSneakActive = false;
  private inventoryFilter: 'all' | HomeItemCategory = 'all';
  private hotbar: string[] = [...DEFAULT_HOTBAR];
  private activeSlot = 0;

  // 衣橱状态
  private activeTab: keyof OutfitSelection = 'body';
  private outfit: OutfitSelection = { ...DEFAULT_OUTFIT };

  constructor(root: HTMLElement, initialOutfit: OutfitSelection, handlers: UIHandlers) {
    this.root = root;
    this.outfit = { ...initialOutfit };
    this.handlers = handlers;
    this.hotbar = this.loadHotbar();

    this.fxLayer = document.createElement('div');
    this.fxLayer.style.position = 'fixed';
    this.fxLayer.style.inset = '0';
    this.fxLayer.style.pointerEvents = 'none';
    document.body.appendChild(this.fxLayer);

    this.checkOrientation();
    window.addEventListener('resize', () => this.checkOrientation());
    window.addEventListener('orientationchange', () => this.checkOrientation());
    document.addEventListener('fullscreenchange', () => {
      this.isFullscreen = !!document.fullscreenElement;
      this.render();
    });
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e as BeforeInstallPromptEvent;
      this.render();
    });

    this.render();
  }

  private checkOrientation(): void {
    const isCoarse = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    const next = isCoarse && window.innerHeight > window.innerWidth && window.innerWidth < 900;
    if (next !== this.isPortraitMobile) {
      this.isPortraitMobile = next;
      this.render();
    }
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
        const ori = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
        if (ori && typeof ori.lock === 'function') {
          await ori.lock('landscape').catch(() => {});
        }
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      this.showBubble('当前浏览器不支持自动全屏', window.innerWidth * 0.5, 130);
    }
  }

  private loadHotbar(): string[] {
    try {
      const raw = localStorage.getItem(HOTBAR_STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw) as string[];
        if (Array.isArray(arr) && arr.length === 9) return arr;
      }
    } catch {
      // ignore
    }
    return [...DEFAULT_HOTBAR];
  }

  private saveHotbar(): void {
    try {
      localStorage.setItem(HOTBAR_STORAGE_KEY, JSON.stringify(this.hotbar));
    } catch {
      // ignore
    }
  }

  public getCurrentHotbarItem(): string {
    return this.hotbar[this.activeSlot] ?? DEFAULT_HOTBAR[0];
  }

  public stepHotbarSlot(delta: number): void {
    this.activeSlot = (this.activeSlot + delta + 9) % 9;
    this.handlers.onSelectHomeItem(this.getCurrentHotbarItem());
    this.render();
  }

  public selectHotbarSlot(index: number): void {
    if (index < 0 || index >= 9) return;
    this.activeSlot = index;
    this.handlers.onSelectHomeItem(this.getCurrentHotbarItem());
    this.render();
  }

  public toggleInventory(force?: boolean): void {
    const next = typeof force === 'boolean' ? force : !this.inventoryOpen;
    this.inventoryOpen = next;
    this.handlers.onInventoryOpenChange(next);
    this.render();
  }

  public setOutfitState(outfit: OutfitSelection): void {
    this.outfit = { ...outfit };
    if (this.mode === 'wardrobe') this.render();
  }

  public setMode(mode: AppMode): void {
    this.mode = mode;
    if (mode !== 'home') {
      this.isEditingHome = false;
      this.inventoryOpen = false;
      if (this.mobileSneakActive) {
        this.mobileSneakActive = false;
        this.handlers.onSneakChange(false);
      }
    }
    this.render();
  }

  public setEditingHome(editing: boolean): void {
    this.isEditingHome = editing;
    if (editing && this.mobileSneakActive) {
      this.mobileSneakActive = false;
      this.handlers.onSneakChange(false);
    }
    this.render();
  }

  public showBubble(line: string, screenX: number, screenY: number): void {
    const bubble = document.createElement('div');
    bubble.className = 'speech-bubble';
    bubble.textContent = line;
    bubble.style.left = `${Math.min(Math.max(screenX, 90), window.innerWidth - 90)}px`;
    bubble.style.top = `${Math.max(screenY - 12, 84)}px`;
    this.fxLayer.appendChild(bubble);
    window.setTimeout(() => bubble.remove(), 1450);
  }

  private render(): void {
    this.root.innerHTML = '';

    // 顶部三模式导航 + 静音按钮
    const topBar = document.createElement('div');
    topBar.className = 'top-bar';

    const switcher = document.createElement('div');
    switcher.className = 'mode-switcher ui-interactive';

    const modes: { id: AppMode; label: string }[] = [
      { id: 'home', label: '🏠 家园' },
      { id: 'squish', label: '🫧 捏捏甩兔肠' },
      { id: 'wardrobe', label: '👗 换装' },
    ];
    for (const m of modes) {
      const btn = document.createElement('button');
      btn.className = `mode-btn ${this.mode === m.id ? 'active' : ''}`;
      btn.textContent = m.label;
      btn.onclick = () => this.handlers.onSwitchMode(m.id);
      switcher.append(btn);
    }

    const rightControls = document.createElement('div');
    rightControls.className = 'ui-interactive';
    rightControls.style.display = 'flex';
    rightControls.style.alignItems = 'center';
    rightControls.style.gap = '8px';

    if (this.mode === 'home') {
      if (this.isEditingHome) {
        const discardBtn = document.createElement('button');
        discardBtn.className = 'btn btn-soft';
        discardBtn.style.borderRadius = '999px';
        discardBtn.style.padding = '10px 15px';
        discardBtn.textContent = '✖ 不保存';
        discardBtn.onclick = () => {
          this.isEditingHome = false;
          this.inventoryOpen = false;
          this.handlers.onFinishEditHome(false);
          this.render();
        };

        const saveBtn = document.createElement('button');
        saveBtn.className = 'btn btn-primary';
        saveBtn.style.borderRadius = '999px';
        saveBtn.style.padding = '10px 16px';
        saveBtn.textContent = '💾 保存';
        saveBtn.onclick = () => {
          this.isEditingHome = false;
          this.inventoryOpen = false;
          this.handlers.onFinishEditHome(true);
          this.render();
        };
        rightControls.append(discardBtn, saveBtn);
      } else {
        const editBtn = document.createElement('button');
        editBtn.className = 'btn btn-soft';
        editBtn.style.borderRadius = '999px';
        editBtn.style.padding = '10px 16px';
        editBtn.textContent = '🛠 编辑家园';
        editBtn.onclick = () => {
          this.isEditingHome = true;
          if (this.mobileSneakActive) {
            this.mobileSneakActive = false;
            this.handlers.onSneakChange(false);
          }
          this.handlers.onBeginEditHome();
          this.render();
        };
        rightControls.append(editBtn);
      }
    }

    // 明确的带文字全屏按钮（随时一键切换全屏 + 锁定横屏）
    const fsBtn = document.createElement('button');
    fsBtn.className = 'btn btn-soft';
    fsBtn.style.borderRadius = '999px';
    fsBtn.style.padding = '9px 13px';
    fsBtn.style.fontSize = '13px';
    fsBtn.textContent = this.isFullscreen ? '⛶ 退出全屏' : '⛶ 全屏';
    fsBtn.onclick = () => void this.toggleFullscreen();
    rightControls.append(fsBtn);

    const helpBtn = document.createElement('button');
    helpBtn.className = 'icon-btn';
    helpBtn.title = '操作指南';
    helpBtn.textContent = '❓';
    helpBtn.onclick = () => {
      this.helpModalOpen = !this.helpModalOpen;
      this.dataModalOpen = false;
      this.installModalOpen = false;
      this.render();
    };
    rightControls.append(helpBtn);

    // 下载/安装到桌面软件按钮（PWA）
    const isStandalone =
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: standalone)').matches;
    if (!isStandalone) {
      const installBtn = document.createElement('button');
      installBtn.className = 'icon-btn';
      installBtn.title = '下载到桌面（粉红兔子图标）';
      installBtn.textContent = '📲';
      installBtn.onclick = async () => {
        if (this.deferredInstallPrompt) {
          await this.deferredInstallPrompt.prompt();
          const res = await this.deferredInstallPrompt.userChoice;
          if (res.outcome === 'accepted') {
            this.showBubble('正在安装到桌面 ✓', window.innerWidth * 0.5, 130);
            this.deferredInstallPrompt = null;
          }
          this.render();
        } else {
          this.installModalOpen = true;
          this.helpModalOpen = false;
          this.dataModalOpen = false;
          this.render();
        }
      };
      rightControls.append(installBtn);
    }

    const dataBtn = document.createElement('button');
    dataBtn.className = 'icon-btn';
    dataBtn.title = '存档管理（导出/导入/清除）';
    dataBtn.textContent = '⚙️';
    dataBtn.onclick = () => {
      this.dataModalOpen = !this.dataModalOpen;
      this.helpModalOpen = false;
      this.installModalOpen = false;
      this.confirmClearStep = false;
      this.render();
    };
    rightControls.append(dataBtn);

    const muteBtn = document.createElement('button');
    muteBtn.className = 'icon-btn';
    muteBtn.title = this.muted ? '开启声音' : '静音';
    muteBtn.textContent = this.muted ? '🔇' : '🔊';
    muteBtn.onclick = () => {
      this.muted = this.handlers.onToggleMute();
      muteBtn.textContent = this.muted ? '🔇' : '🔊';
    };
    rightControls.append(muteBtn);

    topBar.append(switcher, rightControls);
    this.root.append(topBar);

    if (this.mode === 'home') {
      this.renderHomeUI();
    } else if (this.mode === 'squish') {
      this.renderSquishUI();
    } else {
      this.renderWardrobeUI();
    }

    if (this.dataModalOpen) {
      this.renderDataModal();
    }

    if (this.helpModalOpen) {
      this.renderHelpModal();
    }

    if (this.installModalOpen) {
      this.renderInstallModal();
    }

    if (this.isPortraitMobile) {
      this.renderLandscapePrompt();
    }
  }

  private renderHelpModal(): void {
    const backdrop = document.createElement('div');
    backdrop.className = 'inventory-backdrop ui-interactive';
    backdrop.onclick = (e) => {
      if (e.target === backdrop) {
        this.helpModalOpen = false;
        this.render();
      }
    };

    const modal = document.createElement('div');
    modal.className = 'inventory-modal';
    modal.style.maxWidth = '420px';

    const header = document.createElement('div');
    header.className = 'wardrobe-header';
    const title = document.createElement('div');
    title.className = 'wardrobe-title';
    title.textContent = '❓ 操作指南';
    const closeBtn = document.createElement('button');
    closeBtn.className = 'icon-btn';
    closeBtn.style.width = '34px';
    closeBtn.style.height = '34px';
    closeBtn.style.fontSize = '15px';
    closeBtn.textContent = '✕';
    closeBtn.onclick = () => {
      this.helpModalOpen = false;
      this.render();
    };
    header.append(title, closeBtn);

    const list = document.createElement('div');
    list.style.display = 'flex';
    list.style.flexDirection = 'column';
    list.style.gap = '10px';
    list.style.fontSize = '13px';
    list.style.lineHeight = '1.6';
    list.style.color = '#334155';
    list.style.overflowY = 'auto';
    list.innerHTML = `
      <div><strong>🏠 家园游玩：</strong>WASD 或左下摇杆走动 · 空格/🦘跳跃 · Shift/🥷潜行 · 拖拽旋转视角 · 滚轮/双指缩放 · 点击床躺平 · 点击沙发/椅子/豆袋/浴缸坐下 · 点击兔子互动</div>
      <div><strong>🛠 第一人称建造：</strong>WASD/摇杆飞行 · 空格/⬆上升 · Shift/⬇下降 · 桌面左键销毁 / 右键放置 · 手机点击准星放置 / 长按销毁 · 滚轮或 1~9 切快捷栏 · E 或 🎒 打开背包 · R 旋转家具 · ESC 显示鼠标</div>
      <div><strong>🫧 捏捏甩兔肠：</strong>按住兔子任意部位拖拽揉捏拉扯 · 左右猛甩触发甩兔肠 · 拖拽空白处旋转视角</div>
    `;

    modal.append(header, list);
    backdrop.append(modal);
    this.root.append(backdrop);
  }

  private renderInstallModal(): void {
    const backdrop = document.createElement('div');
    backdrop.className = 'inventory-backdrop ui-interactive';
    backdrop.onclick = (e) => {
      if (e.target === backdrop) {
        this.installModalOpen = false;
        this.render();
      }
    };

    const modal = document.createElement('div');
    modal.className = 'inventory-modal';
    modal.style.maxWidth = '370px';
    modal.style.textAlign = 'center';

    const icon = document.createElement('img');
    icon.src = '/icons/icon-192.png';
    icon.alt = '肥美兔子';
    icon.style.width = '76px';
    icon.style.height = '76px';
    icon.style.borderRadius = '18px';
    icon.style.margin = '0 auto';
    icon.style.boxShadow = '0 8px 20px rgba(255, 124, 147, 0.35)';

    const title = document.createElement('div');
    title.className = 'wardrobe-title';
    title.textContent = '📲 安装「肥美兔子」到桌面';

    const tip = document.createElement('div');
    tip.className = 'inventory-tip';
    tip.style.textAlign = 'left';
    tip.style.lineHeight = '1.65';
    tip.innerHTML = `
      安装后桌面会生成粉红兔子图标，打开即<strong>全屏强制横屏</strong>独立运行：<br/>
      • <strong>安卓 Chrome / Edge</strong>：点浏览器右上角菜单 <code>⋮</code> → <strong>「添加到主屏幕 / 安装应用」</strong><br/>
      • <strong>iPhone Safari</strong>：点底部中间 <strong>「分享」</strong> 按钮 → <strong>「添加到主屏幕」</strong><br/>
      • <strong>电脑 Chrome / Edge</strong>：点地址栏右侧的 <strong>安装图标</strong> 即可生成桌面软件
    `;

    const okBtn = document.createElement('button');
    okBtn.className = 'btn btn-primary';
    okBtn.textContent = '我知道了';
    okBtn.onclick = () => {
      this.installModalOpen = false;
      this.render();
    };

    modal.append(icon, title, tip, okBtn);
    backdrop.append(modal);
    this.root.append(backdrop);
  }

  private renderLandscapePrompt(): void {
    // 竖屏强制遮罩：不可关闭，必须横屏后自动消失
    const backdrop = document.createElement('div');
    backdrop.className = 'inventory-backdrop ui-interactive';
    backdrop.style.zIndex = '60';
    backdrop.style.background = 'rgba(15, 23, 42, 0.88)';

    const modal = document.createElement('div');
    modal.className = 'inventory-modal';
    modal.style.maxWidth = '330px';
    modal.style.textAlign = 'center';

    const icon = document.createElement('img');
    icon.src = '/icons/icon-192.png';
    icon.alt = '肥美兔子';
    icon.style.width = '76px';
    icon.style.height = '76px';
    icon.style.borderRadius = '18px';
    icon.style.margin = '0 auto';

    const title = document.createElement('div');
    title.className = 'wardrobe-title';
    title.textContent = '📱 请将手机横屏游玩';

    const tip = document.createElement('div');
    tip.className = 'inventory-tip';
    tip.textContent = '请关闭系统竖屏锁定并将手机横过来，或点击下方按钮一键进入全屏横屏。';

    const landscapeBtn = document.createElement('button');
    landscapeBtn.className = 'btn btn-primary';
    landscapeBtn.style.padding = '12px 18px';
    landscapeBtn.textContent = '🔄 一键全屏横屏';
    landscapeBtn.onclick = () => void this.toggleFullscreen();

    modal.append(icon, title, tip, landscapeBtn);
    backdrop.append(modal);
    this.root.append(backdrop);
  }

  private renderDataModal(): void {
    const backdrop = document.createElement('div');
    backdrop.className = 'inventory-backdrop ui-interactive';
    backdrop.onclick = (e) => {
      if (e.target === backdrop) {
        this.dataModalOpen = false;
        this.confirmClearStep = false;
        this.render();
      }
    };

    const modal = document.createElement('div');
    modal.className = 'inventory-modal';
    modal.style.maxWidth = '380px';

    const header = document.createElement('div');
    header.className = 'wardrobe-header';
    const title = document.createElement('div');
    title.className = 'wardrobe-title';
    title.textContent = '⚙️ 存档数据管理';
    const closeBtn = document.createElement('button');
    closeBtn.className = 'icon-btn';
    closeBtn.style.width = '34px';
    closeBtn.style.height = '34px';
    closeBtn.style.fontSize = '15px';
    closeBtn.textContent = '✕';
    closeBtn.onclick = () => {
      this.dataModalOpen = false;
      this.confirmClearStep = false;
      this.render();
    };
    header.append(title, closeBtn);

    const tip = document.createElement('div');
    tip.className = 'inventory-tip';
    tip.textContent = '包含家园建筑布局、兔子穿搭与 9 格快捷栏配置，可导出为 JSON 备份或跨设备导入。';

    const btnCol = document.createElement('div');
    btnCol.style.display = 'flex';
    btnCol.style.flexDirection = 'column';
    btnCol.style.gap = '10px';

    const exportBtn = document.createElement('button');
    exportBtn.className = 'btn btn-primary';
    exportBtn.style.padding = '12px 16px';
    exportBtn.textContent = '📤 导出存档（下载 JSON）';
    exportBtn.onclick = () => {
      this.handlers.onExportData();
    };

    const importInput = document.createElement('input');
    importInput.type = 'file';
    importInput.accept = '.json,application/json';
    importInput.style.display = 'none';
    importInput.onchange = () => {
      const file = importInput.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const ok = this.handlers.onImportData(text);
        if (ok) {
          this.hotbar = this.loadHotbar();
          this.dataModalOpen = false;
          this.confirmClearStep = false;
          this.render();
        }
      };
      reader.readAsText(file);
    };

    const importBtn = document.createElement('button');
    importBtn.className = 'btn btn-soft';
    importBtn.style.padding = '12px 16px';
    importBtn.textContent = '📥 导入存档（选择 JSON）';
    importBtn.onclick = () => importInput.click();

    const clearBtn = document.createElement('button');
    clearBtn.className = 'btn btn-soft';
    clearBtn.style.padding = '12px 16px';
    clearBtn.style.color = this.confirmClearStep ? '#fff' : '#dc2626';
    clearBtn.style.background = this.confirmClearStep ? '#ef4444' : '#fef2f2';
    clearBtn.textContent = this.confirmClearStep
      ? '⚠️ 再次点击确认清除全部数据'
      : '🗑 清除全部本地数据';
    clearBtn.onclick = () => {
      if (!this.confirmClearStep) {
        this.confirmClearStep = true;
        this.render();
        return;
      }
      this.handlers.onClearAllData();
      this.hotbar = this.loadHotbar();
      this.dataModalOpen = false;
      this.confirmClearStep = false;
      this.render();
    };

    btnCol.append(exportBtn, importBtn, importInput, clearBtn);
    modal.append(header, tip, btnCol);
    backdrop.append(modal);
    this.root.append(backdrop);
  }

  private renderHomeUI(): void {
    if (this.isEditingHome && !this.inventoryOpen) {
      const crosshair = document.createElement('div');
      crosshair.className = 'fp-crosshair';
      this.root.append(crosshair);
    }

    // 左下角虚拟前进摇杆（游玩与第一人称编辑均支持，打开背包时隐藏）
    if (!this.inventoryOpen) {
      this.root.append(this.createJoystickElement(this.isEditingHome ? 136 : 24));
    }

    // 右下角动作键：游玩态为 跳跃/潜行，编辑态为 ⬆上升/⬇下降
    if (!this.isEditingHome) {
      const pad = document.createElement('div');
      pad.className = 'action-pad ui-interactive';
      pad.style.bottom = '24px';

      const jumpBtn = document.createElement('button');
      jumpBtn.className = 'pad-btn';
      jumpBtn.innerHTML = `<span style="font-size:18px">🦘</span><span>跳跃</span>`;
      // 使用 pointerdown 即时响应，确保左手拖动摇杆时右手可同时起跳（真多点触控！）
      jumpBtn.onpointerdown = (e) => {
        e.stopPropagation();
        e.preventDefault();
        jumpBtn.classList.add('active');
        this.handlers.onJump();
      };
      const releaseJump = () => jumpBtn.classList.remove('active');
      jumpBtn.onpointerup = releaseJump;
      jumpBtn.onpointercancel = releaseJump;
      jumpBtn.onpointerleave = releaseJump;

      const sneakBtn = document.createElement('button');
      sneakBtn.className = `pad-btn ${this.mobileSneakActive ? 'active' : ''}`;
      const renderSneakLabel = (active: boolean) => {
        sneakBtn.innerHTML = `<span style="font-size:18px">🥷</span><span>${active ? '潜行中' : '潜行'}</span>`;
      };
      renderSneakLabel(this.mobileSneakActive);

      let mouseHoldingSneak = false;
      sneakBtn.onpointerdown = (e) => {
        e.stopPropagation();
        e.preventDefault();
        const isTouchDevice =
          e.pointerType === 'touch' ||
          e.pointerType === 'pen' ||
          window.matchMedia('(pointer: coarse)').matches;
        if (isTouchDevice) {
          // 移动设备：点击一次持续潜行，再点一次取消
          this.mobileSneakActive = !this.mobileSneakActive;
          sneakBtn.classList.toggle('active', this.mobileSneakActive);
          renderSneakLabel(this.mobileSneakActive);
          this.handlers.onSneakChange(this.mobileSneakActive);
        } else {
          // 电脑端保持原样：按住潜行，松开取消
          mouseHoldingSneak = true;
          sneakBtn.classList.add('active');
          this.handlers.onSneakChange(true);
        }
      };
      const releaseSneak = () => {
        if (!mouseHoldingSneak) return;
        mouseHoldingSneak = false;
        sneakBtn.classList.remove('active');
        this.handlers.onSneakChange(false);
      };
      sneakBtn.onpointerup = releaseSneak;
      sneakBtn.onpointercancel = releaseSneak;
      sneakBtn.onpointerleave = releaseSneak;

      pad.append(jumpBtn, sneakBtn);
      this.root.append(pad);
      return;
    }

    // 第一人称编辑态右下角：手机/鼠标上升下降飞行键
    if (!this.inventoryOpen) {
      const flyPad = document.createElement('div');
      flyPad.className = 'action-pad ui-interactive';
      flyPad.style.bottom = '136px';

      const upBtn = document.createElement('button');
      upBtn.className = 'pad-btn';
      upBtn.innerHTML = `<span style="font-size:18px">⬆</span><span>上升</span>`;
      upBtn.onpointerdown = (e) => {
        e.stopPropagation();
        e.preventDefault();
        upBtn.classList.add('active');
        this.handlers.onFlyVertical(1);
      };
      const stopUp = () => {
        upBtn.classList.remove('active');
        this.handlers.onFlyVertical(0);
      };
      upBtn.onpointerup = stopUp;
      upBtn.onpointercancel = stopUp;
      upBtn.onpointerleave = stopUp;

      const downBtn = document.createElement('button');
      downBtn.className = 'pad-btn';
      downBtn.innerHTML = `<span style="font-size:18px">⬇</span><span>下降</span>`;
      downBtn.onpointerdown = (e) => {
        e.stopPropagation();
        e.preventDefault();
        downBtn.classList.add('active');
        this.handlers.onFlyVertical(-1);
      };
      const stopDown = () => {
        downBtn.classList.remove('active');
        this.handlers.onFlyVertical(0);
      };
      downBtn.onpointerup = stopDown;
      downBtn.onpointercancel = stopDown;
      downBtn.onpointerleave = stopDown;

      flyPad.append(upBtn, downBtn);
      this.root.append(flyPad);
    }

    // MC 9 格快捷栏 + 背包按钮
    const wrap = document.createElement('div');
    wrap.className = 'mc-hotbar-wrap ui-interactive';

    const quickRow = document.createElement('div');
    quickRow.className = 'mc-quick-actions';
    const addActionChip = (label: string, onClick: () => void) => {
      const b = document.createElement('button');
      b.className = 'tool-chip';
      b.textContent = label;
      b.onclick = onClick;
      quickRow.append(b);
    };
    addActionChip('↻ 旋转(R)', () => this.handlers.onRotateBlock());
    addActionChip('↩ 撤销', () => this.handlers.onUndoBlock());
    addActionChip('✨ 样板房', () => this.handlers.onLoadStarter());
    addActionChip('🗑 清空', () => this.handlers.onClearHome());
    wrap.append(quickRow);

    const bar = document.createElement('div');
    bar.className = 'mc-hotbar';
    for (let i = 0; i < 9; i++) {
      const item = getHomeItemDef(this.hotbar[i]);
      const slot = document.createElement('button');
      slot.className = `hotbar-slot ${this.activeSlot === i ? 'selected' : ''}`;
      slot.innerHTML = `<span class="slot-num">${i + 1}</span><span class="slot-icon">${item.icon}</span><span class="slot-label">${item.name}</span>`;
      slot.onclick = () => this.selectHotbarSlot(i);
      bar.append(slot);
    }

    const bagBtn = document.createElement('button');
    bagBtn.className = 'hotbar-slot bag-btn';
    bagBtn.innerHTML = `<span class="slot-num">E</span><span class="slot-icon">🎒</span><span class="slot-label">背包</span>`;
    bagBtn.onclick = () => this.toggleInventory();
    bar.append(bagBtn);

    wrap.append(bar);
    this.root.append(wrap);

    if (this.inventoryOpen) {
      this.renderInventoryModal();
    }
  }

  private createJoystickElement(bottomPx: number): HTMLElement {
    const base = document.createElement('div');
    base.className = 'joystick-base ui-interactive';
    base.style.bottom = `${bottomPx}px`;

    const knob = document.createElement('div');
    knob.className = 'joystick-knob';
    base.append(knob);

    const maxR = 34;
    let activeId: number | null = null;

    const updateStick = (clientX: number, clientY: number) => {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.handlers.onMoveStick(dx / maxR, dy / maxR);
    };

    const resetStick = () => {
      activeId = null;
      knob.style.transform = 'translate(0px, 0px)';
      this.handlers.onMoveStick(0, 0);
    };

    base.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      activeId = e.pointerId;
      base.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });

    base.addEventListener('pointermove', (e) => {
      if (activeId !== e.pointerId) return;
      e.stopPropagation();
      updateStick(e.clientX, e.clientY);
    });

    base.addEventListener('pointerup', (e) => {
      if (activeId !== e.pointerId) return;
      resetStick();
    });

    base.addEventListener('pointercancel', resetStick);
    return base;
  }

  private renderInventoryModal(): void {
    const backdrop = document.createElement('div');
    backdrop.className = 'inventory-backdrop ui-interactive';
    backdrop.onclick = (e) => {
      if (e.target === backdrop) this.toggleInventory(false);
    };

    const modal = document.createElement('div');
    modal.className = 'inventory-modal';

    const header = document.createElement('div');
    header.className = 'wardrobe-header';
    const title = document.createElement('div');
    title.className = 'wardrobe-title';
    title.textContent = '🎒 建造物品背包（按 E 关闭）';
    const closeBtn = document.createElement('button');
    closeBtn.className = 'icon-btn';
    closeBtn.style.width = '34px';
    closeBtn.style.height = '34px';
    closeBtn.style.fontSize = '15px';
    closeBtn.textContent = '✕';
    closeBtn.onclick = () => this.toggleInventory(false);
    header.append(title, closeBtn);

    const filterRow = document.createElement('div');
    filterRow.className = 'tool-group';
    const filters: { id: 'all' | HomeItemCategory; label: string }[] = [
      { id: 'all', label: '✨ 全部物品' },
      { id: 'block', label: '🧱 现代建材' },
      { id: 'furniture', label: '🛋 现代家具' },
      { id: 'plant', label: '🌿 植物景观' },
    ];
    for (const f of filters) {
      const b = document.createElement('button');
      b.className = `tool-chip ${this.inventoryFilter === f.id ? 'active' : ''}`;
      b.textContent = f.label;
      b.onclick = () => {
        this.inventoryFilter = f.id;
        this.render();
      };
      filterRow.append(b);
    }

    const tip = document.createElement('div');
    tip.className = 'inventory-tip';
    tip.textContent = `当前正在配置第 ${this.activeSlot + 1} 格快捷栏：点击任意物品即可放入该格`;

    const grid = document.createElement('div');
    grid.className = 'inventory-grid';
    const items =
      this.inventoryFilter === 'all'
        ? HOME_CATALOG
        : HOME_CATALOG.filter((it) => it.category === this.inventoryFilter);

    for (const item of items) {
      const card = document.createElement('button');
      card.className = `item-card ${this.hotbar[this.activeSlot] === item.id ? 'selected' : ''}`;
      card.innerHTML = `<span class="item-icon">${item.icon}</span><span class="item-label">${item.name}</span>`;
      card.onclick = () => {
        this.hotbar[this.activeSlot] = item.id;
        this.saveHotbar();
        this.handlers.onSelectHomeItem(item.id);
        this.render();
      };
      grid.append(card);
    }

    // 背包底部 9 格快捷栏预览，方便直接点选要替换哪一格
    const miniBar = document.createElement('div');
    miniBar.className = 'mc-hotbar';
    miniBar.style.boxShadow = 'none';
    miniBar.style.border = '1px solid #e2e8f0';
    for (let i = 0; i < 9; i++) {
      const item = getHomeItemDef(this.hotbar[i]);
      const slot = document.createElement('button');
      slot.className = `hotbar-slot ${this.activeSlot === i ? 'selected' : ''}`;
      slot.style.width = '54px';
      slot.style.height = '54px';
      slot.innerHTML = `<span class="slot-num">${i + 1}</span><span class="slot-icon">${item.icon}</span><span class="slot-label">${item.name}</span>`;
      slot.onclick = () => this.selectHotbarSlot(i);
      miniBar.append(slot);
    }

    modal.append(header, filterRow, tip, grid, miniBar);
    backdrop.append(modal);
    this.root.append(backdrop);
  }

  private renderSquishUI(): void {
    const dock = document.createElement('div');
    dock.className = 'squish-dock ui-interactive';

    const flatBtn = document.createElement('button');
    flatBtn.className = 'btn btn-soft';
    flatBtn.textContent = '🥞 压成大饼';
    flatBtn.onclick = () => this.handlers.onFlatten();

    const noodleBtn = document.createElement('button');
    noodleBtn.className = 'btn btn-soft';
    noodleBtn.textContent = '🍜 拉成面条';
    noodleBtn.onclick = () => this.handlers.onNoodle();

    const whipBtn = document.createElement('button');
    whipBtn.className = 'btn btn-primary';
    whipBtn.textContent = '🌪 左右狂甩兔肠';
    whipBtn.onclick = () => this.handlers.onWhipFling();

    dock.append(flatBtn, noodleBtn, whipBtn);
    this.root.append(dock);
  }

  private renderWardrobeUI(): void {
    const panel = document.createElement('div');
    panel.className = 'wardrobe-panel ui-interactive';

    const header = document.createElement('div');
    header.className = 'wardrobe-header';
    const title = document.createElement('div');
    title.className = 'wardrobe-title';
    title.textContent = '👗 兔子衣橱';
    const closeBtn = document.createElement('button');
    closeBtn.className = 'icon-btn';
    closeBtn.style.width = '34px';
    closeBtn.style.height = '34px';
    closeBtn.style.fontSize = '15px';
    closeBtn.title = '不保存退出';
    closeBtn.textContent = '✕';
    closeBtn.onclick = () => this.handlers.onFinishWardrobe(false);
    header.append(title, closeBtn);

    const tabs = document.createElement('div');
    tabs.className = 'wardrobe-tabs';
    (Object.keys(SLOT_LABELS) as (keyof OutfitSelection)[]).forEach((slot) => {
      const tab = document.createElement('button');
      tab.className = `tab-btn ${this.activeTab === slot ? 'active' : ''}`;
      tab.textContent = SLOT_LABELS[slot];
      tab.onclick = () => {
        this.activeTab = slot;
        this.handlers.onWardrobeTabChange(slot);
        this.render();
      };
      tabs.append(tab);
    });

    const grid = document.createElement('div');
    grid.className = 'wardrobe-grid';
    const options = WARDROBE_CATALOG[this.activeTab];
    options.forEach((opt) => {
      const card = document.createElement('button');
      card.className = `item-card ${this.outfit[this.activeTab] === opt.id ? 'selected' : ''}`;
      card.innerHTML = `<span class="item-icon">${opt.icon}</span><span class="item-label">${opt.label}</span>`;
      card.onclick = () => {
        this.outfit = { ...this.outfit, [this.activeTab]: opt.id };
        this.handlers.onPreviewOutfit(this.outfit);
        this.render();
      };
      grid.append(card);
    });

    const auxRow = document.createElement('div');
    auxRow.className = 'wardrobe-footer';

    const randomBtn = document.createElement('button');
    randomBtn.className = 'btn btn-soft';
    randomBtn.textContent = '🎲 随机';
    randomBtn.onclick = () => {
      const pick = (slot: keyof OutfitSelection) => {
        const list = WARDROBE_CATALOG[slot];
        return list[Math.floor(Math.random() * list.length)].id;
      };
      this.outfit = {
        head: pick('head'),
        face: pick('face'),
        body: pick('body'),
        back: pick('back'),
        hand: pick('hand'),
        tail: pick('tail'),
      };
      this.handlers.onPreviewOutfit(this.outfit);
      this.render();
    };

    const clearBtn = document.createElement('button');
    clearBtn.className = 'btn btn-soft';
    clearBtn.textContent = '🧹 清空';
    clearBtn.onclick = () => {
      this.outfit = { ...DEFAULT_OUTFIT };
      this.handlers.onPreviewOutfit(this.outfit);
      this.render();
    };

    auxRow.append(randomBtn, clearBtn);

    const footer = document.createElement('div');
    footer.className = 'wardrobe-footer';

    const discardBtn = document.createElement('button');
    discardBtn.className = 'btn btn-soft';
    discardBtn.textContent = '✖ 不保存';
    discardBtn.onclick = () => this.handlers.onFinishWardrobe(false);

    const saveBtn = document.createElement('button');
    saveBtn.className = 'btn btn-primary';
    saveBtn.textContent = '💾 保存穿搭';
    saveBtn.onclick = () => this.handlers.onFinishWardrobe(true);

    footer.append(discardBtn, saveBtn);

    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'wardrobe-actions-bar';
    actionsWrap.append(auxRow, footer);

    panel.append(header, tabs, grid, actionsWrap);
    this.root.append(panel);
  }
}
