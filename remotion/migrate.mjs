#!/usr/bin/env node
/**
 * 把单项目的旧布局迁移成多项目布局（幂等，跑第二次会直接退出）。
 *
 * 旧布局                          新布局
 *   config/project.json         →  projects/<标题>/project.json
 *   config/scenes.json          →  projects/<标题>/scenes.json
 *   public/source.mov           →  projects/<标题>/source.mov
 *   public/source_preview.mp4   →  projects/<标题>/preview.mp4
 *   out/base.mp4 / final_v3.mp4 →  projects/<标题>/out/base.mp4 / final.mp4
 *   out/cover.png               →  projects/<标题>/out/cover.png
 *   public/frames/stepNN.png    →  public/build/<buildId>/stepNN.png
 *   public/narration.wav        →  public/build/<buildId>/narration.wav
 *
 *   node migrate.mjs            # 迁移
 *   node migrate.mjs --dry-run  # 只看会做什么
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  CONFIG_DIR,
  PROJECTS_DIR,
  PUBLIC,
  ROOT,
  buildDir,
  buildId,
  defaultScenes,
  frameAbs,
  listProjects,
  narrationAbs,
  normalizeScenes,
  probeVideo,
  pruneBuilds,
  resolveSource,
  setActiveSlug,
  slugify,
  sourceFingerprint,
  writeMeta,
  writeProject,
  writeScenes,
} from './lib/project.mjs';

const dry = process.argv.includes('--dry-run');
const say = (m) => console.log(`${dry ? '[dry] ' : ''}${m}`);

const OLD_PROJECT = path.join(CONFIG_DIR, 'project.json');
const OLD_SCENES = path.join(CONFIG_DIR, 'scenes.json');
const OLD_OUT = path.join(ROOT, 'out');

if (!fs.existsSync(OLD_PROJECT)) {
  if (listProjects().length) {
    console.log('✓ 已经是多项目布局，无需迁移');
  } else {
    console.log('· 没有可迁移的旧配置（config/project.json 不存在）');
  }
  process.exit(0);
}

let oldProject = {};
try {
  oldProject = JSON.parse(fs.readFileSync(OLD_PROJECT, 'utf8'));
} catch (e) {
  console.error(`✗ 旧配置读不出来：${e.message}`);
  process.exit(1);
}

const title = String(oldProject.title || '未命名项目');
const base = slugify(title);
let slug = base;
for (let i = 2; fs.existsSync(path.join(PROJECTS_DIR, slug)); i += 1) slug = `${base}-${i}`;
if (slug !== base) say(`· ${base} 已存在，本次迁为 ${slug}`);

const dir = path.join(PROJECTS_DIR, slug);
const oldSourceRel = String((oldProject.source && oldProject.source.file) || 'source.mov');
const oldSource = path.join(PUBLIC, oldSourceRel);
const ext = path.extname(oldSourceRel) || '.mp4';
const newSourceName = `source${ext}`;

say(`迁移项目「${title}」→ projects/${slug}/`);

const move = (from, to, label) => {
  if (!fs.existsSync(from)) {
    say(`· 跳过 ${label}（${path.relative(ROOT, from)} 不存在）`);
    return false;
  }
  say(`· ${label}: ${path.relative(ROOT, from)} → ${path.relative(ROOT, to)}`);
  if (dry) return true;
  fs.mkdirSync(path.dirname(to), {recursive: true});
  fs.renameSync(from, to);
  return true;
};

if (!dry) fs.mkdirSync(path.join(dir, 'out'), {recursive: true});

// 1. 源视频与预览
move(oldSource, path.join(dir, newSourceName), '源视频');
move(path.join(PUBLIC, 'source_preview.mp4'), path.join(dir, 'preview.mp4'), '取框器预览');

// 2. 输出产物
move(path.join(OLD_OUT, 'base.mp4'), path.join(dir, 'out', 'base.mp4'), '干净母版');
move(path.join(OLD_OUT, 'final_v3.mp4'), path.join(dir, 'out', 'final.mp4'), '成品');
move(path.join(OLD_OUT, 'cover.png'), path.join(dir, 'out', 'cover.png'), '封面');

// 3. 旧交付文件（根目录那两个中文名文件，如果还在）
const oldDeliverVideo = String((oldProject.deliverable && oldProject.deliverable.video) || '');
const oldDeliverCover = String((oldProject.deliverable && oldProject.deliverable.cover) || '');
for (const [name, target] of [
  [oldDeliverVideo, path.join(dir, 'out', 'deliver', oldDeliverVideo)],
  [oldDeliverCover, path.join(dir, 'out', 'deliver', oldDeliverCover)],
]) {
  if (!name) continue;
  move(path.join(ROOT, '..', name), target, '旧交付文件');
  move(path.join(OLD_OUT, name), target, '旧交付文件');
}

// 4. 写新配置
const sourcePath = path.join(dir, newSourceName);
let srcInfo = {width: 1280, height: 720, duration: 0, fps: 30};
if (fs.existsSync(sourcePath)) {
  try {
    srcInfo = probeVideo(sourcePath);
  } catch (e) {
    console.error(`⚠ 读不出源视频参数：${e.message}（先用配置里的记录值继续）`);
  }
}
const nextProject = {
  title,
  source: {
    file: newSourceName,
    width: srcInfo.width || oldProject.source.width,
    height: srcInfo.height || oldProject.source.height,
    duration: Number((srcInfo.duration || oldProject.source.duration || 0).toFixed(2)),
    fps: srcInfo.fps || oldProject.source.fps || 30,
  },
  preview: 'preview.mp4',
  output: {...(oldProject.output || {})},
  deliverable: {
    video: oldDeliverVideo || `${title}_讲解.mp4`,
    cover: oldDeliverCover || `${title}_封面.png`,
  },
};

let scenes = [];
if (fs.existsSync(OLD_SCENES)) {
  const raw = JSON.parse(fs.readFileSync(OLD_SCENES, 'utf8'));
  try {
    scenes = normalizeScenes(raw);
    say(`· 步骤：${scenes.length} 步 / ${scenes.reduce((m, s) => Math.max(m, s.end), 0)} 帧`);
  } catch (e) {
    console.error(`⚠ 旧步骤参数有问题（${e.message}），改用默认步骤`);
    scenes = defaultScenes(srcInfo);
  }
} else {
  scenes = defaultScenes(srcInfo);
  say(`· 没有旧 scenes.json，生成 ${scenes.length} 步默认参数`);
}

if (dry) {
  say('（dry-run 结束，未改动任何文件）');
  process.exit(0);
}

writeProject(nextProject, slug);
writeScenes(scenes, slug);
setActiveSlug(slug);
say(`✓ 已写 projects/${slug}/project.json 与 scenes.json，并设为当前项目`);

// 5. 把旧静帧与旁白搬进按指纹命名的产物目录
const source = resolveSource({...nextProject, slug}, slug);
const id = buildId({...nextProject, slug}, scenes, source, slug);
const targetDir = buildDir(id);
fs.mkdirSync(targetDir, {recursive: true});

const oldFrames = path.join(PUBLIC, 'frames');
let movedFrames = 0;
scenes.forEach((s) => {
  const from = path.join(oldFrames, `step${String(s.step).padStart(2, '0')}.png`);
  const to = frameAbs(id, s.step);
  if (fs.existsSync(from) && !fs.existsSync(to)) {
    fs.renameSync(from, to);
    movedFrames += 1;
  }
});
const oldNarration = path.join(PUBLIC, 'narration.wav');
if (fs.existsSync(oldNarration) && !fs.existsSync(narrationAbs(id))) {
  fs.renameSync(oldNarration, narrationAbs(id));
}
say(`✓ 产物已归位 public/build/${id}/（静帧 ${movedFrames} 张 + 旁白）`);

// 旧目录清空就删掉，别留空壳误导人
for (const p of [oldFrames, OLD_OUT]) {
  try {
    if (fs.existsSync(p) && fs.readdirSync(p).length === 0) {
      fs.rmdirSync(p);
      say(`· 已删除空目录 ${path.relative(ROOT, p)}`);
    }
  } catch {}
}

// 6. 旧配置文件归档，避免和新布局混淆
const legacyDir = path.join(ROOT, 'out', 'legacy-config');
fs.mkdirSync(legacyDir, {recursive: true});
for (const f of [OLD_PROJECT, OLD_SCENES, `${OLD_SCENES}.bak`]) {
  if (fs.existsSync(f)) {
    fs.renameSync(f, path.join(legacyDir, path.basename(f)));
  }
}
say(`· 旧配置文件已归档到 out/legacy-config/`);

// 7. 生成 meta.ts
writeMeta({...nextProject, slug}, scenes, source, {slug, buildId: id});
say(`✓ 已生成 src/generated/meta.ts（BUILD_ID=${id}）`);
pruneBuilds([id]);

console.log(`
✓ 迁移完成

项目：projects/${slug}/（当前项目）
源视频：${newSourceName}  ${source.width}×${source.height}  ${Number(source.duration).toFixed(2)}s
产物：public/build/${id}/
交付：${nextProject.deliverable.video}

下一步：node update-and-render.mjs   # 重新生成一遍，确认链路正常
`);
