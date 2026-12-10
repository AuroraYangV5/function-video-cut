import React, {useEffect, useRef, useState} from 'react';
import {Crosshair, Grid3x3, Pause, Play, Upload} from 'lucide-react';
import type {FocusRect, Scene, SourceInfo} from '../types/project';
import {clamp01, clampFrameTime, formatCoord} from '../utils/sceneMath';

interface VideoFocusStageProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  source: SourceInfo;
  scenes: Scene[];
  activeIndex: number;
  onFocusChange: (nextFocus: FocusRect) => void;
  onCaptureCurrentTime: (currentTime: number) => void;
  onUploadClick: () => void;
  hasProject: boolean;
}

/** 取景框可拖动的位置：四边各自独立，右下角同时改宽高 */
type ResizeEdge = 'n' | 's' | 'w' | 'e' | 'se';

type DragState =
  | {mode: 'draw'; startX: number; startY: number}
  | {mode: 'move'; startX: number; startY: number; boxX: number; boxY: number; boxW: number; boxH: number}
  | {
      mode: 'resize';
      edge: ResizeEdge;
      boxX: number;
      boxY: number;
      boxW: number;
      boxH: number;
    };

/** 取景框最小边长（归一化比例），避免拖成一条线后无法再操作 */
const MIN_BOX_SIZE = 0.02;

/**
 * 交互式视频取景舞台卡片：
 * 白色圆角主卡片内嵌暖灰取景舞台区与底部播放时间轴控制条
 */
