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
| N1 | eventCount 冗余 state | 已移除冗余 state，侧栏直接使用 events.length；少一次全树渲染 | ✅ |
| N2 | 视图偏好持久化不完整 | projection/labelMode/autoCruise 已持久化到 heika-nexus-view（带合法性校验），刷新后保留 | ✅ |
| N3 | 每秒 setNow 时钟 | 改为 5 秒粒度（与 stale 判定同口径），页面不可见时停止计时，可见时立即补 tick | ✅ |
| N4 | 场景轮询无可见性暂停 | ai/security/globe 30s 轮询在标签页不可见时暂停，可见恢复时立即补拉一次 | ✅ |
| N5 | NODE_ACTIONS 占位符 | 澄清：od 字节核实文件真实值为 auth="users"，终端显示 *** 为脱敏掩码，属误报 | ✅ 误报 |
| N6 | SeriesDetail 链接 | 已核实使用 /?series= 正确格式，无 /series/<id> 404 深链残留 | ✅ 无需改 |
| N7 | 沉浸模式失败回退 | requestFullscreen 被拒时 toast 提示『已保留沉浸布局』，不再静默 | ✅ |
| N8 | dataKey 粒度 | 核实 Canvas 仅在 scene/dataKey 变化时 rebuild 几何，每秒 snapshot 走 update 增量路径，无整树重建风险 | ✅ 无需改 |

## P1 · 管理端 UI 统一（DESIGN_SYSTEM D1–D5）
| # | 事项 | 详情 | 状态 |
|---|---|---|---|
| U1 | 强调色双语义 | tokens.json gold 对齐实际视觉 #C5A665 并新增 goldDeep/goldBright 三档；design-system.css 与 admin-bento.css 金色桥接到真源（视觉零回归，含 Android TokenTheme.kt 同步生成） | ✅ |
| U2 | 圆角多值收敛 | 三处互相覆盖的 --radius-dialog（16/18/14px）统一桥接到真源 --radius-16，--radius-modal 15px 同步收敛；弹窗圆角单一档位 | ✅ |
| U3 | 管理端色彩对齐 | admin-bento.css 亮/暗 --ab-gold 分别桥接到 gold-deep/gold-bright，纳入真源管理 | ✅ |
| U4 | design-system.css.bak 残留 | 已删除（9b1fc02） | ✅ |
| U5 | 225 处 CSS 硬编码时长 | 渐进治理（P3 登记），本轮抽样核心页面 | ⬜ |

## P2 · 接口与文档收尾
| # | 事项 | 详情 | 状态 |
|---|---|---|---|
| A1 | /series 根路径 404 | EXECUTION_LOG 已知遗留：如需合集广场入口则新建路由，否则从导航移除入口 | ⬜ |
| A2 | me/bookmarks 废弃文档 | docs/api.md 残留行已删除 | ✅ |
| A3 | unused-vars 告警 | 实际 59 条已全部清理（23 文件，31 增 126 删），tsc 通过、ESLint unused-vars 清零 | ✅ |
| A4 | R2 android-native README | 澄清：README 已更新为 2.35.0/104 与 gradle 一致，清单登记信息过时，无需改 | ✅ 澄清 |
| A5 | R3 旧目录决策 | 已标注：android/ 与 mobile/ 各写入 README-DEPRECATED.md，明确现役 android-native（2.35.0/104）与 CI 归属；整体移除属破坏性操作保留用户决策 | ✅ 已标注 |

## P3 · 新增功能（前置：以上全部闭环后）
| # | 事项 | 详情 | 状态 |
|---|---|---|---|
| F1 | 阶段九 自主发现问题 | 发现并修复 A1 引入的功能重复：/series 独立页与发现页 SeriesChannel 渲染同一接口造成双份重复 UI；改为复用 SeriesChannel 组件收口单源（消除 45 行死样式），tsc 通过 | ✅ |

---
## 进度日志
- 2026-11-30 08:12 清单建立（基线提交 a985dfa 已推送；磁盘清理完成 83%→61%）。
- 2026-11-30 08:24 N 组 Nexus 优化闭环：N1-N4/N7 五项代码修改完成并提交（9e4a9fc），tsc 编译通过；N5 澄清为终端脱敏掩码导致的误报，N6/N8 核实无需改。U4/D2 已提交（9b1fc02）。
- 2026-11-30 08:33 U 组设计系统收敛闭环（859f2bb）：U1 金色三档语义真源对齐（gold #C9A227→#C5A665 + 新增 goldDeep/goldBright）、U3 管理端桥接、U2 弹窗圆角收敛到 --radius-16；tsc 通过，5 文件 27 增 15 删。青灰系为装饰主题独立色板非混用（登记说明不改），225 处硬编码时长保持 P3 渐进治理。
- 2026-11-30 09:07 A 组闭环：A1 合集广场顶面新建（1e251c3）、A2 废弃文档清理、A3 59 条 unused-vars 清零（9d35d09、23 文件、tsc通过）、A4/R2 澄清已自修、A5 旧目录归档标注。
- 2026-11-30 09:43 F1 闭环：发现并修复 A1 决策造成的功能重复（/series 与 SeriesChannel 双份 UI），收口单源。
- 2026-11-30 10:01 发版 2.75.0：版本号三处同步（package.json/sw.js/release-notes.ts，41b5c4a）；重试 docker build 带 --build-arg APP_VERSION=2.75.0 + 三项 NEXT_PUBLIC 参数成功，镜像内 package.json 与 sw.js 均为 2.75.0（D1 版本注入缺陷闭环）；部署后容器 IP 直达 HTTP 200、线上 sw.js VERSION=2.75.0 验证通过。
