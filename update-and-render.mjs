#!/usr/bin/env node
/**
 * 渲染流水线：读某个项目的 project.json + scenes.json → 抽静帧 → 合成旁白 →
 * 渲染 → 合成封面 → 写交付文件。
 *
 * 用法：
 *   node update-and-render.mjs                    # 渲染当前项目（config/active.json）
 *   node update-and-render.mjs --project 空调遥控器  # 指定项目
 *   node update-and-render.mjs --project xxx --keep-build  # 产物齐全就复用，不重抽
 *
 * 产物按「素材指纹」落在 public/build/<buildId>/ 里：换片、改取框时刻、改文案，
 * 指纹都会变，旧的不会被误用。抽完还会再校验一遍完整性，缺任何一张就退出，
 * 绝不拿别的片子截图凑一条出来。
 */
import fs from 'node:fs';
import path from 'node:path';
import {execSync, execFileSync} from 'node:child_process';
import {embedCover, coverPath} from './cover-embed.mjs';
import {composeCoverVideo} from './compose-cover.mjs';
import {
  ROOT,
  WORKSPACE,
  activeSlug,
  buildDir,
  buildId,
  buildStatus,
  deliverablePath,
  frameAbs,
  listProjects,
  narrationAbs,
  normalizeScenes,
  projectPaths,
  pruneBuilds,
  readProject,
  readScenes,
  resolveSource,
  totalFrames,
  winForFocus,
  writeMeta,
  writeScenes,
} from './lib/project.mjs';

const __dirname = ROOT;
const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1];
  const eq = argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : fallback;
};
const has = (name) => argv.includes(`--${name}`);

// ===== 选项目 =====
let slug = flag('project') || activeSlug();
if (!slug) {
  console.error('✗ 还没有任何项目。');
  console.error('  先跑：node import-video.mjs <视频路径> --project 产品名');
  process.exit(1);
}
const available = listProjects();
if (!available.some((p) => p.slug === slug)) {
  console.error(`✗ 项目不存在：${slug}`);
  if (available.length) {
    console.error('  现有项目：');
    available.forEach((p) => console.error(`    · ${p.slug}（${p.steps} 步）`));
  }
  process.exit(1);
}

const project = readProject(slug);
const paths = projectPaths(slug);
const source = resolveSource(project, slug);
if (!source.exists) {
  console.error(`✗ 找不到源视频：${source.file}`);
  console.error('  页面点「更换原视频」，或跑 node import-video.mjs <视频> --project ' + slug);
  process.exit(1);
}
if (!(source.duration > 0)) {
  console.error(`✗ 读不到源视频时长：${source.rel}`);
  process.exit(1);
}

let rawScenes = readScenes(slug);
if (!Array.isArray(rawScenes) || !rawScenes.length) {
  console.error(`✗ projects/${slug}/scenes.json 是空的`);
  console.error('  先跑 node import-video.mjs <视频> --project ' + slug + ' 生成默认步骤');
  process.exit(1);
}

let scenes;
try {
  scenes = normalizeScenes(rawScenes);
} catch (e) {
  console.error(`✗ 步骤参数有误：${e.message}`);
  process.exit(1);
}

// 取框时刻不能超过源视频长度：末尾步骤夹紧到最后一帧，避免抽不到帧变黑
const safeMax = Math.max(0, source.duration - 0.05);
let clamped = 0;
scenes = scenes.map((s) => {
  if (s.frameTime <= safeMax) return s;
  clamped += 1;
  return {...s, frameTime: Number(safeMax.toFixed(3))};
});

const fps = Number(project.output.fps) || 30;
const frames = totalFrames(scenes);
const id = buildId(project, scenes, source, slug);
const bundle = buildDir(id);

console.log(`\n▶ 项目：${project.title}（projects/${slug}）`);
console.log(`▶ 源视频：${source.rel}  ${source.width}×${source.height}  ${source.duration.toFixed(2)}s`);
console.log(`▶ 输出：${project.output.width}×${project.output.height} @ ${fps}fps  ${scenes.length} 步 / ${frames} 帧（${(frames / fps).toFixed(2)}s）`);
console.log(`▶ 产物指纹：${id}`);
if (clamped) console.log(`· ${clamped} 步取框时刻超出 ${source.duration.toFixed(2)}s，已夹到片尾`);

try {
  const pv = paths.preview;
  if (fs.existsSync(pv) && fs.statSync(source.file).mtimeMs > fs.statSync(pv).mtimeMs + 1000) {
    console.log('⚠ 取框器预览比源视频旧（原片像是手动覆盖过）。渲染不受影响，但页面上看到的会是旧画面。');
    console.log('  跑一次 node import-video.mjs <源视频> --project ' + slug + ' --keep-scenes 可重转预览。');
  }
} catch {}

// ===== 参数落盘（buildId 依赖它们，顺序不能反）=====
writeScenes(scenes, slug);
writeMeta(project, scenes, source, {slug, buildId: id});
console.log(`✓ 已同步 projects/${slug}/scenes.json 与 src/generated/meta.ts`);

// ===== 抽静帧 =====
fs.mkdirSync(bundle, {recursive: true});
const expect = scenes.map((s) => ({step: s.step, file: frameAbs(id, s.step)}));
const reusable = has('keep-build') && expect.every((e) => fs.existsSync(e.file)) && fs.existsSync(narrationAbs(id));

