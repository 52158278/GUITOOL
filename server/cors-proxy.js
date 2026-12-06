// Game UI Forge — 本地 CORS 集成代理
// /sansi/* → 叁思Ai（从 .env 注入密钥）；/guf/task → 本地任务文件；
// /guf/fetch-image → 生图 CDN；其余请求 → 本地 gemini-web2api-go。
// OPTIONS 预检直接回应 204 + CORS 头；转发保留 SSE，并剔除上游重复的 CORS 头。
// 用法：node cors-proxy.js（监听 http://localhost:8084）

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const UPSTREAM = 'http://127.0.0.1:8083';
const SANSI_UPSTREAM = 'https://sss.token6688.com';
const LISTEN_PORT = 8084;
// 任务文件（含 base64 图片）不能放进 Figma clientStorage：那里只有 5MB 配额。
const TASK_FILE = path.join(__dirname, 'data', 'guf-task.json');
const MAX_TASK_BODY = 80 * 1024 * 1024;
// 插件日志：面板窗口很小，所有 log() 同时追加到这里，方便外部直接读取。
const LOG_FILE = path.join(__dirname, 'data', 'guf.log');
const MAX_LOG_BODY = 2 * 1024 * 1024;
const MAX_LOG_FILE = 8 * 1024 * 1024;

function loadSansiApiKey() {
  if (process.env.API_KEY) return process.env.API_KEY.trim();
  try {
    const env = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
    const line = env.split(/\r?\n/).find(row => /^API_KEY\s*=/.test(row));
    return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^['"]|['"]$/g, '') : '';
  } catch (e) {
    return '';
  }
}
const SANSI_API_KEY = loadSansiApiKey();

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, x-api-key, x-goog-api-key, X-Schedule-Strategy',
  'Access-Control-Max-Age': '86400',
};

// 本地任务文件：GET 读、PUT 覆盖写；不转发到上游。
function handleTask(req, res) {
  if (req.method === 'GET') {
    fs.readFile(TASK_FILE, (err, buf) => {
      res.writeHead(200, { ...CORS, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(err ? 'null' : buf);
    });
    return;
  }
  if (req.method === 'PUT' || req.method === 'POST') {
    const chunks = [];
    let size = 0;
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      size += chunk.length;
      if (size > MAX_TASK_BODY) {
        aborted = true;
        res.writeHead(413, { ...CORS, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: '任务文件超过 80MB' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      fs.mkdir(path.dirname(TASK_FILE), { recursive: true }, (mkdirErr) => {
        if (mkdirErr) {
          res.writeHead(500, { ...CORS, 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: mkdirErr.message }));
          return;
        }
        fs.writeFile(TASK_FILE, Buffer.concat(chunks), (writeErr) => {
          if (writeErr) {
            res.writeHead(500, { ...CORS, 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: writeErr.message }));
            return;
          }
          res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' });
          res.end('{"ok":true}');
        });
      });
    });
    return;
  }
  res.writeHead(405, CORS);
  res.end();
}

// 插件日志落盘：GET 返回文件位置/大小；POST 追加文本（超过 8MB 自动轮转一份）。
function handleLog(req, res) {
  if (req.method === 'GET') {
    fs.stat(LOG_FILE, (err, stat) => {
      res.writeHead(200, { ...CORS, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, file: LOG_FILE, size: err ? 0 : stat.size }));
    });
    return;
  }
  if (req.method !== 'POST') {
    res.writeHead(405, CORS);
    res.end();
    return;
  }
  const chunks = [];
  let size = 0;
  let aborted = false;
  req.on('data', (chunk) => {
    if (aborted) return;
    size += chunk.length;
    if (size > MAX_LOG_BODY) {
      aborted = true;
      res.writeHead(413, { ...CORS, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: '单次日志超过 2MB' }));
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => {
    if (aborted) return;
    let text = Buffer.concat(chunks).toString('utf8');
    if (text && !text.endsWith('\n')) text += '\n';
    fs.mkdir(path.dirname(LOG_FILE), { recursive: true }, (mkdirErr) => {
      if (mkdirErr) {
        res.writeHead(500, { ...CORS, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: mkdirErr.message }));
        return;
      }
      const append = () => fs.appendFile(LOG_FILE, text, (writeErr) => {
        if (writeErr) {
          res.writeHead(500, { ...CORS, 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: writeErr.message }));
          return;
        }
        res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, file: LOG_FILE }));
      });
      fs.stat(LOG_FILE, (statErr, stat) => {
        if (!statErr && stat.size > MAX_LOG_FILE) {
          fs.rm(LOG_FILE + '.1', { force: true }, () => {
            fs.rename(LOG_FILE, LOG_FILE + '.1', append);
          });
        } else {
          append();
        }
      });
    });
  });
}

