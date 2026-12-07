/**
 * 3D 粒子圣诞树旗舰场景引擎 (V3 2026 创意交互版)
 * 核心特性：
 *  1) 逐帧还原开场运镜：礼盒横向光晕 -> 连续螺旋升空光轨 -> 星环冲击波与银河漩涡 -> 自底向顶涌起雪浪渲染 56,000+ 丝绒雪松
 *  2) GPU 旋度流场丝滑变形 (Curl-Noise Helical Flow Morphing)：粒子切换形态沿星河弧线丝滑流转，绝不生硬直线飞移
 *  3) 隐藏彩蛋形态 HEART_RING (✌️比耶 / 🫶双手比心)：整棵树化作巨型 3D 跳动银河玫瑰爱心 + 漫天庆祝烟花
 *  4) 指尖魔法仙女棒 (☝️单指挥动 / 鼠标划过)：实时喷射带重力下坠的璀璨花火轨迹，并在树身激起局部粒子涟漪力场
 *  5) 许愿流星飞上树梢 (Shooting Star Wishes)：流星划破夜空落定树枝化作常亮金色许愿星，点击可查看心愿签
 *  6) 音乐节拍实时律动 + 四大高定电影色盘无感平滑切换
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { THEME_PRESETS } from '../../config/order.js';

export const TREE_METRICS = {
  height: 21.0,
  baseRadius: 8.5,
  baseY: -10.3,
  tipY: 10.7,
};

function damp(k, dt) {
  return 1 - Math.exp(-k * dt);
}

function createVelvetGlowSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 232, 246, 0.74)');
  grad.addColorStop(0.52, 'rgba(255, 175, 218, 0.25)');
  grad.addColorStop(0.82, 'rgba(235, 120, 185, 0.05)');
  grad.addColorStop(1, 'rgba(235, 120, 185, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAnamorphicFlareTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const core = ctx.createRadialGradient(256, 64, 0, 256, 64, 60);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.32, 'rgba(255,185,228,0.85)');
  core.addColorStop(0.7, 'rgba(235,105,175,0.22)');
  core.addColorStop(1, 'rgba(235,105,175,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, 512, 128);

  const streak = ctx.createLinearGradient(0, 64, 512, 64);
  streak.addColorStop(0, 'rgba(255,130,195,0)');
  streak.addColorStop(0.25, 'rgba(255,165,215,0.28)');
  streak.addColorStop(0.5, 'rgba(255,255,255,0.95)');
  streak.addColorStop(0.75, 'rgba(255,165,215,0.28)');
  streak.addColorStop(1, 'rgba(255,130,195,0)');
  ctx.fillStyle = streak;
  ctx.fillRect(0, 56, 512, 16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 生成四角芒星贴图（用于树梢许愿星与仙女棒闪光） */
function createStarSparkleTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  const rad = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  rad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  rad.addColorStop(0.3, 'rgba(255, 230, 150, 0.75)');
  rad.addColorStop(1, 'rgba(255, 190, 90, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 64, 64);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.ellipse(32, 32, 28, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(32, 32, 2.2, 28, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * V3 主雪松粒子顶点着色器
 * 包含：旋度流场变形 (Curl Swirl)、巨型 3D 跳动爱心形态 (aPosHeart)、指尖涟漪力场 (uWandLocal)、实时主题混色与音乐律动
 */
const PINE_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aPosDisk;
  attribute vec3 aPosNebula;
  attribute vec3 aPosHeart;
  attribute float aSnowWeight;
  attribute float aSize;
  attribute float aPhase;
  attribute float aHeightNorm;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uBurstExpand;
  uniform float uGatherShrink;
  uniform float uDiskToTree;
  uniform float uSweepProgress;
  uniform float uNebulaMix;
  uniform float uHeartMix;       // 0 -> 1 巨型 3D 跳动爱心星环态
  uniform float uGlobalAlpha;
  uniform float uBeat;           // 0..1 音乐实时节拍能量

  // 动态主题调色板（支持运行时平滑过渡）
  uniform vec3 uColShadow;
  uniform vec3 uColMid;
  uniform vec3 uColSoft;
  uniform vec3 uColSnow;
  uniform vec3 uColHeart;

  // 指尖仙女棒局部空间排斥涟漪力场
  uniform vec3 uWandLocal;
  uniform float uWandStrength;

  varying vec3 vColor;
  varying float vAlpha;

  // 轻量 3D 旋度流场偏移，让形态过渡如星河丝绸般弧线流转
  vec3 flowSwirl(vec3 p, float amount, float phase) {
    if (amount <= 0.001) return vec3(0.0);
    float ang = amount * 2.6 + phase * 0.35;
    vec3 swirl = vec3(
      sin(p.y * 0.28 + uTime * 2.2 + phase),
      cos(p.x * 0.25 - uTime * 1.8 + phase),
      sin(p.z * 0.28 + uTime * 2.0 - phase)
    );
    return swirl * (amount * 2.8) + vec3(-p.z, 0.35 * sin(ang), p.x) * (amount * 0.22);
  }

  void main() {
    // 1. 根据当前主题色盘实时插值雪松色彩
    vec3 pineColor;
    if (aSnowWeight < 0.30) {
      pineColor = mix(uColShadow, uColMid, aSnowWeight / 0.30);
    } else if (aSnowWeight < 0.64) {
      pineColor = mix(uColMid, uColSoft, (aSnowWeight - 0.30) / 0.34);
    } else {
      pineColor = mix(uColSoft, uColSnow, (aSnowWeight - 0.64) / 0.36);
    }

    // 2. 开场圆盘漩涡
    vec3 burstOrigin = vec3(0.0, 2.2, 0.0);
    float spinSpeed = 1.35 + uGatherShrink * 1.4;
    float diskAngle = uTime * spinSpeed - length(aPosDisk.xz) * 0.16;
    float cs = cos(diskAngle);
    float sn = sin(diskAngle);
    float shrinkFactor = mix(1.0, 0.34, smoothstep(0.0, 1.0, uGatherShrink));

    vec3 swirledDisk = vec3(
      (aPosDisk.x * cs - aPosDisk.z * sn) * shrinkFactor,
      mix(aPosDisk.y, aPosDisk.y * 2.2 + 0.8, uGatherShrink) + sin(uTime * 2.2 + aPhase) * 0.18,
      (aPosDisk.x * sn + aPosDisk.z * cs) * shrinkFactor
    );
    vec3 diskStagePos = mix(burstOrigin, swirledDisk, smoothstep(0.0, 1.0, uBurstExpand));

    // 3. 自底向顶波浪点亮雪松
    float diff = uSweepProgress - aHeightNorm;
    float lit = smoothstep(-0.045, 0.035, diff);
    float waveCrest = exp(-pow(diff / 0.058, 2.0)) * step(-0.02, uSweepProgress) * step(uSweepProgress, 1.04);

    vec3 treePos = position;
    float unfurl = mix(0.84, 1.0, lit) + waveCrest * 0.13 + uBeat * 0.018;
    treePos.xz *= unfurl;
    treePos.y += sin(uTime * 1.6 + aPhase) * 0.035;

    float treeFormT = smoothstep(0.0, 1.0, uDiskToTree);
    vec3 stagePos = mix(diskStagePos, treePos, treeFormT);

    // 4. 漫天星云形态 (SCATTER) + 流体旋度过渡弧线
    float nebT = smoothstep(0.0, 1.0, uNebulaMix);
    float nebArc = sin(nebT * 3.1415926);
    vec3 nebulaPos = aPosNebula + vec3(
      sin(uTime * 0.65 + aPhase) * 0.48,
      cos(uTime * 0.55 + aPhase * 1.3) * 0.48,
      sin(uTime * 0.75 + aPhase * 0.7) * 0.48
    );
    vec3 morphedPos = mix(stagePos, nebulaPos, nebT) + flowSwirl(stagePos, nebArc, aPhase);

    // 5. 巨型 3D 跳动银河爱心形态 (HEART_RING 隐藏彩蛋) + 流体旋度过渡弧线
    float heartT = smoothstep(0.0, 1.0, uHeartMix);
    float heartArc = sin(heartT * 3.1415926);
    float giantPulse = 1.0 + (0.048 + uBeat * 0.065) * sin(uTime * 4.2);
    vec3 animatedHeart = aPosHeart * giantPulse + vec3(
      sin(uTime * 1.4 + aPhase) * 0.12,
      cos(uTime * 1.2 + aPhase) * 0.12,
      sin(uTime * 1.6 + aPhase) * 0.12
    );
    vec3 finalPos = mix(morphedPos, animatedHeart, heartT) + flowSwirl(morphedPos, heartArc * 1.15, aPhase);

    // 6. 指尖仙女棒局部粒子涟漪力场（手指或鼠标划过松枝时泛起轻柔星波）
    if (uWandStrength > 0.01) {
      vec3 toParticle = finalPos - uWandLocal;
      float dist = length(toParticle);
      float influence = exp(- (dist * dist) / 9.5) * uWandStrength;
      vec3 pushDir = normalize(toParticle + vec3(0.001, 0.002, 0.001));
      vec3 tangent = vec3(-pushDir.z, 0.35, pushDir.x);
      finalPos += (pushDir * 1.35 + tangent * 0.95) * influence;
    }

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // 7. 色彩与音乐节拍呼吸合成
    float diskRadial = clamp(length(aPosDisk.xz) / 14.0, 0.0, 1.0);
    vec3 diskColor = mix(uColSnow * 1.25, uColMid, pow(diskRadial, 0.75));

    float ringStripes = 0.38 + 0.62 * pow(0.5 + 0.5 * sin(aHeightNorm * 105.0), 2.2);
    vec3 ghostColor = uColShadow * 1.15 * ringStripes;
    float ghostAlpha = 0.14 * ringStripes;

    float twinkle = 0.85 + 0.22 * sin(uTime * 3.1 + aPhase * 6.2831);
    float beatGlow = 1.0 + uBeat * 0.26;
    vec3 litTreeColor = pineColor * (1.60 * beatGlow) + uColSnow * (waveCrest * 1.15);
    float litTreeAlpha = mix(ghostAlpha, 0.92 * twinkle, lit) + waveCrest * 0.38;

    vec3 treeStageColor = mix(ghostColor, litTreeColor, max(lit, waveCrest * 0.8));
    vec3 baseColor = mix(diskColor, treeStageColor, treeFormT);
    float baseAlpha = mix(mix(0.68, 0.36, uGatherShrink) * twinkle, litTreeAlpha, treeFormT);

    vec3 nebColor = pineColor * (1.35 * beatGlow);
    vec3 heartModeColor = mix(uColHeart * 1.55, uColSnow * 1.35, pow(aSnowWeight, 1.4)) * beatGlow;

    vec3 finalColor = mix(mix(baseColor, nebColor, nebT), heartModeColor, heartT);
    float finalAlpha = mix(mix(baseAlpha, 0.86 * twinkle, nebT), 0.92 * twinkle, heartT);

    // 仙女棒掠过处局部增亮闪耀
    if (uWandStrength > 0.01) {
      float d = length(finalPos - uWandLocal);
      finalColor += uColSnow * (exp(-(d * d) / 7.5) * uWandStrength * 0.85);
    }

    float sizeScale = mix(
      mix(1.15, mix(0.62, 1.0, lit) + waveCrest * 0.42, treeFormT),
      1.22,
      max(nebT, heartT * 0.85)
    );
    float perspectiveSize = aSize * sizeScale * (1.0 + uBeat * 0.12) * uPixelRatio * (300.0 / max(-mvPosition.z, 1.0));
    gl_PointSize = clamp(perspectiveSize, 0.8, 56.0);

    vColor = finalColor;
    vAlpha = uGlobalAlpha * finalAlpha;
  }
`;

const ACCENT_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aPosDisk;
  attribute vec3 aPosNebula;
  attribute vec3 aPosHeart;
  attribute float aCenterWeight;
  attribute float aSize;
  attribute float aPhase;
  attribute float aRevealOrder;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uDiskToTree;
  uniform float uNebulaMix;
  uniform float uHeartMix;
  uniform float uRevealProgress;
  uniform float uGhostFloor;
  uniform float uGlobalAlpha;
  uniform float uHeartbeat;
  uniform float uBeat;
  uniform vec3 uAccentEdge;
  uniform vec3 uAccentCore;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 treePos = position * uHeartbeat;
    treePos.y += sin(uTime * 1.8 + aPhase) * 0.03;

    vec3 basePos = mix(aPosDisk, treePos, smoothstep(0.0, 1.0, uDiskToTree));
    vec3 nebulaPos = aPosNebula + vec3(
      sin(uTime * 0.7 + aPhase) * 0.4,
      cos(uTime * 0.6 + aPhase * 1.3) * 0.4,
      sin(uTime * 0.8 + aPhase * 0.7) * 0.4
    );

    float nebT = smoothstep(0.0, 1.0, uNebulaMix);
    float heartT = smoothstep(0.0, 1.0, uHeartMix);
    float arc = sin(max(nebT, heartT) * 3.1415926);
    vec3 swirlOffset = vec3(
      sin(basePos.y * 0.3 + uTime * 2.0 + aPhase),
      cos(basePos.x * 0.3 + aPhase),
      cos(basePos.z * 0.3 + uTime * 2.0)
    ) * (arc * 2.1);

    vec3 giantRingPos = aPosHeart * (1.0 + 0.04 * sin(uTime * 4.2));
    vec3 finalPos = mix(mix(basePos, nebulaPos, nebT), giantRingPos, heartT) + swirlOffset;

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float revealMask = max(uGhostFloor, smoothstep(aRevealOrder - 0.07, aRevealOrder + 0.02, uRevealProgress));
    float headGlow = 1.0 + 1.25 * exp(-pow((uRevealProgress - aRevealOrder) * 22.0, 2.0)) * step(0.01, uRevealProgress) * step(uRevealProgress, 0.99);
    float twinkle = 0.84 + 0.22 * sin(uTime * 3.5 + aPhase * 6.2831);

    float perspectiveSize = aSize * headGlow * (1.0 + uBeat * 0.14) * uPixelRatio * (300.0 / max(-mvPosition.z, 1.0));
    gl_PointSize = clamp(perspectiveSize, 0.8, 58.0);

    vec3 col = mix(uAccentEdge, uAccentCore, aCenterWeight);
    vColor = col * (1.22 + uBeat * 0.25 + 0.32 * (headGlow - 1.0));
    vAlpha = uGlobalAlpha * revealMask * twinkle;
  }
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uSprite;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.003) discard;
    vec4 tex = texture2D(uSprite, gl_PointCoord);
    float alpha = tex.a * vAlpha;
    if (alpha <= 0.003) discard;
    gl_FragColor = vec4(vColor * tex.rgb, alpha);
  }
`;

export class PinkTreeScene {
  constructor(container, config, callbacks = {}) {
    this.container = container;
    this.config = config;
    this.callbacks = callbacks;
    this.clock = new THREE.Clock();

    this.mode = 'TREE'; // TREE | SCATTER | FOCUS | HEART_RING
    this.nebulaMix = 0;
    this.targetNebulaMix = 0;
    this.heartMix = 0;
    this.targetHeartMix = 0;

    // 当前与目标主题色彩（平滑插值换肤）
    const initTheme = THEME_PRESETS[config.themePreset] || THEME_PRESETS.sakura;
    this.activeThemeId = initTheme.id;
    this.themeColors = this.parseThemeColors(initTheme);
    this.targetThemeColors = this.parseThemeColors(initTheme);

    this.introState = {
      centerGiftOpacity: 1,
      centerGiftLidOpen: 0,
      centerGiftGlow: 0.45,
      spiralVisible: false,
      spiralProgress: 0,
      spiralLineFade: 1,
      shockwaveProgress: 0,
      shockwaveAlpha: 0,
      dustAlpha: 0,
      burstExpand: 0,
      gatherShrink: 0,
      diskToTree: 0,
      ghostSpireAlpha: 0,
      sweepProgress: -0.08,
      baseGiftOpacity: 0,
      ribbonProgress: 0,
      heartGhost: 0,
      heartProgress: 0,
      starsOpacity: 0.05,
      layoutShiftRight: 0,
    };

    this.rotation = { x: 0, y: 0 };
    this.handOffset = { detected: false, x: 0, y: 0 };
    this.userDragging = false;

    // 指尖仙女棒状态
    this.wandWorldPos = new THREE.Vector3(0, 0, 10);
    this.wandLocalPos = new THREE.Vector3(0, 0, 10);
    this.wandStrength = 0;
    this.targetWandStrength = 0;
    this._invMainMat = new THREE.Matrix4();
    this._rayVec = new THREE.Vector3();

    // 许愿星与飞行流星列表
    this.wishOrnaments = [];
    this.flyingMeteors = [];

    this.initCore();
    this.createStarfieldAndSnow();
    this.createIntroGiftAndSpiral();
    this.createShockwaveRing();
    this.createPineTreeParticles();
    this.createGhostSpireGuide();
    this.createBaseMiniatureGift();
    this.createSpiralRibbon();
    this.createHeartTopper();
    this.createSparklerAndFireworks();
    this.initWishSystem();
  }

  parseThemeColors(preset) {
    return {
      bg: new THREE.Color(preset.bg),
      shadow: new THREE.Color(preset.shadow),
      mid: new THREE.Color(preset.mid),
      soft: new THREE.Color(preset.soft),
      snow: new THREE.Color(preset.snow),
      ribbon: new THREE.Color(preset.ribbon),
      heart: new THREE.Color(preset.heart),
    };
  }

  setThemePreset(themeId) {
    const preset = THEME_PRESETS[themeId] || THEME_PRESETS.sakura;
    this.activeThemeId = preset.id;
    this.targetThemeColors = this.parseThemeColors(preset);
    return preset;
  }

  initCore() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = this.themeColors.bg.clone();
    this.scene.fog = new THREE.FogExp2(this.themeColors.bg.getHex(), 0.0075);

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 400);
    this.camera.position.set(0, 0.8, 46);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(w, h);
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.container.appendChild(this.renderer.domElement);

    this.stageGroup = new THREE.Group();
    this.scene.add(this.stageGroup);

    this.mainGroup = new THREE.Group();
    this.stageGroup.add(this.mainGroup);

    this.scene.add(new THREE.AmbientLight(0xffeaf4, 1.25));
    this.keyLight = new THREE.PointLight(0xff94cb, 32, 75, 1.4);
    this.keyLight.position.set(7, 10, 18);
    this.stageGroup.add(this.keyLight);

    const rimLight = new THREE.PointLight(0xffd4ea, 22, 60, 1.5);
    rimLight.position.set(-12, 6, -12);
    this.stageGroup.add(rimLight);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 20;
    this.controls.maxDistance = 85;
    this.controls.target.set(0, 0.5, 0);
    this.controls.addEventListener('start', () => {
      this.userDragging = true;
    });
    this.controls.addEventListener('end', () => {
      this.userDragging = false;
    });

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.78, 0.54, 0.60);
    this.composer.addPass(this.bloomPass);

    this.glowSprite = createVelvetGlowSprite();
    this.flareTexture = createAnamorphicFlareTexture();
    this.starSparkleTexture = createStarSparkleTexture();

    this.bindPointerSparklerWand();
    window.addEventListener('resize', () => this.onResize());
  }

  /** 鼠标/手指在画布上快速划过时同样触发魔法仙女棒花火与树身粒子涟漪！ */
  bindPointerSparklerWand() {
    let lastMoveAt = 0;
    let pointerTimeout = null;
    this.renderer.domElement.addEventListener('pointermove', (e) => {
      const now = performance.now();
      if (now - lastMoveAt < 16) return;
      lastMoveAt = now;

      const rect = this.renderer.domElement.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.setWandNdc(ndcX, ndcY, true, 3);

      clearTimeout(pointerTimeout);
      pointerTimeout = setTimeout(() => {
        if (!this.webcamWandActive) this.targetWandStrength = 0;
      }, 180);
    });
  }

  /** 将归一化屏幕坐标 (-1..1) 反投影到树所在平面并喷射仙女棒花火 */
  setWandNdc(ndcX, ndcY, active, emitCount = 5, fromWebcam = false) {
    if (fromWebcam) this.webcamWandActive = active;
    if (!active) {
      if (fromWebcam) this.targetWandStrength = 0;
      return;
    }

    this._rayVec.set(ndcX, ndcY, 0.5).unproject(this.camera);
    const dir = this._rayVec.sub(this.camera.position).normalize();
    const targetZ = 4.2;
    const dist = (targetZ - this.camera.position.z) / (dir.z || -1);
    this.wandWorldPos.copy(this.camera.position).addScaledVector(dir, Math.max(10, Math.min(60, dist)));
    this.targetWandStrength = 1.0;

    this.emitSparklerParticles(this.wandWorldPos, emitCount);
  }

  createStarfieldAndSnow() {
    const starCount = 1800;
    const starPos = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    const cWhite = new THREE.Color('#ffffff');
    const cPink = new THREE.Color('#ffd9ec');

    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = THREE.MathUtils.randFloatSpread(195);
      starPos[i * 3 + 1] = THREE.MathUtils.randFloatSpread(125);
      starPos[i * 3 + 2] = -22 - Math.random() * 110;

      const c = Math.random() > 0.3 ? cWhite : cPink;
      const b = 0.4 + Math.random() * 0.6;
      starColors[i * 3] = c.r * b;
      starColors[i * 3 + 1] = c.g * b;
      starColors[i * 3 + 2] = c.b * b;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));

    this.starMaterial = new THREE.PointsMaterial({
      size: 0.48,
      map: this.glowSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.05,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.starPoints = new THREE.Points(starGeo, this.starMaterial);
    this.scene.add(this.starPoints);

    this.snowCount = 460;
    const snowPos = new Float32Array(this.snowCount * 3);
    this.snowData = new Float32Array(this.snowCount * 2);

    for (let i = 0; i < this.snowCount; i++) {
      snowPos[i * 3] = THREE.MathUtils.randFloatSpread(90);
      snowPos[i * 3 + 1] = THREE.MathUtils.randFloatSpread(64);
      snowPos[i * 3 + 2] = THREE.MathUtils.randFloatSpread(55);
      this.snowData[i * 2] = 1.3 + Math.random() * 2.3;
      this.snowData[i * 2 + 1] = 0.22 + Math.random() * 0.55;
    }

    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    this.snowMaterial = new THREE.PointsMaterial({
      color: 0xfff2f8,
      size: 0.36,
      map: this.glowSprite,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(snowGeo, this.snowMaterial);
    this.scene.add(this.snowPoints);
  }

  buildGiftMeshGroup(boxHex, ribbonHex) {
    const group = new THREE.Group();
    const boxMat = new THREE.MeshStandardMaterial({
      color: boxHex,
      emissive: 0xb83276,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.12,
      transparent: true,
      opacity: 1,
    });
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: ribbonHex,
      emissive: 0xffb8dc,
      emissiveIntensity: 0.48,
      roughness: 0.25,
      metalness: 0.18,
      transparent: true,
      opacity: 1,
    });

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.85, 2.3), boxMat);
    const vWrap1 = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.89, 2.36), ribbonMat);
    const vWrap2 = new THREE.Mesh(new THREE.BoxGeometry(2.36, 1.89, 0.38), ribbonMat);
    group.add(body, vWrap1, vWrap2);

    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.92, -1.15);
    const lidGroup = new THREE.Group();
    lidGroup.position.set(0, 0.18, 1.15);

    const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.38, 2.52), ribbonMat);
    const lidBand1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 2.58), boxMat);
    const lidBand2 = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.42, 0.42), boxMat);
    lidGroup.add(lidMesh, lidBand1, lidBand2);

    const bowGeo = new THREE.TorusGeometry(0.48, 0.11, 12, 28);
    const bowL = new THREE.Mesh(bowGeo, ribbonMat);
    bowL.position.set(-0.38, 0.48, 0);
    bowL.rotation.set(0.2, 0.25, 0.55);

    const bowR = new THREE.Mesh(bowGeo, ribbonMat);
    bowR.position.set(0.38, 0.48, 0);
    bowR.rotation.set(0.2, -0.25, -0.55);

    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 14), ribbonMat);
    knot.position.set(0, 0.32, 0);

    lidGroup.add(bowL, bowR, knot);
    lidPivot.add(lidGroup);
    group.add(lidPivot);

    return { group, lidPivot, materials: [boxMat, ribbonMat] };
  }

  createIntroGiftAndSpiral() {
    const built = this.buildGiftMeshGroup(0xf49ac5, 0xfff3f9);
    this.centerGift = built.group;
    this.centerGiftLid = built.lidPivot;
    this.centerGiftMats = built.materials;
    this.centerGift.position.set(0, -1.0, 0);
    this.centerGift.rotation.set(0.18, -0.45, 0);

    this.centerGiftFlare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.flareTexture,
        color: 0xffa6d8,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.centerGiftFlare.scale.set(18, 3.6, 1);
    this.centerGiftFlare.position.set(0, 0.2, 0.6);
    this.centerGift.add(this.centerGiftFlare);
    this.stageGroup.add(this.centerGift);

    const ctrlPts = [
      new THREE.Vector3(0, -0.9, 0.5),
      new THREE.Vector3(-4.2, -3.2, 3.5),
      new THREE.Vector3(-9.8, -8.8, 0.0),
    ];
    const spiralSamples = 28;
    for (let i = 1; i <= spiralSamples; i++) {
      const u = i / spiralSamples;
      const angle = Math.PI + u * Math.PI * 2 * 3.35;
      const r = (1 - Math.pow(u, 0.86)) * 9.8 + 0.25;
      const y = THREE.MathUtils.lerp(-8.8, 8.2, Math.pow(u, 0.92));
      ctrlPts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }
    ctrlPts.push(new THREE.Vector3(0.4, 5.2, 0.4));
    ctrlPts.push(new THREE.Vector3(0.0, 2.4, 0.0));
    this.spiralCurve = new THREE.CatmullRomCurve3(ctrlPts);

    this.spiralLineTotalPts = 1200;
    const curvePts = this.spiralCurve.getSpacedPoints(this.spiralLineTotalPts - 1);
    const linePos = new Float32Array(this.spiralLineTotalPts * 3);
    const lineCol = new Float32Array(this.spiralLineTotalPts * 3);
    const cTail = new THREE.Color('#d96da6');
    const cHead = new THREE.Color('#fff7fc');
    const tmp = new THREE.Color();

    curvePts.forEach((pt, idx) => {
      linePos[idx * 3] = pt.x;
      linePos[idx * 3 + 1] = pt.y;
      linePos[idx * 3 + 2] = pt.z;
      tmp.lerpColors(cTail, cHead, Math.pow(idx / this.spiralLineTotalPts, 0.65));
      lineCol[idx * 3] = tmp.r * 1.35;
      lineCol[idx * 3 + 1] = tmp.g * 1.35;
      lineCol[idx * 3 + 2] = tmp.b * 1.35;
    });

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
    lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
    lineGeo.setDrawRange(0, 0);

    this.spiralLineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
    });
    this.spiralLine = new THREE.Line(lineGeo, this.spiralLineMat);
    this.spiralLine.visible = false;
    this.stageGroup.add(this.spiralLine);

    this.emberCount = 420;
    const emberPos = new Float32Array(this.emberCount * 3);
    this.emberMeta = new Float32Array(this.emberCount * 4);
    for (let i = 0; i < this.emberCount; i++) {
      this.emberMeta[i * 4] = Math.random();
      this.emberMeta[i * 4 + 1] = (Math.random() - 0.5) * 0.65;
      this.emberMeta[i * 4 + 2] = Math.random() * 1.35;
      this.emberMeta[i * 4 + 3] = (Math.random() - 0.5) * 0.65;
    }
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    this.emberMat = new THREE.PointsMaterial({
      color: 0xffdbed,
      size: 0.34,
      map: this.glowSprite,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.spiralEmbers = new THREE.Points(emberGeo, this.emberMat);
    this.spiralEmbers.visible = false;
    this.stageGroup.add(this.spiralEmbers);

    this.lightOrb = new THREE.Group();
    const flare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.flareTexture,
        color: 0xffaad9,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    flare.scale.set(17, 4.2, 1);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowSprite,
        color: 0xff94cb,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.scale.set(5.4, 5.4, 1);

    const whiteCore = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowSprite,
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    whiteCore.scale.set(2.5, 2.5, 1);

    this.lightOrb.add(flare, halo, whiteCore);
    this.lightOrb.visible = false;
    this.stageGroup.add(this.lightOrb);
  }

  createShockwaveRing() {
    this.shockCount = 1800;
    const pos = new Float32Array(this.shockCount * 3);
    this.shockAngles = new Float32Array(this.shockCount * 3);

    for (let i = 0; i < this.shockCount; i++) {
      this.shockAngles[i * 3] = Math.random() * Math.PI * 2;
      this.shockAngles[i * 3 + 1] = 0.82 + Math.random() * 0.34;
      this.shockAngles[i * 3 + 2] = (Math.random() - 0.5) * 0.95;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.shockMat = new THREE.PointsMaterial({
      color: 0xffe3f2,
      size: 0.32,
      map: this.glowSprite,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shockPoints = new THREE.Points(geo, this.shockMat);
    this.shockPoints.visible = false;
    this.stageGroup.add(this.shockPoints);
  }

  /** 生成巨型 3D 跳动银河爱心与倾斜星环目标点 */
  sampleGiantHeartPosition(index, total) {
    // 80% 粒子凝聚为饱满立体的巨型 3D 玫瑰爱心，20% 构成环绕爱心的土星璀璨星尘光环！
    if (index < total * 0.8) {
      const t = Math.random() * Math.PI * 2;
      const shell = Math.pow(Math.random(), 0.36);
      const hx = 16 * Math.pow(Math.sin(t), 3) * shell;
      const hy =
        (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * shell;
      const hz = (Math.random() - 0.5) * 8.5 * (1 - shell * 0.52);
      const s = 0.44;
      return [hx * s, 1.4 + hy * s, hz * s];
    }
    // 倾斜 22° 的环绕星尘光环
    const ang = Math.random() * Math.PI * 2;
    const ringR = 11.2 + (Math.random() - 0.5) * 3.2;
    const rx = Math.cos(ang) * ringR;
    const rz = Math.sin(ang) * ringR;
    const tilt = 0.38;
    return [rx, 0.8 + rz * Math.sin(tilt) + (Math.random() - 0.5) * 0.4, rz * Math.cos(tilt)];
  }

  createPineTreeParticles() {
    const foliageCount = 48500;
    const groundMistCount = 7500;
    const total = foliageCount + groundMistCount;

    const posTree = new Float32Array(total * 3);
    const posDisk = new Float32Array(total * 3);
    const posNebula = new Float32Array(total * 3);
    const posHeart = new Float32Array(total * 3);
    const snowWeights = new Float32Array(total);
    const sizes = new Float32Array(total);
    const phases = new Float32Array(total);
    const heightNorms = new Float32Array(total);

    const tiers = 9;
    const H = TREE_METRICS.height;
    const R = TREE_METRICS.baseRadius;

    for (let i = 0; i < total; i++) {
      const i3 = i * 3;

      if (i < foliageCount) {
        const tier = Math.floor(Math.pow(Math.random(), 0.88) * tiers);
        const withinTier = Math.random();
        const hNorm = THREE.MathUtils.clamp((tier + withinTier * 1.08) / tiers, 0.004, 0.998);
        const tierSkirtFlare = 0.82 + 0.32 * Math.pow(1 - withinTier, 1.3);
        const coneEnvelopeR = R * Math.pow(1 - hNorm, 0.90) * tierSkirtFlare + 0.14;

        const numBranches = Math.max(9, Math.round((1 - hNorm * 0.68) * 24));
        const branchIdx = Math.floor(Math.random() * numBranches);
        const branchCenterAngle =
          (branchIdx / numBranches) * Math.PI * 2 + tier * 0.95 + (1 - withinTier) * 0.16;

        const isInnerCoreGlow = i < 3600;
        const rFrac = isInnerCoreGlow ? Math.random() * 0.65 : Math.pow(Math.random(), 0.42);
        const needleSpreadAngle = (Math.random() - 0.5) * (0.34 * (1 - rFrac * 0.3));
        const theta = branchCenterAngle + needleSpreadAngle;

        const lobeContour = 0.86 + 0.20 * Math.cos((theta - branchCenterAngle) * numBranches * 0.5);
        const radius = coneEnvelopeR * lobeContour * rFrac;

        const topSurface = Math.random();
        const droop = Math.pow(rFrac, 1.65) * (1.18 - hNorm * 0.72);
        const thicknessOffset = (topSurface - 0.5) * (0.52 * (1 - hNorm * 0.42));
        const y = TREE_METRICS.baseY + hNorm * H - droop + thicknessOffset;

        posTree[i3] = Math.cos(theta) * radius;
        posTree[i3 + 1] = y;
        posTree[i3 + 2] = Math.sin(theta) * radius;

        const skirtHemBonus = (1 - withinTier) * 0.25;
        const sw = THREE.MathUtils.clamp(rFrac * 0.56 + topSurface * 0.36 + skirtHemBonus, 0, 1);
        snowWeights[i] = sw;

        if (isInnerCoreGlow) {
          sizes[i] = 0.48 + Math.random() * 0.28;
        } else {
          const isSparkle = Math.random() > 0.94;
          sizes[i] = (0.18 + sw * 0.17) * (isSparkle ? 1.65 : 1.0);
        }
        heightNorms[i] = THREE.MathUtils.clamp((y - TREE_METRICS.baseY) / H, 0, 1);
      } else {
        const arm = i % 4;
        const dist = 0.4 + Math.pow(Math.random(), 0.85) * 14.2;
        const angle = (arm * Math.PI * 2) / 4 + dist * 0.38 + (Math.random() - 0.5) * 1.45;
        posTree[i3] = Math.cos(angle) * dist;
        posTree[i3 + 1] = TREE_METRICS.baseY - 0.52 + (Math.random() - 0.5) * 0.28;
        posTree[i3 + 2] = Math.sin(angle) * dist;

        const fade = Math.max(0.24, Math.pow(1 - Math.min(dist / 15.0, 1), 0.7));
        snowWeights[i] = 0.45 + Math.random() * 0.5 * fade;
        sizes[i] = (0.15 + Math.random() * 0.20) * fade;
        heightNorms[i] = 0.01 + (dist / 15.0) * 0.12;
      }

      const armIndex = i % 3;
      const diskR = Math.pow(Math.random(), 0.68) * 16.0;
      const armOffset = (armIndex * Math.PI * 2) / 3 + diskR * 0.34 + (Math.random() - 0.5) * 1.35;
      posDisk[i3] = Math.cos(armOffset) * diskR;
      posDisk[i3 + 1] = -2.4 + (Math.random() - 0.5) * 2.4 * Math.exp(-diskR * 0.09);
      posDisk[i3 + 2] = Math.sin(armOffset) * diskR * 0.68;

      const nebR = 9.5 + Math.random() * 22.0;
      const nebTheta = Math.random() * Math.PI * 2;
      const nebPhi = Math.acos(2 * Math.random() - 1);
      posNebula[i3] = nebR * Math.sin(nebPhi) * Math.cos(nebTheta);
      posNebula[i3 + 1] = nebR * Math.sin(nebPhi) * Math.sin(nebTheta) * 0.82;
      posNebula[i3 + 2] = nebR * Math.cos(nebPhi);

      const [hx, hy, hz] = this.sampleGiantHeartPosition(i, total);
      posHeart[i3] = hx;
      posHeart[i3 + 1] = hy;
      posHeart[i3 + 2] = hz;

      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posTree, 3));
    geo.setAttribute('aPosDisk', new THREE.BufferAttribute(posDisk, 3));
    geo.setAttribute('aPosNebula', new THREE.BufferAttribute(posNebula, 3));
    geo.setAttribute('aPosHeart', new THREE.BufferAttribute(posHeart, 3));
    geo.setAttribute('aSnowWeight', new THREE.BufferAttribute(snowWeights, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aHeightNorm', new THREE.BufferAttribute(heightNorms, 1));

    this.pineUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.pixelRatio },
      uBurstExpand: { value: 0 },
      uGatherShrink: { value: 0 },
      uDiskToTree: { value: 0 },
      uSweepProgress: { value: -0.08 },
      uNebulaMix: { value: 0 },
      uHeartMix: { value: 0 },
      uGlobalAlpha: { value: 0 },
      uBeat: { value: 0 },
      uColShadow: { value: this.themeColors.shadow.clone() },
      uColMid: { value: this.themeColors.mid.clone() },
      uColSoft: { value: this.themeColors.soft.clone() },
      uColSnow: { value: this.themeColors.snow.clone() },
      uColHeart: { value: this.themeColors.heart.clone() },
      uWandLocal: { value: new THREE.Vector3(0, 0, 999) },
      uWandStrength: { value: 0 },
      uSprite: { value: this.glowSprite },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.pineUniforms,
      vertexShader: PINE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.pinePoints = new THREE.Points(geo, mat);
    this.pinePoints.frustumCulled = false;
    this.mainGroup.add(this.pinePoints);
  }

  createGhostSpireGuide() {
    this.ghostSpireGroup = new THREE.Group();
    const pts = [];
    const steps = 220;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = TREE_METRICS.baseY + t * TREE_METRICS.height;
      const r = TREE_METRICS.baseRadius * Math.pow(1 - t, 0.96) * 0.92;
      const angle = t * Math.PI * 2 * 6.5;
      pts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    this.ghostCoilMat = new THREE.LineBasicMaterial({
      color: 0xb9588e,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
    });
    const coilLine = new THREE.Line(geo, this.ghostCoilMat);

    this.ghostApexSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowSprite,
        color: 0xffeaf5,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.ghostApexSprite.scale.set(1.35, 1.35, 1);
    this.ghostApexSprite.position.set(0, TREE_METRICS.tipY + 0.15, 0);

    this.ghostSpireGroup.add(coilLine, this.ghostApexSprite);
    this.mainGroup.add(this.ghostSpireGroup);
  }

  createBaseMiniatureGift() {
    const built = this.buildGiftMeshGroup(0xe4b8ce, 0xffffff);
    this.baseGift = built.group;
    this.baseGiftMats = built.materials;
    this.baseGift.scale.setScalar(0.34);
    this.baseGift.position.set(0, TREE_METRICS.baseY - 0.32, 1.1);
    this.baseGift.visible = false;
    this.mainGroup.add(this.baseGift);
  }

  createSpiralRibbon() {
    const count = 7200;
    const posTree = new Float32Array(count * 3);
    const posDisk = new Float32Array(count * 3);
    const posNebula = new Float32Array(count * 3);
    const posHeart = new Float32Array(count * 3);
    const centerWeights = new Float32Array(count);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const revealOrder = new Float32Array(count);

    const turns = 3.15;
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const t = i / (count - 1);

      const yBase = TREE_METRICS.baseY + 0.55 + t * (TREE_METRICS.height - 1.35);
      const coneR = TREE_METRICS.baseRadius * Math.pow(1 - t, 0.94) * 0.97 + 0.24;
      const angle = t * Math.PI * 2 * turns - Math.PI * 0.42;

      const gauss = (Math.random() + Math.random() + Math.random()) / 3 - 0.5;
      const bandSpreadY = gauss * 1.15 * (1 - t * 0.35);
      const radialJitter = (Math.random() - 0.5) * 0.22;

      posTree[i3] = Math.cos(angle) * (coneR + radialJitter);
      posTree[i3 + 1] = yBase + bandSpreadY;
      posTree[i3 + 2] = Math.sin(angle) * (coneR + radialJitter);

      posDisk[i3] = posTree[i3];
      posDisk[i3 + 1] = posTree[i3 + 1];
      posDisk[i3 + 2] = posTree[i3 + 2];

      const nebR = 10 + Math.random() * 19;
      const nebTheta = Math.random() * Math.PI * 2;
      const nebPhi = Math.acos(2 * Math.random() - 1);
      posNebula[i3] = nebR * Math.sin(nebPhi) * Math.cos(nebTheta);
      posNebula[i3 + 1] = nebR * Math.sin(nebPhi) * Math.sin(nebTheta) * 0.85;
      posNebula[i3 + 2] = nebR * Math.cos(nebPhi);

      // 爱心星环态下丝带化作双层交叉星轨光环
      const rAng = t * Math.PI * 4;
      const ringR = 11.8 + (Math.random() - 0.5) * 1.1;
      posHeart[i3] = Math.cos(rAng) * ringR;
      posHeart[i3 + 1] = 0.8 + Math.sin(rAng) * ringR * 0.36;
      posHeart[i3 + 2] = Math.sin(rAng) * ringR * 0.92;

      const cw = Math.pow(1 - Math.min(Math.abs(gauss) * 2.1, 1), 1.5);
      centerWeights[i] = cw;
      sizes[i] = 0.22 + cw * 0.24;
      phases[i] = Math.random() * Math.PI * 2;
      revealOrder[i] = t;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posTree, 3));
    geo.setAttribute('aPosDisk', new THREE.BufferAttribute(posDisk, 3));
    geo.setAttribute('aPosNebula', new THREE.BufferAttribute(posNebula, 3));
    geo.setAttribute('aPosHeart', new THREE.BufferAttribute(posHeart, 3));
    geo.setAttribute('aCenterWeight', new THREE.BufferAttribute(centerWeights, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aRevealOrder', new THREE.BufferAttribute(revealOrder, 1));

    this.ribbonUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.pixelRatio },
      uDiskToTree: { value: 1 },
      uNebulaMix: { value: 0 },
      uHeartMix: { value: 0 },
      uRevealProgress: { value: 0 },
      uGhostFloor: { value: 0 },
      uGlobalAlpha: { value: 0.92 },
      uHeartbeat: { value: 1 },
      uBeat: { value: 0 },
      uAccentEdge: { value: this.themeColors.ribbon.clone() },
      uAccentCore: { value: this.themeColors.snow.clone() },
      uSprite: { value: this.glowSprite },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.ribbonUniforms,
      vertexShader: ACCENT_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.ribbonPoints = new THREE.Points(geo, mat);
    this.ribbonPoints.frustumCulled = false;
    this.mainGroup.add(this.ribbonPoints);
  }

  createHeartTopper() {
    const count = 2200;
    const posTree = new Float32Array(count * 3);
    const posDisk = new Float32Array(count * 3);
    const posNebula = new Float32Array(count * 3);
    const posHeart = new Float32Array(count * 3);
    const centerWeights = new Float32Array(count);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const revealOrder = new Float32Array(count);

    const heartCenterY = TREE_METRICS.tipY + 0.88;
    const scale = 0.068;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const t = Math.random() * Math.PI * 2;
      const fill = Math.pow(Math.random(), 0.34);

      const hx = 16 * Math.pow(Math.sin(t), 3) * fill;
      const hy =
        (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * fill;
      const hz = (Math.random() - 0.5) * 5.2 * (1 - fill * 0.55);

      posTree[i3] = hx * scale;
      posTree[i3 + 1] = heartCenterY + hy * scale;
      posTree[i3 + 2] = hz * scale;

      posDisk[i3] = posTree[i3] * 1.35;
      posDisk[i3 + 1] = heartCenterY + (posTree[i3 + 1] - heartCenterY) * 1.35;
      posDisk[i3 + 2] = posTree[i3 + 2] * 1.35;

      const nebR = 9 + Math.random() * 16;
      const nebTheta = Math.random() * Math.PI * 2;
      const nebPhi = Math.acos(2 * Math.random() - 1);
      posNebula[i3] = nebR * Math.sin(nebPhi) * Math.cos(nebTheta);
      posNebula[i3 + 1] = nebR * Math.sin(nebPhi) * Math.sin(nebTheta);
      posNebula[i3 + 2] = nebR * Math.cos(nebPhi);

      // 巨型爱心态下融为爱心中心璀璨白金星核
      posHeart[i3] = hx * 0.16;
      posHeart[i3 + 1] = 1.4 + hy * 0.16;
      posHeart[i3 + 2] = hz * 0.16;

      centerWeights[i] = Math.pow(1 - fill, 0.7) * 0.65 + 0.2;
      sizes[i] = 0.19 + (1 - fill * 0.35) * 0.16;
      phases[i] = Math.random() * Math.PI * 2;
      revealOrder[i] = Math.random() * 0.9;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posTree, 3));
    geo.setAttribute('aPosDisk', new THREE.BufferAttribute(posDisk, 3));
    geo.setAttribute('aPosNebula', new THREE.BufferAttribute(posNebula, 3));
    geo.setAttribute('aPosHeart', new THREE.BufferAttribute(posHeart, 3));
    geo.setAttribute('aCenterWeight', new THREE.BufferAttribute(centerWeights, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aRevealOrder', new THREE.BufferAttribute(revealOrder, 1));

    this.heartUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.pixelRatio },
      uDiskToTree: { value: 1 },
      uNebulaMix: { value: 0 },
      uHeartMix: { value: 0 },
      uRevealProgress: { value: 0 },
      uGhostFloor: { value: 0 },
      uGlobalAlpha: { value: 0 },
      uHeartbeat: { value: 1 },
      uBeat: { value: 0 },
      uAccentEdge: { value: this.themeColors.heart.clone() },
      uAccentCore: { value: this.themeColors.snow.clone() },
      uSprite: { value: this.glowSprite },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.heartUniforms,
      vertexShader: ACCENT_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.heartPoints = new THREE.Points(geo, mat);
    this.heartPoints.frustumCulled = false;
    this.mainGroup.add(this.heartPoints);
  }

  /* ==================== 🪄 指尖魔法仙女棒 & 庆祝星尘烟花池 ==================== */

  createSparklerAndFireworks() {
    this.sparkPoolSize = 900;
    this.sparkPos = new Float32Array(this.sparkPoolSize * 3);
    this.sparkCol = new Float32Array(this.sparkPoolSize * 3);
    this.sparkVel = new Float32Array(this.sparkPoolSize * 3);
    this.sparkLife = new Float32Array(this.sparkPoolSize); // <=0 表示空闲
    this.sparkMaxLife = new Float32Array(this.sparkPoolSize);
    this.sparkCursor = 0;

    for (let i = 0; i < this.sparkPoolSize; i++) {
      this.sparkPos[i * 3 + 1] = -999;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.sparkCol, 3));

    this.sparkMat = new THREE.PointsMaterial({
      size: 0.62,
      map: this.starSparkleTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.sparkPoints = new THREE.Points(geo, this.sparkMat);
    this.sparkPoints.frustumCulled = false;
    this.scene.add(this.sparkPoints);
  }

  emitSparklerParticles(worldOrigin, count = 5, burstSpeed = 4.2) {
    const cGold = new THREE.Color('#ffe699');
    const cAccent = this.themeColors.ribbon;
    const cWhite = new THREE.Color('#ffffff');

    for (let n = 0; n < count; n++) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkPoolSize;
      const i3 = idx * 3;

      this.sparkPos[i3] = worldOrigin.x + (Math.random() - 0.5) * 0.25;
      this.sparkPos[i3 + 1] = worldOrigin.y + (Math.random() - 0.5) * 0.25;
      this.sparkPos[i3 + 2] = worldOrigin.z + (Math.random() - 0.5) * 0.25;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = (0.35 + Math.random() * 0.85) * burstSpeed;
      this.sparkVel[i3] = Math.sin(phi) * Math.cos(theta) * spd;
      this.sparkVel[i3 + 1] = Math.sin(phi) * Math.sin(theta) * spd + 1.2;
      this.sparkVel[i3 + 2] = Math.cos(phi) * spd;

      const pick = Math.random();
      const c = pick < 0.45 ? cGold : pick < 0.8 ? cAccent : cWhite;
      this.sparkCol[i3] = c.r * 1.4;
      this.sparkCol[i3 + 1] = c.g * 1.4;
      this.sparkCol[i3 + 2] = c.b * 1.4;

      const life = 0.55 + Math.random() * 0.65;
      this.sparkLife[idx] = life;
      this.sparkMaxLife[idx] = life;
    }
  }

  /** 触发爱心彩蛋时的双礼花绽放 */
  triggerCelebrationFireworks() {
    this.emitSparklerParticles(new THREE.Vector3(-7.5, 6.5, 2), 95, 9.5);
    setTimeout(() => {
      this.emitSparklerParticles(new THREE.Vector3(7.5, 7.2, 2), 95, 9.5);
    }, 220);
  }

  updateSparks(dt) {
    let dirty = false;
    for (let i = 0; i < this.sparkPoolSize; i++) {
      if (this.sparkLife[i] <= 0) continue;
      dirty = true;
      this.sparkLife[i] -= dt;
      const i3 = i * 3;

      if (this.sparkLife[i] <= 0) {
        this.sparkPos[i3 + 1] = -999;
        continue;
      }

      // 空气阻力与轻柔重力坠落
      this.sparkVel[i3] *= 0.97;
      this.sparkVel[i3 + 1] = this.sparkVel[i3 + 1] * 0.97 - 4.6 * dt;
      this.sparkVel[i3 + 2] *= 0.97;

      this.sparkPos[i3] += this.sparkVel[i3] * dt;
      this.sparkPos[i3 + 1] += this.sparkVel[i3 + 1] * dt;
      this.sparkPos[i3 + 2] += this.sparkVel[i3 + 2] * dt;

      const ratio = Math.max(0, this.sparkLife[i] / this.sparkMaxLife[i]);
      this.sparkCol[i3] *= 0.985 + 0.015 * ratio;
      this.sparkCol[i3 + 1] *= 0.985 + 0.015 * ratio;
      this.sparkCol[i3 + 2] *= 0.985 + 0.015 * ratio;
    }

    if (dirty) {
      this.sparkPoints.geometry.attributes.position.needsUpdate = true;
      this.sparkPoints.geometry.attributes.color.needsUpdate = true;
    }
  }

  /* ==================== 🌠 许愿流星飞上树梢系统 ==================== */

  initWishSystem() {
    this.wishGroup = new THREE.Group();
    this.mainGroup.add(this.wishGroup);

    const raycaster = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    this.renderer.domElement.addEventListener('pointerdown', (e) => {
      downX = e.clientX;
      downY = e.clientY;
    });
    this.renderer.domElement.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      if (!this.wishOrnaments.length || this.mode !== 'TREE') return;

      const rect = this.renderer.domElement.getBoundingClientRect();
      ptr.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ptr.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(ptr, this.camera);
      const hits = raycaster.intersectObjects(
        this.wishOrnaments.map((w) => w.sprite),
        false
      );
      if (hits.length > 0 && hits[0].object.userData?.wish) {
        this.callbacks.onWishClicked?.(hits[0].object.userData.wish);
      }
    });
  }

  computeWishTreePosition(pos = {}) {
    const hNorm = THREE.MathUtils.clamp(Number(pos.hNorm ?? 0.5), 0.14, 0.88);
    const theta = Number(pos.theta ?? 0);
    const y = TREE_METRICS.baseY + hNorm * TREE_METRICS.height;
    const r = TREE_METRICS.baseRadius * Math.pow(1 - hNorm, 0.9) + 0.95;
    return new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);
  }

  loadInitialWishes(wishes = []) {
    for (const old of this.wishOrnaments) {
      this.wishGroup.remove(old.sprite);
    }
    this.wishOrnaments = [];
    wishes.forEach((w) => this.mountWishStar(w));
  }

  mountWishStar(wish) {
    const spriteMat = new THREE.SpriteMaterial({
      map: this.starSparkleTexture,
      color: 0xffe28a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(spriteMat);
    const treePos = this.computeWishTreePosition(wish.pos);
    sprite.position.copy(treePos);
    sprite.scale.setScalar(1.45);
    sprite.userData = { wish };
    this.wishGroup.add(sprite);

    this.wishOrnaments.push({
      sprite,
      wish,
      phase: Math.random() * Math.PI * 2,
    });
  }

  /** 发射一颗璀璨金色许愿流星划过弧线飞上圣诞树枝头！ */
  launchWishMeteor(wish) {
    const targetLocal = this.computeWishTreePosition(wish.pos);
    const targetWorld = targetLocal.clone().applyMatrix4(this.mainGroup.matrixWorld);
    const startWorld = new THREE.Vector3(
      (Math.random() - 0.5) * 14,
      -15,
      18
    );
    const midWorld = new THREE.Vector3(
      (startWorld.x + targetWorld.x) * 0.5 + (Math.random() > 0.5 ? 7 : -7),
      Math.max(targetWorld.y + 4.5, 3),
      12
    );

    const curve = new THREE.QuadraticBezierCurve3(startWorld, midWorld, targetWorld);
    const headSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.starSparkleTexture,
        color: 0xfff0a8,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    headSprite.scale.setScalar(2.6);
    this.scene.add(headSprite);

    this.flyingMeteors.push({
      curve,
      headSprite,
      progress: 0,
      wish,
    });
  }

  updateWishesAndMeteors(dt, elapsed, beat) {
    const showStars = this.introState.sweepProgress > 0.85 && this.mode === 'TREE';
    this.wishGroup.visible = showStars;

    if (showStars) {
      for (const item of this.wishOrnaments) {
        const pulse = 1.25 + 0.35 * Math.sin(elapsed * 3.4 + item.phase) + beat * 0.3;
        item.sprite.scale.setScalar(pulse);
      }
    }

    for (let i = this.flyingMeteors.length - 1; i >= 0; i--) {
      const m = this.flyingMeteors[i];
      m.progress += dt * 0.82;
      const t = Math.min(1, m.progress);
      const pos = m.curve.getPointAt(t);
      m.headSprite.position.copy(pos);
      this.emitSparklerParticles(pos, 4, 2.4);

      if (m.progress >= 1) {
        this.scene.remove(m.headSprite);
        this.emitSparklerParticles(pos, 42, 6.5);
        this.mountWishStar(m.wish);
        this.flyingMeteors.splice(i, 1);
      }
    }
  }

  /* ==================== 模式控制与主更新循环 ==================== */

  setMode(nextMode) {
    const prevMode = this.mode;
    this.mode = nextMode;

    if (nextMode === 'HEART_RING') {
      this.targetHeartMix = 1;
      this.targetNebulaMix = 0;
      if (prevMode !== 'HEART_RING') {
        this.triggerCelebrationFireworks();
      }
    } else if (nextMode === 'SCATTER' || nextMode === 'FOCUS') {
      this.targetHeartMix = 0;
      this.targetNebulaMix = 1;
    } else {
      this.targetHeartMix = 0;
      this.targetNebulaMix = 0;
    }
  }

  updateThemeColors(dt) {
    const k = damp(3.5, dt);
    const keys = ['bg', 'shadow', 'mid', 'soft', 'snow', 'ribbon', 'heart'];
    for (const key of keys) {
      this.themeColors[key].lerp(this.targetThemeColors[key], k);
    }
    this.scene.background.copy(this.themeColors.bg);
    this.scene.fog.color.copy(this.themeColors.bg);
    this.keyLight.color.copy(this.themeColors.mid);

    this.pineUniforms.uColShadow.value.copy(this.themeColors.shadow);
    this.pineUniforms.uColMid.value.copy(this.themeColors.mid);
    this.pineUniforms.uColSoft.value.copy(this.themeColors.soft);
    this.pineUniforms.uColSnow.value.copy(this.themeColors.snow);
    this.pineUniforms.uColHeart.value.copy(this.themeColors.heart);

    this.ribbonUniforms.uAccentEdge.value.copy(this.themeColors.ribbon);
    this.ribbonUniforms.uAccentCore.value.copy(this.themeColors.snow);
    this.heartUniforms.uAccentEdge.value.copy(this.themeColors.heart);
    this.heartUniforms.uAccentCore.value.copy(this.themeColors.snow);
  }

  update(dt, photoFrames, beatLevel = 0) {
    const elapsed = this.clock.elapsedTime;
    const s = this.introState;

    this.updateThemeColors(dt);

    // 1. 平滑形态混合
    this.nebulaMix = THREE.MathUtils.lerp(this.nebulaMix, this.targetNebulaMix, damp(2.8, dt));
    this.heartMix = THREE.MathUtils.lerp(this.heartMix, this.targetHeartMix, damp(2.6, dt));
    const nonTreeFactor = Math.max(this.nebulaMix, this.heartMix);

    // 2. 构图偏移（仅在 TREE 态为右侧祝福语留白；巨型爱心星环或放大合照时居中震撼展示）
    const isWide = window.innerWidth / Math.max(window.innerHeight, 1) > 1.15;
    const desiredStageX = isWide && this.mode === 'TREE' ? -3.6 * s.layoutShiftRight : 0;
    this.stageGroup.position.x = THREE.MathUtils.lerp(
      this.stageGroup.position.x,
      desiredStageX,
      damp(2.4, dt)
    );

    // 3. 开场礼盒与螺旋光球
    this.centerGift.visible = s.centerGiftOpacity > 0.005;
    if (this.centerGift.visible) {
      this.centerGift.position.y = -1.0 + Math.sin(elapsed * 2.4) * 0.12;
      this.centerGiftLid.rotation.x = -s.centerGiftLidOpen * 1.15;
      for (const m of this.centerGiftMats) {
        m.opacity = s.centerGiftOpacity;
        m.emissiveIntensity = s.centerGiftGlow;
      }
      this.centerGiftFlare.material.opacity = s.centerGiftOpacity * (0.45 + s.centerGiftGlow * 0.85);
      this.centerGiftFlare.scale.set(16 + s.centerGiftGlow * 14, 3.4 + s.centerGiftGlow * 2.2, 1);
    }

    this.lightOrb.visible = s.spiralVisible;
    this.spiralLine.visible = s.spiralLineFade > 0.005 && s.spiralProgress > 0.002;
    this.spiralEmbers.visible = this.spiralLine.visible;

    if (s.spiralProgress > 0.002) {
      const p = THREE.MathUtils.clamp(s.spiralProgress, 0, 1);
      if (this.lightOrb.visible) {
        this.lightOrb.position.copy(this.spiralCurve.getPointAt(p));
      }
      if (this.spiralLine.visible) {
        const drawCount = Math.max(2, Math.floor(p * this.spiralLineTotalPts));
        this.spiralLine.geometry.setDrawRange(0, drawCount);
        this.spiralLineMat.opacity = 0.92 * s.spiralLineFade;

        const eArr = this.spiralEmbers.geometry.attributes.position.array;
        for (let i = 0; i < this.emberCount; i++) {
          const u = this.emberMeta[i * 4];
          if (u <= p) {
            const age = p - u;
            const basePt = this.spiralCurve.getPointAt(u);
            eArr[i * 3] = basePt.x + this.emberMeta[i * 4 + 1];
            eArr[i * 3 + 1] = basePt.y - age * this.emberMeta[i * 4 + 2] * 2.2;
            eArr[i * 3 + 2] = basePt.z + this.emberMeta[i * 4 + 3];
          } else {
            eArr[i * 3] = 0;
            eArr[i * 3 + 1] = -999;
            eArr[i * 3 + 2] = 0;
          }
        }
        this.spiralEmbers.geometry.attributes.position.needsUpdate = true;
        this.emberMat.opacity = 0.82 * s.spiralLineFade;
      }
    }

    // 4. 星环冲击波
    this.shockPoints.visible = s.shockwaveAlpha > 0.005;
    if (this.shockPoints.visible) {
      const sp = s.shockwaveProgress;
      const ringR = 0.5 + Math.pow(sp, 0.58) * 14.5;
      const arr = this.shockPoints.geometry.attributes.position.array;
      for (let i = 0; i < this.shockCount; i++) {
        const ang = this.shockAngles[i * 3] + elapsed * 0.45;
        const r = ringR * this.shockAngles[i * 3 + 1];
        arr[i * 3] = Math.cos(ang) * r;
        arr[i * 3 + 1] = 2.4 + this.shockAngles[i * 3 + 2] * (0.4 + sp * 1.1);
        arr[i * 3 + 2] = Math.sin(ang) * r * 0.55;
      }
      this.shockPoints.geometry.attributes.position.needsUpdate = true;
      this.shockMat.opacity = s.shockwaveAlpha;
    }

    // 5. 视角旋转
    if ((this.mode === 'SCATTER' || this.mode === 'HEART_RING') && this.handOffset.detected) {
      const targetY = this.handOffset.x * Math.PI * 0.95;
      const targetX = this.handOffset.y * Math.PI * 0.25;
      this.rotation.y = THREE.MathUtils.lerp(this.rotation.y, targetY, damp(3.5, dt));
      this.rotation.x = THREE.MathUtils.lerp(this.rotation.x, targetX, damp(3.5, dt));
    } else if (!this.userDragging) {
      const spinSpeed =
        this.mode === 'FOCUS' ? 0.06 : this.mode === 'HEART_RING' ? 0.16 : 0.22;
      this.rotation.y += spinSpeed * dt;
      this.rotation.x = THREE.MathUtils.lerp(this.rotation.x, 0, damp(2.2, dt));
    }

    this.mainGroup.rotation.y = this.rotation.y;
    this.mainGroup.rotation.x = this.rotation.x;
    if (this.heartPoints) {
      this.heartPoints.rotation.y = -this.rotation.y * (1 - nonTreeFactor);
    }
    this.stageGroup.updateMatrixWorld(true);
    this.mainGroup.updateMatrixWorld(true);

    // 6. 指尖仙女棒局部力场换算
    this.wandStrength = THREE.MathUtils.lerp(this.wandStrength, this.targetWandStrength, damp(8.0, dt));
    if (this.wandStrength > 0.01) {
      this._invMainMat.copy(this.mainGroup.matrixWorld).invert();
      this.wandLocalPos.copy(this.wandWorldPos).applyMatrix4(this._invMainMat);
    }

    // 7. Shader Uniforms 与音乐律动辉光
    this.bloomPass.strength = 0.74 + beatLevel * 0.22;

    this.pineUniforms.uTime.value = elapsed;
    this.pineUniforms.uBurstExpand.value = s.burstExpand;
    this.pineUniforms.uGatherShrink.value = s.gatherShrink;
    this.pineUniforms.uDiskToTree.value = s.diskToTree;
    this.pineUniforms.uSweepProgress.value = s.sweepProgress;
    this.pineUniforms.uNebulaMix.value = this.nebulaMix;
    this.pineUniforms.uHeartMix.value = this.heartMix;
    this.pineUniforms.uGlobalAlpha.value = s.dustAlpha;
    this.pineUniforms.uBeat.value = beatLevel;
    this.pineUniforms.uWandLocal.value.copy(this.wandLocalPos);
    this.pineUniforms.uWandStrength.value = this.wandStrength;

    const spireAlpha = s.ghostSpireAlpha * (1 - nonTreeFactor);
    this.ghostSpireGroup.visible = spireAlpha > 0.005;
    if (this.ghostSpireGroup.visible) {
      this.ghostCoilMat.opacity = spireAlpha * 0.34;
      this.ghostApexSprite.material.opacity = spireAlpha * 0.95;
    }

    const baseGiftVis = s.baseGiftOpacity * (1 - nonTreeFactor * 0.95);
    this.baseGift.visible = baseGiftVis > 0.01;
    if (this.baseGift.visible) {
      for (const m of this.baseGiftMats) m.opacity = baseGiftVis;
    }

    this.ribbonUniforms.uTime.value = elapsed;
    this.ribbonUniforms.uNebulaMix.value = this.nebulaMix;
    this.ribbonUniforms.uHeartMix.value = this.heartMix;
    this.ribbonUniforms.uRevealProgress.value = s.ribbonProgress;
    this.ribbonUniforms.uGlobalAlpha.value = s.ribbonProgress > 0.001 ? 0.92 : 0.0;
    this.ribbonUniforms.uBeat.value = beatLevel;

    const beat = 1 + (0.03 + beatLevel * 0.035) * Math.sin(elapsed * 3.8);
    this.heartUniforms.uTime.value = elapsed;
    this.heartUniforms.uNebulaMix.value = this.nebulaMix;
    this.heartUniforms.uHeartMix.value = this.heartMix;
    this.heartUniforms.uGhostFloor.value = s.heartGhost * 0.22;
    this.heartUniforms.uRevealProgress.value = s.heartProgress;
    this.heartUniforms.uGlobalAlpha.value = Math.max(s.heartGhost * 0.45, s.heartProgress);
    this.heartUniforms.uHeartbeat.value = beat;
    this.heartUniforms.uBeat.value = beatLevel;

    // 8. 星空、飘雪、仙女棒花火与许愿流星更新
    this.starMaterial.opacity = s.starsOpacity;
    this.snowMaterial.opacity = Math.max(0, (s.sweepProgress - 0.3) * 0.65);
    const snowArr = this.snowPoints.geometry.attributes.position.array;
    for (let i = 0; i < this.snowCount; i++) {
      snowArr[i * 3 + 1] -= this.snowData[i * 2] * dt;
      snowArr[i * 3] += Math.sin(elapsed * 1.3 + i) * this.snowData[i * 2 + 1] * dt;
      if (snowArr[i * 3 + 1] < -32) {
        snowArr[i * 3 + 1] = 32;
        snowArr[i * 3] = THREE.MathUtils.randFloatSpread(90);
      }
    }
    this.snowPoints.geometry.attributes.position.needsUpdate = true;

    this.updateSparks(dt);
    this.updateWishesAndMeteors(dt, elapsed, beatLevel);

    if (photoFrames) {
      photoFrames.update(dt, this.mode, this.camera, this.mainGroup, elapsed);
    }

    this.controls.update();
    this.composer.render();
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.pineUniforms.uPixelRatio.value = this.pixelRatio;
    this.ribbonUniforms.uPixelRatio.value = this.pixelRatio;
    this.heartUniforms.uPixelRatio.value = this.pixelRatio;
  }
}
