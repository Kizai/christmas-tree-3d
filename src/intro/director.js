/**
 * 开场一镜到底剧情导演（V2 逐帧复刻版）
 * 严格对应参考视频 48 帧关键时间节点：
 *  - 0.0s ~ 1.1s : const light = gift.open();  礼盒绽放粉白水平光晕，跃出璀璨光球
 *  - 1.1s ~ 3.1s : await light.spiral();       光球拖出连续丝滑圆锥螺旋光轨盘旋至顶并微沉蓄力
 *  - 3.1s ~ 4.3s : const dust = light.scatter(); 轰然炸开！上层星环冲击波扩散 + 下层粉白银河圆盘旋转
 *  - 4.3s ~ 5.8s : await dust.gather();        银河向内聚气收拢，凝出带顶梢微光的全息紫粉树骨轮廓
 *  - 5.8s ~ 8.0s : tree.formFrom(dust);        【灵魂高潮】自底向顶涌起雪白粉浪，逐层点亮整棵蓬松雪松！
 *  - 8.3s ~ 9.9s : await dust.trace(ribbon);   柔光樱花丝带沿松枝盘旋而上
 *  - 10.0s~ 11.1s: tree.tip = heart(dust);     树顶先浮暗影心形，随即点亮跳动粉色粒子爱心
 *  - 11.2s~ 12.4s: write("Merry Christmas");   圣诞树微移留白，拍立得合照轻盈浮现 + 右侧祝福语打字机浮现
 */

