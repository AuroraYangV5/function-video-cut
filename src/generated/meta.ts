// 本文件由 lib/project.mjs 自动生成（update-and-render / import-video 会重写）。
// 项目：文档格式检查介绍（projects/文档格式检查介绍）
// 源视频：source.mov  3024×1896  55.63s
// 输出：1280×720 @ 30fps  9 步 / 900 帧
// 产物：public/build/cfecec484ee9
// 改参数请改 projects/文档格式检查介绍/project.json 与 scenes.json，不要手改本文件。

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
export const PROJECT_SLUG = "文档格式检查介绍";
export const BUILD_ID = "cfecec484ee9";
export const ASSET_DIR = "build/cfecec484ee9";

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

export const TOTAL_FRAMES = 900;

export const SCENES: Scene[] = [
  {start: 0, end: 100, srcStart: 109, frameTime: 3.620, focus: {x: 0.1900, y: 0.1600, w: 0.6200, h: 0.5500}, win: {w: 880, h: 489}, text: "第 1 步", voice: "male", step: 1},
  {start: 100, end: 200, srcStart: 290, frameTime: 9.670, focus: {x: 0.1900, y: 0.1600, w: 0.6200, h: 0.5500}, win: {w: 880, h: 489}, text: "第 2 步", voice: "male", step: 2},
  {start: 200, end: 300, srcStart: 472, frameTime: 15.720, focus: {x: 0.1900, y: 0.1600, w: 0.6200, h: 0.5500}, win: {w: 880, h: 489}, text: "第 3 步", voice: "male", step: 3},
  {start: 300, end: 400, srcStart: 653, frameTime: 21.770, focus: {x: 0.1900, y: 0.1600, w: 0.6200, h: 0.5500}, win: {w: 880, h: 489}, text: "第 4 步", voice: "male", step: 4},
  {start: 400, end: 500, srcStart: 835, frameTime: 27.820, focus: {x: 0.1900, y: 0.1600, w: 0.6200, h: 0.5500}, win: {w: 880, h: 489}, text: "第 5 步", voice: "male", step: 5},
  {start: 500, end: 600, srcStart: 1016, frameTime: 33.860, focus: {x: 0.1900, y: 0.1600, w: 0.6200, h: 0.5500}, win: {w: 880, h: 489}, text: "第 6 步", voice: "male", step: 6},
  {start: 600, end: 700, srcStart: 1197, frameTime: 39.910, focus: {x: 0.1900, y: 0.1600, w: 0.6200, h: 0.5500}, win: {w: 880, h: 489}, text: "第 7 步", voice: "male", step: 7},
  {start: 700, end: 800, srcStart: 1379, frameTime: 45.960, focus: {x: 0.1900, y: 0.1600, w: 0.6200, h: 0.5500}, win: {w: 880, h: 489}, text: "第 8 步", voice: "male", step: 8},
  {start: 800, end: 900, srcStart: 1560, frameTime: 52.010, focus: {x: 0.1900, y: 0.1600, w: 0.6200, h: 0.5500}, win: {w: 880, h: 489}, text: "第 9 步", voice: "male", step: 9},
];
