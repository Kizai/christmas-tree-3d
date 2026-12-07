/**
 * Christmas Tree 3D —— SQLite 旗舰工作台逻辑 (/admin)
 * 特性：
 *  1) 首次打开免 .env 网页初始化密码向导 + 在线修改密码
 *  2) 多独立专属圣诞树管理 + 实时浏览量统计
 *  3) 双面 3D 拍立得编辑器（正面配文 + 背面手写悄悄话 + 纪念邮戳）
 *  4) 四大高定电影色盘切换 + 树梢许愿流星回信箱管理
 */

const state = {
  scenes: [],
  activeId: 'default',
  currentScene: null,
};

const els = {
  toast: document.getElementById('toast'),

  setupView: document.getElementById('setup-view'),
  setupForm: document.getElementById('setup-form'),
  setupPwd1: document.getElementById('setup-pwd-1'),
  setupPwd2: document.getElementById('setup-pwd-2'),
  setupError: document.getElementById('setup-error'),
  setupSubmitBtn: document.getElementById('setup-submit-btn'),

  loginView: document.getElementById('login-view'),
  loginForm: document.getElementById('login-form'),
  passwordInput: document.getElementById('password-input'),
  loginError: document.getElementById('login-error'),
  loginSubmitBtn: document.getElementById('login-submit-btn'),

  studioView: document.getElementById('studio-view'),
  sceneList: document.getElementById('scene-list'),
  newSceneBtn: document.getElementById('new-scene-btn'),
  changePwdBtn: document.getElementById('change-pwd-btn'),
  logoutBtn: document.getElementById('logout-btn'),

  activeHeading: document.getElementById('active-scene-heading'),
  statViewsPill: document.getElementById('stat-views-pill'),
  statWishesPill: document.getElementById('stat-wishes-pill'),
  shareUrlText: document.getElementById('share-url-text'),
  copyLinkBtn: document.getElementById('copy-link-btn'),
  previewLinkBtn: document.getElementById('preview-link-btn'),
  deleteSceneBtn: document.getElementById('delete-scene-btn'),
  saveSceneBtn: document.getElementById('save-scene-btn'),

  photoCountBadge: document.getElementById('photo-count-badge'),
  dropzone: document.getElementById('dropzone'),
  photoFileInput: document.getElementById('photo-file-input'),
  uploadProgressText: document.getElementById('upload-progress-text'),
  photoGrid: document.getElementById('photo-grid'),

  fieldTitle: document.getElementById('field-title'),
  fieldPageTitle: document.getElementById('field-page-title'),
  fieldHeadline: document.getElementById('field-headline'),
  fieldRecipient: document.getElementById('field-recipient'),
  fieldMessages: document.getElementById('field-messages'),
  fieldAudioUrl: document.getElementById('field-audio-url'),
  audioFileInput: document.getElementById('audio-file-input'),

  optIntro: document.getElementById('opt-intro'),
  optCode: document.getElementById('opt-code'),
  optMusic: document.getElementById('opt-music'),
  optWishes: document.getElementById('opt-wishes'),
  optVisitorUpload: document.getElementById('opt-visitor-upload'),

  wishesList: document.getElementById('wishes-list'),
  refreshWishesBtn: document.getElementById('refresh-wishes-btn'),

  createModal: document.getElementById('create-modal'),
  createForm: document.getElementById('create-scene-form'),
  newTitleInput: document.getElementById('new-scene-title'),
  newIdInput: document.getElementById('new-scene-id'),
  newRecipientInput: document.getElementById('new-scene-recipient'),
  cancelCreateBtn: document.getElementById('cancel-create-btn'),

  passwordModal: document.getElementById('password-modal'),
  changePwdForm: document.getElementById('change-pwd-form'),
  oldPwdInput: document.getElementById('old-pwd-input'),
  newPwdInput: document.getElementById('new-pwd-input'),
  cancelPwdBtn: document.getElementById('cancel-pwd-btn'),
};

