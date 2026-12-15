# Yuka — 多平台主题视频聚合与 AI 解析平台

基于 **FastAPI + PostgreSQL 16 + Redis/ARQ + React (Vite + Tailwind CSS)** 构建的现代化主题视频聚合网站：

- **主题优先聚合（Topic-First）**：每个主题独立维护包含规则组（支持 `AND`/`OR`）、排除关键词/正则、屏蔽作者、时长/播放门槛与专属 AI 总结指令，支持 **Dry-Run 规则试运行预览**。
- **多平台插件化扩展**：通过 `app/providers/` 统一接口与 `PlatformRegistry` 注册，默认完整实现 **B 站（WBI 签名、搜索、字幕抓取、Web 扫码登录 + RSA-OAEP 自动 Cookie Refresh）**，并已预留斗鱼等平台扩展入口。
- **字幕抓取与 AI 深度总结**：异步流水线提取带时间戳字幕，支持长字幕分段 Map-Reduce 总结、一句话看点、可点击直达秒数的高光时间轴与全站 `⌘K` 字幕全文检索。

## 快速启动

### 方式一：Docker Compose 全栈部署（直接拉取 GHCR 预构建镜像）

```bash
cp .env.example .env
# 编辑 .env 配置 YUKA_ADMIN_PASSWORD / YUKA_SECRET_KEY / YUKA_LLM_API_KEY
docker compose pull
docker compose up -d
```

镜像由 GitHub Actions 自动构建并发布到 GHCR：
- 后端镜像（供 `api` 与 `worker` 共用）：`ghcr.io/zuoa/yuka-backend:latest`
- 前端镜像（供 `web` 使用）：`ghcr.io/zuoa/yuka-web:latest`

启动后访问：
- 前端站点：`http://localhost:3000`
- 后端 OpenAPI 文档：`http://localhost:8000/docs`

### 方式二：本地开发模式（无需 Docker，默认使用 SQLite + 进程内后台任务）

```bash
# 1. 启动后端
cd backend
uv venv && source .venv/bin/activate
uv pip install -e ".[dev]"
uvicorn app.main:app --reload --port 8000

# 2. 启动前端（另开终端）
cd frontend
npm install
npm run dev
```

访问 `http://localhost:5173`，点击左下角「管理员登录」（默认密码 `admin123`，可通过 `YUKA_ADMIN_PASSWORD` 修改）：
1. 进入 **管理工作台 → 平台账号中心**，使用手机 B 站扫码登录（自动加密保存 Cookie 与 `refresh_token` 并每 12 小时自动续期）。
2. 进入 **主题与规则** 创建聚合主题、点击「立即同步」，即可在主题大厅和详情抽屉中浏览视频、AI 摘要与高光时间轴。

## 扩展新视频平台

1. 在 `backend/app/providers/<platform>/provider.py` 中继承 `BaseVideoProvider` 实现 `search_videos`、`build_deep_link` 及可选的 `fetch_subtitle` / 登录态保活方法。
2. 在 `backend/app/providers/registry.py` 中调用 `registry.register(...)` 注册即可。
3. 前端通过 `/api/platforms` 自动识别新平台名称、品牌色与支持能力。
