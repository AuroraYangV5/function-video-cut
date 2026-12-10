import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Image as ImageIcon, Move, X} from 'lucide-react';
import {revealDeliverable, saveProjectCover} from '../services/api';
import type {CoverState} from '../types/project';
import {
  COVER_H,
  COVER_W,
  computeTextHitBox,
  getBackgroundImageInfo,
  renderCoverCanvas,
  type TextHandleBoxPct,
} from '../utils/coverCanvas';
import {clamp01, clampFrameTime} from '../utils/sceneMath';
import {CoverControlsPanel} from './CoverControlsPanel';

interface CoverDesignerModalProps {
  open: boolean;
  projectSlug: string | null;
  projectTitle: string;
  previewVideoUrl: string | null;
  videoDuration: number;
  initialFrameTime: number;
  onClose: () => void;
  onCoverSaved: (videoUrl: string | null, statusHint: string) => void;
}

type CoverDrag =
  | {mode: 'text'; px: number; py: number; tx: number; ty: number}
  | {mode: 'image'; px: number; py: number; ox: number; oy: number};

/**
 * 1280x720 封面设计器弹窗：
 * 采用浅色圆角工作台容器，支持视频抽帧 / 纯色背景 / 本地图片上传，
 * 支持鼠标拖拽图文、滚轮缩放、底衬与阴影控制，并可一键保存 PNG 与合成为成品视频首帧
 */
