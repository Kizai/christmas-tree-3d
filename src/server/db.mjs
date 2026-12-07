/**
 * 原生 SQLite 数据持久层 (基于 Node.js 内置 node:sqlite，零外部编译依赖、零 .env 文件)
 * 数据库文件：data/christmas.sqlite
 * 包含表：
 *  - settings     : 系统配置（管理员 scrypt 密码哈希、会话签名密钥）
 *  - scenes       : 圣诞树场景配置（支持默认首页 + 无限独立专属链接、主题色盘、浏览量统计）
 *  - scene_photos : 3D 拍立得正反面数据（图片路径、排序、正面配文、背面手写悄悄话、日期印章）
 *  - wishes       : 许愿流星回信表（访客许愿挂上树梢的 3D 坐标、昵称、内容与时间）
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { ORDER_CONFIG } from '../../config/order.js';

export class TreeDatabase {
  constructor(dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.dbPath = path.join(dataDir, 'christmas.sqlite');
    this.db = new DatabaseSync(this.dbPath);

    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS scenes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        page_title TEXT NOT NULL,
        headline TEXT NOT NULL,
        recipient TEXT NOT NULL,
        message_lines_json TEXT NOT NULL,
        theme_preset TEXT NOT NULL DEFAULT 'sakura',
        options_json TEXT NOT NULL,
        view_count INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS scene_photos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
        sort_order INTEGER NOT NULL,
        src TEXT NOT NULL,
        caption TEXT NOT NULL DEFAULT '',
        back_note TEXT NOT NULL DEFAULT '',
        date_tag TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS wishes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
        author TEXT NOT NULL DEFAULT '匿名星辰',
        content TEXT NOT NULL,
        pos_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    this.ensureDefaults();
  }

  ensureDefaults() {
    // 1. 确保会话签名密钥存在
    const secretRow = this.db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('session_secret');
    if (!secretRow) {
      const secret = crypto.randomBytes(32).toString('hex');
      this.db
        .prepare('INSERT INTO settings (key, value) VALUES (?, ?)')
        .run('session_secret', secret);
    }

    // 2. 确保默认首页场景 (default) 已初始化
    const defaultRow = this.db.prepare('SELECT id FROM scenes WHERE id = ?').get('default');
    if (!defaultRow) {
      this.upsertScene('default', {
        title: '默认首页圣诞树',
        pageTitle: ORDER_CONFIG.pageTitle,
        headline: ORDER_CONFIG.headline,
        recipient: ORDER_CONFIG.recipient,
        messageLines: ORDER_CONFIG.messageLines,
        themePreset: ORDER_CONFIG.themePreset || 'sakura',
        photos: ORDER_CONFIG.photos,
        options: ORDER_CONFIG.options,
      });

      // 预置两颗浪漫初始许愿星，点开树梢即可体验心愿卡片
      this.addWish('default', {
        author: 'Winter Star',
        content: '愿年年岁岁，我们都能一起看初雪与烟火 ✨',
        pos: { hNorm: 0.42, theta: 0.85 },
      });
      this.addWish('default', {
        author: 'Noel',
        content: '平安喜乐，万事胜意，圣诞快乐！🎄',
        pos: { hNorm: 0.68, theta: 3.75 },
      });
    }
  }

  /* ==================== 管理员密码与系统设置 ==================== */

  getSessionSecret() {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get('session_secret');
    return row ? row.value : '';
  }

  isAdminInitialized() {
    const row = this.db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('admin_password_hash');
    return Boolean(row && row.value);
  }

  setAdminPassword(plainPassword) {
    const pwd = String(plainPassword || '');
    if (pwd.length < 4) {
      throw Object.assign(new Error('密码长度至少需要 4 位字符'), { statusCode: 400 });
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(pwd, salt, 64).toString('hex');
    const stored = `${salt}:${hash}`;

    this.db
      .prepare(
        `INSERT INTO settings (key, value) VALUES ('admin_password_hash', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      )
      .run(stored);
  }

  verifyAdminPassword(plainPassword) {
    const row = this.db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('admin_password_hash');
    if (!row || !row.value || !row.value.includes(':')) return false;

    const [salt, expectedHex] = row.value.split(':');
    const actualBuf = crypto.scryptSync(String(plainPassword || ''), salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  }

  /* ==================== 场景与双面拍立得管理 ==================== */

  listScenes() {
    const rows = this.db
      .prepare(
        `SELECT s.id, s.title, s.recipient, s.theme_preset, s.view_count, s.updated_at,
                (SELECT COUNT(*) FROM scene_photos p WHERE p.scene_id = s.id) AS photo_count,
                (SELECT COUNT(*) FROM wishes w WHERE w.scene_id = s.id) AS wish_count
         FROM scenes s
         ORDER BY CASE WHEN s.id = 'default' THEN 0 ELSE 1 END, s.updated_at DESC`
      )
      .all();

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      recipient: r.recipient,
      themePreset: r.theme_preset,
      viewCount: r.view_count,
      photoCount: r.photo_count,
      wishCount: r.wish_count,
      updatedAt: r.updated_at,
    }));
  }

  getScene(id, { incrementView = false } = {}) {
    const row = this.db.prepare('SELECT * FROM scenes WHERE id = ?').get(id);
    if (!row) return null;

    let viewCount = row.view_count;
    if (incrementView) {
      this.db.prepare('UPDATE scenes SET view_count = view_count + 1 WHERE id = ?').run(id);
      viewCount += 1;
    }

    const photos = this.db
      .prepare(
        'SELECT src, caption, back_note, date_tag FROM scene_photos WHERE scene_id = ? ORDER BY sort_order ASC, id ASC'
      )
      .all(id)
      .map((p) => ({
        src: p.src,
        caption: p.caption,
        backNote: p.back_note,
        dateTag: p.date_tag,
      }));

    const wishes = this.db
      .prepare(
        'SELECT id, author, content, pos_json, created_at FROM wishes WHERE scene_id = ? ORDER BY id DESC LIMIT 60'
      )
      .all(id)
      .map((w) => ({
        id: w.id,
        author: w.author,
        content: w.content,
        pos: JSON.parse(w.pos_json || '{"hNorm":0.5,"theta":0}'),
        createdAt: w.created_at,
      }));

    return {
      id: row.id,
      title: row.title,
      pageTitle: row.page_title,
      headline: row.headline,
      recipient: row.recipient,
      messageLines: JSON.parse(row.message_lines_json || '[]'),
      themePreset: row.theme_preset || 'sakura',
      options: JSON.parse(row.options_json || '{}'),
      viewCount,
      updatedAt: row.updated_at,
      photos,
      wishes,
    };
  }

  upsertScene(id, input) {
    const validThemes = new Set(['sakura', 'champagne', 'aurora', 'emerald']);
    const themePreset = validThemes.has(input.themePreset) ? input.themePreset : 'sakura';

    const title = String(input.title || (id === 'default' ? '默认首页圣诞树' : `专属圣诞树 · ${id}`))
      .trim()
      .slice(0, 60);
    const pageTitle = String(input.pageTitle || 'Merry Christmas · 专属浪漫圣诞树')
      .trim()
      .slice(0, 80);
    const headline = String(input.headline || 'Merry Christmas').trim().slice(0, 60);
    const recipient = String(input.recipient || 'TO: 亲爱的你').trim().slice(0, 60);

    const lines = Array.isArray(input.messageLines)
      ? input.messageLines.map((l) => String(l).slice(0, 120)).slice(0, 24)
      : [];

    const opts = input.options || {};
    const normalizedOptions = {
      enableIntro: opts.enableIntro !== false,
      showCodePanel: opts.showCodePanel !== false,
      enableMusic: opts.enableMusic !== false,
      customAudioUrl: String(opts.customAudioUrl || './assets/audio/last-christmas.mp3')
        .trim()
        .slice(0, 500),
      allowVisitorUpload: Boolean(opts.allowVisitorUpload),
      allowWishes: opts.allowWishes !== false,
    };

    const photos = Array.isArray(input.photos)
      ? input.photos
          .filter((p) => p && typeof p.src === 'string' && p.src.trim())
          .slice(0, 36)
          .map((p, idx) => ({
            sortOrder: idx,
            src: p.src.trim().slice(0, 500),
            caption: String(p.caption || '').trim().slice(0, 40),
            backNote: String(p.backNote || '愿这一刻的温柔与星光，永远留在我们心底。')
              .trim()
              .slice(0, 180),
            dateTag: String(p.dateTag || '2026.12.25 · Christmas Memory').trim().slice(0, 40),
          }))
      : [];

    const now = new Date().toISOString();

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `INSERT INTO scenes (
             id, title, page_title, headline, recipient, message_lines_json, theme_preset, options_json, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             title = excluded.title,
             page_title = excluded.page_title,
             headline = excluded.headline,
             recipient = excluded.recipient,
             message_lines_json = excluded.message_lines_json,
             theme_preset = excluded.theme_preset,
             options_json = excluded.options_json,
             updated_at = excluded.updated_at`
        )
        .run(
          id,
          title,
          pageTitle,
          headline,
          recipient,
          JSON.stringify(lines),
          themePreset,
          JSON.stringify(normalizedOptions),
          now
        );

      this.db.prepare('DELETE FROM scene_photos WHERE scene_id = ?').run(id);
      const insertPhoto = this.db.prepare(
        `INSERT INTO scene_photos (scene_id, sort_order, src, caption, back_note, date_tag)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const p of photos) {
        insertPhoto.run(id, p.sortOrder, p.src, p.caption, p.backNote, p.dateTag);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return this.getScene(id);
  }

  deleteScene(id) {
    if (id === 'default') {
      throw Object.assign(new Error('默认首页不可删除'), { statusCode: 400 });
    }
    this.db.prepare('DELETE FROM scenes WHERE id = ?').run(id);
  }

  /* ==================== 许愿流星挂树与回信管理 ==================== */

  addWish(sceneId, { author, content, pos }) {
    const sceneExists = this.db.prepare('SELECT id FROM scenes WHERE id = ?').get(sceneId);
    if (!sceneExists) {
      throw Object.assign(new Error('对应圣诞树场景不存在'), { statusCode: 404 });
    }

    const cleanAuthor = String(author || '神秘星辰').trim().slice(0, 24) || '神秘星辰';
    const cleanContent = String(content || '').trim().slice(0, 140);
    if (!cleanContent) {
      throw Object.assign(new Error('请写下你的圣诞心愿内容'), { statusCode: 400 });
    }

    const finalPos = pos || {
      hNorm: Number((0.18 + Math.random() * 0.68).toFixed(3)),
      theta: Number((Math.random() * Math.PI * 2).toFixed(3)),
    };
    const now = new Date().toISOString();

    const result = this.db
      .prepare(
        'INSERT INTO wishes (scene_id, author, content, pos_json, created_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(sceneId, cleanAuthor, cleanContent, JSON.stringify(finalPos), now);

    return {
      id: Number(result.lastInsertRowid),
      author: cleanAuthor,
      content: cleanContent,
      pos: finalPos,
      createdAt: now,
    };
  }

  deleteWish(wishId) {
    this.db.prepare('DELETE FROM wishes WHERE id = ?').run(Number(wishId));
  }
}
