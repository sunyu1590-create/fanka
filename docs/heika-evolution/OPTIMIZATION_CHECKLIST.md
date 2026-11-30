# OPTIMIZATION_CHECKLIST · 本轮优化任务清单
> 建立时间：2026-11-30 08:12 (Asia/Shanghai)
> 依据：NexusCenter.tsx 全量审计 + ISSUE_TRACKER(H1–H15) + MASTER_PLAN 阶段登记 + 部署核实结果
> 状态图例：⬜ 未开始 / 🔄 进行中 / ⚠️ 已修复待验证 / ✅ 已验证完成
> 工作方式：每轮完成后更新本文件状态，下一轮开工前先读本清单对比进度

---

## P0 · 部署与版本一致性
| # | 事项 | 详情 | 状态 |
|---|---|---|---|
| D1 | 构建版本注入缺失 | 当前镜像内 package.json 与 sw.js 版本为 0.0.0-dev；Dockerfile ARG APP_VERSION 默认值未覆盖。修复：docker build 必须带 --build-arg APP_VERSION=x.y.z + .env 三项 NEXT_PUBLIC 参数；建议在 docker-compose.yml 或 scripts/ 内固化标准构建命令防止再犯 | ⬜ |
| D2 | Caddyfile 本地未提交修改 | 服务器 Caddyfile 与仓库不一致，Caddyfile.bak* 散落多份；确认有效版本后提交并清理备份 | ⬜ |

## P0 · H1–H15 回归验证（代码已修复，缺浏览器/真实实测）
| # | 事项 | 详情 | 状态 |
|---|---|---|---|
| H1 | 正文宽度 | 1280/1440/1920 三视口 DOM 实测（2.69.0 已修复） | ⚠️ 待实测 |
| H2 | 翻卡卡死 | finally 兜底 + revealRepair，待浏览器实测 | ⚠️ 待实测 |
| H3 | 翻卡后不显示 | revealRepair 自愈 + 定时器清理，待实测 | ⚠️ 待实测 |
| H7 | 个人主页桌面适配 | profile.css / public-profile.css 桌面效果验收 | ⚠️ 待实测 |
| H8/H9 | 发布页双栏与附件对齐 | 2.69.0 已上线，待浏览器验收 | ⚠️ 待实测 |
| H10–H12 | 草稿/发布幂等/任务持久化 | 代码层已修复，待浏览器实测 | ⚠️ 待实测 |
| H13 | 聊天多端同步 | 单协议+订阅+轮询兜底已接通，待双账号实测 | ⚠️ 待实测 |
| H14 | 装扮持久化 | PATCH + 全局事件已接通，待实测 | ⚠️ 待实测 |
| H15 | 管理端实时性 | admin-live 单例轮询机制正确，待实测 | ⚠️ 待实测 |
> 注：H4/H5/H6 同批回归（图片兜底/滚动恢复/占位防跳动）。

## P1 · Nexus 3D 中心精细化优化（NexusCenter.tsx 审计结论）
| # | 事项 | 详情 | 状态 |
|---|---|---|---|
| N1 | eventCount 冗余 state | events 经 useMemo 计算后再 useEffect 同步到 eventCount，多一次渲染；改为直接使用 events.length | ⬜ |
| N2 | 视图偏好持久化不完整 | quality 已写 localStorage（heika-nexus-quality），projection/labelMode/autoCruise 不持久，刷新丢失 | ⬜ |
| N3 | 每秒 setNow 时钟 | 全局每秒重渲染整棵树；改为仅在 isLive/ago 显示处局部订阅或拉长到 5s 对齐 stale 判定 | ⬜ |
| N4 | 场景轮询无可见性暂停 | ai/security/globe 30s 轮询在标签页不可见时继续，与 admin-live(H15) 规范不一致 | ⬜ |
| N5 | NODE_ACTIONS 含占位符 | NODE_ACTIONS.auth = "***"，点击跳转目标为无效 section；需映射到真实管理分区或隐藏 | ⬜ |
| N6 | SeriesDetail 链接 | 已使用 /?series= 正确格式，回归确认无 /series/<id> 404 深链残留 | ⬜ |
| N7 | 沉浸模式失败回退 | requestFullscreen 失败仅保留布局，无 toast 提示用户 | ⬜ |
| N8 | dataKey 粒度 | scene:generatedAt|capturedAt 拼接，确认 snapshot 快速刷新不会导致 Canvas 整树重建（性能核对） | ⬜ |

## P1 · 管理端 UI 统一（DESIGN_SYSTEM D1–D5）
| # | 事项 | 详情 | 状态 |
|---|---|---|---|
| U1 | 强调色双语义 | 品牌金 #C5A665 与青灰 #A9BBC3/#607680 混用：金=选中/主操作、青灰=中性强调，落到 tokens | ⬜ |
| U2 | 圆角多值收敛 | radius 6/8、card 8/10、dialog 15/16/18 按端分档收敛 | ⬜ |
| U3 | 管理端色彩对齐 | admin-bento.css 与 design-system.css 主题变量对齐 | ⬜ |
| U4 | design-system.css.bak 残留 | app/design-system.css.bak.1794837039 应删除或归档 | ⬜ |
| U5 | 225 处 CSS 硬编码时长 | 渐进治理（P3 登记），本轮抽样核心页面 | ⬜ |

## P2 · 接口与文档收尾
| # | 事项 | 详情 | 状态 |
|---|---|---|---|
| A1 | /series 根路径 404 | EXECUTION_LOG 已知遗留：如需合集广场入口则新建路由，否则从导航移除入口 | ⬜ |
| A2 | me/bookmarks 废弃文档 | 已被 library-state action=bookmark 取代，docs/api.md 残留文档需清理 | ⬜ |
| A3 | 47 条 unused-vars 告警 | 逐文件清理（EXECUTION_LOG 已知遗留） | ⬜ |
| A4 | R2 android-native README | README 自述 2.21.0/81 与 gradle 2.34.0/103 不一致，更新 README | ⬜ |
| A5 | R3 旧目录决策 | android/ 与 mobile/ 旧目录标注或移除 | ⬜ |

## P3 · 新增功能（前置：以上全部闭环后）
| # | 事项 | 详情 | 状态 |
|---|---|---|---|
| F1 | 阶段九 自主新增功能 | 按 MASTER_PLAN 阶段九执行，产出 DECISION_LOG.md | ⬜ |

---
## 进度日志
- 2026-11-30 08:12 清单建立（基线提交 a985dfa 已推送；磁盘清理完成 83%→61%）。
