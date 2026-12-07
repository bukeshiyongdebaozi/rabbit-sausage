import * as THREE from 'three';
import './style.css';
import { SoundManager } from './audio/SoundManager';
import { CharacterMotionState, OutfitSelection } from './rabbit/CharacterTypes';
import { RabbitCharacter } from './rabbit/RabbitCharacter';
import { DEFAULT_OUTFIT } from './rabbit/Wardrobe';
import { SceneManager } from './game/SceneManager';
import { SquishController } from './game/SquishController';
import { HomeWorld, PlacedItemRecord } from './home/HomeWorld';
import { AppMode, UIManager } from './ui/UIManager';

const OUTFIT_STORAGE_KEY = 'fat_rabbit_outfit_v2';

function loadOutfit(): OutfitSelection {
  try {
    const raw = localStorage.getItem(OUTFIT_STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_OUTFIT, ...(JSON.parse(raw) as Partial<OutfitSelection>) };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_OUTFIT };
}

function saveOutfit(outfit: OutfitSelection): void {
  try {
    localStorage.setItem(OUTFIT_STORAGE_KEY, JSON.stringify(outfit));
  } catch {
    // ignore
  }
}

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root');
  if (!canvas || !uiRoot) return;

  const initialOutfit = loadOutfit();
  const sound = new SoundManager();
  const sceneManager = new SceneManager(canvas);

  const character = new RabbitCharacter();
  character.applyOutfit(initialOutfit);
  sceneManager.scene.add(character.root);

  let mode: AppMode = 'home';
  let outfitSnapshot: OutfitSelection = character.getOutfit();
  let uiManager!: UIManager;

  /** 将兔子耳尖正上方世界坐标投影到屏幕像素坐标，气泡永远悬在头顶不挡脸 */
  const showRabbitHeadBubble = (line: string) => {
    const headWorld = character.root.position.clone().add(new THREE.Vector3(0, 2.42, 0));
    headWorld.project(sceneManager.camera);
    const sx = (headWorld.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-headWorld.y * 0.5 + 0.5) * window.innerHeight;
    uiManager.showBubble(line, sx, sy);
  };

  const homeWorld = new HomeWorld(
    sceneManager.scene,
    sceneManager.camera,
    canvas,
    character,
    sound,
    (fb) => showRabbitHeadBubble(fb.line)
  );

  const squishController = new SquishController(
    canvas,
    sceneManager.camera,
    character,
    sound,
    (fb) => showRabbitHeadBubble(fb.line)
  );

  const switchMode = (next: AppMode) => {
    // 若从衣橱直接切去其他模式而未点「保存穿搭」，自动还原快照
    if (mode === 'wardrobe' && next !== 'wardrobe') {
      character.applyOutfit(outfitSnapshot);
      uiManager.setOutfitState(outfitSnapshot);
    }

    mode = next;
    sound.playPop();
    sceneManager.setMode(next);
    uiManager.setMode(next);

    if (next === 'home') {
      squishController.setEnabled(false);
      homeWorld.setActive(true);
      homeWorld.setEditing(false, true);
      homeWorld.syncCharacterToHome();
      character.setExpression('calm');
    } else if (next === 'squish') {
      homeWorld.setEditing(false, true);
      homeWorld.setActive(false);
      squishController.setEnabled(true);
      squishController.resetRotation(false);
      character.setExpression('calm');
    } else {
      outfitSnapshot = character.getOutfit();
      uiManager.setOutfitState(outfitSnapshot);
      homeWorld.setEditing(false, true);
      homeWorld.setActive(false);
      squishController.setEnabled(true);
      squishController.resetRotation(false);
    }
  };

  uiManager = new UIManager(uiRoot, character.getOutfit(), {
    onSwitchMode: switchMode,
    onToggleMute: () => sound.toggleMute(),
    onBeginEditHome: () => {
      sound.playPop();
      homeWorld.setSelectedItem(uiManager.getCurrentHotbarItem());
      homeWorld.setEditing(true);
      sceneManager.setMode('edit_fp');
    },
    onFinishEditHome: (save) => {
      sound.playPop();
      homeWorld.setInventoryOpen(false);
      homeWorld.setEditing(false, save);
      sceneManager.setMode('home');
      uiManager.showBubble(
        save ? '家园布局已保存 ✓' : '已放弃本次修改并还原 ↩',
        window.innerWidth * 0.5,
        130
      );
      character.setExpression(save ? 'happy_chill' : 'mercy', 1.5);
    },
    onSelectHomeItem: (id) => {
      sound.playPop();
      homeWorld.setSelectedItem(id);
    },
    onInventoryOpenChange: (open) => {
      sound.playPop();
      homeWorld.setInventoryOpen(open);
    },
    onRotateBlock: () => homeWorld.rotateSelection(),
    onUndoBlock: () => homeWorld.undoLast(),
    onLoadStarter: () => {
      sound.playPop();
      homeWorld.loadStarterRoom();
      character.setExpression('happy_chill', 1.5);
    },
    onClearHome: () => homeWorld.clearAll(),
    onJump: () => homeWorld.triggerJump(),
    onSneakChange: (held) => homeWorld.setSneakHeld(held),
    onMoveStick: (x, y) => homeWorld.setMoveStick(x, y),
    onFlyVertical: (dir) => homeWorld.setFlyVertical(dir),
    onExportData: () => {
      sound.playPop();
      const payload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        outfit: character.getOutfit(),
        homeBlocks: homeWorld.exportRecords(),
        hotbar: JSON.parse(localStorage.getItem('fat_rabbit_hotbar_v1') || 'null'),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fat-rabbit-save-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      uiManager.showBubble('存档已导出 ✓', window.innerWidth * 0.5, 130);
    },
    onImportData: (jsonText) => {
      try {
        const parsed = JSON.parse(jsonText) as {
          outfit?: Partial<OutfitSelection>;
          homeBlocks?: PlacedItemRecord[];
          hotbar?: string[];
        };
        if (!parsed || typeof parsed !== 'object') throw new Error('Invalid');
        if (parsed.outfit) {
          const nextOutfit: OutfitSelection = { ...DEFAULT_OUTFIT, ...parsed.outfit };
          character.applyOutfit(nextOutfit);
          outfitSnapshot = character.getOutfit();
          saveOutfit(outfitSnapshot);
          uiManager.setOutfitState(outfitSnapshot);
        }
        if (Array.isArray(parsed.homeBlocks)) {
          homeWorld.restoreRecords(parsed.homeBlocks, true);
        }
        if (Array.isArray(parsed.hotbar) && parsed.hotbar.length === 9) {
          localStorage.setItem('fat_rabbit_hotbar_v1', JSON.stringify(parsed.hotbar));
        }
        sound.playHappy();
        uiManager.showBubble('存档导入成功 ✓', window.innerWidth * 0.5, 130);
        return true;
      } catch {
        sound.playCrash();
        uiManager.showBubble('导入失败：存档文件格式无效', window.innerWidth * 0.5, 130);
        return false;
      }
    },
    onClearAllData: () => {
      sound.playSlide();
      localStorage.removeItem(OUTFIT_STORAGE_KEY);
      localStorage.removeItem('fat_rabbit_home_blocks_v1');
      localStorage.removeItem('fat_rabbit_hotbar_v1');
      character.applyOutfit(DEFAULT_OUTFIT);
      outfitSnapshot = { ...DEFAULT_OUTFIT };
      uiManager.setOutfitState(outfitSnapshot);
      homeWorld.loadStarterRoom();
      uiManager.showBubble('已清除全部数据并重置 🧹', window.innerWidth * 0.5, 130);
    },
    onFlatten: () => squishController.triggerFlatten(),
    onNoodle: () => squishController.triggerNoodle(),
    onWhipFling: () => squishController.triggerWhipFling(),
    onPreviewOutfit: (outfit) => {
      sound.playPop();
      character.applyOutfit(outfit);
      character.triggerSquash(2.0);
      character.setExpression('happy_chill', 1.3);
    },
    onFinishWardrobe: (save) => {
      sound.playPop();
      if (save) {
        const current = character.getOutfit();
        outfitSnapshot = current;
        saveOutfit(current);
        uiManager.showBubble('穿搭已保存 ✓', window.innerWidth * 0.5, 130);
      } else {
        character.applyOutfit(outfitSnapshot);
        uiManager.setOutfitState(outfitSnapshot);
        uiManager.showBubble('已放弃穿搭修改 ↩', window.innerWidth * 0.5, 130);
      }
      mode = 'home';
      sceneManager.setMode('home');
      uiManager.setMode('home');
      squishController.setEnabled(false);
      homeWorld.setActive(true);
      homeWorld.syncCharacterToHome();
    },
    onWardrobeTabChange: (slot) => {
      sound.playPop();
      // 切换到背饰或尾巴时自动转身方便查看背面
      squishController.resetRotation(slot === 'tail' || slot === 'back');
    },
  });

  // 绑定滚轮、数字键 1~9 和 E 键背包回调
  homeWorld.setEditKeyCallbacks({
    onHotbarStep: (delta) => uiManager.stepHotbarSlot(delta),
    onHotbarIndex: (idx) => uiManager.selectHotbarSlot(idx),
    onToggleInventory: () => uiManager.toggleInventory(),
  });

  // 默认进入家园建造模式
  switchMode('home');

  let lastTime = performance.now();
  const loop = (now: number) => {
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    let motionState: CharacterMotionState = 'idle';
    let moveSpeed = 0;

    if (mode === 'home') {
      const res = homeWorld.update(dt);
      motionState = res.state;
      moveSpeed = res.speed;
    } else {
      squishController.update(dt);
      motionState = mode === 'squish' ? 'squish' : 'idle';
    }

    character.update(dt, motionState, moveSpeed);
    sceneManager.update(
      dt,
      character.root.position,
      homeWorld.camYaw,
      homeWorld.camPitch,
      homeWorld.camDist,
      homeWorld.fpPos,
      homeWorld.fpYaw,
      homeWorld.fpPitch
    );
    sceneManager.render();

    requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
}

bootstrap();

// 注册轻量 Service Worker，支持 PWA 安装到桌面（粉红兔子图标 + 全屏横屏启动）
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // 忽略本地非 HTTPS 调试环境注册失败
    });
  });
}
