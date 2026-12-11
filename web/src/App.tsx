import React, {useCallback, useEffect, useRef, useState} from 'react';
import {CoverDesignerModal} from './components/CoverDesignerModal';
import {HeaderBar} from './components/HeaderBar';
import {DeleteProjectModal, HelpModal, NewProjectModal, RenameProjectModal} from './components/ProjectModals';
import {RenderDock} from './components/RenderDock';
import {SourceBanner} from './components/SourceBanner';
import {StepInspector} from './components/StepInspector';
import {VideoFocusStage} from './components/VideoFocusStage';
import {
  deleteProject,
  fetchProjectDetail,
  fetchProjectScenes,
  fetchServiceStatus,
  renameProject,
  revealDeliverable,
  submitRenderJob,
  switchActiveProject,
  uploadSourceVideo,
} from './services/api';
import {
  BUILTIN_SCENES,
  type BuildInfo,
  type FocusRect,
  type ProjectSummary,
  type Scene,
  type SourceInfo,
} from './types/project';
import {calcTotalFrames, clampFrameTime, durForText, normalizeSceneItem, reflowBySpeech, reflowScenes} from './utils/sceneMath';

/**
 * 聚焦区域取框器主工作台应用组件：
 * 负责项目状态同步、源视频上传轮询、步骤编排与渲染流水线调度
 */
