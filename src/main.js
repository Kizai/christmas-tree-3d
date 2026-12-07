/**
 * Christmas Tree 3D —— 应用主入口 (2026 旗舰版)
 * 串联：流场多形态雪松 + 巨型 3D 跳动爱心星环 + 指尖仙女棒 + 双面翻转拍立得 + 许愿流星 SQLite 闭环 + 音乐频谱律动
 */

import { ORDER_CONFIG } from '../config/order.js';
import { PinkTreeScene } from './scene/pinkTreeScene.js';
import { PhotoFramesManager } from './scene/photoFrames.js';
import { IntroDirector } from './intro/director.js';
import { HandGestureController } from './gesture/handController.js';
import { OverlayController } from './ui/overlay.js';
import { RomanticBgm } from './audio/bgm.js';

async function loadRuntimeConfig(params) {
  const baseConfig = structuredClone(ORDER_CONFIG);
  const sceneId = params.get('id') || 'default';
  let initialWishes = [];

  try {
    const res = await fetch(`./api/public/scene?id=${encodeURIComponent(sceneId)}&track=1`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const payload = await res.json();
      if (payload?.ok && payload.scene) {
        Object.assign(baseConfig, {
          sceneId: payload.scene.id,
          pageTitle: payload.scene.pageTitle ?? baseConfig.pageTitle,
          headline: payload.scene.headline ?? baseConfig.headline,
          recipient: payload.scene.recipient ?? baseConfig.recipient,
          themePreset: payload.scene.themePreset ?? baseConfig.themePreset,
          messageLines: Array.isArray(payload.scene.messageLines)
            ? payload.scene.messageLines
            : baseConfig.messageLines,
          photos: Array.isArray(payload.scene.photos) ? payload.scene.photos : baseConfig.photos,
          options: {
            ...baseConfig.options,
            ...(payload.scene.options || {}),
          },
        });
        initialWishes = Array.isArray(payload.scene.wishes) ? payload.scene.wishes : [];
      }
    }
  } catch {
    // 静态托管无后端时自动回退至 config/order.js
    baseConfig.sceneId = 'default';
  }

  if (params.get('to')) baseConfig.recipient = params.get('to');
  if (params.get('theme')) baseConfig.themePreset = params.get('theme');

  return { runtimeConfig: baseConfig, initialWishes };
}

