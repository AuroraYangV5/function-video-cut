import React from 'react';
import {
  ChevronDown,
  CircleHelp,
  Image as ImageIcon,
  Mic,
  Play,
  Plus,
  Scan,
} from 'lucide-react';
import type {ProjectSummary} from '../types/project';
import {VoiceDropdown} from './VoiceDropdown';

interface HeaderBarProps {
  projects: ProjectSummary[];
  activeSlug: string | null;
  currentVoice: string;
  busy: boolean;
  onSelectProject: (slug: string) => void;
  onVoiceChangeAll: (voice: string) => void;
  onNewProjectClick: () => void;
  onOpenCover: () => void;
  onOpenHelp: () => void;
  onRender: () => void;
  canRender: boolean;
  renderRunning: boolean;
}

/**
 * 顶部工作台导航栏：
 * 采用纯净浅色单行布局，包含品牌标识、项目切换、全片配音切换、新建项目及右侧核心操作按钮
 */
export const HeaderBar: React.FC<HeaderBarProps> = ({
  projects,
  activeSlug,
  currentVoice,
  busy,
  onSelectProject,
  onVoiceChangeAll,
  onNewProjectClick,
  onOpenCover,
  onOpenHelp,
  onRender,
  canRender,
  renderRunning,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-[#EAEAE4] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-6 py-2.5">
        {/* 左侧品牌区与项目/全局配音控制 */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EAF2ED] text-[#35684F]">
              <Scan className="h-4 w-4" />
            </div>
            <span className="text-[15px] font-semibold tracking-tight text-[#1C201E] whitespace-nowrap">
              聚焦区域取框器
            </span>
          </div>

          {/* 项目切换下拉胶囊 */}
          <div className="relative flex items-center ml-2">
            <select
              aria-label="切换当前项目"
              value={activeSlug || ''}
              disabled={busy || projects.length === 0}
              onChange={(e) => onSelectProject(e.target.value)}
              className="h-9 min-w-[200px] max-w-[280px] appearance-none rounded-full border border-[#E2E2DC] bg-white pl-4 pr-9 text-[13px] font-medium text-[#1C201E] transition-colors hover:border-[#C9CBC4] focus:border-[#35684F] focus:outline-none disabled:opacity-50 cursor-pointer"
            >
              {projects.length === 0 ? (
                <option value="">暂无项目</option>
              ) : (
                projects.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.title}（{item.steps}步{item.hasVideo ? '' : ' · 未生成'}）
                  </option>
                ))
              )}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3.5 h-3.5 w-3.5 text-[#6E7370]" />
          </div>

          <span className="h-5 w-px bg-[#E5E5DF] shrink-0" aria-hidden="true" />

          {/* 全片配音音色下拉：男声在前，默认男声 */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="flex items-center gap-1 text-xs text-[#6E7370] whitespace-nowrap">
              <Mic className="h-3 w-3" />
              全片配音
            </span>
            <VoiceDropdown
              value={currentVoice}
              onChange={onVoiceChangeAll}
              disabled={busy}
            />
          </div>

          {/* 新建项目按钮 */}
          <button
            type="button"
            disabled={busy}
            onClick={onNewProjectClick}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E6E6E0] bg-[#F5F5F1] px-4 text-xs font-medium text-[#4A4F4C] transition-colors hover:bg-[#ECECE6] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
            <span>新建项目</span>
          </button>
        </div>

        {/* 右侧操作按钮组 */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenHelp}
            className="inline-flex h-9 items-center gap-1.5 px-2.5 text-[13px] font-medium text-[#5C615E] transition-colors hover:text-[#1C201E] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CircleHelp className="h-4 w-4" />
            <span>使用说明</span>
          </button>

          <button
            type="button"
            disabled={!activeSlug}
            onClick={onOpenCover}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E5E5DF] bg-[#F3F3EE] px-4 text-[13px] font-medium text-[#3A3F3C] transition-colors hover:bg-[#E8E8E1] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>制作封面图</span>
          </button>

          <button
            type="button"
            disabled={!canRender || busy}
            onClick={onRender}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#35684F] px-5 text-[13px] font-semibold text-white transition-colors hover:bg-[#2B5741] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="h-3 w-3 fill-current" />
            <span>{renderRunning ? '正在生成视频...' : '生成新视频'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