export default function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const newProjInputRef = useRef<HTMLInputElement | null>(null);
  const renderPollRef = useRef<number | null>(null);
  const importPollRef = useRef<number | null>(null);

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [projectTitle, setProjectTitle] = useState('载入中...');
  const [source, setSource] = useState<SourceInfo>({
    width: 1280,
    height: 720,
    duration: 55.5,
    fps: 30,
    exists: true,
    preview: null,
  });
  const [outputSpec, setOutputSpec] = useState({width: 1280, height: 720, fps: 30});
  const [buildInfo, setBuildInfo] = useState<BuildInfo | null>(null);

  const [defaultScenes, setDefaultScenes] = useState<Scene[]>(() => BUILTIN_SCENES.map(normalizeSceneItem));
  const [scenes, setScenes] = useState<Scene[]>(() => reflowScenes(BUILTIN_SCENES.map(normalizeSceneItem)));
  const [activeIndex, setActiveIndex] = useState(0);
  const [configStatusText, setConfigStatusText] = useState('正在读取配置...');
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const [sourceStatus, setSourceStatus] = useState<{text: string; tone: 'idle' | 'info' | 'error'}>({
    text: '',
    tone: 'idle',
  });
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);

  const [renderState, setRenderState] = useState<{
    running: boolean;
    done: boolean;
    error: string | null;
    startedAt: number;
    logs: string[];
    videoUrl: string | null;
  }>({
    running: false,
    done: false,
    error: null,
    startedAt: 0,
    logs: [],
    videoUrl: null,
  });

  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [renameModalOpen, setRenameModalOpen] = useState(false);
  const [pendingNewFile, setPendingNewFile] = useState<File | null>(null);

  /**
   * 停止后台定时器，避免组件卸载或切换项目时残留轮询
   */
  const clearAllPollers = useCallback(() => {
    if (renderPollRef.current) {
      window.clearInterval(renderPollRef.current);
      renderPollRef.current = null;
    }
    if (importPollRef.current) {
      window.clearInterval(importPollRef.current);
      importPollRef.current = null;
    }
  }, []);

  /**
   * 从服务端同步当前项目详情和对应步骤配置，并定位播放器画面
   */
  const loadWorkspace = useCallback(async () => {
    try {
      const detail = await fetchProjectDetail();
      setConnectionError(null);
      setProjects(detail.projects || []);

      if (!detail.slug) {
        setActiveSlug(null);
        setProjectTitle('还没有项目');
        setBuildInfo(null);
        setConfigStatusText('先上传一个视频新建项目');
        document.title = '聚焦区域取框器';
        return;
      }

      const nextSlug = detail.slug;
      const nextTitle = detail.title || nextSlug;
      setActiveSlug(nextSlug);
      setProjectTitle(nextTitle);
      setBuildInfo(detail.build || null);
      if (detail.output) setOutputSpec(detail.output);

      if (detail.source) {
        setSource({
          rel: detail.source.rel,
          width: detail.source.width || 1280,
          height: detail.source.height || 720,
          duration: detail.source.duration || 55.5,
          fps: detail.source.fps || 30,
          exists: detail.source.exists !== false,
          previewStale: detail.source.previewStale,
          preview: detail.source.preview || null,
        });
      }

      setRenderState((prev) => ({
        ...prev,
        videoUrl: detail.video || prev.videoUrl,
      }));
      document.title = `聚焦区域取框器 · ${nextTitle}`;

      // 拉取当前项目的 steps 配置
      try {
        const rawList = await fetchProjectScenes();
        if (Array.isArray(rawList) && rawList.length > 0) {
          const normalized = reflowScenes(rawList.map(normalizeSceneItem));
          setDefaultScenes(normalized.map((item) => ({...item, focus: {...item.focus}, win: {...item.win}})));
          setScenes(normalized);
          setActiveIndex((prev) => Math.min(prev, normalized.length - 1));
          setConfigStatusText(`已载入 ${normalized.length} 步参数`);
        }
      } catch (cfgErr) {
        setConfigStatusText(`未能读取项目参数：${(cfgErr as Error).message}`);
      }
    } catch (err) {
      setConnectionError(`无法连接本地服务（${(err as Error).message}），请确认服务端已运行。`);
    }
  }, []);

  /**
   * 根据 /api/status 返回体更新渲染与导入进度状态
   */
  const syncServiceStatus = useCallback(async () => {
    try {
      const st = await fetchServiceStatus();
      setConnectionError(null);

      setRenderState((prev) => ({
        running: st.running,
        done: st.done,
        error: st.error,
        startedAt: st.startedAt,
        logs: st.logs || [],
        videoUrl:
          st.done && activeSlug
            ? `/media/video?p=${encodeURIComponent(activeSlug)}&v=${Date.now()}`
            : prev.videoUrl,
      }));

      // 渲染成功结束时刷新项目状态并停止轮询
      if (!st.running && (st.done || st.error)) {
        if (renderPollRef.current) {
          window.clearInterval(renderPollRef.current);
          renderPollRef.current = null;
        }
        if (st.done) {
          loadWorkspace();
        }
      }

      return st;
    } catch {
      setConnectionError('无法连接本地服务，请检查服务进程是否正常运行。');
      return null;
    }
  }, [activeSlug, loadWorkspace]);

  /**
   * 轮询视频导入与转码状态，完成后自动重载工作台数据
   */
  const startImportPolling = useCallback(() => {
    if (importPollRef.current) window.clearInterval(importPollRef.current);
    setImporting(true);

    importPollRef.current = window.setInterval(async () => {
      try {
        const st = await fetchServiceStatus();
        if (st.importing) {
          const lastLog = st.importLogs.length > 0 ? st.importLogs[st.importLogs.length - 1] : '';
          setSourceStatus({text: `正在导入并转码预览... ${lastLog}`, tone: 'info'});
          return;
        }
        if (importPollRef.current) {
          window.clearInterval(importPollRef.current);
          importPollRef.current = null;
        }
        setImporting(false);
        setUploadPercent(null);

        if (st.importDone) {
          setSourceStatus({text: '导入完成，正在刷新项目参数...', tone: 'info'});
          await loadWorkspace();
          setSourceStatus({text: '', tone: 'idle'});
        } else if (st.importError) {
          setSourceStatus({text: st.importError, tone: 'error'});
        }
      } catch {
        if (importPollRef.current) {
          window.clearInterval(importPollRef.current);
          importPollRef.current = null;
        }
        setImporting(false);
        setUploadPercent(null);
        setSourceStatus({text: '无法连接服务，导入状态未知。', tone: 'error'});
      }
    }, 1200);
  }, [loadWorkspace]);

  /**
   * 首次挂载时初始化工作台数据并检查是否有进行中的后台任务
   */
  useEffect(() => {
    loadWorkspace();
    syncServiceStatus().then((st) => {
      if (st?.importing) {
        startImportPolling();
      } else if (st?.running && !renderPollRef.current) {
        renderPollRef.current = window.setInterval(syncServiceStatus, 1000);
      }
    });
    return () => clearAllPollers();
  }, [loadWorkspace, syncServiceStatus, startImportPolling, clearAllPollers]);

  /**
   * 选中步骤时同时将预览视频定位到该步的取框时刻
   */
  const handleSelectStep = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(index, scenes.length - 1));
      setActiveIndex(clamped);
      const targetScene = scenes[clamped];
      if (targetScene && videoRef.current) {
        try {
          videoRef.current.currentTime = clampFrameTime(targetScene.frameTime, source.duration);
        } catch {
          // 忽略视频未加载元数据时寻址异常
        }
      }
    },
    [scenes, source.duration],
  );

  /**
   * 更新当前步骤字段，支持按需重新计算时间线起止帧与定位预览视频
   */
  const handleUpdateActiveScene = useCallback(
    (patch: Partial<Scene>, options?: {reflow?: boolean; seekTime?: number}) => {
      setScenes((prev) => {
        const next = prev.map((item, idx) => (idx === activeIndex ? {...item, ...patch} : item));
        return options?.reflow ? reflowScenes(next) : next;
      });
      if (typeof options?.seekTime === 'number' && videoRef.current) {
        try {
          videoRef.current.currentTime = clampFrameTime(options.seekTime, source.duration);
        } catch {
          // 忽略未就绪时寻址异常
        }
      }
    },
    [activeIndex, source.duration],
  );

  /**
   * 更新当前步骤取景框矩形坐标
   */
  const handleFocusChange = useCallback(
    (nextFocus: FocusRect) => {
      handleUpdateActiveScene({focus: nextFocus});
    },
    [handleUpdateActiveScene],
  );

  /**
   * 将当前播放器暂停/播放画面时间设为本步取框时刻
   */
  const handleCaptureCurrentTime = useCallback(
    (timeSec: number) => {
      const safeTime = Number(clampFrameTime(timeSec, source.duration).toFixed(2));
      handleUpdateActiveScene({frameTime: safeTime});
    },
    [handleUpdateActiveScene, source.duration],
  );

  /**
   * 切换全片统一配音音色
   */
  const handleVoiceChangeAll = useCallback((voice: string) => {
    setScenes((prev) => prev.map((item) => ({...item, voice})));
  }, []);

  /**
   * 在当前步骤后插入新步骤并重排时间线
   */
  const handleAddStep = useCallback(() => {
    if (scenes.length >= 30) return;
    const current = scenes[activeIndex];
    const cloned: Scene = current
      ? {
          ...current,
          focus: {...current.focus},
          win: {...current.win},
          text: '新的一步',
          frameTime: Number(clampFrameTime((current.frameTime || 0) + 1, source.duration).toFixed(2)),
        }
      : normalizeSceneItem({text: '新的一步'}, scenes.length);

    const nextList = [...scenes];
    nextList.splice(activeIndex + 1, 0, cloned);
    const flowed = reflowScenes(nextList);
    setScenes(flowed);
    setActiveIndex(activeIndex + 1);
    if (videoRef.current) {
      try {
        videoRef.current.currentTime = clampFrameTime(cloned.frameTime, source.duration);
      } catch {
        // 忽略未就绪寻址
      }
    }
  }, [scenes, activeIndex, source.duration]);

  /**
   * 删除当前步骤并保持至少保留 1 步
   */
  const handleDeleteStep = useCallback(() => {
    if (scenes.length <= 1) return;
    const filtered = scenes.filter((_, idx) => idx !== activeIndex);
    const flowed = reflowScenes(filtered);
    const nextIdx = Math.max(0, Math.min(activeIndex, flowed.length - 1));
    setScenes(flowed);
    setActiveIndex(nextIdx);
  }, [scenes, activeIndex]);

  /**
   * 按本步文案反推时长：文案长就给更多时间，使该步配音倍速回到 1.0
   */
  const handleFitStepDur = useCallback(() => {
    const target = scenes[activeIndex];
    if (!target) return;
    const frameRate = outputSpec.fps > 0 ? outputSpec.fps : 30;
    const nextDur = durForText(target.text, frameRate);
    const before = target.dur;
    handleUpdateActiveScene({dur: nextDur}, {reflow: true});
    setConfigStatusText(
      `第 ${activeIndex + 1} 步按文案重算：${before} → ${nextDur} 帧（${(nextDur / frameRate).toFixed(1)}s）`,
    );
  }, [scenes, activeIndex, outputSpec.fps, handleUpdateActiveScene]);

  /**
   * 全片按文案重新分配时长，消除「字数多语速就快、字数少听着慢」的忽快忽慢
   */
  const handleFitAllDurs = useCallback(() => {
    const frameRate = outputSpec.fps > 0 ? outputSpec.fps : 30;
    const next = reflowBySpeech(scenes, frameRate);
    const changed = next.filter((item, idx) => item.dur !== scenes[idx]?.dur).length;
    setScenes(next);
    setConfigStatusText(
      `已按文案重排 ${next.length} 步（${changed} 步时长变化），总长 ${(calcTotalFrames(next) / frameRate).toFixed(1)}s`,
    );
  }, [scenes, outputSpec.fps]);

  /**
   * 将当前步骤恢复为载入配置时的原始参数
   */
  const handleResetStep = useCallback(() => {
    const origin = defaultScenes[activeIndex];
    if (!origin) return;
    setScenes((prev) => {
      const updated = prev.map((item, idx) =>
        idx === activeIndex
          ? {...origin, focus: {...origin.focus}, win: {...origin.win}}
          : item,
      );
      return reflowScenes(updated);
    });
    if (videoRef.current) {
      try {
        videoRef.current.currentTime = clampFrameTime(origin.frameTime, source.duration);
      } catch {
        // 忽略未就绪寻址
      }
    }
  }, [defaultScenes, activeIndex, source.duration]);

  /**
   * 切换激活项目并重新载入其配置与预览媒体
   */
  const handleSelectProject = async (slug: string) => {
    if (!slug || slug === activeSlug) return;
    if (renderState.running) {
      setSourceStatus({text: '正在生成视频，请等待完成后再切换项目。', tone: 'error'});
      return;
    }
    setSourceStatus({text: '正在切换项目...', tone: 'info'});
    try {
      await switchActiveProject(slug);
      setRenderState({
        running: false,
        done: false,
        error: null,
        startedAt: 0,
        logs: [],
        videoUrl: null,
      });
      await loadWorkspace();
      setSourceStatus({text: '', tone: 'idle'});
    } catch (err) {
      setSourceStatus({text: `切换项目失败：${(err as Error).message}`, tone: 'error'});
    }
  };

  /**
   * 上传视频文件执行新建项目或替换当前项目源视频
   */
  const startUpload = async (file: File, options: {isNew: boolean; projectName: string}) => {
    setSourceStatus({
      text: `正在上传 ${file.name}（${(file.size / 1048576).toFixed(1)} MB）...`,
      tone: 'info',
    });
    setUploadPercent(0);
    setImporting(true);
    try {
      await uploadSourceVideo({
        file,
        isNewProject: options.isNew,
        projectName: options.projectName,
        stepsCount: scenes.length || 9,
        onProgress: (loaded, total) => {
          const pct = Math.round((loaded / Math.max(1, total)) * 100);
          setUploadPercent(pct);
          setSourceStatus({
            text: `正在上传 ${pct}%（${(loaded / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB）`,
            tone: 'info',
          });
        },
      });
      setUploadPercent(100);
      setSourceStatus({text: '上传完成，正在转码预览并生成默认步骤...', tone: 'info'});
      startImportPolling();
    } catch (err) {
      setImporting(false);
      setUploadPercent(null);
      setSourceStatus({text: (err as Error).message, tone: 'error'});
    }
  };

  /**
   * 确认归档删除当前项目
   */
  const handleConfirmDeleteProject = async () => {
    if (!activeSlug) return;
    setDeleteModalOpen(false);
    try {
      await deleteProject(activeSlug);
      setRenderState((prev) => ({...prev, videoUrl: null, done: false, error: null}));
      await loadWorkspace();
    } catch (err) {
      setSourceStatus({text: `删除失败：${(err as Error).message}`, tone: 'error'});
    }
  };

  /**
   * 重命名当前项目：服务端会同步改标题与目录名，成功后重载工作台
   * 失败时把错误抛回弹窗，由弹窗就地展示，不关闭
   */
  const handleRenameProject = async (nextTitle: string) => {
    if (!activeSlug) return;
    const detail = await renameProject(activeSlug, nextTitle);
    // slug 变了，旧 slug 的媒体 URL 已失效，清掉等重载后重新取
    setRenderState((prev) => ({...prev, videoUrl: null}));
    setRenameModalOpen(false);
    await loadWorkspace();
    if (detail.slug) {
      setSourceStatus({text: `已重命名为「${nextTitle}」`, tone: 'info'});
      window.setTimeout(() => setSourceStatus({text: '', tone: 'idle'}), 2400);
    }
  };

  /**
   * 提交当前全套步骤参数并触发后台 Remotion 渲染
   */
  const handleRenderVideo = async () => {
    if (!activeSlug) return;
    setRenderState({
      running: true,
      done: false,
      error: null,
      startedAt: Date.now(),
      logs: ['已提交参数，等待渲染进程启动...'],
      videoUrl: null,
    });
    try {
      await submitRenderJob(activeSlug, scenes);
      if (renderPollRef.current) window.clearInterval(renderPollRef.current);
      renderPollRef.current = window.setInterval(syncServiceStatus, 1000);
      syncServiceStatus();
    } catch (err) {
      setRenderState((prev) => ({
        ...prev,
        running: false,
        error: (err as Error).message,
      }));
    }
  };

  // 避免未使用的 revealDeliverable 引入警告（该 API 已集成在 CoverDesignerModal 中）
  void revealDeliverable;

  const busy = importing || renderState.running;
  const showRenderDock =
    renderState.running ||
    renderState.done ||
    !!renderState.error ||
    !!renderState.videoUrl ||
    renderState.logs.length > 0;

  return (
    <div className="min-h-screen bg-[#F6F6F2] text-[#1C201E]">
      {/* 隐藏文件选择输入：分别处理替换原视频与新建项目 */}
      <input
        ref={replaceInputRef}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) {
            startUpload(file, {isNew: false, projectName: activeSlug || ''});
          }
        }}
      />
      <input
        ref={newProjInputRef}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) {
            setPendingNewFile(file);
          }
        }}
      />

      <HeaderBar
        projects={projects}
        activeSlug={activeSlug}
        currentVoice={scenes[activeIndex]?.voice || 'male'}
        busy={busy}
        onSelectProject={handleSelectProject}
        onVoiceChangeAll={handleVoiceChangeAll}
        onNewProjectClick={() => newProjInputRef.current?.click()}
        onOpenCover={() => setCoverModalOpen(true)}
        onOpenHelp={() => setHelpModalOpen(true)}
        onRender={handleRenderVideo}
        canRender={!!activeSlug && scenes.length > 0}
        renderRunning={renderState.running}
      />

      <main className="mx-auto max-w-[1440px] px-6 py-5">
        {/* 主工作台双栏布局：左侧状态卡与取景舞台 + 右侧齐平对齐的步骤参数检查器 */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_410px]">
          <div className="space-y-4 min-w-0">
            <SourceBanner
              title={projectTitle}
              slug={activeSlug}
              source={source}
              outputSpec={outputSpec}
              stepsCount={scenes.length}
              build={buildInfo}
              connectionError={connectionError}
              sourceStatus={sourceStatus}
              uploadPercent={uploadPercent}
              busy={busy}
              canDelete={projects.length > 1 && !!activeSlug}
              onReplaceVideoClick={() => replaceInputRef.current?.click()}
              onDeleteProjectClick={() => setDeleteModalOpen(true)}
              onRenameProjectClick={() => setRenameModalOpen(true)}
            />

            <VideoFocusStage
              videoRef={videoRef}
              source={source}
              scenes={scenes}
              activeIndex={activeIndex}
              onFocusChange={handleFocusChange}
              onCaptureCurrentTime={handleCaptureCurrentTime}
              onUploadClick={() =>
                activeSlug ? replaceInputRef.current?.click() : newProjInputRef.current?.click()
              }
              hasProject={!!activeSlug}
            />

            {showRenderDock && (
              <RenderDock
                running={renderState.running}
                done={renderState.done}
                error={renderState.error}
                startedAt={renderState.startedAt}
                logs={renderState.logs}
                videoUrl={renderState.videoUrl}
              />
            )}
          </div>

          <StepInspector
            scenes={scenes}
            activeIndex={activeIndex}
            source={source}
            fps={outputSpec.fps || 30}
            configStatusText={configStatusText}
            onSelectStep={handleSelectStep}
            onAddStep={handleAddStep}
            onDeleteStep={handleDeleteStep}
            onUpdateActiveScene={handleUpdateActiveScene}
            onFitStepDur={handleFitStepDur}
            onFitAllDurs={handleFitAllDurs}
            onResetStep={handleResetStep}
          />
        </div>
      </main>

      <CoverDesignerModal
        open={coverModalOpen}
        projectSlug={activeSlug}
        projectTitle={projectTitle}
        previewVideoUrl={source.preview}
        videoDuration={source.duration}
        initialFrameTime={scenes[activeIndex]?.frameTime ?? 0.8}
        onClose={() => setCoverModalOpen(false)}
        onCoverSaved={(videoUrl) => {
          if (videoUrl) {
            setRenderState((prev) => ({...prev, done: true, videoUrl}));
          }
          loadWorkspace();
        }}
      />

      <NewProjectModal
        open={!!pendingNewFile}
        defaultName={pendingNewFile ? pendingNewFile.name.replace(/\.[^.]+$/, '') : ''}
        fileName={pendingNewFile?.name || ''}
        onCancel={() => setPendingNewFile(null)}
        onConfirm={(name) => {
          const file = pendingNewFile;
          setPendingNewFile(null);
          if (file) {
            startUpload(file, {isNew: true, projectName: name});
          }
        }}
      />

      <DeleteProjectModal
        open={deleteModalOpen}
        projectTitle={projectTitle}
        onCancel={() => setDeleteModalOpen(false)}
        onConfirm={handleConfirmDeleteProject}
      />

      <RenameProjectModal
        open={renameModalOpen}
        currentTitle={projectTitle}
        onCancel={() => setRenameModalOpen(false)}
        onConfirm={handleRenameProject}
      />

      <HelpModal open={helpModalOpen} onClose={() => setHelpModalOpen(false)} />
    </div>
  );
}
