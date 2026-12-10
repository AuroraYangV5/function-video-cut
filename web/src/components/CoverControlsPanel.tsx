import React from 'react';
import {
  AlignCenter,
  ArrowDownToLine,
  ArrowUpToLine,
  Camera,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  Palette,
  Play,
  Save,
  Upload,
  Video as VideoIcon,
} from 'lucide-react';
import type {CoverSourceMode, CoverState} from '../types/project';
import {clampFrameTime} from '../utils/sceneMath';

const COLOR_PRESETS = [
  {color: '#35684F', label: '森林绿'},
  {color: '#145A32', label: '深绿'},
  {color: '#0B1F2A', label: '深蓝黑'},
  {color: '#1E293B', label: '石板灰'},
  {color: '#F2FBF6', label: '浅绿白'},
  {color: '#FFFFFF', label: '纯白'},
  {color: '#D97706', label: '琥珀'},
  {color: '#7C3AED', label: '紫色'},
];

interface CoverControlsPanelProps {
  state: CoverState;
  setState: React.Dispatch<React.SetStateAction<CoverState>>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  previewVideoUrl: string | null;
  videoDuration: number;
  frameTime: number;
  setFrameTime: (t: number) => void;
  uploadFileName: string;
  firstFrame: boolean;
  setFirstFrame: (v: boolean) => void;
  saving: boolean;
  statusText: string;
  savedLinks: {coverUrl: string; videoUrl: string | null} | null;
  onTogglePlay: () => void;
  onCaptureFrame: () => void;
  onUploadImage: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onSaveCover: () => void;
  onReveal: (target: 'cover' | 'video') => void;
}

/**
 * 封面设计器右侧控制栏：
 * 采用浅色圆角控件，管理背景来源（视频帧 / 纯色 / 本地图）、缩放模糊、标题排版以及保存交付按钮
 */