async function bootstrap() {
  const params = new URLSearchParams(window.location.search);
  const fastMode = params.get('fast') === '1';
  const { runtimeConfig, initialWishes } = await loadRuntimeConfig(params);

  const canvasContainer = document.getElementById('canvas-container');
  let overlay = null;

  const bgm = new RomanticBgm(runtimeConfig.options, (audioState) => {
    overlay?.syncMusicState(audioState);
  });

  bgm.start();
  const unlockAudio = async () => {
    const ok = await bgm.start();
    if (ok) {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('touchstart', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    }
  };
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('touchstart', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio);

  let director = null;

  const treeScene = new PinkTreeScene(canvasContainer, runtimeConfig, {
    onWishClicked: (wish) => {
      overlay?.showWishPopover(wish);
    },
  });
  treeScene.loadInitialWishes(initialWishes);

  const photoFrames = new PhotoFramesManager(treeScene.mainGroup, treeScene.renderer.domElement, {
    onPhotoClicked: (clickedPhotoIndex) => {
      if (director && !director.completed) director.skipToReady();
      photoFrames.focusNextPhoto(clickedPhotoIndex);
      treeScene.setMode('FOCUS');
      overlay?.updateActiveModeUI('FOCUS', photoFrames.getFocusedItem());
    },
    onCardFlipped: (focusedItem) => {
      bgm.playFlipSound();
      overlay?.updateActiveModeUI('FOCUS', focusedItem);
    },
  });

  function applyGesture(gestureName, source = 'unknown') {
    if (director && !director.completed) {
      director.skipToReady();
    }

    switch (gestureName) {
      case 'FIST': {
        photoFrames.clearFocus();
        treeScene.setMode('TREE');
        overlay?.updateActiveModeUI('TREE', null);
        overlay?.setGestureStatus('✊ 握拳 · 流体聚合成圣诞树', 'active');
        break;
      }
      case 'OPEN_PALM': {
        photoFrames.clearFocus();
        treeScene.setMode('SCATTER');
        overlay?.updateActiveModeUI('SCATTER', null);
        overlay?.setGestureStatus('🖐️ 张手 · 浪漫星云散开', 'active');
        break;
      }
      case 'PINCH': {
        const focused = photoFrames.focusNextPhoto();
        treeScene.setMode('FOCUS');
        overlay?.updateActiveModeUI('FOCUS', focused);
        overlay?.setGestureStatus(`🤏 捏合 · 放大双面拍立得「${focused?.caption || ''}」`, 'active');
        break;
      }
      case 'HEART': {
        photoFrames.clearFocus();
        treeScene.setMode('HEART_RING');
        overlay?.updateActiveModeUI('HEART_RING', null);
        overlay?.setGestureStatus('💖 隐藏彩蛋 · 巨型跳动银河爱心星环', 'active');
        break;
      }
      default:
        break;
    }
    return getSnapshot(source);
  }

  function handleFlipFocusedCard() {
    if (treeScene.mode !== 'FOCUS') return false;
    return photoFrames.flipFocusedCard();
  }

  async function submitWish({ author, content }) {
    if (director && !director.completed) director.skipToReady();
    if (treeScene.mode !== 'TREE') {
      applyGesture('FIST', 'wish-launch');
    }

    let createdWish = {
      id: Date.now(),
      author: author || '神秘星辰',
      content,
      pos: {
        hNorm: 0.2 + Math.random() * 0.65,
        theta: Math.random() * Math.PI * 2,
      },
    };

    try {
      const res = await fetch('./api/public/wishes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sceneId: runtimeConfig.sceneId || 'default',
          author,
          content,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.ok && data.wish) createdWish = data.wish;
      }
    } catch {
      // 离线/纯静态模式下同样本地飞星上树
    }

    bgm.playWishLaunchSound();
    treeScene.launchWishMeteor(createdWish);
    setTimeout(() => overlay?.showWishPopover(createdWish), 1350);
    return createdWish;
  }

  overlay = new OverlayController(runtimeConfig, {
    onTriggerGesture: (g, src) => applyGesture(g, src),
    onFlipCard: () => handleFlipFocusedCard(),
    onChangeTheme: (themeId) => treeScene.setThemePreset(themeId),
    onSubmitWish: (payload) => submitWish(payload),
    onSkipIntro: () => {
      director?.skipToReady();
      overlay.updateActiveModeUI(treeScene.mode, photoFrames.getFocusedItem());
    },
    onToggleMusic: () => bgm.toggleMute(),
    onUploadPhotos: (files) => {
      if (director && !director.completed) director.skipToReady();
      photoFrames.handleLocalFiles(files);
      setTimeout(() => {
        const item = photoFrames.getFocusedItem();
        treeScene.setMode('FOCUS');
        overlay.updateActiveModeUI('FOCUS', item);
      }, 260);
    },
  });

  director = new IntroDirector({
    treeScene,
    photoFrames,
    overlay,
    bgm,
    enabled: runtimeConfig.options?.enableIntro !== false && !fastMode,
  });

  const photosReadyPromise = photoFrames.loadPhotos(runtimeConfig.photos);
  director.start();
  overlay.updateActiveModeUI('TREE', null);

  function renderLoop() {
    requestAnimationFrame(renderLoop);
    const dt = Math.min(treeScene.clock.getDelta(), 0.08);
    const beatLevel = bgm.getBeatLevel(treeScene.clock.elapsedTime);
    director.update(dt);
    treeScene.update(dt, photoFrames, beatLevel);
  }
  renderLoop();

  const bootMask = document.getElementById('boot-mask');
  if (bootMask) {
    bootMask.classList.add('fade-out');
    setTimeout(() => bootMask.remove(), 550);
  }

  const handController = new HandGestureController({
    videoEl: document.getElementById('webcam-video'),
    canvasEl: document.getElementById('webcam-landmarks'),
    onGestureCommit: (gesture, src) => applyGesture(gesture, src),
    onHandMove: (handState) => {
      treeScene.handOffset = handState;
    },
    onWandMove: ({ active, x, y }) => {
      treeScene.setWandNdc(x, y, active, 6, true);
    },
    onFlipCard: () => handleFlipFocusedCard(),
    onStatusChange: (msg, state) => overlay.setGestureStatus(msg, state),
    onMetrics: (txt) => overlay.setGestureMetrics(txt),
  });

  handController.init();

  function getSnapshot(lastTriggerSource = 'query') {
    const focused = photoFrames.getFocusedItem();
    return {
      introCompleted: director.completed,
      mode: treeScene.mode,
      themePreset: treeScene.activeThemeId,
      nebulaMix: Number(treeScene.nebulaMix.toFixed(3)),
      heartMix: Number(treeScene.heartMix.toFixed(3)),
      photoCount: photoFrames.items.length,
      wishCount: treeScene.wishOrnaments.length,
      focusedIndex: photoFrames.focusedIndex,
      focusedCaption: focused?.caption || null,
      focusedFlipped: Boolean(focused?.isFlipped),
      cameraActive: handController.cameraReady,
      lastTriggerSource,
    };
  }

  window.__TREE_APP__ = {
    ready: photosReadyPromise.then(() => true),
    triggerGesture: (gestureName) => handController.commitGesture(gestureName, 'test-hook'),
    flipCard: () => handleFlipFocusedCard(),
    setTheme: (id) => {
      overlay.syncThemeButton(id);
      return treeScene.setThemePreset(id);
    },
    submitWish: (payload) => submitWish(payload),
    skipIntro: () => {
      director.skipToReady();
      overlay.updateActiveModeUI(treeScene.mode, photoFrames.getFocusedItem());
      return getSnapshot('skipIntro');
    },
    getState: () => getSnapshot(),
  };
}

bootstrap();
