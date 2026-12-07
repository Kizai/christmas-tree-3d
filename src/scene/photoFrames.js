/**
 * 3D 双面拍立得相卡系统 (2026 旗舰版)
 * - 正面：高清自适应裁切照片 + 哑光暖白相纸 + 底部配文（控制明度绝不因 Bloom 过曝）
 * - 背面：【惊喜彩蛋】复古暖粉信纸纹理 + 圣诞纪念邮戳火漆印 + 自动换行的手写风私密悄悄话
 * - 四种空间形态：
 *   1) TREE (握拳聚树)      ：沿圣诞树黄金螺旋错落环绕
 *   2) SCATTER (张手星云)   ：漫天粉色星云中悬浮漂浮
 *   3) HEART_RING (爱心彩蛋)：化作倾斜 22° 的土星照片星环围绕巨型跳动爱心缓慢公转！
 *   4) FOCUS (捏合放大)     ：居中飞至眼前，点击相卡 / 按 F 键 / 翻手腕即可 180° 丝滑翻面看背面悄悄话！
 */

import * as THREE from 'three';
import { TREE_METRICS } from './pinkTreeScene.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const _invMatrix = new THREE.Matrix4();
const _targetLocal = new THREE.Vector3();
const _focusWorldPos = new THREE.Vector3();
const _orbitPos = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _scaleVec = new THREE.Vector3();

function damp(k, dt) {
  return 1 - Math.exp(-k * dt);
}

