#!/usr/bin/env node
/**
 * 导入原视频：把任意视频变成某个项目的素材，或直接新建一个项目。
 *
 *   node import-video.mjs ~/Desktop/新录屏.mp4                        # 换掉当前项目的源视频
 *   node import-video.mjs 新录屏.mp4 --project 空调遥控器              # 写进这个项目（不存在就新建）
 *   node import-video.mjs 新录屏.mp4 --project 空调遥控器 --new        # 强制新建，同名自动加序号
 *   node import-video.mjs 新录屏.mp4 --project 空调遥控器 --keep-scenes # 只换片，保留已调好的取景
 *
 * 做的事：
 *   1. ffprobe 读真实宽高/时长/帧率（抽帧、绿框比例都以它为准）
 *   2. 原片复制到 projects/<slug>/source.<ext>（不进 public，浏览器拿不到原片）
 *   3. 转一份轻量预览 projects/<slug>/preview.mp4（取框器拖动才跟手）
 *   4. 写 projects/<slug>/project.json 与 scenes.json
 *   5. 重新生成 src/generated/meta.ts（其中的 BUILD_ID 变了 → 旧截图不会被误用）
 *
 * 全部先落临时文件，成功后才替换旧素材：中途失败不会把已调好的项目搞坏。
 */
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {
  MIN_STEP_FRAMES,
  activeSlug,
  buildId,
  defaultScenes,
  listProjects,
  normalizeScenes,
  probeVideo,
  projectDir,
  projectPaths,
  readProject,
  readScenes,
  resolveSource,
  setActiveSlug,
  sourceFile,
  uniqueSlug,
  writeMeta,
  writeProject,
  writeScenes,
} from './lib/project.mjs';

const argv = process.argv.slice(2);
// 简单参数解析：第一个非 -- 参数是视频路径，其余是 --key value / --key=value / --flag
const opts = {};
let input = null;
for (let i = 0; i < argv.length; i += 1) {
  const a = argv[i];
  if (a.startsWith('--')) {
    const body = a.slice(2);
    if (body.includes('=')) {
      const [k, ...rest] = body.split('=');
      opts[k] = rest.join('=');
    } else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) {
      opts[body] = argv[i + 1];
      i += 1;
    } else {
      opts[body] = true;
    }
  } else if (input === null) {
    input = a;
  }
}
const flag = (name, fallback) => (opts[name] === undefined ? fallback : opts[name]);
const has = (name) => opts[name] === true || opts[name] === 'true' || opts[name] === '1';

if (!input) {
  console.error(`用法：node import-video.mjs <视频路径> [--project 项目名] [--new] [--steps 9] [--title 标题] [--voice female|male] [--keep-scenes]

  --project 项目名   写进指定项目；不存在就按这个名字新建
  --new             强制新建项目（同名自动加 -2、-3）
  --keep-scenes     只换源视频，保留现有取景与文案

现有项目：`);
  listProjects().forEach((p) => console.error(`  · ${p.slug}（${p.steps} 步）`));
  process.exit(1);
}

const srcPath = path.resolve(input.replace(/^~(?=$|\/)/, process.env.HOME || '~'));
if (!fs.existsSync(srcPath)) {
  console.error(`✗ 找不到文件：${srcPath}`);
  process.exit(1);
}

let info;
try {
  info = probeVideo(srcPath);
} catch (e) {
  console.error(`✗ 不是可用的视频：${e.message}`);
  process.exit(1);
}
if (!(info.duration > 0.4)) {
  console.error(`✗ 视频太短（${info.duration.toFixed(2)}s），至少要 1 秒`);
  process.exit(1);
}

// ===== 确定目标项目 =====
const baseName = path.basename(srcPath, path.extname(srcPath));
const wantName = String(flag('project', '') || '').trim();
const explicitTitle = String(flag('title', '') || '').trim();
const existing = listProjects();
const existingSlugs = new Set(existing.map((p) => p.slug));

let slug;
let isNew = false;
if (wantName) {
  const matched = existing.find((p) => p.slug === wantName || p.title === wantName);
  // --project 指定的项目已存在且没要求新建 → 换掉它的源视频
  if (matched && !has('new')) {
    slug = matched.slug;
  } else {
    slug = uniqueSlug(wantName);
    isNew = true;
  }
} else if (has('new') || !activeSlug()) {
  slug = uniqueSlug(explicitTitle || baseName);
  isNew = true;
} else {
  slug = activeSlug();
}

const prevProject = isNew ? null : readProject(slug);
const prevScenes = isNew ? [] : readScenes(slug);

const steps = Math.min(30, Math.max(1, parseInt(flag('steps', '9'), 10) || 9));
const title = String(explicitTitle || (isNew || !prevProject ? wantName || baseName : prevProject.title) || baseName).trim();
const voice = flag('voice', 'male') === 'female' ? 'female' : 'male';
const keepScenes = has('keep-scenes') && Array.isArray(prevScenes) && prevScenes.length > 0;

const dir = projectDir(slug);
const paths = projectPaths(slug);
const ext = (path.extname(srcPath) || '.mp4').toLowerCase();
const sourceRel = `source${ext === '.m4v' ? '.mp4' : ext}`;
const sourcePath = path.join(dir, sourceRel);

console.log(isNew ? `\n▶ 新建项目「${title}」→ projects/${slug}/` : `\n▶ 替换项目「${title}」的源视频（projects/${slug}/）`);

