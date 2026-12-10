#!/usr/bin/env node
/**
 * 封面嵌入工具：把 out/cover.png 作为「封面流」（attached_pic / MP4 covr）
 * 附加到成品 MP4 上，播放器、文件管理器、部分平台能读到这张封面。
 *
 * 只做流复制（-c copy）+ 封面转 JPEG，不重编码视频，秒级完成。
 * 重复执行安全：会丢弃旧的封面流再写入新的，不会叠加多条。
 *
 * 被 update-and-render.mjs 和 serve-picker.mjs 共用。
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {deliverablePath, projectPaths, readProject} from './lib/project.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 封面图路径：projects/<slug>/out/cover.png（网页「保存封面」写这里）。
 * 多项目下每个项目各有一张，做成函数而不是常量（进程活着时当前项目可能被切换）。
 */
export function coverPath(project = readProject()) {
  return projectPaths(project.slug).cover;
}
/** 封面交付文件：projects/<slug>/out/deliver/<deliverable.cover> */
export function coverDeliverablePath(project = readProject()) {
  return deliverablePath(project, 'cover');
}

/**
 * 嵌入封面。失败不抛异常，返回 {ok, reason}，让调用方决定怎么提示。
 * @param {string} mp4Path 目标视频
 * @param {string} [coverPath] 封面图（PNG/JPEG 均可）
 */
export function embedCover(mp4Path, coverFile = coverPath()) {
  if (!fs.existsSync(mp4Path)) return {ok: false, reason: '视频不存在'};
  if (!fs.existsSync(coverFile)) return {ok: false, reason: '封面不存在'};

  const tmp = mp4Path.replace(/\.mp4$/i, '') + '.cover-tmp.mp4';
  try {
    execFileSync(
      'ffmpeg',
      [
        '-y', '-v', 'error',
        '-i', mp4Path,
        '-i', coverFile,
        // 只保留主画面 + 音频 + 新封面，避免旧封面流重复堆积
        '-map', '0:v:0',
        '-map', '0:a?',
        '-map', '1:v:0',
        '-c', 'copy',
        '-c:v:1', 'mjpeg',
        '-disposition:v:1', 'attached_pic',
        '-metadata:s:v:1', 'title=Cover',
        '-metadata:s:v:1', 'comment=Cover (front)',
        '-movflags', '+faststart',
        tmp,
      ],
      {cwd: __dirname, stdio: ['ignore', 'ignore', 'pipe']},
    );
    fs.renameSync(tmp, mp4Path);
    return {ok: true, size: fs.statSync(mp4Path).size};
  } catch (e) {
    try { fs.existsSync(tmp) && fs.unlinkSync(tmp); } catch {}
    const msg = String(e.stderr || e.message || '').trim().split('\n').filter(Boolean).pop();
    return {ok: false, reason: msg || 'ffmpeg 执行失败'};
  }
}

/** 命令行直接执行：node cover-embed.mjs [mp4路径] [封面路径] */
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const project = readProject();
  const target = process.argv[2] || projectPaths(project.slug).video;
  const r = embedCover(target, process.argv[3] || coverPath(project));
  console.log(r.ok ? `✓ 封面已嵌入：${target}` : `✗ 嵌入失败：${r.reason}`);
  process.exit(r.ok ? 0 : 1);
}