const CODE_STEPS = [
  { at: 0.05, lines: ['// Christmas Eve', 'const tree = new Pine();', ''] },
  { at: 0.45, lines: ['const light = gift.open();'] },
  { at: 1.15, lines: ['await light.spiral();'] },
  { at: 3.10, lines: ['const dust = light.scatter();'] },
  { at: 4.30, lines: ['await dust.gather();', ''] },
  { at: 5.35, lines: ['tree.formFrom(dust);', ''] },
  { at: 8.25, lines: ['await dust.trace(ribbon);'] },
  { at: 9.95, lines: ['tree.tip = heart(dust);'] },
  { at: 11.15, lines: ['write("Merry Christmas");'] },
];

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t) {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutCubic(t) {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export class IntroDirector {
  constructor({ treeScene, photoFrames, overlay, bgm, enabled = true }) {
    this.treeScene = treeScene;
    this.photoFrames = photoFrames;
    this.overlay = overlay;
    this.bgm = bgm;
    this.enabled = enabled;

    this.elapsed = 0;
    this.completed = false;
    this.greetingTriggered = false;
    this.sparklePlayed = false;
    this.emittedStepIndex = -1;
  }

  start() {
    if (!this.enabled) {
      this.skipToReady();
      return;
    }
    this.elapsed = 0;
    this.completed = false;
  }

  /** 一键跳过开场直接进入完整圣诞树 + 手势可交互态 */
  skipToReady() {
    this.completed = true;
    const s = this.treeScene.introState;
    s.centerGiftOpacity = 0;
    s.spiralVisible = false;
    s.spiralLineFade = 0;
    s.shockwaveAlpha = 0;
    s.dustAlpha = 1;
    s.burstExpand = 1;
    s.gatherShrink = 1;
    s.diskToTree = 1;
    s.ghostSpireAlpha = 0;
    s.sweepProgress = 1.12;
    s.baseGiftOpacity = 1;
    s.ribbonProgress = 1;
    s.heartGhost = 1;
    s.heartProgress = 1;
    s.starsOpacity = 0.88;
    s.layoutShiftRight = 1;

    this.photoFrames.revealOpacity = 1;
    const allLines = CODE_STEPS.flatMap((step) => step.lines);
    this.overlay.setCodeLinesInstant(allLines);
    this.overlay.startGreetingTypewriter(true);
    this.overlay.setInteractiveReady(true);
  }

  update(dt) {
    if (this.completed) return;

    this.elapsed += dt;
    const t = this.elapsed;
    const s = this.treeScene.introState;

    // 同步推进左上角 noel.js 代码敲击
    while (
      this.emittedStepIndex + 1 < CODE_STEPS.length &&
      t >= CODE_STEPS[this.emittedStepIndex + 1].at
    ) {
      this.emittedStepIndex++;
      this.overlay.enqueueCodeLines(CODE_STEPS[this.emittedStepIndex].lines);
    }

    // 1. 阶段 A (0.0s ~ 1.4s): 礼盒发亮微启并优雅隐去
    const openGlow = Math.sin(clamp01((t - 0.35) / 0.7) * Math.PI);
    s.centerGiftGlow = 0.42 + openGlow * 1.35;
    s.centerGiftLidOpen = easeOutCubic((t - 0.5) / 0.55);
    s.centerGiftOpacity = 1 - easeInOutCubic((t - 0.85) / 0.65);

    if (t >= 0.65 && !this.sparklePlayed) {
      this.sparklePlayed = true;
      this.bgm?.playSparkleBurst();
    }

    // 2. 阶段 B (0.85s ~ 3.15s): 光球沿螺旋线盘旋升空并留下清晰连续发光曲线
    if (t >= 0.82 && t < 3.18) {
      s.spiralVisible = true;
      s.spiralProgress = easeInOutCubic((t - 0.82) / 2.28);
      s.spiralLineFade = 1;
    } else if (t >= 3.18 && t < 3.55) {
      s.spiralVisible = false;
      s.spiralProgress = 1;
      s.spiralLineFade = 1 - easeOutCubic((t - 3.18) / 0.35);
    } else {
      s.spiralVisible = false;
      s.spiralLineFade = 0;
    }

    // 3. 阶段 C (3.12s ~ 4.35s): 顶端炸开！高光星环冲击波扩散 + 粉白银河圆盘铺开
    if (t >= 3.12 && t < 4.25) {
      s.shockwaveProgress = easeOutCubic((t - 3.12) / 0.95);
      s.shockwaveAlpha = (1 - easeInOutCubic((t - 3.25) / 0.9)) * 0.95;
    } else {
      s.shockwaveAlpha = 0;
    }

    s.dustAlpha = easeOutCubic((t - 3.10) / 0.32);
    s.burstExpand = easeOutCubic((t - 3.12) / 0.58);

    // 4. 阶段 D (4.30s ~ 5.85s): 银河圆盘向中心聚拢，浮现半透明全息树骨与顶梢微光丝
    s.gatherShrink = easeInOutCubic((t - 4.30) / 1.05);
    s.diskToTree = easeInOutCubic((t - 4.95) / 0.95);

    // 顶梢导引丝在树骨成形时亮起，待自底向顶光浪到达树尖后功成身退
    const spireFadeIn = easeInOutCubic((t - 5.25) / 0.55);
    const spireFadeOut = 1 - easeInOutCubic((t - 7.55) / 0.55);
    s.ghostSpireAlpha = spireFadeIn * spireFadeOut;

    // 5. 阶段 E (5.80s ~ 8.05s): 自底向顶涌起雪白粉浪，逐层点亮整棵雪松！
    if (t < 5.80) {
      s.sweepProgress = -0.08;
    } else {
      s.sweepProgress = -0.06 + 1.16 * easeInOutCubic((t - 5.80) / 2.20);
    }
    s.baseGiftOpacity = easeInOutCubic((t - 6.15) / 1.1);
    s.starsOpacity = 0.05 + 0.83 * easeInOutCubic((t - 7.1) / 1.8);

    // 6. 阶段 F (8.30s ~ 9.95s): 樱花粉丝绒丝带自底向顶环绕描画
    s.ribbonProgress = easeInOutCubic((t - 8.30) / 1.60);

    // 7. 阶段 G (9.95s ~ 11.15s): 树顶先浮现心形暗影，再璀璨点亮
    s.heartGhost = easeOutCubic((t - 9.95) / 0.40);
    s.heartProgress = easeInOutCubic((t - 10.30) / 0.80);

    // 8. 阶段 H (11.15s ~ 12.45s): 树体微左移留白 + 拍立得柔和浮现 + 右侧祝福语打字机启动
    s.layoutShiftRight = easeInOutCubic((t - 11.10) / 1.25);
    this.photoFrames.revealOpacity = easeInOutCubic((t - 11.20) / 1.15);

    if (t >= 11.15 && !this.greetingTriggered) {
      this.greetingTriggered = true;
      this.overlay.startGreetingTypewriter(false);
    }

    if (t >= 12.50) {
      this.completed = true;
      s.centerGiftOpacity = 0;
      s.spiralVisible = false;
      s.spiralLineFade = 0;
      s.shockwaveAlpha = 0;
      s.dustAlpha = 1;
      s.burstExpand = 1;
      s.gatherShrink = 1;
      s.diskToTree = 1;
      s.ghostSpireAlpha = 0;
      s.sweepProgress = 1.12;
      s.baseGiftOpacity = 1;
      s.ribbonProgress = 1;
      s.heartGhost = 1;
      s.heartProgress = 1;
      s.starsOpacity = 0.88;
      s.layoutShiftRight = 1;
      this.photoFrames.revealOpacity = 1;
      this.overlay.setInteractiveReady(true);
    }
  }
}