if (reusable) {
  console.log('\n· 产物已齐全，按 --keep-build 跳过抽帧与配音');
} else {
  console.log('\n▶ 从源视频抽取全分辨率静帧：');
  scenes.forEach((s, i) => {
    const outFrame = frameAbs(id, s.step);
    // 同一指纹下已有这张就不重抽（改文案只影响旁白，不该让静帧白抽一遍）
    if (has('keep-build') && fs.existsSync(outFrame)) return;
    execFileSync(
      'ffmpeg',
      ['-y', '-v', 'error', '-ss', String(s.frameTime), '-i', source.file, '-frames:v', '1', outFrame],
      {cwd: __dirname},
    );
    console.log(`   step ${s.step}: ${s.frameTime}s -> build/${id}/step${String(s.step).padStart(2, '0')}.png（${source.width}×${source.height}）`);
  });

  // ===== 合成旁白 =====
  const narrationPath = narrationAbs(id);
  console.log('\n▶ 根据 text / voice 合成旁白：');
  try {
    execFileSync(
      'python3',
      [path.join(__dirname, 'build-narration.py'), paths.scenes, narrationPath, String(fps)],
      {cwd: __dirname, stdio: 'inherit'},
    );
  } catch {
    console.error('\n✗ 旁白合成失败，未渲染视频。');
    process.exit(1);
  }
}

// ===== 渲染前硬校验：缺一张就停，别拿半套产物渲染 =====
const status = buildStatus(id, scenes);
if (!status.ok) {
  console.error(`\n✗ 产物不完整：public/build/${id}/ 缺少 ${status.missing.join('、')}`);
  console.error('  这通常是上一次抽帧/配音中途失败留下的。重跑本命令即可补齐。');
  process.exit(1);
}
console.log(`✓ 产物完整：${scenes.length} 张静帧 + narration.wav（public/build/${id}/）`);

console.log('\n▶ 步骤参数：');
scenes.forEach((s, i) => {
  const w = winForFocus(s, source);
  console.log(
    `   ${i + 1}. ${s.frameTime}s → 第 ${s.start}–${s.end} 帧（${((s.end - s.start) / fps).toFixed(2)}s）  ` +
      `focus=${s.focus.x},${s.focus.y},${s.focus.w},${s.focus.h}  绿框=${w.w}×${w.h}  「${s.text}」`,
  );
});

// 先渲染干净母版 base.mp4：换封面时从它重建，反复保存不会把封面叠成一串
fs.mkdirSync(paths.out, {recursive: true});
const base = paths.base;
const out = paths.video;
console.log(`\n▶ 开始渲染，目标：${path.relative(__dirname, base)}`);
try {
  execSync(`npx remotion render src/index.ts Explainer "${base}" --codec=h264 --crf=18`, {
    cwd: __dirname,
    stdio: 'inherit',
  });
} catch {
  console.error('\n✗ 渲染失败。先看上面的 Remotion 报错。');
  console.error('  meta.ts 是自动生成的；参数请改 projects/' + slug + '/ 下的 project.json 与 scenes.json。');
  process.exit(1);
}

// 封面合成到视频开头（首帧）：MP4 的 covr 原子浏览器/播放器不读，首帧才是"看得见"的封面
const cover = coverPath(project);
const coverDeliver = deliverablePath(project, 'cover', slug);
if (fs.existsSync(cover)) {
  const r = composeCoverVideo(base, out, cover, {seconds: 1});
  if (r.ok) {
    console.log('✓ 已把封面合成到视频开头（首帧封面，时长 +1s）');
  } else {
    console.log(`· 首帧封面合成失败（${r.reason}），本次输出无封面版本`);
    fs.copyFileSync(base, out);
  }
} else {
  fs.copyFileSync(base, out);
  console.log(`· 还没有封面图（${path.relative(__dirname, cover)}），先输出无封面版本`);
}

const size = (fs.statSync(out).size / 1024 / 1024).toFixed(2);
console.log(`\n✓ 渲染完成：${path.relative(__dirname, out)}（${size} MB）`);

// 再把封面写成标准 covr 封面原子（媒体库 / 资源管理器可读）
const coverRes = embedCover(out, cover);
console.log(coverRes.ok ? '✓ 已嵌入 covr 封面' : `· 未嵌入 covr 封面（${coverRes.reason}）`);

// ===== 交付文件 =====
const deliverVideo = deliverablePath(project, 'video', slug);
try {
  fs.mkdirSync(path.dirname(deliverVideo), {recursive: true});
  fs.copyFileSync(out, deliverVideo);
  console.log(`✓ 已同步到交付文件：${path.relative(WORKSPACE, deliverVideo)}`);
} catch (e) {
  console.log(`· 交付文件未同步（${e.message}）：成品在 ${path.relative(__dirname, out)}`);
}
if (coverRes.ok && fs.existsSync(cover) && coverDeliver) {
  try {
    fs.mkdirSync(path.dirname(coverDeliver), {recursive: true});
    fs.copyFileSync(cover, coverDeliver);
    console.log(`✓ 已同步交付封面：${path.relative(WORKSPACE, coverDeliver)}`);
  } catch (e) {
    console.log(`· 交付封面未同步（${e.message}）`);
  }
}

const pruned = pruneBuilds([id]);
if (pruned.length) console.log(`· 已清理 ${pruned.length} 个旧产物目录：${pruned.join('、')}`);
