// 本文件由 lib/project.mjs 自动生成（update-and-render / import-video 会重写）。
// 项目：文档格式体检（projects/文档格式体检）
// 源视频：source.mov  3024×1896  55.63s
// 输出：1280×720 @ 30fps  9 步 / 917 帧
// 产物：public/build/0cd004a2c82c
// 改参数请改 projects/文档格式体检/project.json 与 scenes.json，不要手改本文件。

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
export const PROJECT_SLUG = "文档格式体检";
export const BUILD_ID = "0cd004a2c82c";
export const ASSET_DIR = "build/0cd004a2c82c";

export const SOURCE = {
  file: "source.mov",
  width: 3024,
  height: 1896,
  duration: 55.63,
};

export const OUTPUT = {
  width: 1280,
  height: 720,
  fps: 30,
};

export const TOTAL_FRAMES = 917;

export const SCENES: Scene[] = [
  {start: 0, end: 91, srcStart: 23, playbackRate: 0.5, frameTime: 0.750, focus: {x: 0.6800, y: 0.3000, w: 0.3200, h: 0.2600}, win: {w: 840, h: 428}, text: "从工具箱找到文档格式体检应用", voice: "male", step: 1},
  {start: 91, end: 198, srcStart: 66, frameTime: 2.200, focus: {x: 0.2147, y: 0.0000, w: 0.4756, h: 0.3491}, win: {w: 800, h: 368}, text: "打开应用，选择word文档", voice: "male", step: 2},
  {start: 198, end: 301, srcStart: 237, frameTime: 7.900, focus: {x: 0.2124, y: 0.0000, w: 0.4779, h: 0.3987}, win: {w: 900, h: 471}, text: "勾选纠错的类型后，点击开始体检", voice: "male", step: 3},
  {start: 301, end: 406, srcStart: 531, frameTime: 17.700, focus: {x: 0.7063, y: 0.0000, w: 0.2651, h: 0.6705}, win: {w: 315, h: 500}, text: "智能助手开始检查，等待完成", voice: "male", step: 4},
  {start: 406, end: 509, srcStart: 927, frameTime: 30.900, focus: {x: 0.2123, y: 0.0000, w: 0.4755, h: 0.4622}, win: {w: 620, h: 378}, text: "完成后会按分类展示问题", voice: "male", step: 5},
  {start: 509, end: 622, srcStart: 1161, frameTime: 38.700, focus: {x: 0.2147, y: 0.5779, w: 0.4681, h: 0.3863}, win: {w: 620, h: 321}, text: "滚到最下面，找到生成修复副本按钮", voice: "male", step: 6},
  {start: 622, end: 724, srcStart: 1329, frameTime: 44.300, focus: {x: 0.2148, y: 0.8853, w: 0.4680, h: 0.0788}, win: {w: 680, h: 72}, text: "点击按钮，等待生成新的修复版文档", voice: "male", step: 7},
  {start: 724, end: 820, srcStart: 1665, frameTime: 55.500, focus: {x: 0.2149, y: 0.8647, w: 0.4692, h: 0.0994}, win: {w: 840, h: 112}, text: "点击打开按钮，查看修复后的副本", voice: "male", step: 8},
  {start: 820, end: 917, srcStart: 1667, frameTime: 55.580, focus: {x: 0.2144, y: 0.8638, w: 0.4697, h: 0.0983}, win: {w: 760, h: 100}, text: "不影响原文档，格式修复就这么简单", voice: "male", step: 9},
];
