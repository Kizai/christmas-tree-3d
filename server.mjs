/**
 * Christmas Tree 3D —— 原生 SQLite 零配置全栈服务端
 * 亮点：
 *  1) 基于 Node 内置 node:sqlite，单文件 data/christmas.sqlite 持久化，无需任何 .env 文件
 *  2) 首次访问 /admin 自动网页引导初始化管理员密码（scrypt 盐值哈希存库），支持后台随时在线改密
 *  3) 支持多独立分享树、双面拍立得悄悄话、四大高定色盘、打开浏览量统计与许愿流星双向回信
 */

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { TreeDatabase } from './src/server/db.mjs';

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = path.dirname(__filename);
const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

await fsp.mkdir(UPLOADS_DIR, { recursive: true });
const treeDb = new TreeDatabase(DATA_DIR);

const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || '0.0.0.0';
const COOKIE_NAME = 'xmas_admin_sid';
const SESSION_TTL_MS = 3 * 24 * 60 * 60 * 1000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.ico': 'image/x-icon',
};

const BLOCKED_PREFIXES = ['.git', 'data', 'docs', 'node_modules', 'server.mjs', 'package-lock.json'];

const loginAttempts = new Map();
const wishRateLimits = new Map();

/* ==================== 会话签名与限流 ==================== */

function signSessionToken() {
  const secret = treeDb.getSessionSecret();
  const payload = Buffer.from(
    JSON.stringify({ role: 'admin', exp: Date.now() + SESSION_TTL_MS })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const secret = treeDb.getSessionSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const b1 = Buffer.from(sig);
  const b2 = Buffer.from(expectedSig);
  if (b1.length !== b2.length || !crypto.timingSafeEqual(b1, b2)) return false;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.role === 'admin' && typeof data.exp === 'number' && data.exp > Date.now();
  } catch {
    return false;
  }
}

function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const out = {};
  for (const pair of raw.split(';')) {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      out[pair.slice(0, idx).trim()] = decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return out;
}

function isAuthenticated(req) {
  if (!treeDb.isAdminInitialized()) return false;
  const cookies = parseCookies(req);
  return verifySessionToken(cookies[COOKIE_NAME]);
}

function buildSessionCookieHeader(req, token) {
  const isHttps = req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(map, ip, maxCount, windowMs) {
  const now = Date.now();
  const entry = map.get(ip);
  if (!entry || now > entry.resetAt) return { allowed: true };
  if (entry.count >= maxCount) {
    return { allowed: false, retrySec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

function bumpRateLimit(map, ip, windowMs) {
  const now = Date.now();
  const entry = map.get(ip);
  if (!entry || now > entry.resetAt) {
    map.set(ip, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count++;
  }
}

function sanitizeSceneId(rawId) {
  return String(rawId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 40);
}

/* ==================== HTTP 工具 ==================== */

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function readBodyBuffer(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        reject(Object.assign(new Error('文件或请求体超出大小限制'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!aborted) resolve(Buffer.concat(chunks));
    });
    req.on('error', reject);
  });
}

async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const buf = await readBodyBuffer(req, maxBytes);
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    throw Object.assign(new Error('请求 JSON 格式无效'), { statusCode: 400 });
  }
}

function detectMediaExtByMagic(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: '.jpg', kind: 'image' };
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: '.png', kind: 'image' };
  }
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return { ext: '.gif', kind: 'image' };
  }
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return { ext: '.webp', kind: 'image' };
  }
  if (buf.toString('ascii', 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
    return { ext: '.mp3', kind: 'audio' };
  }
  return null;
}

