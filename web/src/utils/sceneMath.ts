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
 * 旁白时长模型：由 edge-tts 真实产物反向拟合的线性关系。
 *
 *   d ≈ 1.26 + 0.176 × 汉字 + 0.40 × 停顿标点 + 0.10 × 数字英文
 *
 * 采样来自 voice_cache 里 17 条已合成的男声片段，平均绝对误差 0.05s、最大 0.13s。
 * 常数项 1.26s 是每句固定开销（起音 + 句尾静音），这也正是短句听起来偏慢的根源：
 * 8 个字只有 1.4s 有效语音，却要占掉 2.6s。
 */
export const SPEECH_FIT = {
  /** 固定开销（秒）：起音与句尾静音 */
  base: 1.26,
  /** 每个汉字（秒） */
  perHan: 0.176,
  /** 每个停顿标点（秒），等价约 2.3 个汉字 */
  perPunct: 0.4,
  /** 每个数字 / 英文字符（秒） */
  perAlnum: 0.1,
  /** 与 build-narration.py 一致：合成时给每步预留的尾音（秒） */
  tail: 0.3,
};

const HAN_RE = /[\u4e00-\u9fa5]/g;
const PUNCT_RE = /[，。、；：？！,.;:?!…—]/g;
const ALNUM_RE = /[0-9A-Za-z%]/g;

/**
 * 统计文案里参与发音的汉字数
 */
export function countHan(text: string): number {
  return (String(text || '').match(HAN_RE) || []).length;
}

/**
 * 估算一段文案交给 edge-tts 朗读时的自然时长（秒，含固定开销）
 */
export function estimateSpeechSeconds(text: string): number {
  const raw = String(text || '');
  const han = countHan(raw);
  const punct = (raw.match(PUNCT_RE) || []).length;
  const alnum = (raw.match(ALNUM_RE) || []).length;
  return SPEECH_FIT.base + han * SPEECH_FIT.perHan + punct * SPEECH_FIT.perPunct + alnum * SPEECH_FIT.perAlnum;
}

/**
 * 按文案反推这一步应该给多少帧，让合成后的倍速落在 1.0 附近。
 * 结果夹在 20–900 帧，与 normalizeScenes() 的上下限保持一致。
 */
export function durForText(text: string, fps = 30): number {
  const frameRate = Number(fps) > 0 ? Number(fps) : 30;
  const seconds = estimateSpeechSeconds(text) + SPEECH_FIT.tail;
  return Math.min(900, Math.max(20, Math.round(seconds * frameRate)));
}

/**
 * 估算该步在成片里会被拉成多少倍速，与 build-narration.py 的算法完全一致：
 *
 *   slot   = dur / fps
 *   target = max(0.6, slot − 0.30)
 *   tempo  = d / target        （d > target 才加速，夹在 1.0–2.5）
 *
 * 这是唯一能反映"听感忽快忽慢"的指标：字/秒会随句子长短变化，
 * 倍速只反映"为了塞进这一步，语音被拉伸了多少"。
 */
export function estimateTempo(text: string, dur: number, fps = 30): number {
  const frameRate = Number(fps) > 0 ? Number(fps) : 30;
  const slot = Math.max(0.1, Number(dur) / frameRate);
  const target = Math.max(0.6, slot - SPEECH_FIT.tail);
  const spoken = estimateSpeechSeconds(text);
  return spoken > target ? Math.min(2.5, Math.max(0.5, spoken / target)) : 1;
}

/**
 * 全片倍速区间：两个端点差得越多，听感越忽快忽慢
 */
export function tempoRange(scenes: Scene[], fps = 30): {min: number; max: number; spread: number} {
  const list = scenes.map((scene) => estimateTempo(scene.text, scene.dur, fps));
  if (!list.length) return {min: 1, max: 1, spread: 0};
  const min = Math.min(...list);
  const max = Math.max(...list);
  return {min, max, spread: max - min};
}

/**
 * 全片按文案重新分配每步时长：文案长的自动给更多时间，文案短的收紧，
 * 使各步语速一致，再交给 reflowScenes() 重排时间线。
 */
export function reflowBySpeech(scenes: Scene[], fps = 30): Scene[] {
  return reflowScenes(scenes.map((scene) => ({...scene, dur: durForText(scene.text, fps)})));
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
