import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import {
  ASSET_DIR,
  OUTPUT,
  SCENES,
  SOURCE,
  TOTAL_FRAMES,
  type Rect,
  type Scene,
} from './generated/meta';

// 所有尺寸/时长都来自 projects/<slug>/ 派生的 meta.ts，换项目不用改本文件
const FPS = OUTPUT.fps;
const W = OUTPUT.width;
const H = OUTPUT.height;
export {TOTAL_FRAMES};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const lerpRect = (a: Rect, b: Rect, t: number): Rect => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  w: lerp(a.w, b.w, t),
  h: lerp(a.h, b.h, t),
});

const videoStyle: React.CSSProperties = {
  objectFit: 'cover',
};

// 静帧按产物指纹存放：public/build/<BUILD_ID>/stepNN.png。
// 换片或改参数后指纹变、新目录还没生成时，这里会直接拿不到图（报错而不是悄悄用旧截图）。
const frameFile = (scene: Scene) =>
  ASSET_DIR
    ? `${ASSET_DIR}/step${String(scene.step).padStart(2, '0')}.png`
    : `_missing_build_/step${String(scene.step).padStart(2, '0')}.png`;

const SceneView: React.FC<{scene: Scene; prev: Scene}> = ({scene, prev}) => {
  const frame = useCurrentFrame();
  const localDuration = scene.end - scene.start;

  // 16 帧贝塞尔缓入缓出：聚焦位置与窗口尺寸同步过渡，无抖动
  const p = interpolate(frame, [0, 16], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });

  const focus = lerpRect(prev.focus, scene.focus, p);
  const winW = lerp(prev.win.w, scene.win.w, p);
  const winH = lerp(prev.win.h, scene.win.h, p);
  const wx = (W - winW) / 2;
  const wy = (H - winH) / 2 - 16;

  // 静帧保留源视频原生分辨率（与录屏一致）。用 CSS background 精确定位，
  // focus 区域完整铺满绿框；高分辨率保证放大后依然清晰。
  const SW = SOURCE.width;
  const SH = SOURCE.height;
  const fx = focus.x * SW;
  const fy = focus.y * SH;
  const fw = focus.w * SW;
  const scale = winW / fw; // win 比例已与 focus 一致，宽高缩放倍数相同
  const bgSize = `${SW * scale}px ${SH * scale}px`;
  const bgPos = `${-fx * scale}px ${-fy * scale}px`;

  const subIn = interpolate(frame, [0, 8], [0, 1], {extrapolateRight: 'clamp'});
  const subOut = interpolate(frame, [localDuration - 8, localDuration], [1, 0], {
    extrapolateLeft: 'clamp',
  });
  const subtitleOpacity = Math.min(subIn, subOut);

  return (
    <>
      {/* 底层：原视频静帧背景 + 模糊 + 半透明遮罩 */}
      <Img
        src={staticFile(frameFile(scene))}
        style={{
          ...videoStyle,
          position: 'absolute',
          left: 0,
          top: 0,
          width: W,
          height: H,
          filter: 'blur(3px) saturate(0.9)',
          opacity: 0.5,
        }}
      />
      <AbsoluteFill style={{background: 'rgba(241,250,245,0.44)'}} />

      {/* 上层：清晰聚焦窗口，绿框尺寸随步骤变化 */}
      <div
        style={{
          position: 'absolute',
          left: wx,
          top: wy,
          width: winW,
          height: winH,
          borderRadius: 18,
          overflow: 'hidden',
          border: '3px solid #00B96B',
          boxShadow:
            '0 0 0 7px rgba(0,185,107,0.13), 0 26px 70px rgba(8,60,40,0.25)',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `url("${staticFile(frameFile(scene))}")`,
            backgroundRepeat: 'no-repeat',
            backgroundSize: bgSize,
            backgroundPosition: bgPos,
          }}
        />
      </div>

      {/* 底部步骤字幕 */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 34,
          display: 'flex',
          justifyContent: 'center',
          opacity: subtitleOpacity,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '11px 30px 11px 14px',
            borderRadius: 999,
            background: 'rgba(232,249,240,0.96)',
            border: '1px solid rgba(0,185,107,0.28)',
            boxShadow: '0 10px 30px rgba(8,60,40,0.12)',
          }}
        >
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: '50%',
              background: '#00B96B',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              fontWeight: 700,
            }}
          >
            {scene.step}
          </div>
          <div
            style={{
              fontSize: 30,
              fontWeight: 600,
              color: '#145A32',
              letterSpacing: 0.5,
              whiteSpace: 'nowrap',
            }}
          >
            {scene.text}
          </div>
        </div>
      </div>
    </>
  );
};

export const Explainer: React.FC = () => (
  <AbsoluteFill style={{background: '#F2FBF6'}}>
    <Audio src={staticFile(ASSET_DIR ? `${ASSET_DIR}/narration.wav` : '_missing_build_/narration.wav')} />
    {SCENES.map((scene, i) => (
      <Sequence key={i} from={scene.start} durationInFrames={scene.end - scene.start}>
        <SceneView scene={scene} prev={SCENES[i - 1] ?? scene} />
      </Sequence>
    ))}
  </AbsoluteFill>
);

// FPS 供 Root 之外的调试脚本引用
export const EXPLAINER_FPS = FPS;