export const CoverControlsPanel: React.FC<CoverControlsPanelProps> = ({
  state,
  setState,
  videoRef,
  previewVideoUrl,
  videoDuration,
  frameTime,
  setFrameTime,
  uploadFileName,
  firstFrame,
  setFirstFrame,
  saving,
  statusText,
  savedLinks,
  onTogglePlay,
  onCaptureFrame,
  onUploadImage,
  onSaveCover,
  onReveal,
}) => {
  const maxFrameSeek = Math.max(1, (videoDuration || 60) - 0.05);

  /**
   * 切换封面背景来源标签页
   */
  const handleSelectSource = (sourceId: CoverSourceMode) => {
    setState((prev) => ({...prev, source: sourceId}));
    if (sourceId === 'frame' && videoRef.current) {
      videoRef.current.pause();
      if (videoRef.current.readyState >= 2) {
        onCaptureFrame();
      }
    }
  };

  return (
    <div className="space-y-3.5 min-w-0">
      {/* 封面来源分段切换 */}
      <div className="space-y-1.5">
        <span className="block text-xs text-[#5C615E]">背景来源</span>
        <div className="grid grid-cols-3 gap-1 rounded-full border border-[#E6E6E0] bg-[#F2F2ED] p-1">
          {[
            {id: 'frame' as CoverSourceMode, label: '视频帧', Icon: VideoIcon},
            {id: 'color' as CoverSourceMode, label: '纯色', Icon: Palette},
            {id: 'upload' as CoverSourceMode, label: '本地图', Icon: Upload},
          ].map(({id, label, Icon}) => (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectSource(id)}
              className={`inline-flex h-8 items-center justify-center gap-1 rounded-full text-xs transition-all cursor-pointer whitespace-nowrap ${
                state.source === id
                  ? 'bg-white font-medium text-[#1C201E] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-[#6E7370] hover:text-[#1C201E]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 来源子面板 */}
      <div className="rounded-2xl border border-[#E6E6E0] bg-[#F6F6F2] p-3.5">
        {state.source === 'frame' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#5C615E]">抽取时刻</span>
              <span className="font-mono text-[#1C201E] tabular-nums">{frameTime.toFixed(1)}s</span>
            </div>
            <input
              type="range"
              min={0}
              max={maxFrameSeek}
              step={0.1}
              value={Math.min(frameTime, maxFrameSeek)}
              onChange={(e) => {
                const next = Number(e.target.value);
                setFrameTime(next);
                if (videoRef.current) {
                  try {
                    videoRef.current.currentTime = next;
                  } catch {
                    // 忽略未就绪时寻址
                  }
                }
              }}
              className="studio-slider w-full"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onTogglePlay}
                className="inline-flex h-8 items-center justify-center gap-1 rounded-full border border-[#E5E5DF] bg-white text-xs text-[#1C201E] hover:bg-[#ECECE6] cursor-pointer"
              >
                <Play className="h-3 w-3" />
                <span>播放 / 暂停</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  videoRef.current?.pause();
                  onCaptureFrame();
                }}
                className="inline-flex h-8 items-center justify-center gap-1 rounded-full border border-[#CFE2D7] bg-[#EAF2ED] text-xs font-medium text-[#28533E] hover:bg-[#DCE7E1] cursor-pointer"
              >
                <Camera className="h-3 w-3" />
                <span>使用当前帧</span>
              </button>
            </div>
            {previewVideoUrl && (
              <video
                ref={videoRef}
                src={previewVideoUrl}
                muted
                playsInline
                preload="auto"
                onLoadedMetadata={() => {
                  if (videoRef.current && state.source === 'frame') {
                    videoRef.current.currentTime = clampFrameTime(frameTime, videoDuration || 60);
                  }
                }}
                onSeeked={() => {
                  if (videoRef.current && state.source === 'frame' && videoRef.current.paused) {
                    onCaptureFrame();
                  }
                }}
                onPause={() => {
                  if (state.source === 'frame') onCaptureFrame();
                }}
                className="block max-h-28 w-full rounded-xl bg-[#121514] object-contain"
              />
            )}
          </div>
        )}

        {state.source === 'color' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#5C615E]">背景颜色</span>
              <span className="font-mono text-[#1C201E]">{state.color}</span>
            </div>
            <input
              type="color"
              value={state.color}
              onChange={(e) => setState((prev) => ({...prev, color: e.target.value}))}
              className="h-9 w-full rounded-xl border border-[#E6E6E0] bg-white p-1 cursor-pointer"
            />
            <div className="flex flex-wrap gap-2">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.color}
                  type="button"
                  title={preset.label}
                  onClick={() => setState((prev) => ({...prev, color: preset.color}))}
                  style={{backgroundColor: preset.color}}
                  className="h-6 w-6 rounded-full border-2 border-[#D8D8D2] cursor-pointer transition-transform hover:scale-110"
                />
              ))}
            </div>
          </div>
        )}

        {state.source === 'upload' && (
          <div className="space-y-2">
            <label className="block text-xs text-[#5C615E]">选择本地图片</label>
            <input
              type="file"
              accept="image/*"
              onChange={onUploadImage}
              className="block w-full text-xs text-[#5C615E] file:mr-2.5 file:rounded-full file:border file:border-[#E2E2DC] file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[#1C201E] hover:file:bg-[#ECECE6] file:cursor-pointer"
            />
            <p className="truncate text-[11px] text-[#787D7A]">{uploadFileName}</p>
          </div>
        )}
      </div>

      {/* 缩放与模糊 */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-[#5C615E]">缩放</span>
            <span className="font-mono text-[#1C201E] tabular-nums">{Math.round(state.scale * 100)}%</span>
          </div>
          <input
            type="range"
            min={100}
            max={300}
            step={1}
            value={Math.round(state.scale * 100)}
            onChange={(e) => setState((prev) => ({...prev, scale: Number(e.target.value) / 100}))}
            className="studio-slider w-full"
          />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-[#5C615E]">模糊度</span>
            <span className="font-mono text-[#1C201E] tabular-nums">{state.blur}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={24}
            step={1}
            value={state.blur}
            onChange={(e) => setState((prev) => ({...prev, blur: Number(e.target.value)}))}
            className="studio-slider w-full"
          />
        </div>
      </div>

      {/* 文字配置 */}
      <div className="space-y-2.5 border-t border-[#ECECE6] pt-3">
        <label className="block text-xs text-[#5C615E]">封面文字</label>
        <textarea
          rows={2}
          maxLength={80}
          value={state.text}
          onChange={(e) => setState((prev) => ({...prev, text: e.target.value}))}
          placeholder="输入封面主标题"
          className="w-full rounded-2xl border border-[#E6E6E0] bg-[#F4F4F0] px-3.5 py-2.5 text-xs text-[#1C201E] transition-colors focus:border-[#35684F] focus:bg-white focus:outline-none"
        />

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label className="block text-[11px] text-[#5C615E]">字号</label>
            <input
              type="number"
              min={20}
              max={120}
              value={state.fontSize}
              onChange={(e) =>
                setState((prev) => ({
                  ...prev,
                  fontSize: Math.max(20, Math.min(120, Number(e.target.value) || 64)),
                }))
              }
              className="h-9 w-full rounded-full border border-[#E6E6E0] bg-[#F4F4F0] px-3.5 font-mono text-xs text-[#1C201E] tabular-nums focus:border-[#35684F] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] text-[#5C615E]">文字颜色</label>
            <input
              type="color"
              value={state.textColor}
              onChange={(e) => setState((prev) => ({...prev, textColor: e.target.value}))}
              className="h-9 w-full rounded-full border border-[#E6E6E0] bg-[#F4F4F0] px-2 py-1 cursor-pointer"
            />
          </div>
        </div>

        <div className="space-y-1.5 text-xs text-[#5C615E]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={state.backdrop}
              onChange={(e) => setState((prev) => ({...prev, backdrop: e.target.checked}))}
              className="accent-[#35684F]"
            />
            <span>文字底衬（提升浅色画面可读性）</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={state.shadow}
              onChange={(e) => setState((prev) => ({...prev, shadow: e.target.checked}))}
              className="accent-[#35684F]"
            />
            <span>文字阴影</span>
          </label>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {[
            {label: '居中', x: 0.5, y: 0.5, Icon: AlignCenter},
            {label: '放到上部', x: 0.5, y: 0.2, Icon: ArrowUpToLine},
            {label: '放到下部', x: 0.5, y: 0.8, Icon: ArrowDownToLine},
          ].map((pos) => (
            <button
              key={pos.label}
              type="button"
              onClick={() => setState((prev) => ({...prev, textX: pos.x, textY: pos.y}))}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-full border border-[#E5E5DF] bg-[#F4F4F0] text-[11px] font-medium text-[#5C615E] transition-colors hover:bg-[#EAEAE4] hover:text-[#1C201E] cursor-pointer"
            >
              <pos.Icon className="h-3 w-3" />
              <span>{pos.label}</span>
            </button>
          ))}
        </div>

        <label className="flex items-start gap-2 pt-1 text-xs text-[#5C615E] cursor-pointer">
          <input
            type="checkbox"
            checked={firstFrame}
            onChange={(e) => setFirstFrame(e.target.checked)}
            className="mt-0.5 accent-[#35684F]"
          />
          <span>封面作为视频首帧（时长 +1 秒，确保播放器直接展示封面）</span>
        </label>
      </div>

      {/* 保存按钮与状态反馈 */}
      <button
        type="button"
        disabled={saving}
        onClick={onSaveCover}
        className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[#35684F] text-xs font-semibold text-white transition-colors hover:bg-[#2B5741] disabled:opacity-50 cursor-pointer"
      >
        <Save className="h-3.5 w-3.5" />
        <span>{saving ? '正在保存与合成...' : '保存封面并嵌入视频'}</span>
      </button>

      <p className="text-[11px] leading-relaxed text-[#787D7A]">{statusText}</p>

      {savedLinks && (
        <div className="space-y-2 rounded-2xl border border-[#CFE2D7] bg-[#EAF2ED] p-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={savedLinks.coverUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#28533E] hover:underline"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>查看封面图</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            {savedLinks.videoUrl && (
              <a
                href={savedLinks.videoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#35684F] hover:underline"
              >
                <span>查看带封面视频</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onReveal('cover')}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-full border border-[#D4E2DA] bg-white text-[11px] font-medium text-[#28533E] hover:bg-[#F7FAF8] cursor-pointer"
            >
              <FolderOpen className="h-3 w-3" />
              <span>定位封面</span>
            </button>
            <button
              type="button"
              onClick={() => onReveal('video')}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-full border border-[#D4E2DA] bg-white text-[11px] font-medium text-[#28533E] hover:bg-[#F7FAF8] cursor-pointer"
            >
              <FolderOpen className="h-3 w-3" />
              <span>定位视频</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
