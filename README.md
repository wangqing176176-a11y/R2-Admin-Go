# QingDock-统一云存储与文件协作平台

QingDock 是一个支持 **Cloudflare R2 与多种云存储** 的文件管理面板，用于统一完成文件管理、分享、预览、团队协作和权限控制。

项目适合个人图床、静态资源管理、小团队文件协作，也可以作为一个可部署在 Cloudflare Pages 上的 R2 管理后台。

## 当前定位

- **前端与接口**：Next.js App Router + Edge Route Handlers
- **部署方式**：Cloudflare Pages + `next-on-pages`
- **账号体系**：Supabase Auth
- **业务数据**：Supabase Postgres / REST
- **存储平台**：Cloudflare R2、S3 对象存储、WebDAV、OneDrive、Dropbox
- **权限模型**：团队 + RBAC + 成员级权限覆盖
- **连接配置**：支持多平台、多存储桶和多个服务器目录

## 功能总览

### 账号与合规入口

- 邮箱验证码注册、登录、退出登录
- 忘记密码与邮箱恢复流程
- 会话保存、会话恢复、临时会话模式
- 修改个人资料、修改密码
- 注销账号和相关业务数据清理
- 登录页内置服务条款、隐私政策、免责声明与第三方预览说明

### 存储连接管理

- 每个账号/团队可添加多个存储连接
- 新增、编辑、删除存储连接配置
- 设置默认桶
- 支持公开访问域名、自定义域名和传输模式配置
- 支持混用 R2、S3 对象存储、WebDAV、OneDrive 与 Dropbox
- 存储连接校验与中文错误提示
- Access Key、密码和 OAuth 令牌均在服务端加密保存

### 文件管理

- 文件夹浏览、面包屑导航、列表/网格视图
- 文件类型图标、文件详情面板、路径与元数据展示
- 新建文件夹
- 文件/文件夹重命名、移动、复制
- 单选、多选和批量移动/复制/删除
- 全局搜索
- 文件夹占用量统计
- 排序、分页、移动端抽屉/底部面板适配

### 上传与下载

- 单文件上传
- 文件夹上传入口
- 大文件分片上传
- 上传队列、暂停、继续、取消
- 断点续传状态保留
- 自动 / R2 直连预签名 / Pages 代理传输模式
- 文件下载、代理下载和短时路由令牌
- 上传、下载、删除、移动、复制等关键操作写入审计日志

### 预览能力

- 图片、音频、视频、PDF、文本/代码预览
- 压缩包内的 DOC/DOCX、XLS/XLSX、PPT/PPTX 可通过 ZIZIYI Office 在浏览器内只读预览
- 音频播放器和 ArtPlayer 视频播放器
- 不适合网页解码的媒体文件可引导使用本地播放器打开
- 系统默认安全预览：PDF.js（PDF）、Viewer.js（图片）、JSZip（ZIP）、Online 3D Viewer（3D）、mLightCAD（DWG/DXF/DWT）
- 团队管理员可一键切换“效果最佳 / 本地安全”预设，也可分别配置 Office、设计文件和 XMind 的预览源
- 系统默认模式不支持的格式直接不预览，不会把文件交给第三方平台
- 独立 CAD 预览页：`/cad-viewer`
- 预览提示会说明第三方服务来源和敏感文件风险

### 收藏夹与回收站

- 文件/文件夹收藏
- 收藏夹独立视图
- 删除默认进入回收站
- 回收站列表、恢复、批量恢复
- 管理员/超级管理员可永久删除或清空回收站
- 回收站对象会从普通文件列表和搜索中隐藏

### 分享能力

- 文件和文件夹分享
- 分享有效期：永久、1 天、7 天、30 天等
- 可选提取码
- 分享备注
- 分享链接复制、系统分享面板、二维码预览/保存
- 分享管理：查看、复制、停用、清理已停用/已过期分享
- 公共分享页 `/s/[code]` 支持：
  - 提取码解锁
  - 文件夹浏览
  - 在线预览
  - 文件下载
  - 过期/停用状态提示
- 加密目录内默认禁止创建分享

### 文件夹访问保护

