import React from 'react';
import {Composition} from 'remotion';
import {Explainer, TOTAL_FRAMES} from './Explainer';
import {OUTPUT} from './generated/meta';

// 时长 / 尺寸 / 帧率全部来自 projects/<项目>/project.json 派生的 meta.ts
export const Root: React.FC = () => (
  <Composition
    id="Explainer"
    component={Explainer}
    durationInFrames={TOTAL_FRAMES}
    fps={OUTPUT.fps}
    width={OUTPUT.width}
    height={OUTPUT.height}
  />
);