/* ==================== API 路由 ==================== */

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const method = req.method || 'GET';

  // 1. 公开接口：获取圣诞树场景数据（含双面拍立得与树梢许愿星列表，自动统计打开次数）
  if (method === 'GET' && pathname === '/api/public/scene') {
    const requestedId = sanitizeSceneId(urlObj.searchParams.get('id') || 'default') || 'default';
    const trackView = urlObj.searchParams.get('track') === '1';
    const scene =
      treeDb.getScene(requestedId, { incrementView: trackView }) ||
      treeDb.getScene('default', { incrementView: trackView });
    if (!scene) return sendJson(res, 404, { ok: false, error: '未找到场景' });
    return sendJson(res, 200, { ok: true, scene });
  }

  // 2. 公开接口：访客发射许愿流星挂上圣诞树（存入 SQLite）
  if (method === 'POST' && pathname === '/api/public/wishes') {
    const ip = getClientIp(req);
    const limit = checkRateLimit(wishRateLimits, ip, 12, 60 * 1000);
    if (!limit.allowed) {
      return sendJson(res, 429, { ok: false, error: `许愿太频繁啦，请 ${limit.retrySec} 秒后再试` });
    }
    const body = await readJsonBody(req);
    const sceneId = sanitizeSceneId(body.sceneId || 'default') || 'default';
    const scene = treeDb.getScene(sceneId);
    if (!scene) return sendJson(res, 404, { ok: false, error: '圣诞树不存在' });
    if (scene.options?.allowWishes === false) {
      return sendJson(res, 403, { ok: false, error: '当前页面已关闭许愿功能' });
    }

    bumpRateLimit(wishRateLimits, ip, 60 * 1000);
    const wish = treeDb.addWish(sceneId, {
      author: body.author,
      content: body.content,
    });
    return sendJson(res, 201, { ok: true, wish });
  }

  // 3. 后台会话与初始化状态查询
  if (method === 'GET' && pathname === '/api/admin/session') {
    return sendJson(res, 200, {
      ok: true,
      initialized: treeDb.isAdminInitialized(),
      authenticated: isAuthenticated(req),
    });
  }

  // 4. 首次打开后台设置初始管理员密码（仅当未初始化时允许调用，零 .env 免运维！）
  if (method === 'POST' && pathname === '/api/admin/setup') {
    if (treeDb.isAdminInitialized()) {
      return sendJson(res, 403, { ok: false, error: '管理员密码已初始化，请直接登录' });
    }
    const body = await readJsonBody(req);
    treeDb.setAdminPassword(body.password);
    const token = signSessionToken();
    return sendJson(
      res,
      200,
      { ok: true, initialized: true, authenticated: true },
      { 'Set-Cookie': buildSessionCookieHeader(req, token) }
    );
  }

  // 5. 管理员登录
  if (method === 'POST' && pathname === '/api/admin/login') {
    if (!treeDb.isAdminInitialized()) {
      return sendJson(res, 400, { ok: false, error: '请先初始化设置管理员密码' });
    }
    const ip = getClientIp(req);
    const limit = checkRateLimit(loginAttempts, ip, 8, 5 * 60 * 1000);
    if (!limit.allowed) {
      return sendJson(res, 429, { ok: false, error: `尝试过于频繁，请 ${limit.retrySec} 秒后再试` });
    }

    const body = await readJsonBody(req);
    if (!treeDb.verifyAdminPassword(body.password || '')) {
      bumpRateLimit(loginAttempts, ip, 5 * 60 * 1000);
      return sendJson(res, 401, { ok: false, error: '管理员密码错误' });
    }

    loginAttempts.delete(ip);
    const token = signSessionToken();
    return sendJson(
      res,
      200,
      { ok: true, authenticated: true },
      { 'Set-Cookie': buildSessionCookieHeader(req, token) }
    );
  }

  // 6. 退出登录
  if (method === 'POST' && pathname === '/api/admin/logout') {
    return sendJson(
      res,
      200,
      { ok: true },
      { 'Set-Cookie': `${COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax` }
    );
  }

  // 以下接口需已登录管理员会话
  if (!isAuthenticated(req)) {
    return sendJson(res, 401, { ok: false, error: '登录已过期，请重新输入密码' });
  }

  // 7. 在线修改管理员密码
  if (method === 'POST' && pathname === '/api/admin/password') {
    const body = await readJsonBody(req);
    if (!treeDb.verifyAdminPassword(body.oldPassword || '')) {
      return sendJson(res, 401, { ok: false, error: '原密码不正确' });
    }
    treeDb.setAdminPassword(body.newPassword || '');
    const token = signSessionToken();
    return sendJson(
      res,
      200,
      { ok: true },
      { 'Set-Cookie': buildSessionCookieHeader(req, token) }
    );
  }

  // 8. 场景列表与新建场景
  if (method === 'GET' && pathname === '/api/admin/scenes') {
    return sendJson(res, 200, { ok: true, scenes: treeDb.listScenes() });
  }

  if (method === 'POST' && pathname === '/api/admin/scenes') {
    const body = await readJsonBody(req);
    let id = sanitizeSceneId(body.id);
    if (!id) id = `xmas-${crypto.randomBytes(3).toString('hex')}`;
    if (treeDb.getScene(id)) {
      return sendJson(res, 409, { ok: false, error: `链接后缀 "${id}" 已存在，请换一个` });
    }

    const baseDefault = treeDb.getScene('default');
    const created = treeDb.upsertScene(id, {
      ...baseDefault,
      title: body.title || `专属圣诞树 · ${id}`,
      recipient: body.recipient || baseDefault?.recipient || 'TO: 亲爱的你',
      themePreset: body.themePreset || baseDefault?.themePreset || 'sakura',
      options: {
        ...(baseDefault?.options || {}),
        allowVisitorUpload: false,
        allowWishes: true,
      },
    });
    return sendJson(res, 201, { ok: true, scene: created });
  }

  // 9. 单个场景查改删
  if (pathname.startsWith('/api/admin/scenes/')) {
    const id = sanitizeSceneId(pathname.slice('/api/admin/scenes/'.length));
    if (!id) return sendJson(res, 400, { ok: false, error: '无效的场景 ID' });

    if (method === 'GET') {
      const scene = treeDb.getScene(id);
      if (!scene) return sendJson(res, 404, { ok: false, error: '场景不存在' });
      return sendJson(res, 200, { ok: true, scene });
    }

    if (method === 'PUT') {
      const body = await readJsonBody(req);
      const updated = treeDb.upsertScene(id, body);
      return sendJson(res, 200, { ok: true, scene: updated });
    }

    if (method === 'DELETE') {
      treeDb.deleteScene(id);
      return sendJson(res, 200, { ok: true });
    }
  }

  // 10. 删除单条许愿留言
  if (method === 'DELETE' && pathname.startsWith('/api/admin/wishes/')) {
    const wishId = Number(pathname.slice('/api/admin/wishes/'.length));
    if (!Number.isFinite(wishId)) return sendJson(res, 400, { ok: false, error: '无效的心愿 ID' });
    treeDb.deleteWish(wishId);
    return sendJson(res, 200, { ok: true });
  }

  // 11. 上传图片或 MP3 音频
  if (method === 'POST' && pathname === '/api/admin/upload') {
    const rawHeaderName = decodeURIComponent(String(req.headers['x-file-name'] || 'upload'));
    const buf = await readBodyBuffer(req, 25 * 1024 * 1024);
    if (!buf.length) return sendJson(res, 400, { ok: false, error: '上传文件为空' });

    const detected = detectMediaExtByMagic(buf);
    if (!detected) {
      return sendJson(res, 415, { ok: false, error: '仅支持 JPG/PNG/WebP/GIF 图片或 MP3 音频' });
    }

    const rand = crypto.randomBytes(5).toString('hex');
    const savedName = `${detected.kind}-${Date.now()}-${rand}${detected.ext}`;
    await fsp.writeFile(path.join(UPLOADS_DIR, savedName), buf);

    const cleanCaption = path
      .basename(rawHeaderName, path.extname(rawHeaderName))
      .replace(/[_-]+/g, ' ')
      .trim()
      .slice(0, 22);

    return sendJson(res, 201, {
      ok: true,
      kind: detected.kind,
      url: `./uploads/${savedName}`,
      caption: cleanCaption || '专属圣诞回忆',
      size: buf.length,
    });
  }

  return sendJson(res, 404, { ok: false, error: '未知接口路径' });
}

