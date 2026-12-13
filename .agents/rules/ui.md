---
trigger: glob
globs: "app/**, components/**, **/*.css"
description: 页面与组件改动的验收标准
---

# UI 验收

- 启动 `npm run dev`，用内置浏览器检查 390×844、320×720、1440×900。
- 判定：控制台 0 error；`document.documentElement.scrollWidth <= window.innerWidth + 1`；关键按钮不换行、不被裁切。
- 窄屏优先：≤380px 检查顶栏、底栏、操作按钮、卡片网格。
- 截图放 `shots-tmp/`（gitignore），不要提交。
- 不写生产测试数据；需要账号时向用户要，不自行注册。