function upstreamHeaders(headers) {
  const clean = { ...headers };
  for (const key of Object.keys(clean)) {
    if (key.toLowerCase().startsWith('access-control-')) delete clean[key];
  }
  return clean;
}

function forward(req, res, target, extraHeaders = {}) {
  const url = new URL(target);
  const transport = url.protocol === 'https:' ? https : http;
  const proxy = transport.request(url, {
    method: req.method,
    headers: { ...req.headers, ...extraHeaders, host: url.host },
    timeout: 300000, // 同步生图可能超过 60 秒
  }, (upstream) => {
    res.writeHead(upstream.statusCode, { ...upstreamHeaders(upstream.headers), ...CORS });
    upstream.pipe(res);
  });

  proxy.on('error', (e) => {
    if (!res.headersSent) {
      res.writeHead(502, { ...CORS, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: '上游后端连接失败: ' + e.message }));
    } else {
      res.end();
    }
  });
  proxy.on('timeout', () => proxy.destroy(new Error('上游请求超时')));
  req.pipe(proxy);
}

// 生图结果可能位于平台 CDN；经本地代理取回，避免插件域名白名单和跨域限制。
function fetchImage(res, target, redirects = 0) {
  let url;
  try { url = new URL(target); } catch (e) { url = null; }
  if (!url || url.protocol !== 'https:') {
    res.writeHead(400, { ...CORS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: '只允许下载 https 图片地址' }));
    return;
  }
  if (redirects > 5) {
    res.writeHead(502, { ...CORS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: '图片下载重定向次数过多' }));
    return;
  }
  const request = https.get(url, { timeout: 120000 }, (upstream) => {
    if (upstream.statusCode >= 300 && upstream.statusCode < 400 && upstream.headers.location) {
      upstream.resume();
      fetchImage(res, new URL(upstream.headers.location, url).href, redirects + 1);
      return;
    }
    res.writeHead(upstream.statusCode, { ...upstreamHeaders(upstream.headers), ...CORS });
    upstream.pipe(res);
  });
  request.on('timeout', () => request.destroy(new Error('图片下载超时')));
  request.on('error', (e) => {
    if (!res.headersSent) {
      res.writeHead(502, { ...CORS, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: '图片下载失败: ' + e.message }));
    } else {
      res.end();
    }
  });
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }

  const pathname = req.url.split('?')[0];
  if (pathname === '/guf/task') {
    handleTask(req, res);
    return;
  }
  if (pathname === '/guf/log') {
    handleLog(req, res);
    return;
  }
  if (pathname === '/guf/fetch-image') {
    const target = new URL(req.url, 'http://localhost').searchParams.get('url');
    fetchImage(res, target || '');
    return;
  }
  if (req.url === '/sansi' || req.url.startsWith('/sansi/')) {
    if (!SANSI_API_KEY) {
      res.writeHead(503, { ...CORS, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'server/.env 缺少 API_KEY' }));
      return;
    }
    forward(req, res, SANSI_UPSTREAM + req.url.slice('/sansi'.length), {
      Authorization: 'Bearer ' + SANSI_API_KEY,
    });
    return;
  }

  forward(req, res, UPSTREAM + req.url);
});

server.listen(LISTEN_PORT, '127.0.0.1', () => {
  console.log(`CORS 代理已启动: http://localhost:${LISTEN_PORT}`);
  console.log(`本地 Gemini → ${UPSTREAM}；叁思Ai → ${SANSI_UPSTREAM}（${SANSI_API_KEY ? '已读取密钥' : '缺少密钥'}）`);
});
