# Video Hub 视频中枢

本地视频创作工作台：素材入库 → 抖音竖屏一键成片 → 封面与导出。发布由你自己完成，工作台不会登录或上传到抖音。

本机部署默认开启口令（`VIDEO_HUB_AUTH_MODE=enforce`）。不要把无认证 API 暴露到公网或不可信网络。

## 主工作流

1. **素材**：yt-dlp 下载、本地高清上传、手动直播整场录制、AI 图片/视频。
2. **智能剪辑**：选一条素材库原片，本机按需转写后抽出多条短视频（字幕、封面、标题/话题/简介）。默认竖屏，也可以保持原视频比例。
3. **导出**：单条或整包下载；也可以入库后做横屏、竖屏、方形、字幕和封面套装。

## 页面

- 视频/图片素材库：质量分、素材卡、标题与内容搜索。
- 下载与灵感：视频走 yt-dlp，抖音在匿名失败后可以用本地 Cookie 再试一次，仍失败则走免 Cookie 备用链路。图文作品把原图存进图片素材库，可以逐张查看和下载；灵感库只存链接和笔记，不抓作者视频。
- 智能剪辑：一键出片。选一条素材库原片，可选写一句想留的内容，生成最多约 10 条竖屏短视频。竖屏成片用手机画幅预览；选「保持原视频比例」时按成片实际比例预览。可复制文案、下载单条或整包，或入库后走封面与导出。不自动发布。版式默认访谈式（跟着说话人裁成 9:16），也可以选满屏播客式或保持原视频比例。
- AI 素材：人物/场景/风格档案、一致性检查、morph、最多 10 个连续镜头批量生成。
- 封面与导出：封面/标题选择和整套下载。同一页可以切到「转动图」。
- 视频转动图：从素材库或本地上传选一段（最长 30 秒），导出 GIF 或体积更小的动态 WebP。GIF 用调色板，WebP 用 libwebp。进度、取消和重试在任务中心。
- 创作档案：人物、场景、风格、默认偏好与发音词典。
- 设置 → 系统：存储、日志和服务状态。
- 手动录制：整场收成一条视频，入库后做质量评分，并生成可阅读、可导出的内容分析文档。不会自动监控主播。

## AI 漫剧

- 创建项目时只选择集数；AI 根据每集剧情自主决定镜头数，并为每个镜头选择 4–12 秒时长。
- 图片与视频按 100 分制质检，默认 70 分合格（创建时可调整）；低于合格线会持续自动重试，直到合格或手动取消，不设置最大质量重试次数。
- 全部镜头图片合格后，整部作品的全部镜头视频同时提交生成，各自独立质检与重试。
- 项目详情支持单镜编辑提示词、参考照片和时长，也可按图片或视频阶段重试、取消单个镜头，不影响其他镜头。
- 任务中心每个漫剧项目只显示一个父任务；内部镜头及质量重试不会创建额外的全局任务，点击父任务进入对应漫剧详情。

## 本地开发

要求：Python 3.12、Node 20+、FFmpeg。

```bash
# 后端（在仓库根目录，让它能找到 engine/）
cd backend
uv venv --python 3.12
uv pip install -r requirements.txt
cd ..
VIDEO_HUB_AUTH_MODE=off PYTHONPATH=. backend/.venv/bin/uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000

# 前端
cd frontend
npm install
npm run dev
```

打开 http://127.0.0.1:5173/ 。前端把 `/api` 代理到 8000。

抖音一键出片在「智能剪辑」页：选原片，可选写一句想留的内容，点「生成抖音短视频」。进度按转写、选段、渲染、成片显示。没配文本模型时，选段改用口播密度，不会因为缺少 Key 整单失败；Key 无效或接口报错仍会失败，并在页面上写出原因。失败或取消后可以按同一条原片再试一次，任务中心里的下载和抖音成片也能重试。完成后点开成片。竖屏版式在手机画幅里预览；选了「保持原视频比例」则按成片实际比例预览。可以下载视频、封面和文案。不会自动发布。

中文口播走查在 `backend/tests/fixtures/zh_talk.mp3`（edge-tts 晓晓合成的四句中文，已放进仓库）。espeak-ng 的中文声线 Whisper 听不懂，所以不用它。日常测试不跑这条，需要时：

```bash
cd backend
VIDEO_HUB_AUTH_MODE=off VIDEO_HUB_RUN_E2E=1 VIDEO_HUB_WHISPER_MODEL=tiny PYTHONPATH=.. .venv/bin/python -m unittest tests.test_douyin_speech_e2e -v
```

