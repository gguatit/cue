const fs = require('fs')
const os = require('os')
const path = require('path')

const root = path.resolve(__dirname, '..', 'dist')
const output = process.argv[2] || path.join(os.tmpdir(), 'opencode', 'cue-landing-worker.b64')
const textExt = new Set(['.html', '.js', '.css', '.svg', '.txt', '.xml', '.md', '.json'])
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
}

const files = []
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full)
    else files.push(full)
  }
}
walk(root)

const text = {}
const bin = {}
for (const full of files) {
  const rel = '/' + path.relative(root, full).replace(/\\/g, '/')
  if (rel === '/_headers') continue
  const ext = path.extname(full).toLowerCase()
  if (textExt.has(ext)) text[rel] = fs.readFileSync(full, 'utf8')
  else bin[rel] = fs.readFileSync(full).toString('base64')
}

const worker = [
  'const TEXT = ' + JSON.stringify(text) + ';',
  'const BIN = ' + JSON.stringify(bin) + ';',
  'const TYPES = ' + JSON.stringify(types) + ';',
  `function bytes(b64) {
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
function typeOf(file) {
  const dot = file.lastIndexOf('.');
  return dot >= 0 && TYPES[file.slice(dot).toLowerCase()] ? TYPES[file.slice(dot).toLowerCase()] : 'application/octet-stream';
}
function applyHeaders(headers, file) {
  headers.set('content-type', typeOf(file));
  headers.set('x-content-type-options', 'nosniff');
  headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('x-frame-options', 'DENY');
  if (file.startsWith('/assets/')) headers.set('cache-control', 'public, max-age=31536000, immutable');
  else if (file === '/og-image.png') headers.set('cache-control', 'public, max-age=86400');
  else headers.set('cache-control', 'no-cache');
}
async function buildRelease() {
  const base = 'https://github.com/gguatit/cue/releases/latest/download';
  try {
    const latestRes = await fetch(base + '/latest.json', { headers: { 'user-agent': 'cue-landing' } });
    if (!latestRes.ok) throw new Error('latest');
    const latest = await latestRes.json();
    const version = String((latest && latest.version) || '').trim();
    if (!/^\\d+\\.\\d+\\.\\d+$/.test(version)) throw new Error('version');
    const setupFile = 'Cue_' + version + '_x64-setup.exe';
    const platform = latest && latest.platforms && latest.platforms['windows-x86_64'];
    const setupUrl = platform && typeof platform.url === 'string' && platform.url.indexOf('https://github.com/gguatit/cue/releases/download/') === 0
      ? platform.url
      : base + '/' + setupFile;
    const shaRes = await fetch(base + '/SHA256.txt', { headers: { 'user-agent': 'cue-landing' } });
    if (!shaRes.ok) throw new Error('sha');
    const shaText = await shaRes.text();
    let setupSha = '';
    for (const line of shaText.split(/\\r?\\n/)) {
      const parts = line.trim().split(/\\s+/);
      if (parts.length >= 2 && parts[1] === setupFile && /^[0-9a-fA-F]{64}$/.test(parts[0])) setupSha = parts[0].toUpperCase();
    }
    if (!setupSha) throw new Error('setupSha');
    const head = await fetch(setupUrl, { method: 'HEAD', redirect: 'follow', headers: { 'user-agent': 'cue-landing' } });
    const size = Number(head.headers.get('content-length') || '0');
    if (!head.ok || !(size > 0)) throw new Error('size');
    const data = {
      version: version,
      setupFile: setupFile,
      setupSize: String(size).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',') + ' bytes',
      setupSha: setupSha,
      setupUrl: setupUrl,
      portableUrl: base + '/cue.exe',
      releaseTagUrl: 'https://github.com/gguatit/cue/releases/tag/v' + version,
      releasesUrl: 'https://github.com/gguatit/cue/releases/latest',
    };
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'public, max-age=300',
        'access-control-allow-origin': '*',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'release' }), {
      status: 502,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
}
export default {
  async fetch(request, env, ctx) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
    }
    const url = new URL(request.url);
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch { return new Response('Bad Request', { status: 400 }); }
    if (pathname.length > 1 && pathname.endsWith('/')) pathname = pathname.slice(0, -1);
    if (pathname === '/api/release') {
      const bucket = Math.floor(Date.now() / 60000);
      const cacheKey = new Request(url.origin + '/api/release?bucket=' + bucket, { method: 'GET' });
      let response = await caches.default.match(cacheKey);
      if (!response) {
        response = await buildRelease();
        if (response.status === 200) ctx.waitUntil(caches.default.put(cacheKey, response.clone()));
      }
      if (request.method === 'HEAD') return new Response(null, { status: response.status, headers: response.headers });
      return response;
    }
    let file = pathname === '/' ? '/index.html' : pathname;
    let isText = Object.prototype.hasOwnProperty.call(TEXT, file);
    let isBin = Object.prototype.hasOwnProperty.call(BIN, file);
    if (!isText && !isBin) {
      if (!/\\.[a-zA-Z0-9]+$/.test(pathname)) {
        file = '/index.html';
        isText = true;
      } else {
        return new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      }
    }
    const headers = new Headers();
    applyHeaders(headers, file);
    if (request.method === 'HEAD') return new Response(null, { status: 200, headers });
    if (isText) return new Response(TEXT[file], { status: 200, headers });
    return new Response(bytes(BIN[file]), { status: 200, headers });
  },
};`,
].join('\n')

fs.mkdirSync(path.dirname(output), { recursive: true })
fs.writeFileSync(output, Buffer.from(worker, 'utf8').toString('base64'))
console.log(output, worker.length)
