import React, {useEffect, useState} from 'react';
import {
  AlertTriangle,
  Check,
  FolderPlus,
  HelpCircle,
  PencilLine,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface NewProjectModalProps {
  open: boolean;
  defaultName: string;
  fileName: string;
  onCancel: () => void;
  onConfirm: (projectName: string) => void;
}

/**
 * 新建项目命名弹窗：
 * 采用浅色圆角弹窗样式，在上传视频前确认独立项目目录名称
 */
export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  open,
  defaultName,
  fileName,
  onCancel,
  onConfirm,
}) => {
  const [name, setName] = useState(defaultName);

  /**
   * 每次打开弹窗时同步默认建议名称
   */
  useEffect(() => {
    if (open) setName(defaultName);
  }, [open, defaultName]);

  if (!open) return null;

  /**
   * 提交新建项目表单
   */
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim() || defaultName || '未命名项目';
    onConfirm(trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-[24px] border border-[#E8E8E2] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EAF2ED] text-[#35684F]">
              <FolderPlus className="h-4 w-4" />
            </div>
            <h2 className="text-[15px] font-semibold text-[#1C201E]">新建视频项目</h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full p-1.5 text-[#6E7370] transition-colors hover:bg-[#F2F2ED] hover:text-[#1C201E] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs text-[#5C615E]">已选源视频</label>
            <p className="truncate rounded-2xl border border-[#E6E6E0] bg-[#F4F4F0] px-3.5 py-2.5 text-xs text-[#1C201E]">
              {fileName}
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="new-project-name" className="block text-xs text-[#5C615E]">
              项目名称
            </label>
            <input
              id="new-project-name"
              type="text"
              autoFocus
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="输入产品或视频项目名称"
              className="h-10 w-full rounded-full border border-[#E6E6E0] bg-[#F4F4F0] px-4 text-sm text-[#1C201E] transition-colors focus:border-[#35684F] focus:bg-white focus:outline-none"
            />
            <p className="text-[11px] text-[#787D7A]">
              将自动生成独立配置目录与默认讲解步骤，互不影响已有项目。
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E5E5DF] bg-[#F4F4F0] px-4 text-xs font-medium text-[#5C615E] transition-colors hover:bg-[#EAEAE4] hover:text-[#1C201E] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>取消</span>
            </button>
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#35684F] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#2B5741] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>上传并创建项目</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface RenameProjectModalProps {
  open: boolean;
  currentTitle: string;
  onCancel: () => void;
  onConfirm: (nextTitle: string) => Promise<void>;
}

/**
 * 重命名项目弹窗：
 * 标题与项目目录名同步更新，提交失败时保留弹窗并就地显示服务端错误
 */
export const RenameProjectModal: React.FC<RenameProjectModalProps> = ({
  open,
  currentTitle,
  onCancel,
  onConfirm,
}) => {
  const [name, setName] = useState(currentTitle);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * 每次打开弹窗时用当前项目名回填，并清掉上一次的错误提示
   */
  useEffect(() => {
    if (open) {
      setName(currentTitle);
      setError(null);
      setSaving(false);
    }
  }, [open, currentTitle]);

  if (!open) return null;

  const trimmed = name.trim();
  const unchanged = trimmed === currentTitle;

  /**
   * 提交改名请求，失败时就地展示原因而不关闭弹窗
   */
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!trimmed || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onConfirm(trimmed);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
      onClick={saving ? undefined : onCancel}
    >
      <div
        className="w-full max-w-md rounded-[24px] border border-[#E8E8E2] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EAF2ED] text-[#35684F]">
              <PencilLine className="h-4 w-4" />
            </div>
            <h2 className="text-[15px] font-semibold text-[#1C201E]">重命名项目</h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="rounded-full p-1.5 text-[#6E7370] transition-colors hover:bg-[#F2F2ED] hover:text-[#1C201E] disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="rename-project-name" className="block text-xs text-[#5C615E]">
              新项目名称
            </label>
            <input
              id="rename-project-name"
              type="text"
              autoFocus
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="输入新的项目名称"
              className="h-10 w-full rounded-full border border-[#E6E6E0] bg-[#F4F4F0] px-4 text-sm text-[#1C201E] transition-colors focus:border-[#35684F] focus:bg-white focus:outline-none"
            />
            <p className="text-[11px] leading-relaxed text-[#787D7A]">
              项目目录名会同步更新，源视频、步骤参数与已生成成品一并保留；交付文件名若以旧名称开头会自动跟随。
            </p>
          </div>

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E5E5DF] bg-[#F4F4F0] px-4 text-xs font-medium text-[#5C615E] transition-colors hover:bg-[#EAEAE4] hover:text-[#1C201E] disabled:opacity-40 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>取消</span>
            </button>
            <button
              type="submit"
              disabled={saving || !trimmed || unchanged}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#35684F] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#2B5741] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              {saving ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              <span>{saving ? '正在改名...' : '保存新名称'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface DeleteProjectModalProps {
  open: boolean;
  projectTitle: string;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * 删除项目确认弹窗：提示项目将归档到回收目录，不会立即彻底销毁数据
 */
export const DeleteProjectModal: React.FC<DeleteProjectModalProps> = ({
  open,
  projectTitle,
  onCancel,
  onConfirm,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-[24px] border border-[#E8E8E2] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-red-200 bg-red-50 text-red-600">
            <AlertTriangle className="h-4 w-4" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-[15px] font-semibold text-[#1C201E]">
              归档删除项目「{projectTitle}」？
            </h2>
            <p className="text-xs leading-relaxed text-[#6E7370]">
              项目目录将被移入回收归档区，源视频、步骤参数与已生成成品均会保留，可随时恢复。
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E5E5DF] bg-[#F4F4F0] px-4 text-xs font-medium text-[#5C615E] transition-colors hover:bg-[#EAEAE4] hover:text-[#1C201E] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span>保留项目</span>
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-red-600 px-5 text-xs font-semibold text-white transition-colors hover:bg-red-700 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>确认归档删除</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * 使用说明弹窗：集中收纳操作流程、配音建议与命令行调试参考，保持主编辑区纯粹
 */
export const HelpModal: React.FC<HelpModalProps> = ({open, onClose}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-[24px] border border-[#E8E8E2] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#ECECE6] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EAF2ED] text-[#35684F]">
              <HelpCircle className="h-4 w-4" />
            </div>
            <h2 className="text-[15px] font-semibold text-[#1C201E]">操作指引与工作原理</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#6E7370] transition-colors hover:bg-[#F2F2ED] hover:text-[#1C201E] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs leading-relaxed text-[#5C615E]">
          <div className="space-y-1">
            <h3 className="font-semibold text-[#1C201E]">1. 静帧取框工作方式</h3>
            <p>
              每个产品项目独立保存一套源视频、取景参数、文案与成片。每一步画面都会定格在设定的「取框时刻」，你在左侧画面中框选的区域即为成片中的清晰特写窗口，背景则自动使用该帧的虚化全屏画面。
            </p>
          </div>

          <div className="space-y-1">
            <h3 className="font-semibold text-[#1C201E]">2. 推荐剪辑步骤</h3>
            <p>
              先在底部进度条定位画面，点击「设为取框时刻」；在视频画布中拖拽绿色取景框选中高亮区域；填写简短讲解文案（建议每步 12–18 字，超长时系统会自动加速旁白，较短时保留自然停顿）；最后点击右上角「生成新视频」。
            </p>
          </div>

          <div className="space-y-1">
            <h3 className="font-semibold text-[#1C201E]">3. 独立封面设计器</h3>
            <p>
              点击「制作封面图」可基于视频任意帧、纯色背景或本地图片制作 1280×720 封面，支持拖拽文字排版、背景缩放模糊，并一键合成为视频首帧，确保各类播放器与文件预览直接显示封面。
            </p>
          </div>

          <div className="space-y-1">
            <h3 className="font-semibold text-[#1C201E]">4. 命令行工具配合</h3>
            <p className="rounded-2xl border border-[#E6E6E0] bg-[#F6F6F2] p-3 font-mono text-[11px] text-[#28533E]">
              node import-video.mjs &lt;视频文件&gt;
              <br />
              node update-and-render.mjs
            </p>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#35684F] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#2B5741] cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            <span>我知道了</span>
          </button>
        </div>
      </div>
    </div>
  );
};
