---
trigger: glob
globs: "app/**, components/**, **/*.css"
description: 页面与组件改动的验收标准
---

# UI 验收与文案规范

- **标题自解释，禁止冗余辅助文案**：内容更新与界面模块只保留清晰标题与核心内容，不添加多余的 eyebrow 副标题、说明性角标、步骤说明卡或装饰性图标。
- 启动 `npm run dev`，用内置浏览器检查 390×844、320×720、1440×900。
- 判定：控制台 0 error；`document.documentElement.scrollWidth <= window.innerWidth + 1`；关键按钮不换行、不被裁切。
- 窄屏优先：≤380px 检查顶栏、底栏、操作按钮、卡片网格。
- 截图放 `shots-tmp/`（gitignore），不要提交。
- 不写生产测试数据；需要账号时向用户要，不自行注册。