它会核对转写里有「今天 / 结论 / 原因 / 最后」，字幕稿含「结论」，并导出横屏、竖屏、方形和带汉字的封面。`tests.test_main_workflows` 在普通测试里跑：yt-dlp 下载本机短片、本地上传、漫剧规划后取消、ffmpeg 整场录制。

转写不另起服务。`VIDEO_HUB_ASR_URL` 留空时，后端在这次任务里加载 faster-whisper，超过 300 秒会先抽音频再分段，避免整段波形进内存。取消成片任务时，抽音频的 ffmpeg 会一起停掉。失败或取消后，成片页可以按同一条原片再试一次。

## 主要配置

| 变量 | 默认 | 用途 |
|---|---|---|
| `VIDEO_HUB_DATA_DIR` | `../data` | 视频、封面、数据库、档案和导出 |
| `VIDEO_HUB_AI_BASE_URL` | `https://api.xiaomimimo.com/v1` | 文本模型 |
| `VIDEO_HUB_AI_API_KEY` | 无 | 文本模型 Key |
| `VIDEO_HUB_AI_MODEL` | `mimo-v2.5` | 文本模型名 |
| `VIDEO_HUB_VISION_BASE_URL` | 文本接口 | 视觉接口 |
| `VIDEO_HUB_VISION_API_KEY` | 文本 Key | 视觉 Key |
| `VIDEO_HUB_VISION_MODEL` | 无 | 视觉模型名；未配置时视觉检查标 unknown |
| `VIDEO_HUB_ASR_URL` | 无 | 可选的远端转写地址。留空则本机 faster-whisper 按需分段转写，不启动 8600 |
| `VIDEO_HUB_ASR_ENGINE` | `sensevoice` | 本机转写。`whisper` 才用下面的 faster-whisper。SenseVoice 加载失败不会改用 Whisper |
| `VIDEO_HUB_SENSEVOICE_DIR` | `data/models/sense-voice-zh-en-ja-ko-yue-2024-07-17` | 放 `model.int8.onnx` 和 `tokens.txt`。缺文件时从 sherpa-onnx 的公开发布包只抽出 int8 |
| `VIDEO_HUB_WHISPER_MODEL` | `small` | 仅当引擎是 whisper。模型名或本地目录。服务器上已有模型时可指到该目录 |
| `VIDEO_HUB_DOUYIN_MAX_CLIPS` | `10` | 一键成片最多条数，1–10。长原片大约每 70 秒一条，短片更少 |
| `VIDEO_HUB_DOUYIN_MIN_SECONDS` | `12` | 单条最短秒数 |
| `VIDEO_HUB_DOUYIN_MAX_SECONDS` | `60` | 单条最长秒数 |
| `VIDEO_HUB_DOUYIN_WIDTH` / `VIDEO_HUB_DOUYIN_HEIGHT` | `1080` / `1920` | 竖屏输出。内存紧时可改成 `720` / `1280` |
| `VIDEO_HUB_DOUYIN_FFMPEG_THREADS` | `1` | 单条编码线程，最大 2 |
| `VIDEO_HUB_RENDER_SLOTS` | `1` | 同时进行的重编码/转写路数，最大 2。内存宽裕再改成 2 |
| `AGNES_MEDIA_BASE_URL` | `https://api.agnes-ai.cn/v1` | AI 图片/视频 |
| `AGNES_IMAGE_MODEL` | `agnes-image-2.5-flash` | 图片模型 |
| `AGNES_VIDEO_MODEL` | `agnes-video-2.5-flash` | 视频模型 |
| `VIDEO_HUB_PUBLIC_BASE_URL` | `http://127.0.0.1:8000` | 外部模型可访问的参考图地址 |

AI 分析会把字幕、提示词和抽帧发送给配置的模型服务。不要把密钥写进源码；使用 `.env` 或页面 AI 模型设置。

## 性能（本机实测）

