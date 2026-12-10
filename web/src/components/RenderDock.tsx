import React, {useEffect, useRef, useState} from 'react';
import {CheckCircle2, ChevronDown, ChevronUp, ExternalLink, Loader2, Terminal} from 'lucide-react';

interface RenderDockProps {
  running: boolean;
  done: boolean;
  error: string | null;
  startedAt: number;
  logs: string[];
  videoUrl: string | null;
}

/**
 * 渲染流水线状态与成片预览区：
 * 采用浅色圆角卡片展示渲染进度、流式构建日志及成品视频预览
 */
export const RenderDock: React.FC<RenderDockProps> = ({
  running,
  done,
  error,
  startedAt,
  logs,
  videoUrl,
}) => {
  const [showLogs, setShowLogs] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(1);
  const logBoxRef = useRef<HTMLPreElement | null>(null);

  /**
   * 渲染进行时每秒刷新已耗时秒数，并自动展开日志面板
   */
  useEffect(() => {
    if (!running) return;
    setShowLogs(true);
    const updateElapsed = () => {
      const start = startedAt || Date.now();
      setElapsedSec(Math.max(1, Math.round((Date.now() - start) / 1000)));
    };
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [running, startedAt]);

  /**
   * 日志更新时自动滚动到底部，便于追踪当前执行阶段
   */
  useEffect(() => {
    if (logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [logs]);

  return (
    <section className="rounded-[24px] border border-[#E8E8E2] bg-white p-5 shadow-[0_1px_2px_rgba(20,30,24,0.03)] space-y-3.5">
      {/* 渲染状态头 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          {running ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin text-[#35684F] shrink-0" />
              <span className="font-medium text-[#28533E] tabular-nums">
                正在生成视频，已运行 {elapsedSec}s（抽帧、旁白合成与渲染）
              </span>
            </>
          ) : error ? (
            <span className="font-medium text-red-700">生成失败：{error}</span>
          ) : done ? (
            <>
              <CheckCircle2 className="h-4 w-4 text-[#35684F] shrink-0" />
              <span className="font-medium text-[#28533E]">新视频已生成并同步到交付目录</span>
            </>
          ) : (
            <span className="text-[#6E7370]">
              调整完所有步骤后点击右上角「生成新视频」，完成后将在此直接预览成品
            </span>
          )}
        </div>

        {logs.length > 0 && (
          <button
            type="button"
            onClick={() => setShowLogs((prev) => !prev)}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-[#E5E5DF] bg-[#F4F4F0] px-3 text-[11px] font-medium text-[#5C615E] transition-colors hover:bg-[#EAEAE4] hover:text-[#1C201E] cursor-pointer"
          >
            <Terminal className="h-3 w-3" />
            <span>{showLogs ? '收起日志' : '查看日志'}</span>
            {showLogs ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        )}
      </div>

      {/* 渲染过程日志终端 */}
      {showLogs && logs.length > 0 && (
        <pre
          ref={logBoxRef}
          className="max-h-36 overflow-auto rounded-2xl border border-[#E6E6E0] bg-[#F6F6F2] p-3.5 font-mono text-[11px] leading-relaxed text-[#28533E] whitespace-pre-wrap break-all"
        >
          {logs.slice(-18).join('\n')}
        </pre>
      )}

      {/* 成片预览卡片 */}
      {videoUrl && (
        <div className="space-y-2.5 border-t border-[#ECECE6] pt-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#1C201E]">成品视频预览</span>
            <a
              href={videoUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#35684F] hover:text-[#28533E] hover:underline"
            >
              <span>在新窗口打开成品</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
          <video
            key={videoUrl}
            src={videoUrl}
            controls
            playsInline
            preload="metadata"
            className="w-full max-h-[340px] rounded-2xl border border-[#E6E6E0] bg-[#121514]"
          />
        </div>
      )}
    </section>
  );
};
