#!/usr/bin/env node
/**
 * 取框器本地服务：静态托管 focus-picker.html，并提供项目 / 换片 / 渲染 / 封面接口。
 *
 *   node serve-picker.mjs
 *
 * GET    /api/projects                项目列表 + 当前项目
 * POST   /api/projects/active         切换当前项目  {slug}
 * POST   /api/projects/delete         归档删除项目  {slug}
 * GET    /api/project                 当前项目详情（源视频参数、产物指纹、产物是否就绪）
 * GET    /api/config                  当前项目的 scenes.json
 * POST   /api/render                  提交 N 步参数，后台跑 update-and-render.mjs
 * POST   /api/source                  上传新原视频（请求体即文件），后台跑 import-video.mjs
 * POST   /api/cover                   保存封面（PNG dataURL）并合成到成品首帧
 * GET    /api/status                  渲染 / 导入进度
 * GET    /media/preview|video|cover   按当前项目返回媒体文件（支持 Range，带时间戳防缓存）
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn, execFileSync, exec} from 'node:child_process';
import {embedCover, coverPath} from './cover-embed.mjs';
import {composeCoverVideo} from './compose-cover.mjs';
import {
  MAX_STEPS,
  activeSlug,
  buildId,
  buildStatus,
  deliverablePath,
  listProjects,
  normalizeScenes,
  projectPaths,
  readProject,
  readScenes,
  renameProject,
  resolveSource,
  setActiveSlug,
  totalFrames,
  writeScenes,
} from './lib/project.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const SRC_RENDER = path.join(__dirname, 'update-and-render.mjs');
const SRC_IMPORT = path.join(__dirname, 'import-video.mjs');
const INCOMING = path.join(__dirname, 'out', 'incoming');
const TRASH = path.join(__dirname, 'out', 'trash');
const WEB_DIST = path.join(__dirname, 'web', 'dist');
const MAX_UPLOAD = 4 * 1024 * 1024 * 1024; // 4GB

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
};

const state = {
  running: false,
  done: false,
  error: null,
  logs: [],
  startedAt: 0,
  finishedAt: 0,
  project: null,
};

const importState = {
  running: false,
  done: false,
  error: null,
  logs: [],
  startedAt: 0,
  finishedAt: 0,
  file: null,
  project: null,
};

function sendJSON(res, code, data) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function serveFile(req, res, filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return sendJSON(res, 404, {error: '文件不存在'});
  }
  if (!stat.isFile()) return sendJSON(res, 404, {error: '不是文件'});

  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const range = req.headers.range;
  const isHead = req.method === 'HEAD';
  const seekable = type.startsWith('video/') || type.startsWith('audio/');

  // 视频/音频支持 Range：预览与成品都能直接拖动进度条
  if (range && seekable) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m) {
      let start = m[1] ? Number(m[1]) : 0;
      let end = m[2] ? Number(m[2]) : stat.size - 1;
      start = Math.max(0, Math.min(start, stat.size - 1));
      end = Math.max(start, Math.min(end, stat.size - 1));
      res.writeHead(206, {
        'Content-Type': type,
        'Content-Length': end - start + 1,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      });
      if (isHead) return res.end();
      return pipeFile(res, filePath, {start, end});
    }
  }

  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  });
  if (isHead) return res.end();
  pipeFile(res, filePath);
}

/**
 * 把文件流写入响应，并兜住所有读流异常。
 *
 * 必须包住的原因：createReadStream 的失败既可能同步抛出（路径异常、底层 fs 被劫持），
 * 也可能异步 emit('error')（权限、文件被删、I/O 故障）。未捕获时 Node 会直接终止进程 ——
 * 一次单文件读取失败就把整个服务打死，代价远高于返回一个 500。
 */