| 项目 | 优化前 | 优化后 |
|---|---|---|
| 后端 import | 第一次冷启动 2.22 秒，峰值约 59MB | 依赖已缓存后重复 import 0.33 秒。启动时收口中断的录制、理解和磁盘任务，并清掉超过 24 小时的临时文件 |
| 列出 400 条素材 | 平均 12.9 毫秒，SQL 读出整份理解 JSON | 平均 17 毫秒，400 条响应约 140KB，只有摘要，不含抽帧轨迹。来源、创建时间、录制状态加了索引 |
| 任务列表 | 平均 1.7 毫秒 | 平均 1.7 毫秒。重启后仍标着进行中的磁盘任务会改成失败 |
| 中文口播成片 | 6.5 秒，峰值约 66MB（whisper tiny，模型已在缓存） | 同样的路径。磁盘剩余不足 512MB 时渲染和导出会直接拒绝 |
| 前端首屏 JS | react 161KB + 图标包 121KB + 入口 85KB，合计约 367KB | react 161KB + 入口 152KB，合计约 313KB。图标按页面拆开，不再先下一整包 |

## 测试

```bash
cd backend
VIDEO_HUB_AUTH_MODE=off PYTHONPATH=.. .venv/bin/python -m unittest discover -s tests -v

cd ../frontend
npm run typecheck
npm run lint
npm run build
```

GitHub Actions 跑 `ruff check`、上面的单元测试，以及前端 `tsc --noEmit`、eslint 和构建。外部模型在单元测试中使用本地假服务。真实生成质量仍需观看/试听确认，不能把自动分数当作审美证明。

## 数据与迁移

数据库、档案、理解、分镜、导出均保存在 `data/`。旧 Narrato 成片只通过以下幂等脚本迁移成功文件，不迁任务状态、不删除历史媒体：

```bash
cd backend
.venv/bin/python scripts/migrate_legacy.py
```

报告：`data/migrations/latest-legacy-report.json`。自动扫描只导入 `quality_report.json` 中 `passed=true` 的成片。

## 部署

```bash
./deploy.sh
```

默认部署到 `root@39.105.112.189:/opt/video-hub`，可用 `SERVER_USER`、`SERVER_IP` 覆盖。脚本运行测试和前端构建，再同步代码、安装依赖、执行迁移、只启动 `video-hub-backend`，并停用 `narrato-engine`、`narrato-preview`、`narrato-asr`、`video-hub-edit-narrate`。Nginx 只反代 `/api/`。

同步排除 `.env`、数据库、媒体、模型和整个 `narratoai/` 目录，避免 `--delete` 清掉服务器上还留着的旧成片。配置备份在 `/opt/video-hub-backups/<时间戳>`。这些目录里的旧媒体不会删除。迁移脚本仍读取 `narratoai/storage/tasks`（或 `VIDEO_HUB_NARRATO_TASKS_DIR`）。

Docker Compose 只有 `backend` 和 `web`。镜像里带上 `engine/` 和后端。生产机用的是 systemd，不是 Compose。封面与导出在后端进程内完成，不再调用独立的 Narrato 解释器。

若 `/opt/video-hub/.env` 里还有 `VIDEO_HUB_ASR_URL=http://127.0.0.1:8600/...`，部署脚本会删掉这一行，否则后端还会去连已经停掉的 ASR。指向其他主机的 `VIDEO_HUB_ASR_URL` 会保留。内存紧时可以在 `.env` 加 `VIDEO_HUB_DOUYIN_WIDTH=720` 和 `VIDEO_HUB_DOUYIN_HEIGHT=1280`，不必改仓库默认值。

## 已移除的旧链路

仓库里不再包含这些目录和入口。服务器上已有的 `narratoai/storage` 仍由部署脚本原样保留，只给迁移脚本读，不会再启动。

- `narratoai/` 源码、`edit-narrate/` 旁路、`browser-use-demo/`、`services/asr`、`services/subtitle-preview`。
- 常驻解说引擎（8601）、共享 ASR（8600）、字幕预览（8502）。转写改到后端进程内按需执行。
- 旧 NarratoAI 自动解说引擎已移除；当前工作台的 `/narrate`（`/api/narrate/tasks`）仅保留基于素材原声的口播文稿审核与渲染，旧地址 `/narrato` 跳转到 `/narrate`。
- 旧 Streamlit 与 `legacy-tasks` 页面/API。
- 浏览器自动发布、扫码登录、短信验证码和平台账号页；发布替换为“封面与导出”。
- 主播监控自动开录；保留手动录制。
- 作者主页抓取；替换为只存链接和笔记的灵感库。
- 抖音/快手手写 HTML 下载器；下载只保留 yt-dlp 与本地上传。
- 解说用人声（edge-tts）。当前成片直接用原片口播，不再合成旁白。