// ===== 先全部做成临时文件 =====
fs.mkdirSync(dir, {recursive: true});
const stamp = Date.now();
const tmpSource = path.join(dir, `.incoming-${stamp}${path.extname(sourceRel)}`);
const tmpPreview = path.join(dir, `.incoming-${stamp}-preview.mp4`);
const cleanup = () => {
  for (const p of [tmpSource, tmpPreview]) {
    try {
      fs.existsSync(p) && fs.unlinkSync(p);
    } catch {}
  }
};

fs.copyFileSync(srcPath, tmpSource);
console.log(`✓ 已读入原视频：${info.width}×${info.height} ${info.duration.toFixed(2)}s ${info.fps}fps`);

// ===== 轻量预览（长边 ≤1512，浏览器里拖时间轴才跟手） =====
const long = Math.max(info.width, info.height);
const k = long > 1512 ? 1512 / long : 1;
const even = (n) => Math.max(2, Math.round(n / 2) * 2);
const vf =
  k >= 1
    ? null
    : info.width >= info.height
      ? `scale=${even(info.width * k)}:-2`
      : `scale=-2:${even(info.height * k)}`;
const previewArgs = ['-y', '-v', 'error', '-i', tmpSource];
if (vf) previewArgs.push('-vf', vf);
previewArgs.push(
  '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26',
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart', tmpPreview,
);
console.log('▶ 生成取框器预览…');
try {
  execFileSync('ffmpeg', previewArgs, {stdio: ['ignore', 'ignore', 'pipe']});
} catch (e) {
  const msg = String(e.stderr || e.message || '').trim().split('\n').filter(Boolean).pop();
  cleanup();
  console.error(`✗ 预览转码失败：${msg || 'ffmpeg 执行失败'}`);
  console.error('  原素材没有改动。先修好 ffmpeg 再重试。');
  process.exit(1);
}

// ===== 替换旧素材（旧的挪到项目内 out/backup，随时能找回） =====
const backupDir = path.join(paths.out, 'backup');
fs.mkdirSync(backupDir, {recursive: true});
if (prevProject) {
  const prevSource = sourceFile(prevProject, slug);
  if (fs.existsSync(prevSource) && path.resolve(prevSource) !== path.resolve(sourcePath)) {
    fs.renameSync(prevSource, path.join(backupDir, `source.prev${path.extname(prevSource)}`));
    console.log(`· 旧源视频已备份：out/backup/source.prev${path.extname(prevSource)}`);
  }
}
fs.renameSync(tmpSource, sourcePath);
fs.renameSync(tmpPreview, paths.preview);
console.log(`✓ 素材已就位：projects/${slug}/${sourceRel} + preview.mp4`);

// ===== 写项目配置 =====
const safeTitle = title.replace(/[\\/:*?"<>|\n\r]/g, '_').trim() || '未命名视频';
const nextProject = {
  title: safeTitle,
  source: {
    file: sourceRel,
    width: info.width,
    height: info.height,
    duration: Number(info.duration.toFixed(2)),
    fps: info.fps,
  },
  preview: 'preview.mp4',
  output: (prevProject && prevProject.output) || {width: 1280, height: 720, fps: 30},
  deliverable: {
    video: (prevProject && !isNew && prevProject.deliverable && prevProject.deliverable.video) || `${safeTitle}_讲解.mp4`,
    cover: (prevProject && !isNew && prevProject.deliverable && prevProject.deliverable.cover) || `${safeTitle}_封面.png`,
  },
};
writeProject(nextProject, slug);
console.log(`✓ 已写 projects/${slug}/project.json（交付：${nextProject.deliverable.video}）`);

// ===== 步骤参数 =====
let scenes;
if (keepScenes) {
  const maxT = Math.max(0, info.duration - 0.05);
  scenes = normalizeScenes(prevScenes.map((s) => ({...s, frameTime: Math.min(Number(s.frameTime) || 0, maxT)})));
  console.log(`✓ 保留原有 ${scenes.length} 步取景（取框时刻已按新时长夹紧）`);
} else {
  scenes = defaultScenes(info, {steps, voice});
  console.log(`✓ 生成默认 ${scenes.length} 步（每步 ${((scenes[0].end - scenes[0].start) / 30).toFixed(2)}s，取框时刻均匀铺开）`);
  if (scenes[0].end - scenes[0].start < MIN_STEP_FRAMES) console.log('· 步骤数偏多，单步时长已压到下限');
}
writeScenes(scenes, slug);

// ===== 旧封面会张冠李戴，先挪走 =====
if (fs.existsSync(paths.cover)) {
  fs.renameSync(paths.cover, path.join(paths.out, `cover.${stamp}.bak.png`));
  console.log('· 旧封面已备份到项目 out/（新视频需要重新做封面）');
}

// ===== 生成 meta：BUILD_ID 变了，旧截图不会再被引用 =====
const source = resolveSource(nextProject, slug);
const id = buildId(nextProject, scenes, source, slug);
writeMeta(nextProject, scenes, source, {slug, buildId: id});
setActiveSlug(slug);

console.log(`
✓ ${isNew ? '项目已创建' : '原视频已替换'}

项目：projects/${slug}/（已设为当前项目）
源视频：${sourceRel}  ${info.width}×${info.height}  ${info.duration.toFixed(2)}s
步骤数：${scenes.length} 步 / ${scenes.reduce((m, s) => Math.max(m, s.end), 0)} 帧
产物指纹：${id}（静帧与旁白会生成到 public/build/${id}/）

下一步：
  node serve-picker.mjs       # 打开取框器，拖时间轴 / 画框 / 改文案
  node update-and-render.mjs  # 或直接命令行渲染
`);