let toastTimer = null;
function showToast(msg) {
  if (!els.toast) return;
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2600);
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body && !(options.body instanceof Blob)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({ ok: false, error: '服务响应异常' }));
  if (!res.ok || !data.ok) {
    if (res.status === 401 && !url.endsWith('/login') && !url.endsWith('/password')) {
      enterLoginView();
    }
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}

function enterSetupView() {
  els.studioView.hidden = true;
  els.loginView.hidden = true;
  els.setupView.hidden = false;
  els.setupPwd1.value = '';
  els.setupPwd2.value = '';
  els.setupPwd1.focus();
}

function enterLoginView() {
  els.setupView.hidden = true;
  els.studioView.hidden = true;
  els.loginView.hidden = false;
  els.passwordInput.value = '';
  els.passwordInput.focus();
}

async function enterStudioView() {
  els.setupView.hidden = true;
  els.loginView.hidden = true;
  els.studioView.hidden = false;
  await refreshSceneList();
  await selectScene(state.activeId || 'default');
}

async function refreshSceneList() {
  const { scenes } = await apiJson('./api/admin/scenes');
  state.scenes = scenes;
  renderSceneSidebar();
}

function renderSceneSidebar() {
  els.sceneList.innerHTML = '';
  for (const sc of state.scenes) {
    const li = document.createElement('li');
    li.className = `scene-item${sc.id === state.activeId ? ' active' : ''}`;
    const tag = sc.id === 'default' ? '首页' : `?id=${sc.id}`;
    li.innerHTML = `
      <div class="scene-item-title">${escapeHtml(sc.title || sc.id)}</div>
      <div class="scene-item-meta">${escapeHtml(tag)} · 📸${sc.photoCount} · 👀${sc.viewCount} · 🌠${sc.wishCount}</div>
    `;
    li.addEventListener('click', () => selectScene(sc.id));
    els.sceneList.appendChild(li);
  }
}

function getShareUrl(sceneId) {
  const base = new URL('./', window.location.href);
  if (sceneId && sceneId !== 'default') {
    base.searchParams.set('id', sceneId);
  }
  return base.toString();
}

async function selectScene(id) {
  const { scene } = await apiJson(`./api/admin/scenes/${encodeURIComponent(id)}`);
  state.activeId = scene.id;
  state.currentScene = structuredClone(scene);
  renderSceneSidebar();
  populateEditor();
}

function populateEditor() {
  const sc = state.currentScene;
  if (!sc) return;

  els.activeHeading.textContent = sc.title || (sc.id === 'default' ? '默认首页圣诞树' : sc.id);
  els.statViewsPill.textContent = `👀 ${sc.viewCount || 0} 次浏览`;
  els.statWishesPill.textContent = `🌠 ${(sc.wishes || []).length} 条心愿回信`;

  const url = getShareUrl(sc.id);
  els.shareUrlText.textContent = url;
  els.previewLinkBtn.href = url;
  els.deleteSceneBtn.hidden = sc.id === 'default';

  const radios = document.querySelectorAll('input[name="themePreset"]');
  radios.forEach((r) => {
    r.checked = r.value === (sc.themePreset || 'sakura');
  });

  els.fieldTitle.value = sc.title || '';
  els.fieldPageTitle.value = sc.pageTitle || '';
  els.fieldHeadline.value = sc.headline || '';
  els.fieldRecipient.value = sc.recipient || '';
  els.fieldMessages.value = (sc.messageLines || []).join('\n');
  els.fieldAudioUrl.value = sc.options?.customAudioUrl || './assets/audio/last-christmas.mp3';

  els.optIntro.checked = sc.options?.enableIntro !== false;
  els.optCode.checked = sc.options?.showCodePanel !== false;
  els.optMusic.checked = sc.options?.enableMusic !== false;
  els.optWishes.checked = sc.options?.allowWishes !== false;
  els.optVisitorUpload.checked = Boolean(sc.options?.allowVisitorUpload);

  renderPhotoGrid();
  renderWishesList();
}