function pipeFile(res, filePath, options) {
  const fail = (err) => {
    console.error(`[静态文件] 读取失败 ${filePath}: ${err && err.message ? err.message : err}`);
    if (res.headersSent) return res.destroy();
    try {
      res.writeHead(500, {'Content-Type': 'text/plain; charset=utf-8'});
      res.end('读取文件失败');
    } catch {
      res.destroy();
    }
  };

  let stream;
  try {
    stream = fs.createReadStream(filePath, options);
  } catch (err) {
    return fail(err);
  }

  stream.on('error', fail);
  // 客户端提前断开（拖进度条、关标签页）时释放文件句柄
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > limit) {
        req.destroy();
        reject(new Error('请求体过大'));
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

const mtimeOf = (p) => {
  try {
    return Math.round(fs.statSync(p).mtimeMs);
  } catch {
    return 0;
  }
};

/** 当前项目详情：源视频参数、产物指纹、产物是否齐了、各媒体的带版本 URL */
function projectPayload(slug = activeSlug()) {
  if (!slug) {
    return {slug: null, projects: listProjects(), steps: [], stepsCount: 0, totalFrames: 0, ready: false};
  }
  const project = readProject(slug);
  const paths = projectPaths(slug);
  const src = resolveSource(project, slug);
  const scenes = readScenes(slug);
  let normalized = [];
  try {
    normalized = scenes.length ? normalizeScenes(scenes) : [];
  } catch {
    normalized = [];
  }
  const id = normalized.length ? buildId(project, normalized, src, slug) : '';
  const status = id ? buildStatus(id, normalized) : {ok: false, missing: ['还没有步骤参数'], dir: null};

  const vPreview = mtimeOf(paths.preview);
  const vVideo = mtimeOf(paths.video);
  const vCover = mtimeOf(paths.cover);
  const previewStale =
    vPreview > 0 && src.exists && fs.statSync(src.file).mtimeMs > fs.statSync(paths.preview).mtimeMs + 1000;

  return {
    slug,
    project: {...project, slug},
    title: project.title,
    source: {
      rel: src.rel,
      width: src.width,
      height: src.height,
      duration: src.duration,
      fps: src.fps,
      exists: src.exists,
      previewStale,
      preview: vPreview ? `/media/preview?p=${encodeURIComponent(slug)}&v=${vPreview}` : null,
    },
    output: project.output,
    build: {id, ready: status.ok, missing: status.missing},
    video: vVideo ? `/media/video?p=${encodeURIComponent(slug)}&v=${vVideo}` : null,
    cover: vCover ? `/media/cover?p=${encodeURIComponent(slug)}&v=${vCover}` : null,
    scenes,
    stepsCount: normalized.length,
    totalFrames: totalFrames(normalized),
    deliverable: {
      video: deliverablePath(project, 'video', slug),
      cover: deliverablePath(project, 'cover', slug),
    },
    projects: listProjects(),
  };
}

function startProjectRender(res, slug) {
  if (state.running) return sendJSON(res, 409, {error: '正在生成中，请等当前任务完成'});
  if (importState.running) return sendJSON(res, 409, {error: '正在导入视频，等导入完成再渲染'});

  state.running = true;
  state.done = false;
  state.error = null;
  state.logs = [];
  state.startedAt = Date.now();
  state.finishedAt = 0;
  state.project = slug;

  const child = spawn(process.execPath, [SRC_RENDER, '--project', slug], {cwd: __dirname, env: process.env});
  const push = (chunk) => {
    const lines = String(chunk).split(/\r?\n/).filter((x) => x.trim());
    if (!lines.length) return;
    state.logs.push(...lines);
    if (state.logs.length > 240) state.logs = state.logs.slice(-240);
  };
  child.stdout.on('data', push);
  child.stderr.on('data', push);
  child.on('error', (e) => {
    state.running = false;
    state.done = false;
    state.error = `启动渲染失败：${e.message}`;
    state.finishedAt = Date.now();
  });
  child.on('close', (code) => {
    state.running = false;
    state.done = code === 0;
    state.error = code === 0 ? null : `渲染进程退出码 ${code}`;
    state.finishedAt = Date.now();
  });

  return sendJSON(res, 202, {ok: true, startedAt: state.startedAt, project: slug});
}

/** 上传的视频落到临时文件，再交给 import-video.mjs（转码预览、写配置） */
function startImport(filePath, name, opts) {
  importState.running = true;
  importState.done = false;
  importState.error = null;
  importState.logs = [];
  importState.startedAt = Date.now();
  importState.finishedAt = 0;
  importState.file = name;
  importState.project = opts.project || null;

  const args = [SRC_IMPORT, filePath];
  if (opts.project) args.push('--project', opts.project);
  if (opts.isNew) args.push('--new');
  if (opts.title) args.push('--title', opts.title);
  if (opts.steps) args.push('--steps', String(opts.steps));

  const child = spawn(process.execPath, args, {cwd: __dirname, env: process.env});
  const push = (chunk) => {
    const lines = String(chunk).split(/\r?\n/).filter((x) => x.trim());
    if (!lines.length) return;
    importState.logs.push(...lines);
    if (importState.logs.length > 160) importState.logs = importState.logs.slice(-160);
  };
  child.stdout.on('data', push);
  child.stderr.on('data', push);
  const finish = (err) => {
    importState.running = false;
    importState.done = !err;
    importState.error = err;
    importState.finishedAt = Date.now();
    try {
      fs.existsSync(filePath) && fs.unlinkSync(filePath);
    } catch {}
  };
  child.on('error', (e) => finish(`启动导入失败：${e.message}`));
  child.on('close', (code) => finish(code === 0 ? null : `导入进程退出码 ${code}`));
}

const decodeHeader = (v) => {
  try {
    return decodeURIComponent(String(v || ''));
  } catch {
    return '';
  }
};

/** 按 slug 找项目目录，防路径穿越 */
function mediaPath(slug, kind) {
  if (!slug) return null;
  const projects = listProjects();
  if (!projects.some((p) => p.slug === slug)) return null;
  const paths = projectPaths(slug);
  return kind === 'video' ? paths.video : kind === 'cover' ? paths.cover : paths.preview;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/' || pathname === '/focus-picker.html') {
    const reactEntry = path.join(WEB_DIST, 'index.html');
    const targetEntry = fs.existsSync(reactEntry) ? reactEntry : path.join(__dirname, 'focus-picker.html');
    return serveFile(req, res, targetEntry);
  }

  // ===== 项目相关 =====
  if (req.method === 'GET' && pathname === '/api/projects') {
    return sendJSON(res, 200, {active: activeSlug(), items: listProjects()});
  }

  if (req.method === 'POST' && pathname === '/api/projects/active') {
    let body;
    try {
      body = await readBody(req, 64 * 1024);
    } catch (e) {
      return sendJSON(res, 413, {error: e.message});
    }
    try {
      const {slug} = JSON.parse(body);
      if (state.running) return sendJSON(res, 409, {error: '正在渲染，等渲染完成再切换项目'});
      setActiveSlug(String(slug));
      return sendJSON(res, 200, {ok: true, ...projectPayload()});
    } catch (e) {
      return sendJSON(res, 400, {error: e.message});
    }
  }

  if (req.method === 'POST' && pathname === '/api/projects/delete') {
    let body;
    try {
      body = await readBody(req, 64 * 1024);
    } catch (e) {
      return sendJSON(res, 413, {error: e.message});
    }
    try {
      const {slug} = JSON.parse(body);
      if (state.running) return sendJSON(res, 409, {error: '正在渲染，等渲染完成再删除'});
      if (!listProjects().some((p) => p.slug === slug)) throw new Error(`项目不存在：${slug}`);
      // 不真删：整个项目目录挪到 out/trash/，随时能捞回来
      fs.mkdirSync(TRASH, {recursive: true});
      const target = path.join(TRASH, `${slug}-${Date.now()}`);
      fs.renameSync(projectPaths(slug).dir, target);
      if (activeSlug() === slug) {
        const next = listProjects()[0];
        if (next) setActiveSlug(next.slug);
      }
      return sendJSON(res, 200, {ok: true, archivedTo: path.relative(__dirname, target), ...projectPayload()});
    } catch (e) {
      return sendJSON(res, 400, {error: e.message});
    }
  }

  if (req.method === 'POST' && pathname === '/api/projects/rename') {
    let body;
    try {
      body = await readBody(req, 64 * 1024);
    } catch (e) {
      return sendJSON(res, 413, {error: e.message});
    }
    try {
      const {slug, title} = JSON.parse(body);
      // 渲染与导入都会按 slug 读写目录，进行中改名会让子进程路径失效
      if (state.running) return sendJSON(res, 409, {error: '正在渲染，等渲染完成再改名'});
      if (importState.running) return sendJSON(res, 409, {error: '正在导入视频，等导入完成再改名'});
      const nextSlug = renameProject(String(slug || ''), String(title || ''));
      // 改名已经落盘，不能因为后续拼装详情失败就回 400（否则前端以为没改成）
      let payload;
      try {
        payload = projectPayload(nextSlug);
      } catch {
        payload = {slug: nextSlug, projects: listProjects()};
      }
      return sendJSON(res, 200, {ok: true, ...payload, slug: nextSlug});
    } catch (e) {
      return sendJSON(res, 400, {error: e.message});
    }
  }

  if (req.method === 'GET' && pathname === '/api/project') {
    const p = String(url.searchParams.get('p') || '') || activeSlug();
    return sendJSON(res, 200, projectPayload(p));
  }

  if (req.method === 'GET' && pathname === '/api/config') {
    const slug = String(url.searchParams.get('p') || '') || activeSlug();
    if (!slug) return sendJSON(res, 404, {error: '还没有项目'});
    return serveFile(req, res, projectPaths(slug).scenes);
  }

  if (req.method === 'GET' && pathname === '/api/status') {
    return sendJSON(res, 200, {
      ...state,
      importing: importState.running,
      importDone: importState.done,
      importError: importState.error,
      importLogs: importState.logs.slice(-12),
      importFile: importState.file,
      importProject: importState.project,
      active: activeSlug(),
    });
  }

  // ===== 媒体：按项目返回，URL 带时间戳防缓存 =====
  if (req.method === 'GET' && pathname.startsWith('/media/')) {
    const kind = pathname.slice('/media/'.length);
    const slug = String(url.searchParams.get('p') || '') || activeSlug();
    const target = mediaPath(slug, kind);
    if (!target) return sendJSON(res, 404, {error: `没有这个媒体：${kind}`});
    return serveFile(req, res, target);
  }

  // 在文件管理器里定位文件：比让浏览器下载更可靠（下载会加序号、可能被浏览器拦截）
  if (req.method === 'GET' && pathname === '/api/reveal') {
    const slug = String(url.searchParams.get('p') || '') || activeSlug();
    const project = readProject(slug);
    const target =
      url.searchParams.get('target') === 'video'
        ? deliverablePath(project, 'video', slug)
        : deliverablePath(project, 'cover', slug);
    if (!fs.existsSync(target)) return sendJSON(res, 404, {error: `文件还不存在：${target}`});
    try {
      if (process.platform === 'darwin') execFileSync('open', ['-R', target]);
      else if (process.platform === 'win32') exec(`explorer /select,"${target}"`);
      else execFileSync('xdg-open', [path.dirname(target)]);
      return sendJSON(res, 200, {ok: true, path: target});
    } catch (e) {
      return sendJSON(res, 500, {error: `打开目录失败：${e.message}`});
    }
  }

  // ===== 上传原视频 / 新建项目：请求体就是文件二进制，省掉 multipart 解析 =====
  if (req.method === 'POST' && pathname === '/api/source') {
    if (importState.running) return sendJSON(res, 409, {error: '正在导入另一个视频，请稍候'});
    if (state.running) return sendJSON(res, 409, {error: '正在渲染，等渲染完成再换视频'});

    const rawName = decodeHeader(req.headers['x-filename']) || 'video.mp4';
    const name = path.basename(rawName).replace(/[\\/:*?"<>|]/g, '_').slice(-90) || 'video.mp4';
    // 自定义头只能是 ASCII，前端 encodeURIComponent 过，这里解回来（中文标题才不会是 %E6%BC%94…）
    const title = (decodeHeader(req.headers['x-title']) || path.basename(name, path.extname(name))).slice(0, 40);
    const projectName = decodeHeader(req.headers['x-project']).slice(0, 40);
    const isNew = String(req.headers['x-new-project'] || '') === '1';
    const steps = Math.min(MAX_STEPS, Math.max(1, Number(req.headers['x-steps']) || 9));

    fs.mkdirSync(INCOMING, {recursive: true});
    const tmp = path.join(INCOMING, `${Date.now()}-${name}`);
    const ws = fs.createWriteStream(tmp);
    let bytes = 0;
    let tooBig = false;

    req.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_UPLOAD && !tooBig) {
        tooBig = true;
        ws.destroy();
        req.destroy();
        try {
          fs.unlinkSync(tmp);
        } catch {}
      }
    });
    req.pipe(ws);
    ws.on('error', () => {
      if (tooBig) return sendJSON(res, 413, {error: '视频超过 4GB，先用 ffmpeg 压一下再传'});
      if (!res.headersSent) sendJSON(res, 500, {error: '写入临时文件失败'});
    });
    ws.on('finish', () => {
      if (tooBig || res.headersSent) return;
      if (bytes < 1024) return sendJSON(res, 400, {error: '文件太小，可能没选对'});
      startImport(tmp, name, {project: projectName || null, isNew, title, steps});
      return sendJSON(res, 202, {ok: true, bytes, file: name, project: projectName || null, isNew});
    });
    return;
  }

  // ===== 保存封面 =====
  if (req.method === 'POST' && pathname === '/api/cover') {
    let body;
    try {
      body = await readBody(req, 25 * 1024 * 1024);
    } catch (e) {
      return sendJSON(res, 413, {error: e.message});
    }
    try {
      const {dataUrl, firstFrame, project: reqSlug} = JSON.parse(body);
      const slug = String(reqSlug || '') || activeSlug();
      if (!slug) throw new Error('还没有项目');
      const wantFirstFrame = firstFrame !== false;
      const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
      if (!m) throw new Error('封面必须是 PNG dataURL');
      const buf = Buffer.from(m[1], 'base64');
      if (buf.length < 1024) throw new Error('封面图片过小');

      const project = readProject(slug);
      const paths = projectPaths(slug);
      const cover = coverPath(project);
      const coverDeliver = deliverablePath(project, 'cover', slug);
      fs.mkdirSync(paths.out, {recursive: true});
      fs.writeFileSync(cover, buf);
      try {
        fs.mkdirSync(path.dirname(coverDeliver), {recursive: true});
        fs.writeFileSync(coverDeliver, buf);
      } catch {}

      // 同时覆盖到「下载」目录的固定文件名，方便直接从这里取用
      let downloads = null;
      try {
        const downloadsCover = path.join(os.homedir(), 'Downloads', path.basename(coverDeliver));
        fs.mkdirSync(path.dirname(downloadsCover), {recursive: true});
        fs.writeFileSync(downloadsCover, buf);
        downloads = downloadsCover;
      } catch {}

      let composed = false;
      let composeError = null;
      // 母版缺失时，把现有成品当作母版（旧版本产物没有首帧封面，可安全沿用）
      if (!fs.existsSync(paths.base) && fs.existsSync(paths.video)) {
        try {
          fs.copyFileSync(paths.video, paths.base);
        } catch {}
      }

      if (fs.existsSync(paths.base)) {
        if (wantFirstFrame) {
          // 封面作为视频首帧：播放器、文件图标、平台取帧都能看到
          const r = composeCoverVideo(paths.base, paths.video, cover, {seconds: 1});
          composed = r.ok;
          if (!r.ok) composeError = r.reason;
        } else {
          // 不要首帧封面：退回干净母版
          try {
            fs.copyFileSync(paths.base, paths.video);
            composed = true;
          } catch (e) {
            composeError = e.message;
          }
        }
      }

      // 再写入标准 covr 封面原子（媒体库/资源管理器可读）
      let embedded = false;
      let embedError = null;
      if (fs.existsSync(paths.video)) {
        const r = embedCover(paths.video, cover);
        embedded = r.ok;
        if (r.ok) {
          try {
            fs.mkdirSync(path.dirname(deliverablePath(project, 'video', slug)), {recursive: true});
            fs.copyFileSync(paths.video, deliverablePath(project, 'video', slug));
          } catch {}
        } else {
          embedError = r.reason;
        }
      }

      const vCover = mtimeOf(cover);
      return sendJSON(res, 200, {
        ok: true,
        url: `/media/cover?p=${encodeURIComponent(slug)}&v=${vCover}`,
        size: buf.length,
        deliverable: coverDeliver,
        downloads,
        composed,
        composeError,
        embedded,
        embedError,
        video:
          embedded || composed
            ? `/media/video?p=${encodeURIComponent(slug)}&v=${mtimeOf(paths.video)}`
            : null,
      });
    } catch (e) {
      return sendJSON(res, 400, {error: `保存封面失败：${e.message}`});
    }
  }

  if (req.method === 'POST' && pathname === '/api/render') {
    let body;
    try {
      body = await readBody(req, 2 * 1024 * 1024);
    } catch (e) {
      return sendJSON(res, 413, {error: e.message});
    }
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch (e) {
      return sendJSON(res, 400, {error: `参数不是合法 JSON：${e.message}`});
    }
    // 兼容两种体：{project, scenes} 或直接 scenes 数组
    const slug = Array.isArray(parsed) ? activeSlug() : String(parsed.project || '') || activeSlug();
    const rawScenes = Array.isArray(parsed) ? parsed : parsed.scenes;
    if (!slug) return sendJSON(res, 400, {error: '还没有项目，先上传一个视频新建项目'});
    if (!listProjects().some((p) => p.slug === slug)) {
      return sendJSON(res, 404, {error: `项目不存在：${slug}`});
    }
    let scenes;
    try {
      scenes = normalizeScenes(rawScenes);
    } catch (e) {
      return sendJSON(res, 400, {error: e.message});
    }
    try {
      writeScenes(scenes, slug);
    } catch (e) {
      return sendJSON(res, 500, {error: `保存配置失败：${e.message}`});
    }
    return startProjectRender(res, slug);
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJSON(res, 405, {error: '不支持的方法'});
  }

  // 静态资源：优先查找 React 构建产物目录 web/dist，再回退到工作目录（public/build 等）
  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  const distPath = path.join(WEB_DIST, safePath);
  if (distPath.startsWith(WEB_DIST + path.sep) && fs.existsSync(distPath) && fs.statSync(distPath).isFile()) {
    return serveFile(req, res, distPath);
  }
  const filePath = path.join(__dirname, safePath);
  if (!filePath.startsWith(__dirname + path.sep)) {
    return sendJSON(res, 403, {error: '禁止访问'});
  }
  return serveFile(req, res, filePath);
});