/** 绘制正面拍立得贴图 */
function createPolaroidFrontTexture(image, caption = '') {
  const W = 600;
  const H = 740;
  const pad = 34;
  const photoW = W - pad * 2;
  const photoH = 548;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const cardGrad = ctx.createLinearGradient(0, 0, W, H);
  cardGrad.addColorStop(0, '#cfc2ca');
  cardGrad.addColorStop(1, '#c4b5be');
  ctx.fillStyle = cardGrad;
  ctx.beginPath();
  ctx.roundRect(0, 0, W, H, 22);
  ctx.fill();

  ctx.strokeStyle = 'rgba(186, 92, 138, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, W - 20, H - 20);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, pad, photoW, photoH, 10);
  ctx.clip();

  if (image && image.width && image.height) {
    const imgAspect = image.width / image.height;
    const boxAspect = photoW / photoH;
    let sx = 0;
    let sy = 0;
    let sw = image.width;
    let sh = image.height;

    if (imgAspect > boxAspect) {
      sw = image.height * boxAspect;
      sx = (image.width - sw) / 2;
    } else {
      sh = image.width / boxAspect;
      sy = (image.height - sh) / 2;
    }
    ctx.drawImage(image, sx, sy, sw, sh, pad, pad, photoW, photoH);
    ctx.fillStyle = 'rgba(18, 6, 14, 0.08)';
    ctx.fillRect(pad, pad, photoW, photoH);
  } else {
    const fallbackGrad = ctx.createLinearGradient(pad, pad, pad + photoW, pad + photoH);
    fallbackGrad.addColorStop(0, '#592342');
    fallbackGrad.addColorStop(1, '#2b1024');
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(pad, pad, photoW, photoH);
  }
  ctx.restore();

  ctx.fillStyle = '#3c1629';
  ctx.font = '600 27px "Kaiti SC", "STKaiti", "PingFang SC", "Microsoft YaHei", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = caption ? `${caption}  ♥` : 'Merry Christmas  ♥';
  ctx.fillText(label, W / 2, pad + photoH + (H - pad - photoH) / 2 - 6);

  ctx.fillStyle = 'rgba(95, 42, 68, 0.62)';
  ctx.font = '500 16px "PingFang SC", sans-serif';
  ctx.fillText('↻ 点击相卡翻看背面悄悄话', W / 2, H - 24);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 绘制背面复古明信片手写悄悄话 + 纪念邮戳贴图 */
function createPolaroidBackTexture(caption = '', backNote = '', dateTag = '') {
  const W = 600;
  const H = 740;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 暖调复古羊皮粉信纸底色
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#cbbdc5');
  bg.addColorStop(1, '#beadb7');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(0, 0, W, H, 22);
  ctx.fill();

  // 双层复古装饰内框
  ctx.strokeStyle = 'rgba(138, 62, 98, 0.48)';
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 20, W - 40, H - 40);
  ctx.strokeStyle = 'rgba(138, 62, 98, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  // 右上角复古邮票框 + 圣诞邮戳圆印
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 56, 98, 0.55)';
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 2;
  ctx.strokeRect(W - 142, 48, 86, 102);
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgba(165, 58, 106, 0.85)';
  ctx.font = '600 34px serif';
  ctx.textAlign = 'center';
  ctx.fillText('🎄', W - 99, 106);

  // 倾斜圆形邮戳
  ctx.translate(W - 150, 118);
  ctx.rotate(-0.22);
  ctx.strokeStyle = 'rgba(155, 48, 92, 0.62)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 37, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(145, 42, 86, 0.78)';
  ctx.font = 'bold 12px ui-monospace, Menlo, monospace';
  ctx.fillText('NOEL POST', 0, -4);
  ctx.fillText('★ 12.25 ★', 0, 14);
  ctx.restore();

  // 左上角小标题
  ctx.fillStyle = '#5c233f';
  ctx.font = '600 22px "Kaiti SC", "STKaiti", "Songti SC", serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Dear Memory · ${caption || '冬日珍藏'}`, 56, 98);

  // 信纸横线与自动换行手写正文
  const lineStartY = 225;
  const lineHeight = 56;
  ctx.strokeStyle = 'rgba(128, 66, 96, 0.22)';
  ctx.lineWidth = 1.5;
  for (let r = 0; r < 6; r++) {
    const ly = lineStartY + r * lineHeight + 12;
    ctx.beginPath();
    ctx.moveTo(56, ly);
    ctx.lineTo(W - 56, ly);
    ctx.stroke();
  }

  const text =
    (backNote && backNote.trim()) ||
    '愿这一刻的温柔与星光，永远留在我们心底。圣诞快乐，岁岁常相见。';

  ctx.fillStyle = '#331122';
  ctx.font = '600 27px "Kaiti SC", "STKaiti", "Songti SC", "PingFang SC", serif';
  const maxWidth = W - 116;
  const wrappedLines = [];
  let current = '';

  for (const ch of text) {
    if (ch === '\n') {
      wrappedLines.push(current);
      current = '';
      continue;
    }
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth) {
      wrappedLines.push(current);
      current = ch;
    } else {
      current = test;
    }
  }
  if (current) wrappedLines.push(current);

  wrappedLines.slice(0, 6).forEach((ln, idx) => {
    ctx.fillText(ln, 58, lineStartY + idx * lineHeight);
  });

  // 右下角纪念日期落款
  ctx.textAlign = 'right';
  ctx.fillStyle = '#5f2843';
  ctx.font = 'italic 600 20px Georgia, "Times New Roman", "Kaiti SC", serif';
  ctx.fillText(dateTag || '2026.12.25 · Christmas Eve', W - 56, H - 88);

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(95, 42, 68, 0.65)';
  ctx.font = '500 16px "PingFang SC", sans-serif';
  ctx.fillText('↻ 再次点击翻回照片正面', W / 2, H - 30);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class PhotoFramesManager {
  constructor(mainGroup, domElement, callbacks = {}) {
    this.mainGroup = mainGroup;
    this.domElement = domElement;
    this.callbacks =
      typeof callbacks === 'function' ? { onPhotoClicked: callbacks } : callbacks;

    this.group = new THREE.Group();
    this.mainGroup.add(this.group);

    this.items = [];
    this.focusedIndex = -1;
    this.revealOpacity = 0;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    this.cardGeo = new THREE.PlaneGeometry(2.15, 2.65);
    this.coreGeo = new THREE.BoxGeometry(2.2, 2.7, 0.055);
    this.coreMat = new THREE.MeshStandardMaterial({
      color: 0xe6bed0,
      emissive: 0x5c1d3d,
      emissiveIntensity: 0.25,
      roughness: 0.38,
      metalness: 0.22,
    });

    this.bindPointerPick();
  }

  bindPointerPick() {
    let downX = 0;
    let downY = 0;
    this.domElement.addEventListener('pointerdown', (e) => {
      downX = e.clientX;
      downY = e.clientY;
    });
    this.domElement.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      if (this.revealOpacity < 0.3 || !this.items.length || !this.lastCamera) return;

      const rect = this.domElement.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.lastCamera);
      const hits = this.raycaster.intersectObjects(
        this.items.map((it) => it.mesh),
        true
      );
      if (hits.length > 0) {
        let obj = hits[0].object;
        while (obj && !obj.userData?.isPhotoCard) obj = obj.parent;
        if (obj && typeof obj.userData.photoIndex === 'number') {
          const hitIndex = obj.userData.photoIndex;
          // 如果点击的是当前正在居中放大的那张拍立得，直接 180° 丝滑翻面看悄悄话！
          if (this.currentMode === 'FOCUS' && hitIndex === this.focusedIndex) {
            this.flipFocusedCard();
          } else {
            this.callbacks.onPhotoClicked?.(hitIndex);
          }
        }
      }
    });
  }

  async loadPhotos(photoEntries = []) {
    const loaded = await Promise.all(
      photoEntries.map((entry, idx) => {
        const src = typeof entry === 'string' ? entry : entry.src;
        const caption = typeof entry === 'string' ? `Memory · 0${idx + 1}` : entry.caption || '';
        const backNote = typeof entry === 'string' ? '' : entry.backNote || '';
        const dateTag = typeof entry === 'string' ? '' : entry.dateTag || '';
        return this.fetchImage(src).then((img) => ({ img, caption, backNote, dateTag, src }));
      })
    );
    for (const item of loaded) {
      this.addCardFromImage(item.img, item.caption, item.src, item.backNote, item.dateTag);
    }
    this.relayout();
  }

  fetchImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  addCardFromImage(img, caption, src = '', backNote = '', dateTag = '') {
    const frontTex = createPolaroidFrontTexture(img, caption);
    const backTex = createPolaroidBackTexture(caption, backNote, dateTag);

    const frontMat = new THREE.MeshBasicMaterial({
      map: frontTex,
      color: new THREE.Color(0.76, 0.75, 0.77),
      transparent: true,
      opacity: 1,
    });
    const backMat = new THREE.MeshBasicMaterial({
      map: backTex,
      color: new THREE.Color(0.76, 0.75, 0.77),
      transparent: true,
      opacity: 1,
    });

    // 外层定位组（负责朝向相机） + 内层翻转枢轴（负责 0 <-> 180° 翻转）
    const holder = new THREE.Group();
    const flipPivot = new THREE.Group();

    const coreMesh = new THREE.Mesh(this.coreGeo, this.coreMat);
    const frontMesh = new THREE.Mesh(this.cardGeo, frontMat);
    frontMesh.position.z = 0.032;

    const rearMesh = new THREE.Mesh(this.cardGeo, backMat);
    rearMesh.rotation.y = Math.PI;
    rearMesh.position.z = -0.032;

    flipPivot.add(coreMesh, frontMesh, rearMesh);
    holder.add(flipPivot);

    const index = this.items.length;
    holder.userData = { isPhotoCard: true, photoIndex: index };
    holder.scale.setScalar(0.001);
    this.group.add(holder);

    const angle = index * GOLDEN_ANGLE + Math.random() * 0.4;
    const dist = 10.5 + (index % 3) * 2.8;
    const y = THREE.MathUtils.clamp((index - 1.5) * 3.2, -8, 8);

    this.items.push({
      mesh: holder,
      flipPivot,
      isFlipped: false,
      flipAngle: 0,
      caption,
      backNote,
      dateTag,
      src,
      index,
      posTree: new THREE.Vector3(),
      posScatter: new THREE.Vector3(Math.cos(angle) * dist, y, Math.sin(angle) * dist),
    });

    this.relayout();
    return index;
  }

  handleLocalFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;

    files.slice(0, 16).forEach((file, idx) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const label = file.name.replace(/\.[^.]+$/, '').slice(0, 14) || `专属回忆 · ${idx + 1}`;
        const newIdx = this.addCardFromImage(
          img,
          label,
          url,
          '愿此刻上传的温暖画面，定格成整个冬天最浪漫的独家记忆 ✨',
          '2026.12.25 · Instant Memory'
        );
        this.focusedIndex = newIdx;
        URL.revokeObjectURL(url);
      };
      img.src = url;
    });
  }

  relayout() {
    const n = this.items.length;
    if (!n) return;

    const minY = TREE_METRICS.baseY + 2.6;
    const maxY = TREE_METRICS.tipY - 3.2;
    const span = Math.max(maxY - minY, 4);

    this.items.forEach((item, i) => {
      const frac = n === 1 ? 0.45 : i / (n - 1);
      const y = minY + frac * span;
      const hNorm = (y - TREE_METRICS.baseY) / TREE_METRICS.height;
      const coneR = TREE_METRICS.baseRadius * Math.pow(1 - hNorm, 0.9) + 1.55;
      const theta = i * GOLDEN_ANGLE + 0.65;

      item.posTree.set(Math.cos(theta) * coneR, y, Math.sin(theta) * coneR);

      const sTheta = (i / Math.max(n, 1)) * Math.PI * 2 + 0.35;
      const sRadius = 11.2 + (i % 2) * 2.6;
      const sY = THREE.MathUtils.lerp(-5.5, 6.0, frac);
      item.posScatter.set(Math.cos(sTheta) * sRadius, sY, Math.sin(sTheta) * sRadius);
    });
  }

  focusNextPhoto(explicitIndex = null) {
    if (!this.items.length) return null;
    // 切换照片前把旧照片翻回正面
    for (const it of this.items) it.isFlipped = false;

    if (typeof explicitIndex === 'number' && explicitIndex >= 0 && explicitIndex < this.items.length) {
      this.focusedIndex = explicitIndex;
    } else {
      this.focusedIndex = (this.focusedIndex + 1) % this.items.length;
    }
    return this.items[this.focusedIndex];
  }

  /** 180° 丝滑翻转当前放大的拍立得，展示背面手写悄悄话 */
  flipFocusedCard() {
    const focused = this.getFocusedItem();
    if (!focused) return false;
    focused.isFlipped = !focused.isFlipped;
    this.callbacks.onCardFlipped?.(focused);
    return focused.isFlipped;
  }

  clearFocus() {
    for (const it of this.items) it.isFlipped = false;
  }

  getFocusedItem() {
    if (this.focusedIndex < 0 || this.focusedIndex >= this.items.length) return null;
    return this.items[this.focusedIndex];
  }

  update(dt, mode, camera, mainGroup, elapsed = 0) {
    this.lastCamera = camera;
    this.currentMode = mode;
    if (!this.items.length) return;

    const visibleScale = THREE.MathUtils.smoothstep(this.revealOpacity, 0, 1);

    camera.getWorldDirection(_camForward);
    _focusWorldPos.copy(camera.position).addScaledVector(_camForward, 13.5);
    _invMatrix.copy(mainGroup.matrixWorld).invert();

    const n = this.items.length;

    for (let i = 0; i < n; i++) {
      const item = this.items[i];
      const isFocused = mode === 'FOCUS' && i === this.focusedIndex;

      let targetPos;
      let targetScale;

      if (isFocused) {
        targetPos = _targetLocal.copy(_focusWorldPos).applyMatrix4(_invMatrix);
        targetScale = 2.68;
      } else if (mode === 'HEART_RING') {
        // 围绕巨型跳动 3D 爱心沿倾斜 22° 土星轨道优雅公转
        const orbitAngle = (i / n) * Math.PI * 2 + elapsed * 0.42;
        const orbitR = 12.6;
        const rx = Math.cos(orbitAngle) * orbitR;
        const rz = Math.sin(orbitAngle) * orbitR;
        const tilt = 0.36;
        _orbitPos.set(rx, 0.9 + rz * Math.sin(tilt), rz * Math.cos(tilt));
        targetPos = _orbitPos;
        targetScale = 1.12;
      } else if (mode === 'SCATTER' || mode === 'FOCUS') {
        targetPos = item.posScatter;
        targetScale = mode === 'SCATTER' ? 1.28 : 0.68;
      } else {
        targetPos = item.posTree;
        targetScale = 0.56 * visibleScale;
      }

      item.mesh.position.lerp(targetPos, damp(isFocused ? 5.8 : 2.8, dt));
      item.mesh.scale.lerp(_scaleVec.setScalar(Math.max(targetScale, 0.001)), damp(4.5, dt));

      if (isFocused || mode === 'HEART_RING' || mode === 'SCATTER') {
        item.mesh.lookAt(camera.position);
      } else {
        item.mesh.lookAt(0, item.mesh.position.y - 1.2, 0);
        item.mesh.rotateY(Math.PI);
      }

      // 内层枢轴执行 0 <-> 180° (Math.PI) 弹簧阻尼翻面
      const desiredFlip = isFocused && item.isFlipped ? Math.PI : 0;
      item.flipAngle = THREE.MathUtils.lerp(item.flipAngle, desiredFlip, damp(7.5, dt));
      item.flipPivot.rotation.y = item.flipAngle;
    }
  }
}
