#!/usr/bin/env node
/**
 * 多项目的唯一读写入口。所有脚本（import-video / update-and-render / serve-picker）都走这里，
 * 避免尺寸、路径、文件名散落在多个文件里对不上。
 *
 * 目录约定
 *   projects/<slug>/project.json    标题 / 源视频记录 / 输出规格 / 交付文件名
 *   projects/<slug>/scenes.json     每一步的取景与文案（1–30 步）
 *   projects/<slug>/source.<ext>    源视频（不进 public，浏览器拿不到原片）
 *   projects/<slug>/preview.mp4     取框器用的轻量预览
 *   projects/<slug>/out/            母版 base.mp4 / 成品 final.mp4 / cover.png
 *   config/active.json              当前打开的项目 {slug}
 *   public/build/<buildId>/         按素材指纹派生的产物：stepNN.png + narration.wav
 *   src/generated/meta.ts           上面这些派生出的 Remotion 常量（自动生成，别手改）
 *
 * 为什么要 buildId
 *   静帧和旁白都依赖「源视频 + 取框时刻 + 文案 + 音色」。用这些内容算一个指纹，
 *   产物就放在以指纹命名的目录里。换片、改取框时刻、改文案，指纹都会变：
 *     - 新目录不存在 → 渲染前校验直接报错，不会拿上一部片子的截图凑出来
 *     - 旧目录还在 → 想回退随时能查
 *   这样正确性不再依赖「记得按顺序跑对命令」。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const WORKSPACE = path.resolve(ROOT, '..');
export const PUBLIC = path.join(ROOT, 'public');
export const PROJECTS_DIR = path.join(ROOT, 'projects');
export const CONFIG_DIR = path.join(ROOT, 'config');
export const ACTIVE_PATH = path.join(CONFIG_DIR, 'active.json');
export const META_PATH = path.join(ROOT, 'src', 'generated', 'meta.ts');
export const BUILD_ROOT = path.join(PUBLIC, 'build');

export const MAX_STEPS = 30;
export const MIN_STEP_FRAMES = 20;
/** 产物目录保留个数（当前 + 最近几个历史），超出的自动清掉 */
export const KEEP_BUILDS = 3;

const DEFAULT_OUTPUT = {width: 1280, height: 720, fps: 30};

/** 读不到任何配置时的兜底，只为让页面能显示可读报错，不代表真实项目 */
const FALLBACK_PROJECT = {
  title: '未命名项目',
  source: {file: 'source.mp4', width: 1280, height: 720, duration: 0, fps: 30},
  preview: 'preview.mp4',
  output: {...DEFAULT_OUTPUT},
  deliverable: {video: '未命名项目_讲解.mp4', cover: '未命名项目_封面.png'},
};

// ===== slug =====