function renderPhotoGrid() {
  const photos = state.currentScene?.photos || [];
  els.photoCountBadge.textContent = `${photos.length} 张照片`;
  els.photoGrid.innerHTML = '';

  photos.forEach((photo, idx) => {
    const card = document.createElement('div');
    card.className = 'photo-card';
    card.innerHTML = `
      <div class="photo-thumb-wrap">
        <img src="${escapeAttr(photo.src)}" alt="photo-${idx + 1}" loading="lazy" />
        <span class="photo-order-tag">#${idx + 1}</span>
      </div>
      <div class="mini-field-label">正面配文</div>
      <input
        class="caption-input inp-caption"
        type="text"
        value="${escapeAttr(photo.caption || '')}"
        placeholder="正面拍立得底部标题…"
      />
      <div class="mini-field-label">背面手写悄悄话（翻面可见）</div>
      <textarea
        class="backnote-input inp-backnote"
        rows="2"
        placeholder="写下翻转相卡背面后展示的私密悄悄话…"
      >${escapeHtml(photo.backNote || '')}</textarea>
      <input
        class="caption-input inp-datetag"
        type="text"
        value="${escapeAttr(photo.dateTag || '2026.12.25 · Christmas Memory')}"
        placeholder="纪念日邮戳落款…"
      />
      <div class="photo-card-actions">
        <div>
          <button class="mini-btn move-prev" type="button" ${idx === 0 ? 'disabled' : ''}>← 前移</button>
          <button class="mini-btn move-next" type="button" ${idx === photos.length - 1 ? 'disabled' : ''}>后移 →</button>
        </div>
        <button class="mini-btn danger remove-photo" type="button">删除</button>
      </div>
    `;

    card.querySelector('.inp-caption').addEventListener('input', (e) => {
      state.currentScene.photos[idx].caption = e.target.value;
    });
    card.querySelector('.inp-backnote').addEventListener('input', (e) => {
      state.currentScene.photos[idx].backNote = e.target.value;
    });
    card.querySelector('.inp-datetag').addEventListener('input', (e) => {
      state.currentScene.photos[idx].dateTag = e.target.value;
    });
    card.querySelector('.move-prev').addEventListener('click', () => movePhoto(idx, -1));
    card.querySelector('.move-next').addEventListener('click', () => movePhoto(idx, 1));
    card.querySelector('.remove-photo').addEventListener('click', () => {
      state.currentScene.photos.splice(idx, 1);
      renderPhotoGrid();
    });

    els.photoGrid.appendChild(card);
  });
}

function renderWishesList() {
  const wishes = state.currentScene?.wishes || [];
  els.statWishesPill.textContent = `🌠 ${wishes.length} 条心愿回信`;

  if (!wishes.length) {
    els.wishesList.innerHTML = `<div class="wish-empty">暂未收到许愿流星回信，访客在前台点击「🌠 许愿挂树」后会自动汇总于此。</div>`;
    return;
  }

  els.wishesList.innerHTML = '';
  for (const w of wishes) {
    const row = document.createElement('div');
    row.className = 'wish-row';
    const timeStr = w.createdAt ? new Date(w.createdAt).toLocaleString('zh-CN') : '';
    row.innerHTML = `
      <div>
        <div class="wish-row-meta">🌠 ${escapeHtml(w.author || '神秘星辰')} · ${escapeHtml(timeStr)}</div>
        <div class="wish-row-text">${escapeHtml(w.content)}</div>
      </div>
      <button class="mini-btn danger del-wish" type="button">删除</button>
    `;
    row.querySelector('.del-wish').addEventListener('click', async () => {
      try {
        await apiJson(`./api/admin/wishes/${w.id}`, { method: 'DELETE' });
        await selectScene(state.activeId);
        await refreshSceneList();
        showToast('已移除该条心愿');
      } catch (err) {
        showToast(`删除失败：${err.message}`);
      }
    });
    els.wishesList.appendChild(row);
  }
}

function movePhoto(index, delta) {
  const arr = state.currentScene?.photos;
  if (!arr) return;
  const target = index + delta;
  if (target < 0 || target >= arr.length) return;
  const [item] = arr.splice(index, 1);
  arr.splice(target, 0, item);
  renderPhotoGrid();
}

