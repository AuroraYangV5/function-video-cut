import type {CoverState} from '../types/project';

export const COVER_W = 1280;
export const COVER_H = 720;

export interface TextHitBoxResult {
  x: number;
  y: number;
  w: number;
  h: number;
  lines: string[];
  maxW: number;
  lh: number;
}

export interface TextHandleBoxPct {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

/**
 * 构造封面画布使用的字体样式字符串
 */
export function buildCoverFont(size: number): string {
  return `700 ${size}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`;
}

/**
 * 按最大宽度将多段封面文字逐字折行，确保文字不会超出安全画幅
 */
export function wrapCoverLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  fontSize: number,
): string[] {
  ctx.save();
  ctx.font = buildCoverFont(fontSize);
  const lines: string[] = [];

  String(text)
    .split('\n')
    .forEach((paragraph) => {
      if (!paragraph) {
        lines.push('');
        return;
      }
      let current = '';
      for (const ch of paragraph) {
        const candidate = current + ch;
        if (current && ctx.measureText(candidate).width > maxWidth) {
          lines.push(current);
          current = ch;
        } else {
          current = candidate;
        }
      }
      lines.push(current);
    });

  ctx.restore();
  return lines;
}

/**
 * 计算封面文字（含底衬留白）在画布内的命中矩形，供鼠标拖拽判定与虚线框展示使用
 */
export function computeTextHitBox(
  ctx: CanvasRenderingContext2D,
  state: CoverState,
): TextHitBoxResult | null {
  const trimmed = state.text.trim();
  if (!trimmed) return null;

  const fs = state.fontSize;
  const lh = fs * 1.24;
  const lines = wrapCoverLines(ctx, trimmed, COVER_W * 0.86, fs);

  ctx.save();
  ctx.font = buildCoverFont(fs);
  const maxW = Math.max(...lines.map((line) => ctx.measureText(line).width), 1);
  ctx.restore();

  const totalH = (lines.length - 1) * lh + fs;
  const bx = state.textX * COVER_W - maxW / 2;
  const by = state.textY * COVER_H - totalH / 2;

  if (!state.backdrop) {
    return {x: bx - 18, y: by - 14, w: maxW + 36, h: totalH + 28, lines, maxW, lh};
  }
  const padX = Math.max(18, fs * 0.42);
  const padY = Math.max(10, fs * 0.24);
  return {
    x: bx - padX,
    y: by - padY,
    w: maxW + padX * 2,
    h: totalH + padY * 2,
    lines,
    maxW,
    lh,
  };
}

/**
 * 获取当前背景图源及其按画布等比铺满并叠加缩放倍率后的尺寸
 */
export function getBackgroundImageInfo(
  state: CoverState,
  videoEl: HTMLVideoElement | null,
): {img: HTMLImageElement | HTMLVideoElement; w: number; h: number} | null {
  let img: HTMLImageElement | HTMLVideoElement | null = null;

  if (state.source === 'frame') {
    if (videoEl && !videoEl.paused && videoEl.readyState >= 2) img = videoEl;
    else img = state.image;
  } else if (state.source === 'upload') {
    img = state.image;
  }

  if (!img) return null;

  const iw = img instanceof HTMLVideoElement ? img.videoWidth : img.width;
  const ih = img instanceof HTMLVideoElement ? img.videoHeight : img.height;
  if (!iw || !ih) return null;

  const baseScale = Math.max(COVER_W / iw, COVER_H / ih);
  const finalScale = baseScale * state.scale;
  return {img, w: iw * finalScale, h: ih * finalScale};
}

/**
 * 将完整封面状态绘制到 1280x720 Canvas，并返回文字拖拽引导框的百分比位置
 */
export function renderCoverCanvas(params: {
  canvas: HTMLCanvasElement;
  state: CoverState;
  videoEl: HTMLVideoElement | null;
  hasPreviewVideo: boolean;
}): TextHandleBoxPct | null {
  const {canvas, state, videoEl, hasPreviewVideo} = params;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 1. 清空画布并填充背景底色
  ctx.clearRect(0, 0, COVER_W, COVER_H);
  ctx.fillStyle = state.source === 'color' ? state.color : '#0E171D';
  ctx.fillRect(0, 0, COVER_W, COVER_H);

  // 2. 绘制视频帧或上传图片背景，并应用平移偏移与模糊效果
  const imgInfo = getBackgroundImageInfo(state, videoEl);
  if (imgInfo) {
    const dx = (COVER_W - imgInfo.w) * state.offsetX;
    const dy = (COVER_H - imgInfo.h) * state.offsetY;
    ctx.save();
    ctx.filter = state.blur > 0 ? `blur(${state.blur}px)` : 'none';
    ctx.drawImage(imgInfo.img, dx, dy, imgInfo.w, imgInfo.h);
    ctx.restore();
  } else if (state.source === 'frame') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.font = '600 28px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      hasPreviewVideo ? '视频帧加载中...' : '当前项目暂无预览视频，可切换纯色或本地图',
      COVER_W / 2,
      COVER_H / 2,
    );
  }

  // 3. 计算并绘制文字底衬与多层标题文本
  const hitBox = computeTextHitBox(ctx, state);
  if (!hitBox) return null;

  const {lines, maxW, lh} = hitBox;
  const fs = state.fontSize;
  const total = (lines.length - 1) * lh;
  const cx = state.textX * COVER_W;
  const cy = state.textY * COVER_H;

  if (state.backdrop) {
    const padX = Math.max(18, fs * 0.42);
    const padY = Math.max(10, fs * 0.24);
    const bw = Math.min(COVER_W * 0.94, maxW + padX * 2);
    const bh = total + fs + padY * 2;
    const bx = cx - bw / 2;
    const by = cy - bh / 2;
    const radius = Math.min(18, bh / 2);

    ctx.save();
    ctx.fillStyle = 'rgba(3, 26, 19, 0.72)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, radius);
    else ctx.rect(bx, by, bw, bh);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.font = buildCoverFont(fs);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = state.textColor;

  if (state.shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = Math.max(4, fs * 0.2);
    ctx.shadowOffsetY = Math.max(1, fs * 0.05);
  } else {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  }

  lines.forEach((line, idx) => {
    ctx.fillText(line, cx, cy - total / 2 + idx * lh);
  });
  ctx.restore();

  return {
    leftPct: (hitBox.x / COVER_W) * 100,
    topPct: (hitBox.y / COVER_H) * 100,
    widthPct: (hitBox.w / COVER_W) * 100,
    heightPct: (hitBox.h / COVER_H) * 100,
  };
}
