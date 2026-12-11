// 本文件由 lib/project.mjs 自动生成（update-and-render / import-video 会重写）。
// 项目：录屏2026-12-11 11.46.54（projects/深地院采购流程助手介绍）
// 源视频：source.mov  3024×1900  65.93s
// 输出：1280×720 @ 30fps  8 步 / 865 帧
// 产物：public/build/9a920d8ef995
// 改参数请改 projects/深地院采购流程助手介绍/project.json 与 scenes.json，不要手改本文件。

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
export const PROJECT_SLUG = "深地院采购流程助手介绍";
export const BUILD_ID = "9a920d8ef995";
export const ASSET_DIR = "build/9a920d8ef995";

export const SOURCE = {
  file: "source.mov",
  width: 3024,
  height: 1900,
  duration: 65.928,
};

export const OUTPUT = {
  width: 1280,
  height: 720,
  fps: 30,
};

export const TOTAL_FRAMES = 865;

export const SCENES: Scene[] = [
  {start: 0, end: 125, srcStart: 30, frameTime: 1.000, focus: {x: 0.0000, y: 0.0381, w: 1.0000, h: 0.8736}, win: {w: 880, h: 483}, text: "在左侧菜单里找到工具箱，点击进入", voice: "male", step: 1},
  {start: 125, end: 210, srcStart: 108, frameTime: 3.600, focus: {x: 0.2141, y: 0.4100, w: 0.2674, h: 0.2543}, win: {w: 870, h: 520}, text: "找到深地院采购流程助手", voice: "male", step: 2},
  {start: 210, end: 330, srcStart: 359, frameTime: 11.950, focus: {x: 0.2128, y: 0.2811, w: 0.7785, h: 0.6133}, win: {w: 880, h: 436}, text: "在「判断我的项目」里填写采购相关信息", voice: "male", step: 3},
  {start: 330, end: 395, srcStart: 632, frameTime: 21.050, focus: {x: 0.2313, y: 0.4671, w: 0.3763, h: 0.3581}, win: {w: 870, h: 520}, text: "点击生成办理路线", voice: "male", step: 4},
  {start: 395, end: 515, srcStart: 684, frameTime: 22.800, focus: {x: 0.2315, y: 0.0917, w: 0.7424, h: 0.8719}, win: {w: 705, h: 520}, text: "生成完成，可查看详细的办理指引", voice: "male", step: 5},
  {start: 515, end: 595, srcStart: 842, frameTime: 28.050, focus: {x: 0.2357, y: 0.1219, w: 0.7339, h: 0.8728}, win: {w: 696, h: 520}, text: "以及OA流程表单填写指引", voice: "male", step: 6},
  {start: 595, end: 730, srcStart: 776, frameTime: 25.850, focus: {x: 0.2346, y: 0.1116, w: 0.3752, h: 0.2863}, win: {w: 880, h: 422}, text: "本次办理路线还可以保存进待办事项", voice: "male", step: 7},
  {start: 730, end: 865, srcStart: 1636, frameTime: 54.540, focus: {x: 0.2237, y: 0.2897, w: 0.5839, h: 0.5337}, win: {w: 880, h: 505}, text: "后续在我的待办事项页面中可直接查看", voice: "male", step: 8},
];
