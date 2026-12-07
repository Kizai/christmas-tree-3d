/**
 * MediaPipe 双手增强手势识别引擎 (2026 旗舰版)
 * 支持 5 种高精度手势与空间交互：
 *  1) ✊ FIST (握拳)                 -> 粒子流体聚合成 3D 圣诞树 (TREE)
 *  2) 🖐️ OPEN_PALM (五指张开+挥手)  -> 漫天星云散开并随手旋转视角 (SCATTER)
 *  3) 🤏 PINCH (拇指食指捏合)        -> 抓取放大 3D 拍立得合照；放大态下手掌翻转可触发 180° 相卡翻面看悄悄话 (FOCUS)
 *  4) ✌️ HEART_GESTURE (比耶 / 🫶双手靠近比心) -> 【彩蛋】整棵树化作巨型 3D 跳动银河爱心 + 拍立得星环公转 (HEART_RING)
 *  5) ☝️ POINT_WAND (单食指伸出挥动) -> 【魔法仙女棒】指尖实时在 3D 空间绘制璀璨花火并拨动松枝粒子泛起涟漪！
 */

import { FilesetResolver, HandLandmarker } from '../../assets/vendor/mediapipe/vision_bundle.mjs';

const LOCAL_WASM_DIR = './assets/vendor/mediapipe/wasm';
const LOCAL_MODEL_PATH = './assets/vendor/models/hand_landmarker.task';

const THRESHOLDS = {
  minHandSize: 0.025,
  fistRatio: 1.46,
  openRatio: 1.74,
  pinchRatio: 0.35,
  holdFrames: 4,
};

export class HandGestureController {
  constructor({
    videoEl,
    canvasEl,
    onGestureCommit,
    onHandMove,
    onWandMove,
    onFlipCard,
    onStatusChange,
    onMetrics,
  }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl ? canvasEl.getContext('2d') : null;

    this.onGestureCommit = onGestureCommit;
    this.onHandMove = onHandMove;
    this.onWandMove = onWandMove;
    this.onFlipCard = onFlipCard;
    this.onStatusChange = onStatusChange;
    this.onMetrics = onMetrics;

    this.landmarker = null;
    this.cameraReady = false;
    this.lastVideoTime = -1;
    this.activeGesture = 'NONE';
    this.candidateGesture = 'NONE';
    this.candidateCount = 0;
    this.pinchLatched = false;
    this.lastPalmSign = 0;
    this.flipCooldownUntil = 0;
    this.consecutiveErrors = 0;
  }

