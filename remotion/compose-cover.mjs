#!/usr/bin/env node
/**
 * 把封面图合成到视频开头（首帧封面），让任何播放器/文件图标/平台取帧都能看到封面。
 *
 * 为什么不用「分段 + concat -c copy」：
 *   封面段是独立编码出来的，AAC 编码器的 priming 会让音频首包 PTS 变成 -0.021s，
 *   concat 后整段被推后 21ms，MP4 muxer 只能补一条 empty edit（elst: media_time = -1）。
 *   AVFoundation / QuickTime / Finder 缩略图都严格按 elst 渲染，于是 00:00 处没有帧可显示 → 黑屏。
 *   ffmpeg 自己会忽略 elst，所以「ffmpeg 抽帧能看到封面」完全不能证明播放器也能看到。
 *
 * 现在的做法：封面段与正片放进同一条 filter_complex 里一次编码成型，
 *   只有一条连续的时间轴，不会产生空编辑段。720p/30s 实测约 1 秒完成。
 *
 * 母版约定：out/base.mp4 是没有首帧封面的干净版，每次换封面都从它重建，
 *   避免反复保存把画面叠成一串封面。
 */
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

function probeVideo(mp4) {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate,pix_fmt', '-of', 'json', mp4],
    {encoding: 'utf8'},
  );
  const s = (JSON.parse(out).streams || [])[0];
  if (!s) throw new Error('读不到视频参数');
  const [num, den] = String(s.r_frame_rate).split('/').map(Number);
  return {
    w: s.width,
    h: s.height,
    fps: Math.max(1, Math.round(num / (den || 1))),
    pix: s.pix_fmt || 'yuv420p',
  };
}

function probeAudio(mp4) {
  try {
    const out = execFileSync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate,channels', '-of', 'json', mp4],
      {encoding: 'utf8'},
    );
    const s = (JSON.parse(out).streams || [])[0];
    if (!s) return null;
    return {rate: Number(s.sample_rate) || 48000, ch: Number(s.channels) || 2};
  } catch {
    return null;
  }
}

/**
 * 检查 MP4 的视频轨是否含空编辑段（elst 中 media_time = -1）。
 * 空编辑段 = 该时间段内没有任何帧，播放器会渲染成黑屏。
 */
export function hasEmptyEdit(mp4) {
  const d = fs.readFileSync(mp4);
  let i = 0;
  while ((i = d.indexOf('elst', i)) >= 0) {
    const size = d.readUInt32BE(i - 4);
    const body = d.subarray(i + 4, i - 4 + size);
    if (body.length >= 8) {
      const ver = body[0];
      const n = body.readUInt32BE(4);
      let p = 8;
      for (let k = 0; k < n; k++) {
        if (p + (ver === 1 ? 20 : 12) > body.length) break;
        const mt = ver === 1 ? body.readBigInt64BE(p + 8) : BigInt(body.readInt32BE(p + 4));
        if (mt === -1n) return true;
        p += ver === 1 ? 20 : 12;
      }
    }
    i += 4;
  }
  return false;
}

/**
 * 合成带首帧封面的成品。
 * @param {string} baseMp4 干净母版
 * @param {string} outMp4 输出
 * @param {string} coverPng 封面
 * @param {{seconds?:number}} opts
 */
export function composeCoverVideo(baseMp4, outMp4, coverPng, {seconds = 1} = {}) {
  if (!fs.existsSync(baseMp4)) return {ok: false, reason: '母版视频不存在'};
  if (!fs.existsSync(coverPng)) return {ok: false, reason: '封面不存在'};

  const dir = path.dirname(outMp4);
  const tmpOut = outMp4.replace(/\.mp4$/i, '') + '.compose-tmp.mp4';
  const v = probeVideo(baseMp4);
  const a = probeAudio(baseMp4);

  try {
    // 封面段与正片在同一次编码里拼成一条时间轴：
    //   - 封面统一 fit + 补边，保证不拉伸
    //   - 两段 fps / SAR / 像素格式对齐，concat 才不会错位
    //   - 音频用 adelay 把正片整体后移 seconds，前面留静音
    const delay = Math.round(seconds * 1000);
    const filter = [
      `[0:v]scale=${v.w}:${v.h}:force_original_aspect_ratio=decrease,` +
        `pad=${v.w}:${v.h}:(ow-iw)/2:(oh-ih)/2:color=black,` +
        `setsar=1,fps=${v.fps},format=${v.pix}[v0]`,
      `[1:v]setsar=1,fps=${v.fps},format=${v.pix}[v1]`,
      `[v0][v1]concat=n=2:v=1:a=0[v]`,
      a ? `[1:a]adelay=${delay}|${delay}[a]` : null,
    ].filter(Boolean).join(';');

    const args = [
      '-y', '-v', 'error',
      '-loop', '1', '-t', String(seconds), '-i', coverPng,
      '-i', baseMp4,
      '-filter_complex', filter,
      '-map', '[v]', ...(a ? ['-map', '[a]'] : []),
      '-c:v', 'libx264', '-profile:v', 'high', '-level', '3.1',
      '-crf', '18', '-preset', 'medium', '-pix_fmt', v.pix,
      ...(a ? ['-c:a', 'aac', '-b:a', '192k'] : ['-an']),
      '-movflags', '+faststart',
      tmpOut,
    ];
    execFileSync('ffmpeg', args, {cwd: dir});

    if (hasEmptyEdit(tmpOut)) {
      throw new Error('合成结果含空编辑段（首帧会被播放器渲染成黑屏）');
    }

    fs.renameSync(tmpOut, outMp4);
    return {ok: true, size: fs.statSync(outMp4).size, seconds};
  } catch (e) {
    for (const f of [tmpOut]) {
      try { fs.existsSync(f) && fs.unlinkSync(f); } catch {}
    }
    const msg = String(e.stderr || e.message || '').trim().split('\n').filter(Boolean).pop();
    return {ok: false, reason: msg || 'ffmpeg 合成失败'};
  }
}