async function uploadImageFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
  if (!files.length || !state.currentScene) return;

  let successCount = 0;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    els.uploadProgressText.textContent = `正在上传 (${i + 1}/${files.length})：${file.name}…`;
    try {
      const uploaded = await apiJson('./api/admin/upload', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.name),
        },
        body: file,
      });
      state.currentScene.photos.push({
        src: uploaded.url,
        caption: uploaded.caption || '专属圣诞回忆',
        backNote: '愿这一刻的温柔与星光，永远留在我们心底。',
        dateTag: '2026.12.25 · Christmas Memory',
      });
      successCount++;
      renderPhotoGrid();
    } catch (err) {
      showToast(`上传失败 (${file.name})：${err.message}`);
    }
  }

  els.uploadProgressText.textContent = '单张最大 15MB · 支持同时编辑正面配文与背面私密手写悄悄话';
  if (successCount > 0) {
    await saveCurrentScene(`已上传 ${successCount} 张照片并存入 SQLite ✨`);
  }
}

async function uploadAudioFile(file) {
  if (!file || !state.currentScene) return;
  showToast('正在上传背景音乐 MP3…');
  try {
    const uploaded = await apiJson('./api/admin/upload', {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'audio/mpeg',
        'X-File-Name': encodeURIComponent(file.name),
      },
      body: file,
    });
    els.fieldAudioUrl.value = uploaded.url;
    await saveCurrentScene('背景音乐已上传并保存生效 🎵');
  } catch (err) {
    showToast(`音乐上传失败：${err.message}`);
  }
}

function collectFormPayload() {
  const checkedTheme =
    document.querySelector('input[name="themePreset"]:checked')?.value || 'sakura';
  const lines = els.fieldMessages.value
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  return {
    title: els.fieldTitle.value.trim(),
    pageTitle: els.fieldPageTitle.value.trim(),
    headline: els.fieldHeadline.value.trim(),
    recipient: els.fieldRecipient.value.trim(),
    themePreset: checkedTheme,
    messageLines: lines,
    photos: state.currentScene?.photos || [],
    options: {
      enableIntro: els.optIntro.checked,
      showCodePanel: els.optCode.checked,
      enableMusic: els.optMusic.checked,
      allowWishes: els.optWishes.checked,
      customAudioUrl: els.fieldAudioUrl.value.trim(),
      allowVisitorUpload: els.optVisitorUpload.checked,
    },
  };
}

