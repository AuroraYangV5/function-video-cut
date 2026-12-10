# 产品宣传视频剪辑（Remotion 版）

把产品操作录屏加工成 **30 秒左右的讲解短视频**：原画面做模糊背景，关键步骤在对应时刻定格并放大到绿框里，配上按步骤切分的配音与字幕，最后把一张封面合成到视频首帧。

**一个产品 = 一个项目。** 每个项目各自一套源视频、取景参数、静帧产物、成品与封面，来回切换互不影响——不是"一次只能剪一条片子"的脚本。

整个工具由四部分组成：

- **可视化网页工作台**（`web/src/`，构建到 `web/dist/`，保留 `focus-picker.html` 作静默回退）：切项目 / 新建项目、可视化取景、改文案、选全片配音音色、增删步骤、换原视频、做封面、一键生成。
- **Node 渲染流水线**（`update-and-render.mjs`）：探测源视频 → 抽静帧 → 合成旁白 → 校验产物 → 渲染 → 合成封面 → 写交付文件。
- **素材入口**（`import-video.mjs`）：任意视频进来，自动读参数、转预览、建项目或换片。
- **反向迁移脚本**（`migrate.mjs`）：把最早的单项目布局自动搬成多项目布局，幂等。

## 30 秒上手

```bash
cd <项目根目录>
npm run build      # 首次运行或修改 web/src 后构建前端产物到 web/dist/
npm run dev        # 等价于 node serve-picker.mjs（默认监听 3000 端口）
```

启动后在浏览器访问 `http://127.0.0.1:3000/`（或 `/focus-picker.html`）：

- 给现有产品剪片：顶部选项目 → 拖时间轴定位 → 拖拽画框 → 改文案 / 选全片配音 → 点「生成新视频」，约 20 秒后成品落到该项目目录的 `out/deliver/`。
- 开一个新产品的片子：点「新建项目」上传视频并起名（或 `node import-video.mjs <视频> --project <名称>`），页面自动刷新成新素材的默认步骤。
- 回去改老产品的片子：顶部下拉切回去，参数和成品都还在。

> **导出路径说明**：前端已升级为 React + Vite，但所有视频与封面导出位置保持不变——交付成品仍在 `projects/<项目名>/out/deliver/`，母版与成品仍在 `projects/<项目名>/out/`，静帧与旁白产物仍在 `public/build/<buildId>/`。

## 文档索引

| 文档 | 内容 | 适合谁看 |
|---|---|---|
| [01-需求与功能设计](docs/01-需求与功能设计.md) | 产品目标、需求来源、功能清单、关键设计决策、已知限制 | 产品 / 需求方 |
| [02-快速启动](docs/02-快速启动.md) | 环境要求、前端构建与启动、页面操作、产物导出位置 | 第一次用的人 |
| [03-生成参数说明](docs/03-生成参数说明.md) | `project.json` / `scenes.json` 字段、产物指纹、时间/取框/绿框的计算规则 | 要调参或二次开发的人 |
| [04-技术架构与实现](docs/04-技术架构与实现.md) | 前后端模块职责、数据流、静帧模式、绿框算法、配音合成、封面三件套 | 维护代码的人 |
| [05-部署与故障排查](docs/05-部署与故障排查.md) | 迁移拷贝清单、自检命令、常见报错处理 | 部署 / 运维 |

## 目录结构

```
<项目根目录>/
├── web/                            # React + Tailwind 前端源码（web/src/ -> web/dist/）
├── vite.config.ts                  # Vite 构建配置
├── focus-picker.html               # 旧版单文件回退页面（web/dist 缺失时使用）
├── docs/                           # 说明文档（01 ~ 05）
├── serve-picker.mjs                # 本地服务（端口 3000）+ 项目 / 渲染 / 换片调度
├── update-and-render.mjs           # 渲染流水线（命令行入口）
├── import-video.mjs                # 新建项目 / 换原视频
├── migrate.mjs                     # 旧单项目布局 → 多项目布局（幂等）
├── lib/project.mjs                 # 项目读写 / ffprobe / 校验 / 指纹 / 生成 meta
├── build-narration.py              # 旁白合成（Edge TTS）
├── compose-cover.mjs               # 封面 → 视频首帧
├── cover-embed.mjs                 # 封面 → MP4 covr 原子
├── config/
│   └── active.json                 # 当前打开的项目
├── projects/                       # 每个产品一个目录
│   └── 文档格式体检/
│       ├── project.json            # 源视频 / 输出规格 / 交付文件名
│       ├── scenes.json             # 每步取景与文案（1–30 步）
│       ├── source.mov              # 源视频（不进 public，浏览器拿不到原片）
│       ├── preview.mp4             # 取框器预览（自动转码）
│       └── out/
│           ├── base.mp4            # 干净母版（无封面）
│           ├── final.mp4           # 成品（含首帧封面）
│           ├── cover.png           # 封面图
│           ├── deliver/            # 交付文件：<标题>_讲解.mp4 / <标题>_封面.png
│           └── backup/             # 换片时旧源视频的备份
├── public/
│   └── build/<buildId>/            # 静帧 + 旁白，按素材指纹存放（自动清理旧的）
├── voice_cache/                    # TTS 缓存（按 音色+文案 哈希）
├── out/                            # 服务运行态：incoming/ 上传临时文件、trash/ 删除的项目
└── src/
    ├── generated/meta.ts           # 自动生成的 Remotion 常量（勿手改）
    └── Explainer.tsx / Root.tsx
```

## 为什么换个视频不会错

`public/build/<buildId>/` 里的静帧，由「源视频 + 取框时刻 + 取景框 + 文案 + 音色 + 输出规格」算出的指纹命名。

- 换片 → 指纹变 → 新目录 → 旧截图不可能被引用
- 忘了重新生成就预览 → 目录不存在 → 直接报 `could not be found`，不会静默输出上一部片子的画面
- 只留最近 3 个产物目录，不会无限占盘

## 版本库里有什么、没什么

| 进库 | 说明 |
|---|---|
| `src/`、`web/src/`、`lib/`、`docs/`、`*.mjs`、`*.py`、`*.html`、`vite.config.ts` | 前后端与渲染流水线源码 |
| `projects/<项目>/project.json` + `scenes.json` | 参数全在这两个文件里 |
| `src/generated/meta.ts` | 编译必需（`tsc` / Remotion 打包要它），自动生成，勿手改 |

| 不进库 | 原因 |
|---|---|
| `web/dist/`、`node_modules/` | 构建与依赖产物，执行 `npm install && npm run build` 即可生成 |
| `projects/<项目>/source.*`、`preview.mp4` | 体积大（原片几十到上百 MB），且**删了就无法重出片** |
| `projects/<项目>/out/` | 母版 / 成品 / 封面 / 交付物，每次生成覆盖 |
| `public/build/` | 静帧与旁白，按指纹存放，改参数自动重抽 |
| `voice_cache/` | TTS 缓存，文案一改即失效，删了只是下次要联网重合成 |
| `config/active.json` | 当前打开哪个项目属于本地状态，不共享 |

新机器拉取代码后：

```bash
npm install && npm run build
# 把源视频放回 projects/<项目>/source.mov
node import-video.mjs projects/<项目>/source.mov --project <项目> --keep-scenes
node update-and-render.mjs
```

`config/active.json` 缺失会自动选第一个项目并回写指针；源视频缺失时页面会明确提示「当前项目缺少源视频文件」，参数不会丢。