/** 标题 → 目录名。保留中文（目录可读），去掉路径里会出问题的字符 */
export function slugify(title) {
  const s = String(title || '')
    .trim()
    .replace(/[\\/:*?"<>|\n\r\t]/g, '_')
    .replace(/\s+/g, '-')
    .replace(/^[.\-]+|[.\-]+$/g, '')
    .slice(0, 40);
  return s || '未命名项目';
}

/** 同名项目自动加序号，避免覆盖别人的目录 */
export function uniqueSlug(base) {
  const root = slugify(base);
  if (!fs.existsSync(path.join(PROJECTS_DIR, root))) return root;
  for (let i = 2; i < 200; i += 1) {
    const next = `${root}-${i}`;
    if (!fs.existsSync(path.join(PROJECTS_DIR, next))) return next;
  }
  return `${root}-${Date.now()}`;
}

export const projectDir = (slug) => path.join(PROJECTS_DIR, slug);

export function projectPaths(slug) {
  const dir = projectDir(slug);
  return {
    dir,
    config: path.join(dir, 'project.json'),
    scenes: path.join(dir, 'scenes.json'),
    preview: path.join(dir, 'preview.mp4'),
    out: path.join(dir, 'out'),
    base: path.join(dir, 'out', 'base.mp4'),
    video: path.join(dir, 'out', 'final.mp4'),
    cover: path.join(dir, 'out', 'cover.png'),
  };
}

// ===== 项目列表 / 当前项目 =====

export function listProjects() {
  let names = [];
  try {
    names = fs
      .readdirSync(PROJECTS_DIR, {withFileTypes: true})
      .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
      .map((d) => d.name);
  } catch {
    return [];
  }
  return names
    .map((slug) => {
      const p = projectPaths(slug);
      let project = null;
      try {
        project = JSON.parse(fs.readFileSync(p.config, 'utf8'));
      } catch {
        return null;
      }
      let steps = 0;
      let totalStepFrames = 0;
      try {
        const scenes = JSON.parse(fs.readFileSync(p.scenes, 'utf8'));
        if (Array.isArray(scenes)) {
          steps = scenes.length;
          totalStepFrames = scenes.reduce((m, s) => Math.max(m, Number(s.end) || 0), 0);
        }
      } catch {}
      let updatedAt = 0;
      try {
        updatedAt = Math.max(
          fs.statSync(p.config).mtimeMs,
          fs.existsSync(p.scenes) ? fs.statSync(p.scenes).mtimeMs : 0,
        );
      } catch {}
      const srcFile = path.join(p.dir, String((project.source && project.source.file) || 'source.mp4'));
      return {
        slug,
        title: project.title || slug,
        steps,
        totalStepFrames,
        hasSource: fs.existsSync(srcFile),
        hasPreview: fs.existsSync(p.preview),
        hasVideo: fs.existsSync(p.video),
        hasCover: fs.existsSync(p.cover),
        output: {...DEFAULT_OUTPUT, ...(project.output || {})},
        updatedAt,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** 当前项目 slug。active.json 指向的项目不存在时回退到列表里最新的一个，并顺手修正指针 */
export function activeSlug() {
  let slug = '';
  try {
    slug = String(JSON.parse(fs.readFileSync(ACTIVE_PATH, 'utf8')).slug || '');
  } catch {}
  if (slug && fs.existsSync(path.join(projectDir(slug), 'project.json'))) return slug;
  const first = listProjects()[0];
  if (!first) return '';
  // 项目被删/改名后指针会指向不存在的目录，这里自愈，免得每次都要靠降级兜着
  try {
    setActiveSlug(first.slug);
  } catch {}
  return first.slug;
}

export function setActiveSlug(slug) {
  if (!fs.existsSync(path.join(projectDir(slug), 'project.json'))) {
    throw new Error(`项目不存在：${slug}`);
  }
  fs.mkdirSync(CONFIG_DIR, {recursive: true});
  const tmp = `${ACTIVE_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({slug}, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, ACTIVE_PATH);
  return slug;
}

// ===== project.json =====

export function readProject(slug = activeSlug()) {
  if (!slug) return {...FALLBACK_PROJECT};
  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(projectPaths(slug).config, 'utf8'));
  } catch {}
  return {
    ...FALLBACK_PROJECT,
    ...raw,
    slug,
    source: {...FALLBACK_PROJECT.source, ...(raw.source || {})},
    output: {...DEFAULT_OUTPUT, ...(raw.output || {})},
    deliverable: {...FALLBACK_PROJECT.deliverable, ...(raw.deliverable || {})},
  };
}

export function writeProject(project, slug = project.slug || activeSlug()) {
  if (!slug) throw new Error('没有可用项目，先新建一个');
  const p = projectPaths(slug);
  fs.mkdirSync(p.dir, {recursive: true});
  const body = {...project};
  delete body.slug;
  const tmp = `${p.config}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(body, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, p.config);
  return {...project, slug};
}

// ===== 项目改名 =====

/**
 * 交付文件名跟随改名：文件名以「旧标题」或「旧目录名」开头时替换该前缀。
 * 用户手工改过的命名（两个前缀都不匹配）保持原样，避免改名冲掉自定义交付名。
 */
function withRenamedDeliverable(project, prefixes, newTitle) {
  const candidates = prefixes.filter(Boolean).sort((a, b) => b.length - a.length);
  const deliverable = {...project.deliverable};
  for (const kind of ['video', 'cover']) {
    const name = String(deliverable[kind] || '');
    if (!name) continue;
    const hit = candidates.find((p) => p !== newTitle && name.startsWith(p));
    if (hit) deliverable[kind] = newTitle + name.slice(hit.length);
  }
  return {...project, deliverable};
}

/**
 * 交付文件名变化时，把 out/deliver/ 下的实际文件一起改名。
 * 只处理精确匹配旧名的文件，目录里其它自定义文件保持不动。
 */
function syncDeliverableFiles(slug, before, after) {
  const dir = path.join(projectPaths(slug).out, 'deliver');
  if (!fs.existsSync(dir)) return;
  for (const kind of ['video', 'cover']) {
    const from = String((before && before[kind]) || '');
    const to = String((after && after[kind]) || '');
    if (!from || !to || from === to) continue;
    const src = path.join(dir, from);
    const dst = path.join(dir, to);
    if (!fs.existsSync(src) || fs.existsSync(dst)) continue;
    try {
      fs.renameSync(src, dst);
    } catch {}
  }
}

/**
 * 重命名项目：标题与项目目录名（slug）一起改，保持「显示名 = 目录名」一致。
 * - 目录名归一化后没变化（只改了空格/标点）时只写标题，不动目录
 * - 目录 rename 是同一分区内的原子操作，源视频再大也不搬字节
 * - 写配置失败会把目录挪回去，不留「目录名已改、标题还是旧的」半状态
 * 渲染 / 导入进行中的互斥由服务层判断，这里只做数据层校验。
 */
export function renameProject(oldSlug, newTitle) {
  if (!oldSlug) throw new Error('没有可用项目，先新建一个');
  const title = String(newTitle || '').trim();
  if (!title) throw new Error('项目名不能为空');
  if (title.length > 40) throw new Error('项目名最长 40 个字符');
  if (!fs.existsSync(path.join(projectDir(oldSlug), 'project.json'))) {
    throw new Error(`项目不存在：${oldSlug}`);
  }

  // 改名前后 active.json 都可能被自愈逻辑改写，先把「原本是否激活」记下来
  const wasActive = activeSlug() === oldSlug;
  const project = readProject(oldSlug);
  const oldTitle = String(project.title || oldSlug);
  const nextSlug = slugify(title);
  const nextProject = withRenamedDeliverable(project, [oldTitle, oldSlug], title);

  if (nextSlug === oldSlug) {
    writeProject({...nextProject, title}, oldSlug);
    syncDeliverableFiles(oldSlug, project.deliverable, nextProject.deliverable);
    return oldSlug;
  }
  if (fs.existsSync(projectDir(nextSlug))) throw new Error(`已有同名项目：${title}`);

  const oldDir = projectDir(oldSlug);
  const nextDir = projectDir(nextSlug);
  fs.renameSync(oldDir, nextDir);
  try {
    writeProject({...nextProject, title}, nextSlug);
    syncDeliverableFiles(nextSlug, project.deliverable, nextProject.deliverable);
  } catch (e) {
    try {
      fs.renameSync(nextDir, oldDir);
    } catch {}
    throw e;
  }
  if (wasActive) setActiveSlug(nextSlug);
  return nextSlug;
}

// ===== scenes.json =====

export function readScenes(slug = activeSlug()) {
  if (!slug) return [];
  try {
    const list = JSON.parse(fs.readFileSync(projectPaths(slug).scenes, 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function writeScenes(scenes, slug = activeSlug()) {
  if (!slug) throw new Error('没有可用项目，先新建一个');
  const p = projectPaths(slug);
  fs.mkdirSync(p.dir, {recursive: true});
  if (fs.existsSync(p.scenes)) fs.copyFileSync(p.scenes, `${p.scenes}.bak`);
  const tmp = `${p.scenes}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(scenes, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, p.scenes);
}

// ===== 源视频 =====

/** 源视频的绝对路径（文件名记在 project.source.file，落在项目目录里） */
export const sourceFile = (project, slug = project.slug) =>
  path.join(projectDir(slug), String((project.source && project.source.file) || 'source.mp4'));

/** 读视频真实参数。宽高/时长一律以文件为准，不信配置里写的数字。 */
export function probeVideo(file) {
  if (!fs.existsSync(file)) throw new Error(`找不到视频：${file}`);
  const out = execFileSync(
    'ffprobe',
    [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height,r_frame_rate',
      '-show_entries', 'format=duration',
      '-of', 'json',
      file,
    ],
    {encoding: 'utf8'},
  );
  const j = JSON.parse(out);
  const s = (j.streams || [])[0];
  if (!s || !s.width || !s.height) throw new Error(`读不到画面信息：${path.basename(file)}`);
  const [num, den] = String(s.r_frame_rate || '30/1').split('/').map(Number);
  return {
    width: s.width,
    height: s.height,
    duration: Number(j.format && j.format.duration) || 0,
    fps: den ? Math.max(1, Math.round(num / den)) : 30,
  };
}

/**
 * 当前生效的源视频信息：文件存在就以 ffprobe 结果为准（手动覆盖文件也能识别），
 * 文件缺失才退回配置里的记录值，让页面仍能给出可读的报错。
 */
export function resolveSource(project = readProject(), slug = project.slug) {
  const file = sourceFile(project, slug);
  const rel = String((project.source && project.source.file) || 'source.mp4');
  if (!fs.existsSync(file)) {
    return {
      file,
      rel,
      exists: false,
      width: Number(project.source.width) || 1280,
      height: Number(project.source.height) || 720,
      duration: Number(project.source.duration) || 0,
      fps: Number(project.source.fps) || 30,
    };
  }
  return {file, rel, exists: true, ...probeVideo(file)};
}

// ===== buildId：产物指纹 =====

/** 源视频指纹：大小 + mtime。换片/覆盖文件必然变，不必读整文件算哈希。 */
export function sourceFingerprint(file) {
  try {
    const st = fs.statSync(file);
    return `${st.size}:${Math.round(st.mtimeMs)}`;
  } catch {
    return 'missing';
  }
}

/**
 * 产物指纹 = 项目 + 源视频 + 输出规格 + 每一帧的取景/时刻/文案/音色 + 旁白合成参数。
 * 任何一项变了，指纹就变，旧产物不会再被引用。
 */
export function buildId(project, scenes, source, slug = project.slug) {
  const fps = Number(project.output.fps) || 30;
  const basis = {
    v: 2,
    slug,
    out: [Number(project.output.width) || 1280, Number(project.output.height) || 720, fps],
    src: [source && source.rel, source && source.width, source && source.height, sourceFingerprint(source && source.file)],
    steps: scenes.map((s) => [
      Math.round(Number(s.frameTime) * 1000),
      Math.round(s.start),
      Math.round(s.end),
      round4(s.focus && s.focus.x),
      round4(s.focus && s.focus.y),
      round4(s.focus && s.focus.w),
      round4(s.focus && s.focus.h),
      Math.round(Number(s.win && s.win.w)),
      Math.round(Number(s.win && s.win.h)),
      String(s.text || ''),
      String(s.voice || 'male'),
    ]),
  };
  return crypto.createHash('sha1').update(JSON.stringify(basis)).digest('hex').slice(0, 12);
}

const round4 = (n) => Math.round(Number(n) * 10000) / 10000;

export const buildDir = (id) => path.join(BUILD_ROOT, id);
/** 帧在 public 下的相对路径（给 staticFile 用，全是 ASCII） */
export const frameRel = (id, step) => `build/${id}/step${String(step).padStart(2, '0')}.png`;
export const narrationRel = (id) => `build/${id}/narration.wav`;
export const frameAbs = (id, step) => path.join(buildDir(id), `step${String(step).padStart(2, '0')}.png`);
export const narrationAbs = (id) => path.join(buildDir(id), 'narration.wav');

/** 一套产物是否齐了：每个 step 的静帧 + 旁白 */
export function buildStatus(id, scenes) {
  if (!id) return {ok: false, missing: ['没有 buildId'], dir: null};
  const dir = buildDir(id);
  const missing = [];
  if (!fs.existsSync(dir)) return {ok: false, missing: ['产物目录不存在'], dir, exists: false};
  scenes.forEach((s) => {
    if (!fs.existsSync(frameAbs(id, s.step))) missing.push(`step${String(s.step).padStart(2, '0')}.png`);
  });
  if (!fs.existsSync(narrationAbs(id))) missing.push('narration.wav');
  return {ok: missing.length === 0, missing, dir, exists: true};
}

/** 只保留当前与最近几个历史产物目录，避免 public 无限膨胀 */
export function pruneBuilds(keepIds = []) {
  let names = [];
  try {
    names = fs
      .readdirSync(BUILD_ROOT, {withFileTypes: true})
      .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
      .map((d) => d.name);
  } catch {
    return [];
  }
  const keep = new Set(keepIds.filter(Boolean));
  const rest = names
    .filter((n) => !keep.has(n))
    .map((n) => {
      let t = 0;
      try {
        t = fs.statSync(path.join(BUILD_ROOT, n)).mtimeMs;
      } catch {}
      return {n, t};
    })
    .sort((a, b) => b.t - a.t);
  const allowed = new Set(keep);
  rest.slice(0, Math.max(0, KEEP_BUILDS - keep.size)).forEach((x) => allowed.add(x.n));
  const removed = [];
  for (const n of names) {
    if (allowed.has(n)) continue;
    try {
      fs.rmSync(path.join(BUILD_ROOT, n), {recursive: true, force: true});
      removed.push(n);
    } catch {}
  }
  return removed;
}

// ===== 步骤参数 =====

/** 绿框尺寸：按取景框比例内接，且不超过配置里的最大宽高。 */
export function winForFocus(scene, source) {
  const sw = Number(source.width) || 1280;
  const sh = Number(source.height) || 720;
  const aspect = (Number(scene.focus.w) * sw) / (Number(scene.focus.h) * sh);
  const maxW = Number(scene.win && scene.win.w) || 860;
  const maxH = Number(scene.win && scene.win.h) || 520;
  const w = Math.min(maxW, maxH * aspect);
  return {w: Math.round(w), h: Math.round(w / aspect)};
}

/**
 * 校验并规范化步骤参数。
 * 输出时间线一律按「每步时长」顺序重排（start/end 由时长推导），
 * 这样增删步骤、改单步时长都不会留下空洞或重叠。
 */
export function normalizeScenes(input, {limit = MAX_STEPS} = {}) {
  if (!Array.isArray(input) || input.length === 0) throw new Error('配置必须是非空数组');
  if (input.length > limit) throw new Error(`最多 ${limit} 步，实际 ${input.length}`);
  let cursor = 0;
  return input.map((raw, i) => {
    if (!raw || typeof raw !== 'object') throw new Error(`第 ${i + 1} 步格式错误`);
    const text = String(raw.text ?? '').trim();
    if (!text) throw new Error(`第 ${i + 1} 步文案为空`);
    const focus = {
      x: clamp01(raw.focus && raw.focus.x),
      y: clamp01(raw.focus && raw.focus.y),
      w: clamp01(raw.focus && raw.focus.w),
      h: clamp01(raw.focus && raw.focus.h),
    };
    if (!focus.w || !focus.h) throw new Error(`第 ${i + 1} 步取景框宽或高为 0`);

    const rawDur = Number(raw.end) - Number(raw.start);
    const dur = Math.max(
      MIN_STEP_FRAMES,
      Math.round(Number.isFinite(Number(raw.dur)) && Number(raw.dur) > 0 ? Number(raw.dur) : rawDur) || 100,
    );
    const frameTime = Math.max(0, Number(raw.frameTime ?? raw.preview ?? 0) || 0);
    const start = cursor;
    cursor += dur;
    return {
      start,
      end: cursor,
      dur,
      frameTime,
      srcStart: Math.round(frameTime * 30),
      focus,
      win: {w: Math.round(Number(raw.win && raw.win.w) || 860), h: Math.round(Number(raw.win && raw.win.h) || 520)},
      text,
      voice: raw.voice === 'female' ? 'female' : raw.voice && String(raw.voice).startsWith('zh-CN-') ? raw.voice : 'male',
      playbackRate: raw.playbackRate,
      step: i + 1,
    };
  });
}

function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

export const totalFrames = (scenes) => scenes.reduce((m, s) => Math.max(m, s.end), 0);

// ===== meta.ts =====

/** 由 project + scenes 生成 src/generated/meta.ts 的内容（Remotion 编译期常量）。 */
export function buildMetaSource(project, scenes, source, opts = {}) {
  const fps = Number(project.output.fps) || 30;
  const slug = opts.slug || project.slug || '';
  const id = opts.buildId || '';
  const lines = scenes.map((s) => {
    const win = winForFocus(s, source);
    const rate = s.playbackRate && s.playbackRate !== 1 ? `, playbackRate: ${s.playbackRate}` : '';
    return (
      `  {start: ${s.start}, end: ${s.end}, srcStart: ${Math.round(s.frameTime * fps)}${rate}, ` +
      `frameTime: ${Number(s.frameTime).toFixed(3)}, ` +
      `focus: {x: ${f(s.focus.x)}, y: ${f(s.focus.y)}, w: ${f(s.focus.w)}, h: ${f(s.focus.h)}}, ` +
      `win: {w: ${win.w}, h: ${win.h}}, text: ${JSON.stringify(s.text)}, ` +
      `voice: ${JSON.stringify(s.voice || 'male')}, step: ${s.step}},`
    );
  });
  return `// 本文件由 lib/project.mjs 自动生成（update-and-render / import-video 会重写）。
// 项目：${project.title || slug}（projects/${slug}）
// 源视频：${source.rel || (project.source && project.source.file)}  ${source.width}×${source.height}  ${Number(source.duration || 0).toFixed(2)}s
// 输出：${project.output.width}×${project.output.height} @ ${fps}fps  ${scenes.length} 步 / ${totalFrames(scenes)} 帧
// 产物：public/build/${id || '（未生成）'}
// 改参数请改 projects/${slug}/project.json 与 scenes.json，不要手改本文件。

export type Rect = {x: number; y: number; w: number; h: number};

export type Scene = {
  start: number;
  end: number;
  srcStart: number;
  frameTime: number;
  playbackRate?: number;
  focus: Rect;
  win: {w: number; h: number};
  text: string;
  voice: string;
  step: number;
};

/** 当前项目与产物指纹。产物目录缺失时画面会直接拿不到图，不会静默用旧素材。 */
export const PROJECT_SLUG = ${JSON.stringify(slug)};
export const BUILD_ID = ${JSON.stringify(id)};
export const ASSET_DIR = ${JSON.stringify(id ? `build/${id}` : '')};

export const SOURCE = {
  file: ${JSON.stringify(source.rel || (project.source && project.source.file))},
  width: ${Math.round(Number(source.width) || 1280)},
  height: ${Math.round(Number(source.height) || 720)},
  duration: ${Number(Number(source.duration || 0).toFixed(3))},
};

export const OUTPUT = {
  width: ${Number(project.output.width) || 1280},
  height: ${Number(project.output.height) || 720},
  fps: ${fps},
};

export const TOTAL_FRAMES = ${totalFrames(scenes)};

export const SCENES: Scene[] = [
${lines.join('\n')}
];
`;
}

const f = (n) => Number(n).toFixed(4);

/** 写 meta.ts（有变化才写，避免无意义地触发 Remotion 重新打包） */
export function writeMeta(project, scenes, source, opts = {}) {
  const next = buildMetaSource(project, scenes, source, opts);
  fs.mkdirSync(path.dirname(META_PATH), {recursive: true});
  const prev = fs.existsSync(META_PATH) ? fs.readFileSync(META_PATH, 'utf8') : '';
  if (prev !== next) fs.writeFileSync(META_PATH, next, 'utf8');
  return next;
}

// ===== 交付物 =====

/** 交付文件：项目目录下 out/deliver/<文件名>，名字来自 project.deliverable */
export function deliverablePath(project, kind = 'video', slug = project.slug) {
  const name = (project.deliverable && project.deliverable[kind]) || (kind === 'video' ? 'video.mp4' : 'cover.png');
  return path.join(projectPaths(slug).out, 'deliver', name);
}

// ===== 换片默认步骤 =====

/** 换视频时的缺省步骤：N 步，每步 3.33s，取框时刻在源视频里均匀铺开。 */
export function defaultScenes(source, {steps = 9, voice = 'male'} = {}) {
  const dur = Math.max(MIN_STEP_FRAMES, 100);
  const span = Math.max(0, Number(source.duration || 0) - 1.2);
  return Array.from({length: steps}, (_, i) => {
    const frameTime = Math.min(
      Math.max(0, Number(source.duration || 0) - 0.1),
      0.6 + (span * (i + 0.5)) / steps,
    );
    return {
      start: i * dur,
      end: (i + 1) * dur,
      dur,
      frameTime: Number(frameTime.toFixed(2)),
      focus: {x: 0.19, y: 0.16, w: 0.62, h: 0.55},
      win: {w: 880, h: 520},
      text: `第 ${i + 1} 步`,
      voice,
      step: i + 1,
    };
  });
}
