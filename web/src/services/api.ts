import type {
  ProjectDetailResponse,
  SaveCoverResponse,
  Scene,
  ServiceStatusResponse,
} from '../types/project';

/**
 * 统一解析 JSON 响应并提取服务端可读错误信息
 */
async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & {error?: string};
  if (!res.ok) {
    throw new Error(data.error || `请求失败（状态码 ${res.status}）`);
  }
  return data;
}

/**
 * 拉取当前激活项目详情、项目列表与产物状态
 */
export async function fetchProjectDetail(): Promise<ProjectDetailResponse> {
  const res = await fetch('/api/project', {cache: 'no-store'});
  return parseJsonResponse<ProjectDetailResponse>(res);
}

/**
 * 拉取当前项目的步骤参数配置（scenes.json）
 */
export async function fetchProjectScenes(): Promise<Scene[]> {
  const res = await fetch('/api/config', {cache: 'no-store'});
  return parseJsonResponse<Scene[]>(res);
}

/**
 * 查询后台渲染与视频导入的实时状态与日志
 */
export async function fetchServiceStatus(): Promise<ServiceStatusResponse> {
  const res = await fetch('/api/status', {cache: 'no-store'});
  return parseJsonResponse<ServiceStatusResponse>(res);
}

/**
 * 切换当前激活项目
 */
export async function switchActiveProject(slug: string): Promise<ProjectDetailResponse> {
  const res = await fetch('/api/projects/active', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({slug}),
  });
  return parseJsonResponse<ProjectDetailResponse>(res);
}

/**
 * 重命名项目：标题与项目目录名一并更新，交付文件名按需跟随
 */
export async function renameProject(slug: string, title: string): Promise<ProjectDetailResponse> {
  const res = await fetch('/api/projects/rename', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({slug, title}),
  });
  return parseJsonResponse<ProjectDetailResponse>(res);
}

/**
 * 归档删除指定项目（服务端将其移入回收归档目录）
 */
export async function deleteProject(slug: string): Promise<ProjectDetailResponse> {
  const res = await fetch('/api/projects/delete', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({slug}),
  });
  return parseJsonResponse<ProjectDetailResponse>(res);
}

/**
 * 提交全部步骤参数并触发后台 Remotion 视频渲染流水线
 */
export async function submitRenderJob(projectSlug: string | null, scenes: Scene[]): Promise<{ok: boolean}> {
  const res = await fetch('/api/render', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({project: projectSlug, scenes}),
  });
  return parseJsonResponse<{ok: boolean}>(res);
}

/**
 * 上传并保存 PNG 封面图，由服务端合成为视频首帧并写入 MP4 封面元数据
 */
export async function saveProjectCover(payload: {
  dataUrl: string;
  firstFrame: boolean;
  project: string | null;
}): Promise<SaveCoverResponse> {
  const res = await fetch('/api/cover', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<SaveCoverResponse>(res);
}

/**
 * 触发在系统文件管理器中定位交付封面或成片
 */
export async function revealDeliverable(target: 'cover' | 'video'): Promise<{ok: boolean; path: string}> {
  const res = await fetch(`/api/reveal?target=${encodeURIComponent(target)}`, {cache: 'no-store'});
  return parseJsonResponse<{ok: boolean; path: string}>(res);
}

/**
 * 上传原视频二进制流到服务端（支持新建项目或替换当前项目源视频）
 * 使用 XMLHttpRequest 以提供精确的字节级上传进度回调
 */
export function uploadSourceVideo(params: {
  file: File;
  isNewProject: boolean;
  projectName: string;
  stepsCount: number;
  onProgress: (loadedBytes: number, totalBytes: number) => void;
}): Promise<{ok: boolean; file: string; project: string | null}> {
  const {file, isNewProject, projectName, stepsCount, onProgress} = params;

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/source');

    // 请求头仅允许 ASCII，因此对中文文件名与项目名做 URI 编码传输
    const rawTitle = file.name.replace(/\.[^.]+$/, '');
    xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
    xhr.setRequestHeader('X-Title', encodeURIComponent(rawTitle));
    xhr.setRequestHeader('X-Steps', String(Math.max(1, Math.min(30, stepsCount || 9))));

    if (isNewProject) {
      xhr.setRequestHeader('X-New-Project', '1');
      xhr.setRequestHeader('X-Project', encodeURIComponent(projectName));
    } else if (projectName) {
      xhr.setRequestHeader('X-Project', encodeURIComponent(projectName));
    }

    // 监听上传字节进度事件
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(event.loaded, event.total);
      }
    };

    // 监听服务端接收完成响应（202 Accepted 表示已开始后台转码）
    xhr.onload = () => {
      let body: {ok?: boolean; error?: string; file?: string; project?: string | null} = {};
      try {
        body = JSON.parse(xhr.responseText || '{}');
      } catch {
        // 忽略非 JSON 异常响应体，交由下方状态码兜底报错
      }
      if (xhr.status !== 202) {
        reject(new Error(body.error || `上传失败（状态码 ${xhr.status}）`));
        return;
      }
      resolve({
        ok: true,
        file: body.file || file.name,
        project: body.project || null,
      });
    };

    xhr.onerror = () => {
      reject(new Error('上传中断：本地服务未运行或视频体积过大'));
    };

    xhr.send(file);
  });
}