export const CoverDesignerModal: React.FC<CoverDesignerModalProps> = ({
  open,
  projectSlug,
  projectTitle,
  previewVideoUrl,
  videoDuration,
  initialFrameTime,
  onClose,
  onCoverSaved,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const dragRef = useRef<CoverDrag | null>(null);

  const [state, setState] = useState<CoverState>({
    source: 'frame',
    image: null,
    color: '#35684F',
    scale: 1,
    blur: 0,
    offsetX: 0.5,
    offsetY: 0.5,
    text: projectTitle || '',
    fontSize: 64,
    textColor: '#FFFFFF',
    textX: 0.5,
    textY: 0.5,
    backdrop: true,
    shadow: true,
  });

  const [frameTime, setFrameTime] = useState(0.8);
  const [uploadFileName, setUploadFileName] = useState('未选择图片文件');
  const [firstFrame, setFirstFrame] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusText, setStatusText] = useState(
    '保存时将自动下载到本地并写入项目，同时按需合成到成品首帧与封面元数据。',
  );
  const [savedLinks, setSavedLinks] = useState<{coverUrl: string; videoUrl: string | null} | null>(null);
  const [cursorStyle, setCursorStyle] = useState<'grab' | 'grabbing' | 'move'>('grab');
  const [textHandleBox, setTextHandleBox] = useState<TextHandleBoxPct | null>(null);

  /**
   * 完整重绘 1280x720 封面画布与虚线文字提示框
   */
  const drawCover = useCallback(
    (overrideState?: CoverState) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const boxPct = renderCoverCanvas({
        canvas,
        state: overrideState || state,
        videoEl: videoRef.current,
        hasPreviewVideo: !!previewVideoUrl,
      });
      setTextHandleBox(boxPct);
    },
    [previewVideoUrl, state],
  );

  /**
   * 从内置封面预览视频抓取当前帧为独立 Image 对象，确保静态绘制清晰无抖动
   */
  const captureVideoFrame = useCallback(() => {
    const videoEl = videoRef.current;
    if (!videoEl || videoEl.readyState < 2) return;
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    if (!vw || !vh) return;

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = vw;
    tempCanvas.height = vh;
    const tctx = tempCanvas.getContext('2d');
    if (!tctx) return;
    tctx.drawImage(videoEl, 0, 0, vw, vh);

    const img = new Image();
    img.onload = () => {
      setState((prev) => {
        const next = {...prev, image: img};
        drawCover(next);
        return next;
      });
    };
    img.src = tempCanvas.toDataURL('image/png');
  }, [drawCover]);

  /**
   * 弹窗打开时初始化标题、定位视频时刻并绘制首帧
   */
  useEffect(() => {
    if (!open) return;
    const targetTime = clampFrameTime(initialFrameTime || 0.8, videoDuration || 60);
    setFrameTime(targetTime);
    setState((prev) => ({
      ...prev,
      text: prev.text.trim() ? prev.text : projectTitle,
    }));

    const videoEl = videoRef.current;
    if (videoEl && videoEl.readyState >= 1) {
      try {
        videoEl.currentTime = targetTime;
      } catch {
        // 忽略未就绪时寻址异常
      }
    }
    if (videoEl && videoEl.readyState >= 2 && state.source === 'frame') {
      captureVideoFrame();
    }
  }, [open, initialFrameTime, videoDuration, projectTitle]);

  /**
   * 状态变化时即时刷新画布，并在关闭弹窗或按 Esc 时清理动画帧
   */
  useEffect(() => {
    if (open) drawCover();
  }, [open, state, drawCover]);

  useEffect(() => {
    if (!open) {
      if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  /**
   * 视频播放期间按帧刷新封面画布预览
   */
  const tickCoverVideo = useCallback(() => {
    const videoEl = videoRef.current;
    if (!videoEl || videoEl.paused) {
      rafRef.current = null;
      return;
    }
    setFrameTime(videoEl.currentTime || 0);
    drawCover();
    rafRef.current = requestAnimationFrame(tickCoverVideo);
  }, [drawCover]);

  /**
   * 切换封面预览视频播放/暂停
   */
  const handleTogglePlay = async () => {
    const videoEl = videoRef.current;
    if (!videoEl || state.source !== 'frame') return;
    if (videoEl.paused) {
      try {
        await videoEl.play();
        if (!rafRef.current) rafRef.current = requestAnimationFrame(tickCoverVideo);
      } catch (err) {
        setStatusText(`视频播放失败：${(err as Error).message}`);
      }
    } else {
      videoEl.pause();
    }
  };

  /**
   * 将指针屏幕坐标映射为 1280x720 画布内部坐标
   */
  const getCanvasPoint = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return {x: 0, y: 0};
    return {
      x: ((clientX - rect.left) / rect.width) * COVER_W,
      y: ((clientY - rect.top) / rect.height) * COVER_H,
    };
  };

  /**
   * 处理画布指针按下：判定拖拽文字位置还是平移背景画面
   */
  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(event.pointerId);
    const ctx = canvas.getContext('2d');
    const point = getCanvasPoint(event.clientX, event.clientY);
    const hit = ctx ? computeTextHitBox(ctx, state) : null;

    if (hit && point.x >= hit.x && point.x <= hit.x + hit.w && point.y >= hit.y && point.y <= hit.y + hit.h) {
      dragRef.current = {mode: 'text', px: point.x, py: point.y, tx: state.textX, ty: state.textY};
    } else {
      dragRef.current = {
        mode: 'image',
        px: point.x,
        py: point.y,
        ox: state.offsetX,
        oy: state.offsetY,
      };
    }
    setCursorStyle('grabbing');
  };

  /**
   * 处理画布指针移动：更新文字位置、背景偏移或悬停鼠标指针样式
   */
  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const point = getCanvasPoint(event.clientX, event.clientY);
    const drag = dragRef.current;

    if (!drag) {
      const ctx = canvas.getContext('2d');
      const hit = ctx ? computeTextHitBox(ctx, state) : null;
      const onText =
        !!hit && point.x >= hit.x && point.x <= hit.x + hit.w && point.y >= hit.y && point.y <= hit.y + hit.h;
      setCursorStyle(onText ? 'move' : 'grab');
      return;
    }

    if (drag.mode === 'text') {
      const nextX = clamp01(drag.tx + (point.x - drag.px) / COVER_W);
      const nextY = clamp01(drag.ty + (point.y - drag.py) / COVER_H);
      setState((prev) => ({...prev, textX: nextX, textY: nextY}));
    } else {
      const info = getBackgroundImageInfo(state, videoRef.current);
      if (info) {
        const maxOffsetX = Math.max(1, info.w - COVER_W);
        const maxOffsetY = Math.max(1, info.h - COVER_H);
        const nextOx = clamp01(drag.ox + (point.x - drag.px) / maxOffsetX);
        const nextOy = clamp01(drag.oy + (point.y - drag.py) / maxOffsetY);
        setState((prev) => ({...prev, offsetX: nextOx, offsetY: nextOy}));
      }
    }
  };

  /**
   * 结束拖拽并恢复画布指针形态
   */
  const handlePointerUp = () => {
    dragRef.current = null;
    setCursorStyle('grab');
  };

  /**
   * 滚轮缩放背景图片或视频帧
   */
  const handleWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    setState((prev) => ({
      ...prev,
      scale: Math.max(1, Math.min(3, prev.scale - event.deltaY * 0.001)),
    }));
  };

  /**
   * 处理本地封面图片上传
   */
  const handleUploadImage = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setUploadFileName(file.name);
      setState((prev) => ({
        ...prev,
        source: 'upload',
        image: img,
        scale: 1,
        offsetX: 0.5,
        offsetY: 0.5,
      }));
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      setStatusText('图片加载失败，请换一张常用格式图片');
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  /**
   * 导出 PNG 封面并提交服务端写入项目及合成首帧
   */
  const handleSaveCover = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawCover();

    const dataUrl = canvas.toDataURL('image/png');
    // 先触发浏览器本地下载保存一份 PNG
    const downloadLink = document.createElement('a');
    downloadLink.href = dataUrl;
    downloadLink.download = `${projectTitle || '封面'}_封面.png`;
    downloadLink.click();

    setSaving(true);
    setStatusText('已下载到本地目录，正在写入项目并合成视频封面...');
    try {
      const res = await saveProjectCover({
        dataUrl,
        firstFrame,
        project: projectSlug,
      });
      setSavedLinks({
        coverUrl: res.url,
        videoUrl: res.composed || res.embedded ? res.video : null,
      });

      if (res.composed) {
        if (firstFrame) {
          setStatusText('封面已保存并合成为视频首帧（时长 +1 秒），播放器与缩略图均已生效。');
          onCoverSaved(res.video, '视频首帧封面已更新，可直接预览确认。');
        } else {
          setStatusText('封面已保存，视频已恢复为无首帧封面的干净版本，仅保留元数据封面。');
          onCoverSaved(res.video, '视频已去掉首帧封面。');
        }
      } else {
        setStatusText(
          `封面已保存到项目，但未合成到视频：${res.composeError || '当前尚未生成成品视频，先点击「生成新视频」即可自动带上封面'}`,
        );
      }
    } catch (err) {
      setStatusText(`本地下载已完成，写入项目失败：${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  /**
   * 在系统文件管理器中定位保存的封面或视频文件
   */
  const handleReveal = async (target: 'cover' | 'video') => {
    try {
      const res = await revealDeliverable(target);
      setStatusText(`已在文件管理器中定位：${res.path}`);
    } catch (err) {
      setStatusText(`打开目录失败：${(err as Error).message}`);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-[1160px] flex-col overflow-hidden rounded-[24px] border border-[#E8E8E2] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部标题栏 */}
        <div className="flex items-center justify-between border-b border-[#ECECE6] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EAF2ED] text-[#35684F]">
              <ImageIcon className="h-4 w-4" />
            </div>
            <h2 className="text-[15px] font-semibold text-[#1C201E]">制作封面图</h2>
            <span className="rounded-full bg-[#F2F2ED] px-2.5 py-0.5 font-mono text-xs text-[#6E7370] tabular-nums">
              1280 × 720
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-[#E5E5DF] bg-[#F4F4F0] px-3.5 text-xs font-medium text-[#5C615E] transition-colors hover:bg-[#EAEAE4] hover:text-[#1C201E] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span>关闭</span>
          </button>
        </div>

        {/* 主体双栏编辑区 */}
        <div className="grid grid-cols-1 gap-5 overflow-auto p-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* 左侧 16:9 画布区 */}
          <div className="space-y-2.5 min-w-0">
            <div className="relative overflow-hidden rounded-[18px] border border-[#E6E6E0] bg-[#121514] leading-none">
              <canvas
                ref={canvasRef}
                width={COVER_W}
                height={COVER_H}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onWheel={handleWheel}
                style={{cursor: cursorStyle}}
                className="block h-auto w-full touch-none"
              />

              {textHandleBox && (
                <div
                  style={{
                    left: `${textHandleBox.leftPct}%`,
                    top: `${textHandleBox.topPct}%`,
                    width: `${textHandleBox.widthPct}%`,
                    height: `${textHandleBox.heightPct}%`,
                  }}
                  className="pointer-events-none absolute rounded-lg border border-dashed border-[#3CA370]"
                >
                  <span className="absolute -top-5 left-0 inline-flex items-center gap-1 rounded-t bg-[#35684F] px-2 py-0.5 text-[10px] font-semibold text-white whitespace-nowrap">
                    <Move className="h-2.5 w-2.5" />
                    <span>拖动文字</span>
                  </span>
                </div>
              )}
            </div>
            <p className="text-center text-xs text-[#787D7A]">
              画布内可拖拽背景调整构图、滚轮缩放比例、直接拖拽虚线框移动标题位置
            </p>
          </div>

          {/* 右侧参数控制区 */}
          <CoverControlsPanel
            state={state}
            setState={setState}
            videoRef={videoRef}
            previewVideoUrl={previewVideoUrl}
            videoDuration={videoDuration}
            frameTime={frameTime}
            setFrameTime={setFrameTime}
            uploadFileName={uploadFileName}
            firstFrame={firstFrame}
            setFirstFrame={setFirstFrame}
            saving={saving}
            statusText={statusText}
            savedLinks={savedLinks}
            onTogglePlay={handleTogglePlay}
            onCaptureFrame={captureVideoFrame}
            onUploadImage={handleUploadImage}
            onSaveCover={handleSaveCover}
            onReveal={handleReveal}
          />
        </div>
      </div>
    </div>
  );
};