/* ==================== 静态资源托管 ==================== */

async function serveFile(req, res, filePath) {
  let stat;
  try {
    stat = await fsp.stat(filePath);
    if (!stat.isFile()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
  } catch {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const range = req.headers.range;

  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? parseInt(match[2], 10) : stat.size - 1;
      if (start >= stat.size || end >= stat.size || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        res.end();
        return;
      }
      res.writeHead(206, {
        'Content-Type': contentType,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
      });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
  }

  const cacheHeader = ext === '.wasm' || ext === '.task' ? 'public, max-age=604800' : 'no-cache';
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheHeader,
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(filePath).pipe(res);
}

async function handleRequest(req, res) {
  try {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(urlObj.pathname);

    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
      return;
    }

    if (pathname === '/admin' || pathname === '/admin/') {
      await serveFile(req, res, path.join(ROOT_DIR, 'admin.html'));
      return;
    }

    if (pathname.startsWith('/uploads/')) {
      const rel = pathname.slice('/uploads/'.length);
      const resolvedUpload = path.resolve(UPLOADS_DIR, rel);
      if (!resolvedUpload.startsWith(UPLOADS_DIR + path.sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      await serveFile(req, res, resolvedUpload);
      return;
    }

    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const firstSeg = relPath.split('/')[0];
    if (BLOCKED_PREFIXES.includes(firstSeg) || firstSeg.startsWith('.')) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    const resolved = path.resolve(ROOT_DIR, relPath);
    if (!resolved.startsWith(ROOT_DIR + path.sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    await serveFile(req, res, resolved);
  } catch (err) {
    const code = err?.statusCode || 500;
    sendJson(res, code, { ok: false, error: err?.message || '服务器内部错误' });
  }
}

const server = http.createServer(handleRequest);
server.listen(PORT, HOST, () => {
  console.log(`\n🎄 Christmas Tree 3D (SQLite 旗舰版) 已启动:`);
  console.log(`   前台预览: http://localhost:${PORT}/`);
  console.log(`   管理后台: http://localhost:${PORT}/admin`);
  if (!treeDb.isAdminInitialized()) {
    console.log(`   ✨ 首次启动：打开 http://localhost:${PORT}/admin 即可在网页直接设置管理员密码（存入 SQLite，无需 .env）\n`);
  }
});
