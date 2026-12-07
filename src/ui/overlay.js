/**
 * UI 叠层控制器 (2026 旗舰版)
 * 管理：noel.js 敲代码、打字机祝福语、拍立得双面翻牌提示、许愿流星弹窗、树梢心愿卡片与主题切换
 */

import { THEME_PRESETS } from '../../config/order.js';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function highlightJsLine(line) {
  if (!line) return '&nbsp;';
  if (line.trim().startsWith('//')) {
    return `<span class="tok-comment">${escapeHtml(line)}</span>`;
  }
  let html = escapeHtml(line);
  html = html.replace(/(&quot;[^&]*&quot;|"[^"]*")/g, '<span class="tok-str">$1</span>');
  html = html.replace(/\b(const|await|new)\b/g, '<span class="tok-kw">$1</span>');
  html = html.replace(/\b(Pine|gift|light|dust|tree|heart|write)\b/g, '<span class="tok-id">$1</span>');
  return html;
}

const THEME_ORDER = ['sakura', 'champagne', 'aurora', 'emerald'];

export class OverlayController {
  constructor(config, callbacks = {}) {
    this.config = config;
    this.callbacks = callbacks;

    this.codeBodyEl = document.getElementById('code-body');
    this.codePanelEl = document.getElementById('code-panel');
    this.greetingPanelEl = document.getElementById('greeting-panel');
    this.headlineEl = document.getElementById('greeting-headline');
    this.recipientEl = document.getElementById('greeting-recipient');
    this.linesEl = document.getElementById('greeting-lines');

    this.photoBadgeEl = document.getElementById('focused-photo-badge');
    this.photoBadgeTitleEl = document.getElementById('focused-photo-title');
    this.flipCardBtn = document.getElementById('flip-card-btn');

    this.wishModalEl = document.getElementById('wish-modal');
    this.wishFormEl = document.getElementById('wish-form');
    this.wishAuthorInput = document.getElementById('wish-author-input');
    this.wishContentInput = document.getElementById('wish-content-input');
    this.wishSubmitBtn = document.getElementById('wish-submit-btn');
    this.openWishBtn = document.getElementById('open-wish-btn');

    this.wishPopoverEl = document.getElementById('wish-popover');
    this.wishPopoverAuthorEl = document.getElementById('wish-popover-author');
    this.wishPopoverContentEl = document.getElementById('wish-popover-content');

    this.statusTextEl = document.getElementById('gesture-status-text');
    this.metricsEl = document.getElementById('gesture-metrics');
    this.webcamCardEl = document.getElementById('webcam-card');
    this.skipIntroBtn = document.getElementById('skip-intro-btn');
    this.musicBtn = document.getElementById('music-toggle-btn');
    this.themeBtn = document.getElementById('theme-cycle-btn');

    this.currentThemeId = config.themePreset || 'sakura';
    this.renderedCodeLines = [];
    this.typingQueue = [];
    this.isTypingCode = false;
    this.popoverTimer = null;

    this.initStaticContent();
    this.bindEvents();
  }

  initStaticContent() {
    document.title = this.config.pageTitle || 'Merry Christmas';

    if (this.config.options?.showCodePanel === false && this.codePanelEl) {
      this.codePanelEl.hidden = true;
    }
    const uploadLabel = document.getElementById('visitor-upload-label');
    if (uploadLabel && this.config.options?.allowVisitorUpload === false) {
      uploadLabel.hidden = true;
    }
    if (this.openWishBtn && this.config.options?.allowWishes === false) {
      this.openWishBtn.hidden = true;
    }
    this.syncThemeButton(this.currentThemeId);
  }

  syncThemeButton(themeId) {
    this.currentThemeId = themeId;
    const preset = THEME_PRESETS[themeId] || THEME_PRESETS.sakura;
    if (this.themeBtn) {
      this.themeBtn.textContent = preset.label;
    }
  }

  bindEvents() {
    document.querySelectorAll('[data-gesture-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = btn.getAttribute('data-gesture-btn');
        this.callbacks.onTriggerGesture?.(g, 'ui-button');
      });
    });

    this.flipCardBtn?.addEventListener('click', () => {
      this.callbacks.onFlipCard?.('badge-btn');
    });

    this.skipIntroBtn?.addEventListener('click', () => {
      this.callbacks.onSkipIntro?.();
    });

    this.musicBtn?.addEventListener('click', async () => {
      const muted = await this.callbacks.onToggleMusic?.();
      this.syncMusicState({ isPlaying: true, isMuted: Boolean(muted) });
    });

    this.themeBtn?.addEventListener('click', () => {
      const idx = THEME_ORDER.indexOf(this.currentThemeId);
      const nextId = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
      this.syncThemeButton(nextId);
      this.callbacks.onChangeTheme?.(nextId);
    });

    document.getElementById('clean-view-btn')?.addEventListener('click', () => {
      document.body.classList.toggle('clean-capture-mode');
    });

    const uploadInput = document.getElementById('visitor-photo-input');
    uploadInput?.addEventListener('change', (e) => {
      const files = e.target.files;
      if (files?.length) this.callbacks.onUploadPhotos?.(files);
      e.target.value = '';
    });

    // 许愿流星弹窗事件
    this.openWishBtn?.addEventListener('click', () => {
      if (!this.wishModalEl) return;
      this.wishModalEl.hidden = false;
      this.wishContentInput?.focus();
    });

    document.getElementById('wish-cancel-btn')?.addEventListener('click', () => {
      if (this.wishModalEl) this.wishModalEl.hidden = true;
    });

    this.wishFormEl?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const author = this.wishAuthorInput.value.trim();
      const content = this.wishContentInput.value.trim();
      if (!content) return;

      this.wishSubmitBtn.disabled = true;
      try {
        await this.callbacks.onSubmitWish?.({ author, content });
        this.wishContentInput.value = '';
        this.wishModalEl.hidden = true;
      } finally {
        this.wishSubmitBtn.disabled = false;
      }
    });

    document.getElementById('wish-popover-close')?.addEventListener('click', () => {
      if (this.wishPopoverEl) this.wishPopoverEl.hidden = true;
    });

    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const key = e.key.toLowerCase();
      if (key === 'escape') {
        if (this.wishModalEl) this.wishModalEl.hidden = true;
        if (this.wishPopoverEl) this.wishPopoverEl.hidden = true;
        return;
      }
      if (key === 't') {
        this.callbacks.onTriggerGesture?.('FIST', 'keyboard');
      } else if (key === 's') {
        this.callbacks.onTriggerGesture?.('OPEN_PALM', 'keyboard');
      } else if (key === 'p' || key === ' ') {
        e.preventDefault();
        this.callbacks.onTriggerGesture?.('PINCH', 'keyboard');
      } else if (key === 'l') {
        this.callbacks.onTriggerGesture?.('HEART', 'keyboard');
      } else if (key === 'f') {
        this.callbacks.onFlipCard?.('keyboard');
      } else if (key === 'h') {
        document.body.classList.toggle('clean-capture-mode');
      } else if (key === 'd') {
        document.body.classList.toggle('show-debug-metrics');
      }
    });
  }

  showWishPopover(wish) {
    if (!this.wishPopoverEl || !wish) return;
    this.wishPopoverAuthorEl.textContent = `🌠 ${wish.author || '神秘星辰'} 的圣诞心愿`;
    this.wishPopoverContentEl.textContent = wish.content || '';
    this.wishPopoverEl.hidden = false;
    clearTimeout(this.popoverTimer);
    this.popoverTimer = setTimeout(() => {
      this.wishPopoverEl.hidden = true;
    }, 5200);
  }

  enqueueCodeLines(lines) {
    if (!this.codeBodyEl || this.config.options?.showCodePanel === false) return;
    lines.forEach((line) => this.typingQueue.push(line));
    if (!this.isTypingCode) this.processCodeQueue();
  }

  async processCodeQueue() {
    this.isTypingCode = true;
    while (this.typingQueue.length > 0) {
      const nextLine = this.typingQueue.shift();
      const lineIndex = this.renderedCodeLines.length;
      this.renderedCodeLines.push('');

      if (!nextLine) {
        this.renderCodeDOM(lineIndex, '');
        await this.sleep(70);
        continue;
      }

      for (let c = 1; c <= nextLine.length; c++) {
        this.renderedCodeLines[lineIndex] = nextLine.slice(0, c);
        this.renderCodeDOM(lineIndex, this.renderedCodeLines[lineIndex], c < nextLine.length);
        await this.sleep(22);
      }
      this.renderCodeDOM(lineIndex, nextLine, false);
      await this.sleep(60);
    }
    this.isTypingCode = false;
  }

  renderCodeDOM(activeIdx = -1, activeRaw = '', showCaret = false) {
    if (!this.codeBodyEl) return;
    this.codeBodyEl.innerHTML = this.renderedCodeLines
      .map((line, idx) => {
        const num = idx + 1;
        const content = idx === activeIdx ? highlightJsLine(activeRaw) : highlightJsLine(line);
        const caret = idx === activeIdx && showCaret ? '<span class="code-caret"></span>' : '';
        return `<div class="code-row"><span class="code-ln">${num}</span><span class="code-src">${content}${caret}</span></div>`;
      })
      .join('');
  }

  setCodeLinesInstant(lines) {
    this.typingQueue = [];
    this.renderedCodeLines = [...lines];
    this.renderCodeDOM();
  }

  async startGreetingTypewriter(instant = false) {
    if (!this.greetingPanelEl) return;
    this.greetingPanelEl.classList.add('visible');

    const headline = this.config.headline || 'Merry Christmas';
    const recipient = this.config.recipient || 'TO: 亲爱的你';
    const lines = this.config.messageLines || [];

    if (instant) {
      this.headlineEl.textContent = headline;
      this.recipientEl.textContent = recipient;
      this.linesEl.innerHTML = lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('');
      return;
    }

    this.headlineEl.textContent = '';
    this.recipientEl.textContent = '';
    this.linesEl.innerHTML = '';

    for (let i = 1; i <= headline.length; i++) {
      this.headlineEl.textContent = headline.slice(0, i);
      await this.sleep(52);
    }

    await this.sleep(160);
    for (let i = 1; i <= recipient.length; i++) {
      this.recipientEl.textContent = recipient.slice(0, i);
      await this.sleep(65);
    }

    await this.sleep(180);
    for (const line of lines) {
      const p = document.createElement('p');
      this.linesEl.appendChild(p);
      for (let i = 1; i <= line.length; i++) {
        p.textContent = line.slice(0, i);
        await this.sleep(58);
      }
      await this.sleep(140);
    }
  }

  setInteractiveReady(ready) {
    if (this.skipIntroBtn) this.skipIntroBtn.hidden = ready;
  }

  updateActiveModeUI(mode, focusedItem = null) {
    const mapGesture = {
      TREE: 'FIST',
      SCATTER: 'OPEN_PALM',
      FOCUS: 'PINCH',
      HEART_RING: 'HEART',
    };
    const activeGesture = mapGesture[mode] || '';
    document.querySelectorAll('[data-gesture-btn]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-gesture-btn') === activeGesture);
    });

    if (this.greetingPanelEl) {
      this.greetingPanelEl.classList.toggle('dimmed', mode === 'FOCUS' || mode === 'HEART_RING');
    }

    if (this.photoBadgeEl) {
      if (mode === 'FOCUS' && focusedItem) {
        this.photoBadgeTitleEl.textContent = `📸 ${focusedItem.caption || '专属合照'}`;
        this.flipCardBtn.textContent = focusedItem.isFlipped
          ? '↻ 翻回照片正面 (F)'
          : '↻ 翻面看悄悄话 (F)';
        this.photoBadgeEl.hidden = false;
      } else {
        this.photoBadgeEl.hidden = true;
      }
    }
  }

  syncMusicState({ isPlaying, isMuted }) {
    if (!this.musicBtn) return;
    if (!isPlaying) {
      this.musicBtn.textContent = '🎵 点此播放圣诞歌';
    } else if (isMuted) {
      this.musicBtn.textContent = '🔇 圣诞歌已静音';
    } else {
      this.musicBtn.textContent = '🎵 Last Christmas';
    }
  }

  setGestureStatus(text, state = 'info') {
    if (this.statusTextEl) this.statusTextEl.textContent = text;
    if (this.webcamCardEl) this.webcamCardEl.dataset.state = state;
  }

  setGestureMetrics(text) {
    if (this.metricsEl) this.metricsEl.textContent = text;
  }

  sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }
}
