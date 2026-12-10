/**
 * 取景框归一化坐标（取值范围 0 到 1）
 */
export interface FocusRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * 渲染输出时绿框最大宽高限制（像素）
 */
export interface WindowConstraint {
  w: number;
  h: number;
}

/**
 * 配音音色枚举（对应服务端 Edge TTS 映射）
 */
export type VoiceType = 'female' | 'male' | string;

/**
 * 单个讲解步骤的完整数据结构
 */
export interface Scene {
  start: number;
  end: number;
  dur: number;
  srcStart: number;
  frameTime: number;
  playbackRate?: number;
  focus: FocusRect;
  win: WindowConstraint;
  text: string;
  voice: VoiceType;
  step: number;
}

/**
 * 源视频元信息
 */
export interface SourceInfo {
  rel?: string;
  width: number;
  height: number;
  duration: number;
  fps: number;
  exists: boolean;
  previewStale?: boolean;
  preview: string | null;
}

/**
 * 项目列表摘要条目
 */
export interface ProjectSummary {
  slug: string;
  title: string;
  steps: number;
  totalStepFrames: number;
  hasSource: boolean;
  hasPreview: boolean;
  hasVideo: boolean;
  hasCover: boolean;
  output: {
    width: number;
    height: number;
    fps: number;
  };
  updatedAt?: number;
}

/**
 * 产物指纹与就绪状态
 */
export interface BuildInfo {
  id: string;
  ready: boolean;
  missing: string[];
}

/**
 * GET /api/project 接口返回的完整项目详情
 */
export interface ProjectDetailResponse {
  slug: string | null;
  title?: string;
  project?: {
    title: string;
    slug: string;
  };
  source?: SourceInfo;
  output?: {
    width: number;
    height: number;
    fps: number;
  };
  build?: BuildInfo;
  video?: string | null;
  cover?: string | null;
  scenes?: Scene[];
  stepsCount: number;
  totalFrames: number;
  projects: ProjectSummary[];
}

/**
 * GET /api/status 接口返回的渲染与导入状态快照
 */
export interface ServiceStatusResponse {
  running: boolean;
  done: boolean;
  error: string | null;
  logs: string[];
  startedAt: number;
  finishedAt: number;
  project: string | null;
  importing: boolean;
  importDone: boolean;
  importError: string | null;
  importLogs: string[];
  importFile: string | null;
  importProject: string | null;
  active: string | null;
}

/**
 * POST /api/cover 接口返回的保存与合成结果
 */
export interface SaveCoverResponse {
  ok: boolean;
  url: string;
  size: number;
  deliverable?: string;
  composed: boolean;
  composeError: string | null;
  embedded: boolean;
  embedError: string | null;
  video: string | null;
}

/**
 * 封面设计器来源模式
 */
export type CoverSourceMode = 'frame' | 'color' | 'upload';

/**
 * 封面画布状态模型
 */
export interface CoverState {
  source: CoverSourceMode;
  image: HTMLImageElement | null;
  color: string;
  scale: number;
  blur: number;
  offsetX: number;
  offsetY: number;
  text: string;
  fontSize: number;
  textColor: string;
  textX: number;
  textY: number;
  backdrop: boolean;
  shadow: boolean;
}

/**
 * 无后端配置时的内置兜底步骤数据（仅用于首次空白占位展示）
 */
export const BUILTIN_SCENES: Scene[] = [
  {
    start: 0,
    end: 100,
    dur: 100,
    srcStart: 0,
    focus: {x: 0.19, y: 0.16, w: 0.62, h: 0.55},
    win: {w: 880, h: 520},
    text: '第 1 步',
    voice: 'male',
    step: 1,
    frameTime: 0.6,
  },
  {
    start: 100,
    end: 200,
    dur: 100,
    srcStart: 0,
    focus: {x: 0.19, y: 0.16, w: 0.62, h: 0.55},
    win: {w: 880, h: 520},
    text: '第 2 步',
    voice: 'male',
    step: 2,
    frameTime: 1.6,
  },
  {
    start: 200,
    end: 300,
    dur: 100,
    srcStart: 0,
    focus: {x: 0.19, y: 0.16, w: 0.62, h: 0.55},
    win: {w: 880, h: 520},
    text: '第 3 步',
    voice: 'male',
    step: 3,
    frameTime: 2.6,
  },
];