- 密码保护、指定成员、指定成员 + 密码三种模式
- 按团队角色或具体成员授权
- 可向无权成员隐藏文件夹，列表、搜索、收藏和回收站同步过滤
- 密码模式中，未输入密码的授权成员仍可看到文件夹并解锁；隐藏仅针对身份无权的成员
- 创建者和当前设置者保留访问资格，管理员管理策略不自动绕过内容访问限制
- 保留现有密码；新密码支持 8–128 位字符，密码输入留空可保留旧密码
- 解锁授权绑定成员、团队、策略版本和有效期，修改策略后旧授权失效
- 受保护文件通过本地代理访问，重新核验当前权限；旧公开地址和已签发的 R2 直链不在应用的撤销范围内
- 移动、复制及恢复文件夹时保留保护；回收期间原路径的保护继续生效
- 当前不支持嵌套配置；文件夹策略只能收紧已有 RBAC 权限

这是应用层访问控制，不会对 R2 中的文件内容进行重新加密。私有资料应使用未开放公共访问的存储桶。

### 团队、权限与平台视图

- 三角色：`super_admin` / `admin` / `member`
- 自动创建个人团队
- 团队名称修改
- 团队成员列表、添加成员、启用/禁用成员、移除成员
- 成员角色调整
- 成员级权限覆盖，可单独授权或禁用某项能力
- 成员权限申请与管理员审批
- 已批准申请记录清理
- Excel 模板下载与成员批量导入
- 超级管理员跨团队平台摘要：团队数、成员数、桶数、待审批数等

### 登录公告

- 入口：左侧「系统设置」→「登录公告」，沿用 `team.member.manage` 管理权限，仅管理当前团队的公告
- 富文本正文：加粗、斜体、下划线、字号、颜色、对齐、列表、撤销/重做；支持预览、草稿和发布
- 每次登录、每个版本首次显示、每天首次显示；可指定角色或具体成员，配置有效时间与显示优先级
- 可要求成员勾选并确认已读；阅读记录按用户和版本保存，管理员可查看当前接收范围的展示与确认状态
- 支持简体中文、英文、繁体中文、日文、德文和俄文正文，未填写的语言回退到默认语言；编辑正文不会自动翻译用户输入
- 发布新版本会重新提醒；每次登录模式使用 Supabase 登录会话区分登录，刷新访问令牌不会重复弹出已确认的同版本公告

### 审计日志

- 记录上传、下载、重命名、移动、复制、回收、恢复、永久删除、收藏、分享、桶管理等操作
- 支持按桶、动作、成员、时间范围筛选
- 支持清理指定记录或清理团队记录
- 审计日志只对管理员/超级管理员开放

## 技术栈

- **Framework**: Next.js 16 / React 19 / TypeScript
- **UI**: Tailwind CSS 4 / Lucide Icons
- **Auth & DB**: Supabase Auth + Postgres + REST
- **Storage**: R2 / S3-compatible / WebDAV / Microsoft Graph / Dropbox API
- **Preview**: PDF.js / Viewer.js / JSZip / Online 3D Viewer / ArtPlayer / mLightCAD / Microsoft Office Online / Photopea / XMind Embed Viewer
- **Deploy**: Cloudflare Pages + `@cloudflare/next-on-pages`

## 项目结构

```text
app/
  page.tsx                 # 主控制台
  s/page.tsx               # 公共分享页入口
  s/[code]/route.ts        # 分享短链跳转
  cad-viewer/page.tsx      # CAD 预览页
  api/[...path]/route.ts   # API 路由分发

components/
  *Preview*                # 音频、视频、Office、文本、本地播放器等预览组件

lib/
  api-routes/              # API 实现：桶、文件、分享、团队、回收站、审计等
  access-control.ts        # 团队 / RBAC / 权限上下文
  user-buckets.ts          # 用户桶配置与凭据解析
  r2-s3.ts                 # R2 S3 请求封装
  shares.ts                # 分享业务
  file-marks.ts            # 收藏夹与回收站业务
  folder-locks.ts          # 文件夹加密业务
  audit-logs.ts            # 审计日志写入
  crypto.ts                # 凭据加密与短时令牌
  supabase.ts              # Supabase REST/Auth 封装

supabase/
  *.sql                    # 数据库初始化脚本
```

## 本地开发

### 环境要求

- Node.js `22+`
- npm
- 一个 Supabase 项目
- 至少一个 Cloudflare R2 存储桶

### 安装依赖

```bash
npm install
```

### 配置环境变量

本地创建 `.env.local`：