export const VideoFocusStage: React.FC<VideoFocusStageProps> = ({
  videoRef,
  source,
  scenes,
  activeIndex,
  onFocusChange,
  onCaptureCurrentTime,
  onUploadClick,
  hasProject,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [drag, setDrag] = useState<DragState | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(source.duration || 0);

  const activeScene = scenes[activeIndex] || scenes[0];
  const focus = activeScene?.focus || {x: 0.19, y: 0.16, w: 0.62, h: 0.55};

  /**
   * 同步外部视频时长并绑定原生 video 播放事件
   */
  useEffect(() => {
    setVideoDuration(source.duration || 0);
  }, [source.duration]);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;

    const handleTimeUpdate = () => setCurrentTime(videoEl.currentTime || 0);
    const handleDurationChange = () => {
      if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
        setVideoDuration(videoEl.duration);
      }
    };
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);

    videoEl.addEventListener('timeupdate', handleTimeUpdate);
    videoEl.addEventListener('durationchange', handleDurationChange);
    videoEl.addEventListener('play', handlePlay);
    videoEl.addEventListener('pause', handlePause);

    return () => {
      videoEl.removeEventListener('timeupdate', handleTimeUpdate);
      videoEl.removeEventListener('durationchange', handleDurationChange);
      videoEl.removeEventListener('play', handlePlay);
      videoEl.removeEventListener('pause', handlePause);
    };
  }, [videoRef, source.preview]);

  /**
   * 将鼠标屏幕坐标转换为舞台内部 [0, 1] 归一化坐标
   */
  const getNormalizedPoint = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return {x: 0, y: 0};
    return {
      x: clamp01((clientX - rect.left) / rect.width),
      y: clamp01((clientY - rect.top) / rect.height),
    };
  };

  /**
   * 处理画布鼠标按下：识别四边/右下角缩放手柄、框内拖拽或空白区域重新拉框
   */
  const handleStageMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!source.preview) return;
    event.preventDefault();
    const point = getNormalizedPoint(event.clientX, event.clientY);

    // 手柄用 data-edge 标记拖拽方向，命中后只改对应的边
    const edge = (event.target as HTMLElement).dataset?.edge as ResizeEdge | undefined;
    if (edge) {
      setDrag({
        mode: 'resize',
        edge,
        boxX: focus.x,
        boxY: focus.y,
        boxW: focus.w,
        boxH: focus.h,
      });
      return;
    }

    const insideBox =
      point.x >= focus.x &&
      point.x <= focus.x + focus.w &&
      point.y >= focus.y &&
      point.y <= focus.y + focus.h;

    if (insideBox) {
      setDrag({
        mode: 'move',
        startX: point.x,
        startY: point.y,
        boxX: focus.x,
        boxY: focus.y,
        boxW: focus.w,
        boxH: focus.h,
      });
      return;
    }

    setDrag({mode: 'draw', startX: point.x, startY: point.y});
  };

  /**
   * 全局绑定 mousemove 与 mouseup，确保光标拖出画布边界也能平稳响应
   */
  useEffect(() => {
    if (!drag) return;

    const handleMouseMove = (event: MouseEvent) => {
      const point = getNormalizedPoint(event.clientX, event.clientY);

      if (drag.mode === 'draw') {
        const x = Math.min(drag.startX, point.x);
        const y = Math.min(drag.startY, point.y);
        const w = Math.max(MIN_BOX_SIZE, Math.abs(point.x - drag.startX));
        const h = Math.max(MIN_BOX_SIZE, Math.abs(point.y - drag.startY));
        onFocusChange({x, y, w, h});
      } else if (drag.mode === 'move') {
        const maxX = Math.max(0, 1 - drag.boxW);
        const maxY = Math.max(0, 1 - drag.boxH);
        const nextX = Math.min(maxX, clamp01(drag.boxX + point.x - drag.startX));
        const nextY = Math.min(maxY, clamp01(drag.boxY + point.y - drag.startY));
        onFocusChange({x: nextX, y: nextY, w: drag.boxW, h: drag.boxH});
      } else {
        // 拖哪条边就只改哪条边，对边保持不动
        const {edge, boxX, boxY, boxW, boxH} = drag;
        const right = boxX + boxW;
        const bottom = boxY + boxH;
        let x = boxX;
        let y = boxY;
        let w = boxW;
        let h = boxH;

        if (edge === 'w') {
          x = Math.max(0, Math.min(point.x, right - MIN_BOX_SIZE));
          w = right - x;
        } else if (edge === 'e') {
          w = Math.min(1 - boxX, Math.max(MIN_BOX_SIZE, point.x - boxX));
        } else if (edge === 'n') {
          y = Math.max(0, Math.min(point.y, bottom - MIN_BOX_SIZE));
          h = bottom - y;
        } else if (edge === 's') {
          h = Math.min(1 - boxY, Math.max(MIN_BOX_SIZE, point.y - boxY));
        } else {
          // 右下角：宽高同时调整
          w = Math.min(1 - boxX, Math.max(MIN_BOX_SIZE, point.x - boxX));
          h = Math.min(1 - boxY, Math.max(MIN_BOX_SIZE, point.y - boxY));
        }

        onFocusChange({x, y, w, h});
      }
    };

    const handleMouseUp = () => setDrag(null);

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [drag, onFocusChange]);

  /**
   * 切换预览视频播放与暂停
   */
  const togglePlayPause = () => {
    const videoEl = videoRef.current;
    if (!videoEl || !source.preview) return;
    if (videoEl.paused) {
      videoEl.play().catch(() => {});
    } else {
      videoEl.pause();
    }
  };

  /**
   * 拖动进度条时立即定位视频画面
   */
  const handleScrub = (nextTime: number) => {
    const safe = clampFrameTime(nextTime, videoDuration || source.duration || 60);
    setCurrentTime(safe);
    if (videoRef.current) {
      try {
        videoRef.current.currentTime = safe;
      } catch {
        // 忽略未就绪时寻址异常
      }
    }
  };

  const maxSeek = Math.max(1, (videoDuration || source.duration || 1) - 0.05);

  return (
    <div className="rounded-[24px] border border-[#E8E8E2] bg-white p-5 shadow-[0_1px_2px_rgba(20,30,24,0.03)]">
      {/* 内嵌取景画布舞台 */}
      <div
        ref={stageRef}
        onMouseDown={handleStageMouseDown}
        style={{aspectRatio: `${source.width || 16} / ${source.height || 9}`}}
        className={`relative w-full overflow-hidden rounded-[18px] select-none ${
          source.preview ? 'bg-[#121514] cursor-crosshair' : 'bg-[#F2F2ED]'
        }`}
      >
        {source.preview ? (
          <video
            ref={videoRef}
            src={source.preview}
            preload="auto"
            muted
            playsInline
            className="pointer-events-none block h-full w-full object-contain"
          />
        ) : (
          /* 空状态：与设计稿保持 1:1 的居中上传引导 */
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E6E6E0] bg-white text-[#35684F] shadow-xs">
              <Upload className="h-5 w-5" />
            </div>
            <div className="space-y-1.5">
              <p className="text-[15px] font-semibold text-[#1C201E]">
                上传视频后即可在此框选聚焦区域
              </p>
              <p className="text-xs text-[#6E7370]">
                支持拖拽框选每一步的画面重点，自动生成平滑运镜
              </p>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onUploadClick();
              }}
              className="mt-1 inline-flex h-10 items-center gap-1.5 rounded-full bg-[#35684F] px-6 text-xs font-semibold text-white transition-colors hover:bg-[#2B5741] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{hasProject ? '上传并替换原视频' : '上传视频新建项目'}</span>
            </button>
          </div>
        )}

        {/* 聚焦框选区与周边暗角遮罩 */}
        {source.preview && (
          <div
            style={{
              left: `${focus.x * 100}%`,
              top: `${focus.y * 100}%`,
              width: `${focus.w * 100}%`,
              height: `${focus.h * 100}%`,
              boxShadow: '0 0 0 9999px rgba(10, 18, 14, 0.45)',
            }}
            className="absolute border-2 border-[#3CA370] bg-[#3CA370]/[0.08] cursor-move"
          >
            <div className="pointer-events-none absolute -top-7 left-0 z-10 flex items-center gap-2 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-mono text-[#1C201E] shadow-sm border border-[#E2E2DC] whitespace-nowrap tabular-nums">
              <span className="font-semibold text-[#35684F]">第 {activeIndex + 1} 步</span>
              <span className="text-[#C8CAC4]">|</span>
              <span>
                {formatCoord(focus.x)}, {formatCoord(focus.y)} · {Math.round(focus.w * 100)}% ×{' '}
                {Math.round(focus.h * 100)}%
              </span>
            </div>

            <span className="pointer-events-none absolute -left-0.5 -top-0.5 h-2.5 w-2.5 border-l-2 border-t-2 border-white" />
            <span className="pointer-events-none absolute -right-0.5 -top-0.5 h-2.5 w-2.5 border-r-2 border-t-2 border-white" />
            <span className="pointer-events-none absolute -left-0.5 -bottom-0.5 h-2.5 w-2.5 border-b-2 border-l-2 border-white" />

            {/* 四条边独立手柄：拖哪条边只改哪条边，对边保持不动 */}
            <div
              data-edge="n"
              title="拖动调整上边"
              className="absolute z-10 -top-1 left-2 right-2 h-2 rounded-full cursor-ns-resize transition-colors hover:bg-white/55 active:bg-white/75"
            />
            <div
              data-edge="s"
              title="拖动调整下边"
              className="absolute z-10 -bottom-1 left-2 right-2 h-2 rounded-full cursor-ns-resize transition-colors hover:bg-white/55 active:bg-white/75"
            />
            <div
              data-edge="w"
              title="拖动调整左边"
              className="absolute z-10 -left-1 top-2 bottom-2 w-2 rounded-full cursor-ew-resize transition-colors hover:bg-white/55 active:bg-white/75"
            />
            <div
              data-edge="e"
              title="拖动调整右边"
              className="absolute z-10 -right-1 top-2 bottom-2 w-2 rounded-full cursor-ew-resize transition-colors hover:bg-white/55 active:bg-white/75"
            />

            {/* 右下角：同时调整宽高 */}
            <div
              data-edge="se"
              title="拖拽同时调整宽高"
              className="absolute z-10 -bottom-1.5 -right-1.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-[#35684F] cursor-nwse-resize shadow"
            />
          </div>
        )}

        {/* 十分网格辅助线：叠在取景框之上，避免被暗角遮罩压暗 */}
        {showGrid && source.preview && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              // 深色线做描边、浅色线做主体并错开 1px，亮画面和暗画面上都能看清
              backgroundImage: [
                'linear-gradient(to right, rgba(0,0,0,0.05) 1px, transparent 1px)',
                'linear-gradient(to bottom, rgba(0,0,0,0.05) 1px, transparent 1px)',
                'linear-gradient(to right, rgba(255,255,255,0.3) 1px, transparent 1px)',
                'linear-gradient(to bottom, rgba(255,255,255,0.3) 1px, transparent 1px)',
              ].join(','),
              backgroundSize: '10% 10%, 10% 10%, 10% 10%, 10% 10%',
              backgroundPosition: '1px 1px, 1px 1px, 0 0, 0 0',
            }}
          />
        )}
      </div>

      {/* 底部播放与时间轴控制条 */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!source.preview}
          onClick={togglePlayPause}
          title={isPlaying ? '暂停预览' : '播放预览'}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#F2F2ED] text-[#1C201E] transition-colors hover:bg-[#E7E7E0] disabled:opacity-60 cursor-pointer shrink-0"
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current ml-0.5" />}
        </button>

        <div className="flex flex-1 items-center gap-3 min-w-[180px]">
          <span className="w-10 text-right font-mono text-xs text-[#6E7370] tabular-nums shrink-0">
            {currentTime.toFixed(1)}s
          </span>
          <input
            type="range"
            aria-label="预览视频时间轴"
            min={0}
            max={maxSeek}
            step={0.05}
            disabled={!source.preview}
            value={Math.min(currentTime, maxSeek)}
            onChange={(e) => handleScrub(Number(e.target.value))}
            className="studio-slider flex-1 disabled:cursor-default"
          />
          <span className="w-11 font-mono text-xs text-[#6E7370] tabular-nums shrink-0">
            {(videoDuration || source.duration || 0).toFixed(1)}s
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!source.preview}
            onClick={() => onCaptureCurrentTime(currentTime)}
            title="将当前视频画面时刻设为本步取框时刻"
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#E9F0EC] px-3.5 text-xs font-medium text-[#2D5A44] transition-colors hover:bg-[#DCE7E1] disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>设为取框时刻</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGrid((prev) => !prev)}
            title={showGrid ? '隐藏辅助网格' : '显示辅助网格'}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showGrid
                ? 'bg-[#F2F2ED] text-[#5A5F5C] hover:bg-[#E7E7E0]'
                : 'border border-[#E5E5DF] bg-white text-[#8B908C] hover:text-[#1C201E]'
            }`}
          >
            <Grid3x3 className="h-3.5 w-3.5" />
            <span>网格</span>
          </button>
        </div>
      </div>
    </div>
  );
};
