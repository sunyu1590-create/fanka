---
trigger: glob
globs: "app/**, components/**, **/*.css"
description: 页面与组件改动的验收标准
---

# UI 验收与文案规范

- **标题自解释，禁止冗余辅助文案**：内容更新与界面模块只保留清晰标题与核心内容，不添加多余的 eyebrow 副标题、说明性角标、步骤说明卡或装饰性图标。
- **优先复用现有媒体查看器与动效图组件**：手机网页中涉及图片查看、视频播放或动效图展示时，必须直接套用项目已有实现，严禁自行新增查看器/灯箱/播放器，也严禁调用浏览器原生 `<video controls>` 或 `requestFullscreen()`：
  - 统一图片/视频查看器：`lib/media-viewer.ts` 的 `openMediaViewer({ items, index, group })`（宿主为 `app/layout.tsx` 挂载的 `components/ImageViewerHost.tsx`，含黑卡自定义播放控制条、进度条、缩放手势与桌面悬浮小窗）。
  - 渐进图/封面动效展示：`components/ProgressiveImage.tsx`、`components/CardCover.tsx`、`components/HomeBannerCarousel.tsx`、`components/apps/AppGallery.tsx`（需要预览时统一接入 `openMediaViewer()`）。
  - 动效与反馈组件：复用 `lib/motion.ts`、`app/motion.css`、`components/AnimatedNotice.tsx` 等现有体系。
- 启动 `npm run dev`，用内置浏览器检查 390×844、320×720、1440×900。
- 判定：控制台 0 error；`document.documentElement.scrollWidth <= window.innerWidth + 1`；关键按钮不换行、不被裁切。
- 窄屏优先：≤380px 检查顶栏、底栏、操作按钮、卡片网格。
- 截图放 `shots-tmp/`（gitignore），不要提交。
- 不写生产测试数据；需要账号时向用户要，不自行注册。