```bash
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...

CREDENTIALS_ENCRYPTION_KEY=请使用足够长的随机字符串
ROUTE_TOKEN_SECRET=请使用另一个足够长的随机字符串

# 可选：逗号分隔。未配置时会使用代码中的默认超级管理员邮箱。
SUPER_ADMIN_EMAILS=you@example.com

# 可选：第三方预览服务（仅团队启用第三方预览源时使用）
NEXT_PUBLIC_PHOTOPEA_URL=https://www.photopea.com
NEXT_PUBLIC_MLIGHTCAD_VIEWER_URL=/cad-viewer
NEXT_PUBLIC_MLIGHTCAD_URL_PARAM=url
NEXT_PUBLIC_MLIGHTCAD_DATA_BASE_URL=/assets/cad-data

# 可选：云盘一键登录。回调地址统一为 http://localhost:3000/api/storage-oauth
STORAGE_OAUTH_REDIRECT_BASE_URL=http://localhost:3000
ONEDRIVE_OAUTH_CLIENT_ID=...
ONEDRIVE_OAUTH_CLIENT_SECRET=...
ONEDRIVE_OAUTH_TENANT_ID=common
DROPBOX_OAUTH_CLIENT_ID=...
DROPBOX_OAUTH_CLIENT_SECRET=...
```

### 云盘一键登录

OneDrive、Dropbox 均使用 OAuth 登录，最终用户无需复制 Access Token。项目维护者只需为每个平台注册一次 OAuth 应用，并把下面的回调地址加入平台后台：

```text
本地：http://localhost:3000/api/storage-oauth
生产：https://你的域名/api/storage-oauth
```

- OneDrive：Microsoft Entra 应用选择“任何组织目录中的帐户和个人 Microsoft 帐户”，添加 Web 回调地址；使用委托权限 `Files.ReadWrite`。
- Dropbox：创建 Scoped access 应用，启用 `files.metadata.read`、`files.metadata.write`、`files.content.read`、`files.content.write`，再添加回调地址。

生产环境将 `STORAGE_OAUTH_REDIRECT_BASE_URL` 改成正式站点根地址。Client Secret 仅配置在服务器环境变量中，不会发送给浏览器或保存到存储连接表单。

### 初始化 Supabase 数据库

在 Supabase SQL Editor 中执行以下脚本。建议按顺序执行：

1. `supabase/user_r2_buckets.sql`
2. `supabase/user_r2_shares.sql`
3. `supabase/app_rbac.sql`
4. `supabase/user_r2_folder_locks.sql`
5. `supabase/user_r2_file_marks.sql`
6. `supabase/user_r2_audit_logs.sql`

启用文本、代码、Markdown、PDF 与 Office 的“正在编辑用户”实时显示时，再执行 `supabase/app_realtime_presence.sql`。该脚本为私有 Realtime Presence 频道添加团队级读取和发布权限，并创建大陆网络较慢时使用的同源 HTTP 心跳降级表；不会同步文档内容、输入操作或鼠标位置。升级自早期 Office Presence 版本或尚未创建 `app_file_editor_presence` 表时，也需要重新执行一次该脚本。

浏览器默认直接使用 `NEXT_PUBLIC_SUPABASE_URL` 建立 Realtime 连接。需要为大陆网络配置独立的 WebSocket 域名或反向代理时，可设置 `NEXT_PUBLIC_SUPABASE_REALTIME_URL`；代理必须支持 `/realtime/v1/websocket` 的 WebSocket Upgrade，并将空闲超时设置为 60 秒以上。

已有数据库升级时，另行执行 `supabase/app_team_preview_mode.sql`。

已有数据库升级分享功能时，在 Supabase SQL Editor 执行一次 `supabase/share_settings.sql`。新安装已包含该字段。旧链接默认允许预览和下载，显示分享人与所属团队，隐藏分享时间和备注。管理分享时可调整这些选项，原链接保持不变。

仅可预览会禁用站内下载并拒绝新的附件下载请求。浏览器必须接收预览内容，访客仍可能截图、另存或使用第三方查看器中的导出功能。已签发的直链在到期前可能仍然有效。

已有安装请在 Supabase SQL Editor 执行 `supabase/app_permission_request_history.sql`，启用申请人和审批人各自的记录清理功能。之前只添加了 `requester_hidden` 字段的安装也需重新执行此脚本。清理仅影响操作人的对应列表，保留待审批申请、其他成员的历史和系统消息。新安装已包含这些结构。

启用登录公告前，已有安装还需执行 `supabase/app_announcements.sql`；新安装的 `app_rbac.sql` 已包含相同结构。该迁移创建公告、版本阅读记录和原子确认函数，限制直接客户端访问，公告与接收范围均由服务端按当前团队校验。未初始化时仅公告设置页提示初始化，不阻断现有登录。