  async init() {
    this.onStatusChange?.('正在加载本地手势引擎…', 'loading');

    try {
      const vision = await FilesetResolver.forVisionTasks(LOCAL_WASM_DIR);
      try {
        this.landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: LOCAL_MODEL_PATH, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numHands: 2,
        });
      } catch {
        this.landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: LOCAL_MODEL_PATH, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numHands: 2,
        });
      }
    } catch (err) {
      console.warn('[gesture] 模型初始化失败，使用触控/按键模式', err);
      this.onStatusChange?.('手势未启用 · 可用下方按钮/鼠标魔法互动', 'fallback');
      return false;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      this.onStatusChange?.('无摄像头 · 已启用鼠标仙女棒与按钮互动', 'fallback');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode: 'user' },
        audio: false,
      });

      this.videoEl.srcObject = stream;
      await this.videoEl.play().catch(() => {});
      this.cameraReady = true;
      this.onStatusChange?.('摄像头已就绪 · ✊聚树 🖐️星云 🤏合照 ✌️爱心 ☝️仙女棒', 'active');
      this.loop();
      return true;
    } catch {
      this.onStatusChange?.('未开启摄像头 · 鼠标划过即仙女棒，按钮同样可玩', 'fallback');
      return false;
    }
  }

  loop = () => {
    requestAnimationFrame(this.loop);
    if (!this.landmarker || !this.videoEl || this.videoEl.readyState < 2) return;
    if (this.videoEl.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.videoEl.currentTime;

    try {
      const res = this.landmarker.detectForVideo(this.videoEl, performance.now());
      this.consecutiveErrors = 0;
      this.handleResult(res);
    } catch {
      if (++this.consecutiveErrors === 30) {
        this.onStatusChange?.('手势识别暂停 · 可用下方按钮互动', 'fallback');
      }
    }
  };

  handleResult(result) {
    if (this.ctx && this.canvasEl) {
      this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    }

    if (!result?.landmarks?.length) {
      this.onHandMove?.({ detected: false, x: 0, y: 0 });
      this.onWandMove?.({ active: false, x: 0, y: 0 });
      this.onMetrics?.('未检测到手部');
      this.candidateCount = 0;
      this.pinchLatched = false;
      return;
    }

    for (const handLm of result.landmarks) {
      this.drawLandmarks(handLm);
    }

    // 1. 双手靠近比心检测 (🫶 Two-Hand Heart)
    if (result.landmarks.length >= 2) {
      const h1 = result.landmarks[0];
      const h2 = result.landmarks[1];
      const indexTipGap = Math.hypot(h1[8].x - h2[8].x, h1[8].y - h2[8].y);
      const thumbTipGap = Math.hypot(h1[4].x - h2[4].x, h1[4].y - h2[4].y);
      if (indexTipGap < 0.16 && thumbTipGap < 0.20) {
        this.onWandMove?.({ active: false, x: 0, y: 0 });
        this.pushCandidate('HEART');
        return;
      }
    }

    const lm = result.landmarks[0];
    const wrist = lm[0];
    const middleMcp = lm[9];
    const handSize = Math.hypot(middleMcp.x - wrist.x, middleMcp.y - wrist.y);
    if (handSize < THRESHOLDS.minHandSize) {
      this.onHandMove?.({ detected: false, x: 0, y: 0 });
      this.onWandMove?.({ active: false, x: 0, y: 0 });
      return;
    }

    const normX = -(middleMcp.x - 0.5) * 2;
    const normY = (middleMcp.y - 0.5) * 2;
    this.onHandMove?.({ detected: true, x: normX, y: normY });

    // 手掌正背面朝向变化检测（放大看拍立得时翻手腕即可触发 180° 翻面看悄悄话）
    const palmCross =
      (lm[5].x - wrist.x) * (lm[17].y - wrist.y) - (lm[5].y - wrist.y) * (lm[17].x - wrist.x);
    const palmSign = Math.abs(palmCross) > 0.004 ? Math.sign(palmCross) : 0;
    const now = performance.now();
    if (
      palmSign !== 0 &&
      this.lastPalmSign !== 0 &&
      palmSign !== this.lastPalmSign &&
      now > this.flipCooldownUntil
    ) {
      this.flipCooldownUntil = now + 950;
      this.onFlipCard?.('palm-flip');
    }
    if (palmSign !== 0) this.lastPalmSign = palmSign;

    // 各指伸展比例
    const dIndex = Math.hypot(lm[8].x - wrist.x, lm[8].y - wrist.y) / handSize;
    const dMiddle = Math.hypot(lm[12].x - wrist.x, lm[12].y - wrist.y) / handSize;
    const dRing = Math.hypot(lm[16].x - wrist.x, lm[16].y - wrist.y) / handSize;
    const dPinky = Math.hypot(lm[20].x - wrist.x, lm[20].y - wrist.y) / handSize;
    const extensionRatio = (dIndex + dMiddle + dRing + dPinky) / 4;
    const pinchRatio = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y) / handSize;

    this.onMetrics?.(
      `ext ${extensionRatio.toFixed(2)} · pinch ${pinchRatio.toFixed(2)} · idx ${dIndex.toFixed(2)}`
    );

    // 2. ☝️ 单食指仙女棒判定：食指明显伸直，其余三指收起，且未捏合
    const isSinglePointing =
      dIndex > 1.65 && dMiddle < 1.38 && dRing < 1.35 && dPinky < 1.35 && pinchRatio > 0.45;
    if (isSinglePointing) {
      const tipNdcX = -(lm[8].x - 0.5) * 2;
      const tipNdcY = -(lm[8].y - 0.5) * 2;
      this.onWandMove?.({ active: true, x: tipNdcX, y: tipNdcY });
      return;
    } else {
      this.onWandMove?.({ active: false, x: 0, y: 0 });
    }

    // 3. ✌️ 比耶 / 剪刀手判定：食指+中指伸直，无名指+小指收起 -> 触发巨型跳动爱心星环彩蛋！
    const isVictoryHeart =
      dIndex > 1.68 && dMiddle > 1.65 && dRing < 1.36 && dPinky < 1.36 && pinchRatio > 0.42;

    let detected = 'HOLD';
    if (extensionRatio < THRESHOLDS.fistRatio) {
      detected = 'FIST';
      this.pinchLatched = false;
    } else if (isVictoryHeart) {
      detected = 'HEART';
      this.pinchLatched = false;
    } else if (pinchRatio < THRESHOLDS.pinchRatio) {
      detected = 'PINCH';
    } else if (extensionRatio > THRESHOLDS.openRatio) {
      detected = 'OPEN_PALM';
      this.pinchLatched = false;
    } else if (pinchRatio > THRESHOLDS.pinchRatio * 1.35) {
      this.pinchLatched = false;
    }

    if (detected !== 'HOLD') {
      this.pushCandidate(detected);
    }
  }

  pushCandidate(detected) {
    if (detected === this.candidateGesture) {
      this.candidateCount++;
    } else {
      this.candidateGesture = detected;
      this.candidateCount = 1;
    }

    if (this.candidateCount >= THRESHOLDS.holdFrames) {
      if (detected === 'PINCH') {
        if (!this.pinchLatched) {
          this.pinchLatched = true;
          this.commitGesture('PINCH', 'webcam');
        }
      } else if (this.activeGesture !== detected) {
        this.commitGesture(detected, 'webcam');
      }
    }
  }

  commitGesture(gestureName, source = 'manual') {
    this.activeGesture = gestureName;
    this.onGestureCommit?.(gestureName, source);
  }

  drawLandmarks(lm) {
    if (!this.ctx || !this.canvasEl) return;
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    this.ctx.fillStyle = '#ff7eb9';
    for (const pt of lm) {
      this.ctx.beginPath();
      this.ctx.arc((1 - pt.x) * w, pt.y * h, 2.4, 0, Math.PI * 2);
      this.ctx.fill();
    }
  }
}
