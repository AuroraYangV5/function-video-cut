import type {Scene, SourceInfo} from '../types/project';

/**
 * 将数值限制在 [0, 1] 归一化区间内，防止无效数值导致坐标越界
 */
export function clamp01(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.min(1, Math.max(0, num));
}

/**
 * 将取框时刻限制在源视频安全范围内，避免片尾最后一帧抽图黑屏
 */
export function clampFrameTime(time: number, duration: number): number {
  const maxSafe = Math.max(0, (Number(duration) || 0) - 0.05);
  return Math.max(0, Math.min(maxSafe, Number(time) || 0));
}

/**
 * 格式化归一化坐标为四位小数字符串，保持与配置脚本一致
 */
export function formatCoord(value: number): string {
  return Number(value || 0).toFixed(4);
}

/**
 * 格式化时间秒数为易读文本（支持精确到 0.1 秒）
 */
export function formatSeconds(seconds: number): string {
  const safe = Math.max(0, Number(seconds) || 0);
  return `${safe.toFixed(1)}s`;
}

/**
 * 规范化单个步骤结构，补齐缺失的 dur 与 frameTime 字段
 */
export function normalizeSceneItem(raw: Partial<Scene>, index: number): Scene {
  // 优先读取显式 dur，若无则通过 end - start 反推，默认 100 帧
  const fallbackDur = (Number(raw.end) || 0) - (Number(raw.start) || 0);
  const dur = Math.max(20, Math.round(Number(raw.dur) || fallbackDur || 100));
  const frameTime = Math.max(0, Number(raw.frameTime ?? 0) || 0);

  return {
    start: Number(raw.start) || 0,
    end: Number(raw.end) || dur,
    dur,
    srcStart: Math.round(frameTime * 30),
    frameTime,
    playbackRate: raw.playbackRate,
    focus: {
      x: clamp01(raw.focus?.x ?? 0.19),
      y: clamp01(raw.focus?.y ?? 0.16),
      w: Math.max(0.02, clamp01(raw.focus?.w ?? 0.62)),
      h: Math.max(0.02, clamp01(raw.focus?.h ?? 0.55)),
    },
    win: {
      w: Math.round(Number(raw.win?.w) || 880),
      h: Math.round(Number(raw.win?.h) || 520),
    },
    text: String(raw.text ?? ''),
    voice: raw.voice || 'male',
    step: Number(raw.step) || index + 1,
  };
}

/**
 * 按每步时长重新排列整个时间线，确保增删步骤或调整时长后没有空洞与重叠
 */
export function reflowScenes(scenes: Scene[]): Scene[] {
  let cursor = 0;
  return scenes.map((scene, index) => {
    // 每步最少保留 20 帧（约 0.67 秒），保证转场动画正常播放
    const dur = Math.max(20, Math.round(Number(scene.dur) || 100));
    const start = cursor;
    cursor += dur;
    return {
      ...scene,
      step: index + 1,
      dur,
      start,
      end: cursor,
      srcStart: Math.round((Number(scene.frameTime) || 0) * 30),
    };
  });
}

/**
 * 计算整条时间线累计总帧数
 */
export function calcTotalFrames(scenes: Scene[]): number {
  return scenes.reduce((max, item) => Math.max(max, item.end), 0);
}

/**
 * 根据取景框比例和最大宽高约束，计算实际在成片中呈现的绿框尺寸（与服务端保持一致）
 */
export function calcWinForFocus(scene: Scene, source: Pick<SourceInfo, 'width' | 'height'>): {w: number; h: number} {
  const sw = Number(source.width) || 1280;
  const sh = Number(source.height) || 720;
  const fw = Math.max(0.001, Number(scene.focus.w) || 0.5);
  const fh = Math.max(0.001, Number(scene.focus.h) || 0.5);
  const aspect = (fw * sw) / (fh * sh);
  const maxW = Number(scene.win?.w) || 860;
  const maxH = Number(scene.win?.h) || 520;
  const width = Math.min(maxW, maxH * aspect);
  return {
    w: Math.round(width),
    h: Math.round(width / aspect),
  };
}

/**
 * 生成单步的 SCENES 代码行，供工作台预览与复制使用
 */
export function formatSceneCodeLine(scene: Scene, source: Pick<SourceInfo, 'width' | 'height'>): string {
  const win = calcWinForFocus(scene, source);
  const ratePart = scene.playbackRate && scene.playbackRate !== 1 ? `, playbackRate: ${scene.playbackRate}` : '';
  const srcStart = Math.round((Number(scene.frameTime) || 0) * 30);
  return (
    `{start: ${scene.start}, end: ${scene.end}, srcStart: ${srcStart}${ratePart}, ` +
    `focus: {x: ${formatCoord(scene.focus.x)}, y: ${formatCoord(scene.focus.y)}, w: ${formatCoord(scene.focus.w)}, h: ${formatCoord(scene.focus.h)}}, ` +
    `win: {w: ${win.w}, h: ${win.h}}, frameTime: ${Number(scene.frameTime).toFixed(2)}, ` +
    `text: ${JSON.stringify(String(scene.text || ''))}, voice: ${JSON.stringify(scene.voice || 'male')}, step: ${scene.step}}`
  );
}

/**
 * 生成完整 SCENES 数组 TypeScript 代码文本
 */
export function formatAllScenesCode(scenes: Scene[], source: Pick<SourceInfo, 'width' | 'height'>): string {
  const lines = scenes.map((scene) => `  ${formatSceneCodeLine(scene, source)},`);
  return `const SCENES: Scene[] = [\n${lines.join('\n')}\n];`;
}