启用混合文件夹保护前，执行 `supabase/folder_access_policies.sql`（先完成上面的六个初始化脚本）。
这是可重复执行的增量升级，保留已有密码，新增访问策略字段和数据库级密码尝试限流。
升级后路径、密码哈希和授权配置仅经服务端读取，避免直接查询 Supabase 绕过文件夹保护。

权限回归检查：`npm run test:folder-access`。

说明：

- `user_r2_buckets.sql`：用户/团队 R2 桶配置
- `user_r2_shares.sql`：分享链接、提取码、有效期、访问次数
- `app_rbac.sql`：用户资料、团队、成员、角色、权限、权限申请
- `user_r2_folder_locks.sql`：文件夹加密
- `user_r2_file_marks.sql`：收藏夹与回收站
- `user_r2_audit_logs.sql`：审计日志

### 启动开发服务

```bash
npm run dev
```

常用脚本：

```bash
npm run dev        # Next 本地开发
npm run dev:safe   # 指定 127.0.0.1:3001，并限制 Node 内存
npm run build      # 生产构建
npm run start      # 生产运行
npm run lint       # ESLint
```

## Cloudflare Pages 部署

### 构建设置

- 框架预设：`Next.js`
- 构建命令：`npx @cloudflare/next-on-pages@1`
- 构建输出目录：`.vercel/output/static`
- 根目录：留空或 `/`

### 运行时设置

- 兼容性标志：`nodejs_compat`
- 建议环境变量：`NODE_VERSION=22`

### 生产变量和机密

| 名称 | 必须 | 说明 |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | 是 | Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 是 | Supabase anon/publishable key |
| `NEXT_PUBLIC_SUPABASE_REALTIME_URL` | 可选 | Realtime WebSocket 使用的 Supabase Project URL；通常无需配置，`npm run dev` 会自动通过本地 WebSocket 重试代理连接 Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | 是 | 服务端管理能力，必须作为机密保存 |
| `CREDENTIALS_ENCRYPTION_KEY` | 是 | 加密 R2 AK/SK，首次上线后不要随意更换 |
| `ROUTE_TOKEN_SECRET` | 强烈建议 | 上传、下载、分享等短时令牌签名 |
| `SUPER_ADMIN_EMAILS` | 可选 | 超级管理员邮箱，逗号分隔 |
| `NEXT_PUBLIC_PHOTOPEA_URL` | 可选 | Photopea 地址 |
| `NEXT_PUBLIC_MLIGHTCAD_VIEWER_URL` | 可选 | CAD 预览页地址，默认 `/cad-viewer` |
| `NEXT_PUBLIC_MLIGHTCAD_URL_PARAM` | 可选 | CAD 预览页接收文件 URL 的参数名 |
| `NEXT_PUBLIC_MLIGHTCAD_DATA_BASE_URL` | 可选 | CAD 字体/worker 等静态资源基础路径 |
| `STORAGE_OAUTH_REDIRECT_BASE_URL` | 使用云盘一键登录时建议 | 正式站点根地址，例如 `https://files.example.com` |
| `ONEDRIVE_OAUTH_CLIENT_ID` / `ONEDRIVE_OAUTH_CLIENT_SECRET` | 使用 OneDrive 时必填 | Microsoft Entra OAuth 应用凭据 |
| `ONEDRIVE_OAUTH_TENANT_ID` | 可选 | 默认 `common`，同时支持个人和工作账号 |
| `DROPBOX_OAUTH_CLIENT_ID` / `DROPBOX_OAUTH_CLIENT_SECRET` | 使用 Dropbox 时必填 | Dropbox OAuth 应用凭据 |

`SUPABASE_SERVICE_ROLE_KEY`、`CREDENTIALS_ENCRYPTION_KEY`、`ROUTE_TOKEN_SECRET` 以及各平台 OAuth Client Secret 不应暴露到客户端。

## Supabase Auth 回调配置

在 Supabase 控制台进入 `Authentication` -> `URL Configuration`：

- `Site URL`：正式站点域名，例如 `https://xxx.pages.dev`
- `Redirect URLs` 至少包含：
  - `https://你的域名/*`
  - `https://*.pages.dev/*`
  - `http://localhost:3000/*`
  - `http://127.0.0.1:3000/*`
  - `http://127.0.0.1:3001/*`（使用 `npm run dev:safe` 时）

否则注册验证、忘记密码、恢复登录等回跳流程可能失败。

## 环境变量兼容别名

项目兼容部分历史变量名，便于旧部署迁移：

- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_PUBLISHABLE_KEY`
- `ACCESS_TOKEN_SECRET`，作为 `ROUTE_TOKEN_SECRET` 的回退
- `R2_SUPER_ADMIN_EMAILS`，作为 `SUPER_ADMIN_EMAILS` 的回退

新部署建议使用正式变量名。

## 权限模型

角色默认权限：

- `super_admin`：拥有全部权限，包含跨团队平台视图和系统管理能力
- `admin`：拥有团队内管理权限，不包含 `sys.*` 平台级权限
- `member`：默认可管理自己账号、查看桶、浏览/读取/搜索文件、查看团队成员、提交权限申请

权限支持两层控制：

- 角色默认权限
- 成员级权限覆盖，可对单个成员单独启用或禁用某项权限

当前权限键包括账号、桶、文件列表/读取/上传/重命名/移动复制/新建/删除/搜索、分享、用量统计、团队成员、角色管理、权限审批和系统统计等。

## 安全说明

- R2 长期凭据加密后存入 Supabase，运行时解密使用
- 上传/下载/对象访问使用短时路由令牌，减少长期凭据暴露面
- 分享提取码使用盐和服务端密钥派生，不明文保存
- 文件夹加密用于目录级访问控制，不等同于对象内容加密
- 第三方在线预览可能把临时文件 URL 交给外部服务处理，敏感文件建议下载后在可信本地环境打开
- `CREDENTIALS_ENCRYPTION_KEY` 更换会导致历史桶密钥无法解密，除非先做迁移

## 首次上线自检

1. 注册账号、邮箱验证、登录
2. 忘记密码邮件回跳和重置密码
3. 新增 R2 存储桶并通过连接校验
4. 浏览文件列表，新建文件夹，上传小文件
5. 上传大文件，测试暂停、继续和取消
6. 预览图片、PDF、文本、Office/CAD 或设计文件
7. 重命名、移动、复制、收藏、移入回收站、恢复
8. 创建分享链接，测试提取码、二维码、公共分享页下载
9. 设置文件夹密码，测试解锁和刷新后的访问
10. 添加团队成员，测试权限申请和审批
11. 查看审计日志和平台摘要

## 已知限制

- 文件夹分享支持浏览和文件下载，但“整个文件夹打包下载”不是当前主流程
- 复杂 Office、CAD、设计文件的预览效果取决于第三方服务和浏览器能力
- `app/page.tsx` 目前承载了较多控制台逻辑，后续维护应优先按功能拆分组件和 hooks
- 缺少 `SUPABASE_SERVICE_ROLE_KEY` 时，注册邮箱去重、团队管理、账号注销、审计清理等服务端管理能力会受影响

## 适用场景

- 个人博客图床和静态资源管理
- 多桶、多账号 R2 文件管理
- 小团队资源协作与权限审批
- 对外文件分享和临时交付
- 需要回收站、审计日志和目录访问控制的 R2 管理场景

### 账号安全（登录设备、TOTP 2FA）

上线顺序（重要）：先在 Supabase SQL Editor 执行 `supabase/app_account_security.sql`，再发布 Web 代码。此迁移为真实会话和 MFA 增加服务端及数据库 RLS 检查；未执行时新版本会拒绝受保护接口（不会降级到不安全的认证）。先在测试项目验证，特别是已有会话、协作权限和 Realtime。

- Supabase Dashboard → Authentication → Multi-Factor Authentication：确认 TOTP 的 Enrollment 与 Verification 已启用。
- 登录设备来自 `auth.sessions`（并非物理设备指纹）；支持当前会话标识、浏览器/系统、IP、登录时间、最近会话更新时间、退出单个或其他全部会话。退出时删除对应会话及刷新令牌。已签发的公开链接、对象存储预签名 URL 不会因此提前失效；已建立的 Realtime 连接由其自身的重新鉴权机制约束。
- 双重验证使用 Supabase 原生 TOTP，支持 Microsoft Authenticator 等应用。首次绑定验证后，原生 Auth 可能会使其他会话失效；后续登录必须通过动态验证码。不要遗失验证器，建议添加备用身份验证器。目前没有专门的恢复码或管理员自助解除 2FA 功能；遗失所有验证器需要由管理员核实身份后处理。
- 账号安全邮件通知已移除，不再依赖邮件配置。若曾执行旧版邮件通知 SQL，可在部署新版后执行 `supabase/remove_account_security_email.sql`，关闭旧通知及移除其触发器；没有执行过旧脚本则无需执行。该清理不会影响注册、找回密码等 Supabase 原生邮件。
