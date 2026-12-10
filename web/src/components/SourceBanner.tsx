import React from 'react';
import {AlertTriangle, PencilLine, RefreshCw, Trash2} from 'lucide-react';
import type {BuildInfo, SourceInfo} from '../types/project';

interface SourceBannerProps {
  title: string;
  slug: string | null;
  source: SourceInfo;
  outputSpec: {width: number; height: number; fps: number};
  stepsCount: number;
  build: BuildInfo | null;
  connectionError: string | null;
  sourceStatus: {text: string; tone: 'idle' | 'info' | 'error'};
  uploadPercent: number | null;
  busy: boolean;
  canDelete: boolean;
  onReplaceVideoClick: () => void;
  onDeleteProjectClick: () => void;
  onRenameProjectClick: () => void;
}

/**
 * 源视频状态卡片：
 * 展示项目标题、源文件标识、视频规格参数、产物就绪状态及替换原视频操作
 */
export const SourceBanner: React.FC<SourceBannerProps> = ({
  title,
  slug,
  source,
  outputSpec,
  stepsCount,
  build,
  connectionError,
  sourceStatus,
  uploadPercent,
  busy,
  canDelete,
  onReplaceVideoClick,
  onDeleteProjectClick,
  onRenameProjectClick,
}) => {
  /**
   * 渲染右侧产物状态提示标签
   */
  const renderBuildBadge = () => {
    if (!build || !build.id) {
      return (
        <span className="inline-flex h-7 items-center rounded-full border border-[#F5E1B5] bg-[#FDF5E2] px-3 text-xs font-medium text-[#B87314] whitespace-nowrap">
          产物待生成
        </span>
      );
    }
    if (build.ready) {
      return (
        <span
          title={`产物指纹：${build.id}`}
          className="inline-flex h-7 items-center rounded-full border border-[#CFE2D7] bg-[#EAF2ED] px-3 text-xs font-medium text-[#2E5F47] tabular-nums whitespace-nowrap"
        >
          产物已就绪 · {build.id.slice(0, 6)}
        </span>
      );
    }
    return (
      <span
        title={`缺少：${build.missing.join('、')}`}
        className="inline-flex h-7 items-center rounded-full border border-[#F5E1B5] bg-[#FDF5E2] px-3 text-xs font-medium text-[#B87314] tabular-nums whitespace-nowrap"
      >
        待补齐 {build.missing.length} 项产物
      </span>
    );
  };

  const warningText = sourceStatus.text
    ? sourceStatus.text
    : !source.exists && slug
      ? '当前项目缺少源视频文件，请点击右上角「更换原视频」重新上传后即可渲染。'
      : source.previewStale && slug
        ? '预览视频比源视频旧，画面可能存在偏差，建议重新导入一次原视频。'
        : '';

  return (
    <section className="space-y-3">
      {/* 服务端连接异常横幅 */}
      {connectionError && (
        <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />
          <span>{connectionError}</span>
        </div>
      )}

      {/* 白色圆角项目状态卡片 */}
      <div className="rounded-[22px] border border-[#E8E8E2] bg-white px-5 py-4 shadow-[0_1px_2px_rgba(20,30,24,0.03)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h1 className="text-[15px] font-semibold text-[#1C201E] truncate max-w-[240px]">
              {slug ? title : '尚未选择项目'}
            </h1>

            {/* 重命名入口：紧贴标题，随标题一起进入视线 */}
            {slug && (
              <button
                type="button"
                disabled={busy}
                onClick={onRenameProjectClick}
                title="重命名项目"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#9A9F9C] transition-colors hover:bg-[#F0F4F1] hover:text-[#35684F] disabled:opacity-40 cursor-pointer"
              >
                <PencilLine className="h-3.5 w-3.5" />
              </button>
            )}

            {slug && source.rel && (
              <span className="inline-flex h-6 items-center rounded-full bg-[#F3F3EE] px-2.5 font-mono text-xs text-[#6B706D]">
                {source.rel}
              </span>
            )}

            {slug ? (
              <span className="text-xs text-[#737875] tabular-nums">
                {source.width}×{source.height} · {source.duration.toFixed(1)}s · {stepsCount}步 · 输出{' '}
                {outputSpec.width}×{outputSpec.height}
              </span>
            ) : (
              <span className="text-xs text-[#737875]">点击顶部「新建项目」上传视频即可开始</span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {renderBuildBadge()}

            <button
              type="button"
              disabled={busy || !slug}
              onClick={onReplaceVideoClick}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#E9F0EC] px-3.5 text-xs font-medium text-[#2D5A44] transition-colors hover:bg-[#DCE7E1] disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              {uploadPercent !== null ? (
                <RefreshCw className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              <span>更换原视频</span>
            </button>

            {canDelete && (
              <button
                type="button"
                disabled={busy}
                onClick={onDeleteProjectClick}
                title="归档删除当前项目"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#8E9390] transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 上传进度条 */}
        {uploadPercent !== null && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ECECE6]">
            <div
              className="h-full bg-[#35684F] transition-[width] duration-150"
              style={{width: `${uploadPercent}%`}}
            />
          </div>
        )}

        {/* 内嵌提醒横条 */}
        {warningText && (
          <div
            className={`rounded-xl px-3.5 py-2 text-xs ${
              sourceStatus.tone === 'error'
                ? 'border border-red-200 bg-red-50 text-red-700'
                : sourceStatus.tone === 'info'
                  ? 'border border-[#CFE2D7] bg-[#F2F7F4] text-[#2D5A44]'
                  : 'border border-[#F5E8C7] bg-[#FDF9EC] text-[#B57218]'
            }`}
          >
            {warningText}
          </div>
        )}
      </div>
    </section>
  );
};
