# 产品宣传视频剪辑（Remotion 版）

把产品操作录屏加工成 **30 秒左右的讲解短视频**：原画面做模糊背景，关键步骤在对应时刻定格并放大到绿框里，配上按步骤切分的配音与字幕，最后把一张封面合成到视频首帧。

**一个产品 = 一个项目。** 每个项目各自一套源视频、取景参数、静帧产物、成品与封面，来回切换互不影响——不是"一次只能剪一条片子"的脚本。

整个工具由四部分组成：

- **一个本地网页**（`focus-picker.html`）：切项目 / 新建项目、可视化取景、改文案、选音色、增删步骤、换原视频、做封面、一键生成。
- **一条 Node 渲染流水线**（`update-and-render.mjs`）：探测源视频 → 抽静帧 → 合成旁白 → 校验产物 → 渲染 → 合成封面 → 写交付文件。
- **一个素材入口**（`import-video.mjs`）：任意视频进来，自动读参数、转预览、建项目或换片。
- **一个反向迁移脚本**（`migrate.mjs`）：把最早的单项目布局自动搬成多项目布局，幂等。

## 30 秒上手

```bash
cd ~/aurora/code/产品宣传视频剪辑/remotion
node serve-picker.mjs
```

浏览器会自动打开 `http://127.0.0.1:8899/focus-picker.html`。

- 给现有产品剪片：顶部选项目 → 拖时间轴定位 → 拖拽画框 → 改文案 / 选男女声 → 点「生成新视频」，约 20 秒后成品落到该项目目录。
- 开一个新产品的片子：点「＋ 新建项目」上传视频并起名（或 `node import-video.mjs <视频> --project <名称>`），页面自动刷新成新素材的默认步骤。
- 回去改老产品的片子：顶部下拉切回去，参数和成品都还在。

## 文档索引

| 文档 | 内容 | 适合谁看 |
|---|---|---|
| [01-需求与功能设计](01-需求与功能设计.md) | 产品目标、需求来源、功能清单、关键设计决策、已知限制 | 产品 / 需求方 |
| [02-快速启动](02-快速启动.md) | 环境要求、安装、启动、页面操作、产物位置 | 第一次用的人 |
| [03-生成参数说明](03-生成参数说明.md) | `project.json` / `scenes.json` 字段、产物指纹、时间/取框/绿框的计算规则 | 要调参或二次开发的人 |
| [04-技术架构与实现](04-技术架构与实现.md) | 模块职责、数据流、静帧模式、绿框算法、配音合成、封面三件套 | 维护代码的人 |
| [05-部署与故障排查](05-部署与故障排查.md) | 单机部署、迁移到新机器、团队共享、常见报错处理 | 部署 / 运维 |

## 目录结构

```
产品宣传视频剪辑/
└── remotion/                       # 工具本体
    ├── docs/                       # 本文档
    ├── focus-picker.html           # 取框器页面（唯一的 UI）
    ├── serve-picker.mjs            # 本地服务 + 项目 / 渲染 / 换片调度
    ├── update-and-render.mjs       # 渲染流水线（命令行入口）
    ├── import-video.mjs            # 新建项目 / 换原视频
    ├── migrate.mjs                 # 旧单项目布局 → 多项目布局（幂等）
    ├── lib/project.mjs             # 项目读写 / ffprobe / 校验 / 指纹 / 生成 meta
    ├── build-narration.py          # 旁白合成（Edge TTS）
    ├── compose-cover.mjs           # 封面 → 视频首帧
    ├── cover-embed.mjs             # 封面 → MP4 covr 原子
    ├── config/
    │   └── active.json             # 当前打开的项目
    ├── projects/                   # 每个产品一个目录
    │   └── 文档格式体检/
    │       ├── project.json        # 源视频 / 输出规格 / 交付文件名
    │       ├── scenes.json         # 每步取景与文案（1–30 步）
    │       ├── source.mov          # 源视频（不进 public，浏览器拿不到原片）
    │       ├── preview.mp4         # 取框器预览（自动转码）
    │       └── out/
    │           ├── base.mp4        # 干净母版（无封面）
    │           ├── final.mp4       # 成品（含首帧封面）
    │           ├── cover.png       # 封面图
    │           ├── deliver/        # 交付文件：<标题>_讲解.mp4 / <标题>_封面.png
    │           └── backup/         # 换片时旧源视频的备份
    ├── public/
    │   └── build/<buildId>/        # 静帧 + 旁白，按素材指纹存放（自动清理旧的）
    ├── voice_cache/                # TTS 缓存（按 音色+文案 哈希）
    ├── out/                        # 服务运行态：incoming/ 上传临时文件、trash/ 删除的项目
    └── src/
        ├── generated/meta.ts       # 自动生成的 Remotion 常量（勿手改）
        └── Explainer.tsx / Root.tsx
```

## 为什么换个视频不会错

`public/build/<buildId>/` 里的静帧，由「源视频 + 取框时刻 + 取景框 + 文案 + 音色 + 输出规格」算出的指纹命名。

- 换片 → 指纹变 → 新目录 → 旧截图不可能被引用
- 忘了重新生成就预览 → 目录不存在 → 直接报 `could not be found`，不会静默输出上一部片子的画面
- 只留最近 3 个产物目录，不会无限占盘

## 版本库里有什么、没什么

仓库只存**重新出片所需的最小集合**（27 个文件，约 360 KB）：

| 进库 | 说明 |
|---|---|
| `remotion/{src,lib,docs}`、`*.mjs`、`*.py`、`*.html` | 程序本体 |
| `projects/<项目>/project.json` + `scenes.json` | 参数全在这两个文件里 |
| `src/generated/meta.ts` | 编译必需（`tsc` / Remotion 打包要它），自动生成，勿手改 |

| 不进库 | 原因 |
|---|---|
| `projects/<项目>/source.*`、`preview.mp4` | 体积大（原片几十到上百 MB），且**删了就无法重出片** |
| `projects/<项目>/out/` | 母版 / 成品 / 封面 / 交付物，每次生成覆盖 |
| `public/build/` | 静帧与旁白，按指纹存放，改参数自动重抽 |
| `voice_cache/` | TTS 缓存，文案一改即失效，删了只是下次要联网重合成 |
| `config/active.json` | 当前打开哪个项目属于本地状态，不共享 |

所以**源视频必须自己备份**（网盘 / 移动硬盘 / Git LFS 都行，但别塞进普通 git 提交）。

新机器 clone 下来后：

```bash
cd remotion && npm install          # node_modules 不在库里
# 把源视频放回 projects/<项目>/source.mov
node import-video.mjs projects/<项目>/source.mov --project <项目> --keep-scenes   # 重建预览
node update-and-render.mjs          # 照原参数重出片
```

`config/active.json` 缺失会自动选第一个项目并回写指针；源视频缺失时页面会明确提示「请重新上传」，参数不会丢。

## 当前状态

- 项目：`文档格式体检`（9 步），多项目隔离已用第二个项目实测过，验证后归档在 `out/trash/`（可直接删）
- 「文档格式体检」输出：1280×720 / 30fps / **31.61s**（封面 1s + 正文 30.57s），指纹 `0cd004a2c82c`
- 步骤数：每个项目各自 1–30 步，时间线、旁白、总帧数全部自动派生
- 源视频：各项目独立保存，换任意视频只需上传或跑 `import-video.mjs`
- 依赖已随项目带上（`node_modules`），同机迁移无需重新安装