const PICKER_URL = `http://127.0.0.1:${PORT}/focus-picker.html`;

// 启动后自动用系统浏览器打开正确地址：避免用户双击 focus-picker.html（file:// 方式）
// 导致所有接口都调不通。设 NO_OPEN=1 可关闭自动打开。
function openBrowser(url) {
  if (process.env.NO_OPEN === '1' || !process.env.DISPLAY) return;
  try {
    if (process.platform === 'darwin') execFileSync('open', [url], {stdio: 'ignore'});
    else if (process.platform === 'win32') exec(`start "" "${url}"`, {stdio: 'ignore'});
    else execFileSync('xdg-open', [url], {stdio: 'ignore'});
    console.log(`已在浏览器打开：${url}`);
  } catch {
    console.log(`请手动在浏览器打开：${url}`);
  }
}

server.listen(PORT, '0.0.0.0', () => {
  const slug = activeSlug();
  const projects = listProjects();
  console.log(`取框器服务已启动：${PICKER_URL}`);
  if (!projects.length) {
    console.log('还没有项目。页面上点「＋ 新建项目」上传一个视频即可开始。');
  } else {
    const p = readProject(slug);
    console.log(`共 ${projects.length} 个项目，当前：${p.title}（projects/${slug}）`);
  }
  console.log('页面上的「更换原视频 / 新建项目 / 生成新视频」会调用 import-video.mjs 与 update-and-render.mjs。');
  openBrowser(PICKER_URL);
});

// 端口被占用时给出可执行的结论，而不是抛 Unhandled 'error' event
server.on('error', (e) => {
  if (e.code !== 'EADDRINUSE') {
    console.error(`✗ 服务启动失败：${e.message}`);
    process.exit(1);
  }
  console.error(`⚠ 端口 ${PORT} 已被占用（服务很可能已经在运行）。`);
  const base = `http://127.0.0.1:${PORT}`;
  const probe = http.get(`${base}/api/status`, (res) => {
    let body = '';
    res.on('data', (c) => (body += c));
    res.on('end', () => {
      let isPicker = false;
      try {
        isPicker = typeof JSON.parse(body).running === 'boolean';
      } catch {}
      if (isPicker) {
        console.log(`✓ 检测到取框器服务已在运行，无需重复启动：${base}/focus-picker.html`);
        openBrowser(`${base}/focus-picker.html`);
        process.exit(0);
      }
      console.error(`✗ 占用该端口的是其它程序。换个端口启动：PORT=8900 node serve-picker.mjs`);
      process.exit(1);
    });
  });
  probe.on('error', () => {
    console.error(`✗ 端口被占用且无法连接。换个端口启动：PORT=8900 node serve-picker.mjs`);
    process.exit(1);
  });
});