async function saveCurrentScene(customToast = '💾 已保存至 SQLite 数据库，前台即刻生效！') {
  if (!state.currentScene) return;
  els.saveSceneBtn.disabled = true;
  try {
    const payload = collectFormPayload();
    const { scene } = await apiJson(`./api/admin/scenes/${encodeURIComponent(state.activeId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    state.currentScene = scene;
    await refreshSceneList();
    populateEditor();
    showToast(customToast);
  } catch (err) {
    showToast(`保存失败：${err.message}`);
  } finally {
    els.saveSceneBtn.disabled = false;
  }
}

/* ==================== 事件绑定 ==================== */

// 首次启动初始化密码提交
els.setupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.setupError.hidden = true;
  const p1 = els.setupPwd1.value;
  const p2 = els.setupPwd2.value;
  if (p1 !== p2) {
    els.setupError.textContent = '两次输入的密码不一致';
    els.setupError.hidden = false;
    return;
  }

  els.setupSubmitBtn.disabled = true;
  try {
    await apiJson('./api/admin/setup', {
      method: 'POST',
      body: JSON.stringify({ password: p1 }),
    });
    await enterStudioView();
    showToast('管理员密码已加密存入 SQLite 🎉');
  } catch (err) {
    els.setupError.textContent = err.message;
    els.setupError.hidden = false;
  } finally {
    els.setupSubmitBtn.disabled = false;
  }
});

// 常规登录
els.loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.loginError.hidden = true;
  els.loginSubmitBtn.disabled = true;

  try {
    await apiJson('./api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password: els.passwordInput.value }),
    });
    await enterStudioView();
    showToast('欢迎回来 ✨');
  } catch (err) {
    els.loginError.textContent = err.message;
    els.loginError.hidden = false;
  } finally {
    els.loginSubmitBtn.disabled = false;
  }
});

// 在线修改密码
els.changePwdBtn.addEventListener('click', () => {
  els.oldPwdInput.value = '';
  els.newPwdInput.value = '';
  els.passwordModal.hidden = false;
  els.oldPwdInput.focus();
});

els.cancelPwdBtn.addEventListener('click', () => {
  els.passwordModal.hidden = true;
});

els.changePwdForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await apiJson('./api/admin/password', {
      method: 'POST',
      body: JSON.stringify({
        oldPassword: els.oldPwdInput.value,
        newPassword: els.newPwdInput.value,
      }),
    });
    els.passwordModal.hidden = true;
    showToast('管理员密码已更新 🔑');
  } catch (err) {
    showToast(`修改失败：${err.message}`);
  }
});

els.logoutBtn.addEventListener('click', async () => {
  await apiJson('./api/admin/logout', { method: 'POST' }).catch(() => {});
  enterLoginView();
});

els.saveSceneBtn.addEventListener('click', () => saveCurrentScene());

els.refreshWishesBtn.addEventListener('click', async () => {
  await selectScene(state.activeId);
  await refreshSceneList();
  showToast('已同步最新浏览量与心愿回信');
});

els.copyLinkBtn.addEventListener('click', async () => {
  const url = getShareUrl(state.activeId);
  try {
    await navigator.clipboard.writeText(url);
    showToast('分享链接已复制 📋');
  } catch {
    showToast(`请手动复制：${url}`);
  }
});

els.photoFileInput.addEventListener('change', (e) => {
  if (e.target.files?.length) uploadImageFiles(e.target.files);
  e.target.value = '';
});

els.dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  els.dropzone.classList.add('dragover');
});
els.dropzone.addEventListener('dragleave', () => {
  els.dropzone.classList.remove('dragover');
});
els.dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  els.dropzone.classList.remove('dragover');
  if (e.dataTransfer?.files?.length) uploadImageFiles(e.dataTransfer.files);
});

els.audioFileInput.addEventListener('change', (e) => {
  if (e.target.files?.[0]) uploadAudioFile(e.target.files[0]);
  e.target.value = '';
});

els.newSceneBtn.addEventListener('click', () => {
  els.newTitleInput.value = '';
  els.newIdInput.value = '';
  els.newRecipientInput.value = '';
  els.createModal.hidden = false;
  els.newTitleInput.focus();
});

els.cancelCreateBtn.addEventListener('click', () => {
  els.createModal.hidden = true;
});

els.createForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const { scene } = await apiJson('./api/admin/scenes', {
      method: 'POST',
      body: JSON.stringify({
        title: els.newTitleInput.value.trim(),
        id: els.newIdInput.value.trim(),
        recipient: els.newRecipientInput.value.trim(),
      }),
    });
    els.createModal.hidden = true;
    await refreshSceneList();
    await selectScene(scene.id);
    showToast(`已创建专属页「${scene.title}」🎉`);
  } catch (err) {
    showToast(`创建失败：${err.message}`);
  }
});

els.deleteSceneBtn.addEventListener('click', async () => {
  if (state.activeId === 'default') return;
  if (!window.confirm(`确定删除专属页面「${state.currentScene?.title || state.activeId}」吗？`)) {
    return;
  }
  try {
    await apiJson(`./api/admin/scenes/${encodeURIComponent(state.activeId)}`, {
      method: 'DELETE',
    });
    state.activeId = 'default';
    await refreshSceneList();
    await selectScene('default');
    showToast('已删除该专属页面');
  } catch (err) {
    showToast(`删除失败：${err.message}`);
  }
});

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/"/g, '&quot;');
}

(async function init() {
  try {
    const session = await apiJson('./api/admin/session');
    if (!session.initialized) {
      enterSetupView();
    } else if (session.authenticated) {
      await enterStudioView();
    } else {
      enterLoginView();
    }
  } catch {
    enterLoginView();
  }
})();
