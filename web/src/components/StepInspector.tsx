import React, {useState} from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Gauge,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Wand,
} from 'lucide-react';
import type {Scene, SourceInfo} from '../types/project';
import {
  calcTotalFrames,
  calcWinForFocus,
  clamp01,
  durForText,
  estimateTempo,
  formatAllScenesCode,
  formatCoord,
  formatSceneCodeLine,
  tempoRange,
} from '../utils/sceneMath';

interface StepInspectorProps {
  scenes: Scene[];
  activeIndex: number;
  source: SourceInfo;
  fps: number;
  configStatusText: string;
  onSelectStep: (index: number) => void;
  onAddStep: () => void;
  onDeleteStep: () => void;
  onUpdateActiveScene: (patch: Partial<Scene>, options?: {reflow?: boolean; seekTime?: number}) => void;
  onFitStepDur: () => void;
  onFitAllDurs: () => void;
  onResetStep: () => void;
}

type InspectorTab = 'params' | 'code';

/**
 * 右侧步骤参数检查器卡片：
 * 提供步骤切换网格、旁白字幕、时间与聚焦坐标精调以及代码导出视图
 */
export const StepInspector: React.FC<StepInspectorProps> = ({
  scenes,
  activeIndex,
  source,
  fps,
  configStatusText,
  onSelectStep,
  onAddStep,
  onDeleteStep,
  onUpdateActiveScene,
  onFitStepDur,
  onFitAllDurs,
  onResetStep,
}) => {
  const [tab, setTab] = useState<InspectorTab>('params');
  const [copyState, setCopyState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [exportDone, setExportDone] = useState(false);

  const activeScene = scenes[activeIndex] || scenes[0];
  const totalFramesCount = calcTotalFrames(scenes);
  const actualWin = activeScene ? calcWinForFocus(activeScene, source) : {w: 880, h: 520};
  const maxSeek = Math.max(1, (source.duration || 60) - 0.05);
  // 按文案反推出的建议时长，与当前值的差距就是该步被拉快或拖慢的量
  const suggestedDur = activeScene ? durForText(activeScene.text, fps) : 0;
  // 该步实际的配音倍速（与合成脚本同一算法），1.0 表示按自然语速读完
  const currentTempo = activeScene ? estimateTempo(activeScene.text, activeScene.dur, fps) : 1;
  const range = tempoRange(scenes, fps);
  const stepGap = suggestedDur - (activeScene?.dur || 0);
  // 与建议值差 4 帧以上（约 0.13s）才提示，避免为 1–2 帧的舍入差异报警
  const offBeat = Math.abs(stepGap) >= 4;

  /**
   * 复制全片 SCENES 数组文本到剪贴板，并在按钮内显示短时提示
   */
  const handleCopyAll = async () => {
    try {
      const text = formatAllScenesCode(scenes, source);
      await navigator.clipboard.writeText(text);
      setCopyState('ok');
      setTimeout(() => setCopyState('idle'), 1400);
    } catch {
      setCopyState('fail');
      setTimeout(() => setCopyState('idle'), 1600);
    }
  };

  /**
   * 将当前步骤数组序列化为 scenes.json 并触发本地下载
   */
  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(scenes, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'scenes.json';
    link.click();
    URL.revokeObjectURL(url);
    setExportDone(true);
    setTimeout(() => setExportDone(false), 1500);
  };

  if (!activeScene) return null;

  return (
    <aside className="flex flex-col rounded-[24px] border border-[#E8E8E2] bg-white p-5 shadow-[0_1px_2px_rgba(20,30,24,0.03)]">
      {/* 顶部标签页切换与累计时长 */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-full bg-[#F2F2ED] p-1">
          <button
            type="button"
            onClick={() => setTab('params')}
            className={`inline-flex h-7 items-center gap-1 rounded-full px-3.5 text-xs transition-all cursor-pointer whitespace-nowrap ${
              tab === 'params'
                ? 'bg-white font-medium text-[#1C201E] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'text-[#6E7370] hover:text-[#1C201E]'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>步骤参数</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('code')}
            className={`inline-flex h-7 items-center gap-1 rounded-full px-3.5 text-xs transition-all cursor-pointer whitespace-nowrap ${
              tab === 'code'
                ? 'bg-white font-medium text-[#1C201E] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'text-[#6E7370] hover:text-[#1C201E]'
            }`}
          >
            <Code2 className="h-3 w-3" />
            <span>代码与导出</span>
          </button>
        </div>

        <span className="font-mono text-xs text-[#6E7370] tabular-nums whitespace-nowrap">
          {scenes.length} 步 · {(totalFramesCount / 30).toFixed(1)}s
        </span>
      </div>

      {/* 步骤矩阵切换 */}
      <div className="mt-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-[#6E7370]">讲解步骤（点击切换）</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={scenes.length >= 30}
              onClick={onAddStep}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-[#E5E5DF] bg-[#F6F6F2] px-2.5 text-[11px] font-medium text-[#1C201E] transition-colors hover:bg-[#ECECE6] disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3 w-3" />
              <span>新增一步</span>
            </button>
            <button
              type="button"
              disabled={scenes.length <= 1}
              onClick={onDeleteStep}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-[#E5E5DF] bg-[#F6F6F2] px-2.5 text-[11px] font-medium text-[#6E7370] transition-colors hover:text-[#1C201E] hover:bg-[#ECECE6] disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-3 w-3" />
              <span>删除本步</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-2">
          {scenes.map((scene, index) => {
            const isActive = index === activeIndex;
            return (
              <button
                key={`${scene.step}-${index}`}
                type="button"
                title={scene.text || `第 ${index + 1} 步`}
                onClick={() => onSelectStep(index)}
                className={`h-9 rounded-full text-xs font-mono tabular-nums transition-all cursor-pointer ${
                  isActive
                    ? 'border-[1.5px] border-[#35684F] bg-[#EAF2ED] font-semibold text-[#28533E]'
                    : 'border border-transparent bg-[#F4F4F0] text-[#5C615E] hover:bg-[#EAEAE4] hover:text-[#1C201E]'
                }`}
              >
                {index + 1}
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'params' ? (
        <div className="mt-5 space-y-4">
          {/* 本步旁白与字幕 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="step-text" className="text-[#5C615E]">
                本步旁白与字幕（第 {activeIndex + 1} 步）
              </label>
              <span className="font-mono text-[11px] text-[#8A8F8C] tabular-nums">
                {activeScene.text.length}/60
              </span>
            </div>
            <textarea
              id="step-text"
              rows={3}
              maxLength={60}
              value={activeScene.text}
              onChange={(e) => onUpdateActiveScene({text: e.target.value})}
              placeholder="建议每步 12–18 字，简明介绍当前聚焦操作"
              className="w-full resize-y rounded-2xl border border-[#E6E6E0] bg-[#F4F4F0] px-4 py-3 text-[13px] leading-relaxed text-[#1C201E] transition-colors focus:border-[#35684F] focus:bg-white focus:outline-none"
            />
          </div>

          {/* 取框时刻与本步时长 */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="step-frametime" className="block text-xs text-[#5C615E]">
                取框时刻（秒）
              </label>
              <input
                id="step-frametime"
                type="number"
                step={0.1}
                min={0}
                max={Number(maxSeek.toFixed(2))}
                value={activeScene.frameTime}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onUpdateActiveScene({frameTime: val}, {seekTime: val});
                }}
                className="h-10 w-full rounded-full border border-[#E6E6E0] bg-[#F4F4F0] px-4 font-mono text-[13px] text-[#1C201E] tabular-nums focus:border-[#35684F] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="step-dur" className="block text-xs text-[#5C615E]">
                本步时长（帧）
              </label>
              <input
                id="step-dur"
                type="number"
                step={5}
                min={20}
                max={900}
                value={activeScene.dur}
                onChange={(e) => {
                  const nextDur = Math.max(20, Math.round(Number(e.target.value) || 100));
                  onUpdateActiveScene({dur: nextDur}, {reflow: true});
                }}
                className="h-10 w-full rounded-full border border-[#E6E6E0] bg-[#F4F4F0] px-4 font-mono text-[13px] text-[#1C201E] tabular-nums focus:border-[#35684F] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* 旁白语速：按文案反推每步时长，让全片语速回到一致 */}
          <div className="rounded-2xl bg-[#F4F4F0] p-3.5">
            <div className="flex items-start justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs text-[#5C615E]">
                <Gauge className="h-3.5 w-3.5" />
                <span>旁白语速</span>
              </span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  offBeat ? 'font-medium text-[#B87314]' : 'text-[#787D7A]'
                }`}
              >
                {currentTempo.toFixed(2)}x · 建议 {suggestedDur} 帧
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onFitStepDur}
                title={`把本步时长改为 ${suggestedDur} 帧（约 ${(suggestedDur / fps).toFixed(1)}s），使配音倍速回到 1.0`}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full border border-[#E5E5DF] bg-white px-3 text-[11px] font-medium text-[#5A5F5C] transition-colors hover:border-[#35684F] hover:text-[#28533E] cursor-pointer whitespace-nowrap"
              >
                <Wand className="h-3 w-3" />
                <span>本步按文案算</span>
              </button>
              <button
                type="button"
                onClick={onFitAllDurs}
                title="按每步文案重新分配全部时长，使各步语速一致"
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-[#EAF2ED] px-3 text-[11px] font-medium text-[#28533E] transition-colors hover:bg-[#DCE7E1] cursor-pointer whitespace-nowrap"
              >
                <Gauge className="h-3 w-3" />
                <span>全片对齐语速</span>
              </button>
            </div>

            <p className="mt-2 font-mono text-[11px] leading-relaxed text-[#8A8F8C] tabular-nums">
              当前 {activeScene.dur} 帧 ≈ {(activeScene.dur / Math.max(1, fps)).toFixed(1)}s；全片{' '}
              {range.min.toFixed(2)}–{range.max.toFixed(2)}x
              {range.spread >= 0.15 ? '（忽快忽慢）' : '（一致）'}
            </p>
          </div>

          {/* 聚焦框位置（0-1 比例） */}
          <div className="space-y-1.5">
            <span className="block text-xs text-[#5C615E]">聚焦框位置（0–1 比例）</span>
            <div className="grid grid-cols-4 gap-2">
              {(['x', 'y', 'w', 'h'] as const).map((key) => (
                <div key={key} className="space-y-1">
                  <label htmlFor={`focus-${key}`} className="block text-[11px] font-mono text-[#787D7A]">
                    {key.toUpperCase()}
                  </label>
                  <input
                    id={`focus-${key}`}
                    type="number"
                    step={0.001}
                    min={key === 'w' || key === 'h' ? 0.02 : 0}
                    max={1}
                    value={Number(formatCoord(activeScene.focus[key]))}
                    onChange={(e) => {
                      const val = clamp01(Number(e.target.value));
                      onUpdateActiveScene({
                        focus: {
                          ...activeScene.focus,
                          [key]: key === 'w' || key === 'h' ? Math.max(0.02, val) : val,
                        },
                      });
                    }}
                    className="h-9 w-full rounded-full border border-[#E6E6E0] bg-[#F4F4F0] px-3 font-mono text-xs text-[#1C201E] tabular-nums focus:border-[#35684F] focus:bg-white focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* 最大宽高限制与实际输出尺寸 */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="win-w" className="block text-xs text-[#5C615E]">
                  最大宽（像素）
                </label>
                <input
                  id="win-w"
                  type="number"
                  step={10}
                  min={120}
                  max={1920}
                  value={activeScene.win.w}
                  onChange={(e) =>
                    onUpdateActiveScene({
                      win: {...activeScene.win, w: Number(e.target.value) || 880},
                    })
                  }
                  className="h-10 w-full rounded-full border border-[#E6E6E0] bg-[#F4F4F0] px-4 font-mono text-[13px] text-[#1C201E] tabular-nums focus:border-[#35684F] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="win-h" className="block text-xs text-[#5C615E]">
                  最大高（像素）
                </label>
                <input
                  id="win-h"
                  type="number"
                  step={10}
                  min={120}
                  max={1080}
                  value={activeScene.win.h}
                  onChange={(e) =>
                    onUpdateActiveScene({
                      win: {...activeScene.win, h: Number(e.target.value) || 520},
                    })
                  }
                  className="h-10 w-full rounded-full border border-[#E6E6E0] bg-[#F4F4F0] px-4 font-mono text-[13px] text-[#1C201E] tabular-nums focus:border-[#35684F] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <p className="font-mono text-xs text-[#5C615E] tabular-nums">
              实际输出：{actualWin.w} × {actualWin.h}（比例 {(actualWin.w / Math.max(1, actualWin.h)).toFixed(2)}）
            </p>
          </div>

          {/* 底部状态与恢复按钮 */}
          <div className="flex items-center justify-between border-t border-[#ECECE6] pt-3.5">
            <span className="truncate text-xs text-[#787D7A] max-w-[200px]" title={configStatusText}>
              {configStatusText}
            </span>
            <button
              type="button"
              onClick={onResetStep}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E5E5DF] bg-[#F2F2ED] px-3.5 text-xs font-medium text-[#5A5F5C] transition-colors hover:bg-[#E7E7E0] hover:text-[#1C201E] cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>恢复本步原值</span>
            </button>
          </div>
        </div>
      ) : (
        /* 代码与导出视图 */
        <div className="mt-5 space-y-3.5">
          <div className="space-y-1.5">
            <span className="block text-xs text-[#5C615E]">当前步骤配置片段</span>
            <pre className="max-h-40 overflow-auto rounded-2xl border border-[#E6E6E0] bg-[#F6F6F2] p-3.5 font-mono text-[11px] leading-relaxed text-[#28533E] whitespace-pre-wrap break-all">
              {formatSceneCodeLine(activeScene, source)}
            </pre>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs text-[#5C615E]">完整时间线数组预览</span>
            <pre className="max-h-56 overflow-auto rounded-2xl border border-[#E6E6E0] bg-[#F6F6F2] p-3.5 font-mono text-[11px] leading-relaxed text-[#1C201E] whitespace-pre">
              {formatAllScenesCode(scenes, source)}
            </pre>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[#EAF2ED] px-4 text-xs font-medium text-[#28533E] transition-colors hover:bg-[#DCE7E1] cursor-pointer whitespace-nowrap"
            >
              {exportDone ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
              <span>{exportDone ? '已下载配置' : '导出配置文档'}</span>
            </button>

            <button
              type="button"
              onClick={handleCopyAll}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[#35684F] px-4 text-xs font-medium text-white transition-colors hover:bg-[#2B5741] cursor-pointer whitespace-nowrap"
            >
              {copyState === 'ok' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>
                {copyState === 'ok'
                  ? '已复制到剪贴板'
                  : copyState === 'fail'
                    ? '复制失败请手动复制'
                    : '复制全部参数'}
              </span>
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};
