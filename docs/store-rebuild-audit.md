# HEIKA Store 重构与验收基线

## 现状核对

- 代码：Next.js 15 / React 19 / TypeScript；商城页面由 `app/store/[[...slug]]/page.tsx` 进入 `Community`，核心业务页在 `components/store/StorePage.tsx`（原为 1,353 行单组件）。样式集中于 `app/store.css`。
- 商城 API：`GET/POST /api/v1/store`；管理员 API：`GET/POST /api/v1/admin/store`；上传与受控下载分别由 `/api/v1/store/upload`、`/api/v1/store/download` 处理。
- 原商城模型和 RPC 定义在 `supabase/migrations/20261204010000_store_20.sql`；另有商品分享类型和创作者收益索引修正迁移。
- 起始本机基线：`npm test` 171/171 通过。当前账号连接的 Supabase 项目缺少商城表；但后续只读探测发现 `moonclean.shop` 的商城 API 确实返回现存商品，所以该 Supabase 项目不能被当作生产站点的数据库。两者实际是否同一 Supabase 项目尚未证实。

### 最新 main 上的只读线上核验

- GitHub `origin/main` 当前提交：`917bed4f3a08d4c9381505aff13508d7b6ad6111`；本次工作分支以该提交为基线。
- 账号连接的 Supabase 项目 `dnotobyltytpgplfimzo`：`ACTIVE_HEALTHY`，Postgres 17.11，区域 `ap-northeast-1`；最新 migration API 版本为 `20261120221500`，public schema 中没有 `store_*` 表。线上公开 client config 只返回同域网关 `moonclean.shop`，无法从中确认其服务端连接的真实 Supabase 项目，因此不得将 MCP 项目结果外推为生产 DB 事实。
- 当前 Supabase 授权账号只列出上述一个项目；仓库未配置可读的部署环境文件，无法独立比对 Ubuntu 服务端实际使用的 Supabase 项目 ID。
- 生产站点只读 smoke test：`GET /` 返回 200；`GET /api/v1/store?view=home` 返回 200 并返回 3 个在售商品；商品详情 GET 返回 200、商品状态为 `on_sale`；首个精选封面 HEAD 返回 200 `image/png`；匿名钱包与管理员概览请求均返回 401。未记录或回显接口中的短期签名图片 URL。
- 生产商城配置仍是 `mode=test`、`pointsPerYuan=100`、`exchangeVersion=1`、`minWithdrawPoints=1000`。这是当前线上旧配置，不是本次尚未部署的 1:1 代码/迁移结果；不得在未核对旧资产之前直接切换。
- Supabase Advisor 警告针对账号连接的 `dnotobyltytpgplfimzo` 项目：5 个可由 anon 调用的 `SECURITY DEFINER` 函数、42 个可由 authenticated 调用的同类函数、Leaked Password Protection 未开启、16 项 RLS init-plan 性能提示、32 项多重 permissive policy 提示。需逐函数确认实际授权检查后再决定修复；不能仅凭静态告警认定可利用，也不能外推为生产站点的告警清单。

## 商城数据关系（代码迁移定义）

```mermaid
erDiagram
  store_categories ||--o{ store_products : classifies
  store_products ||--o{ store_product_versions : snapshots
  store_orders ||--|{ store_order_items : contains
  store_order_items ||--o{ store_delivery_tasks : delivers
  store_orders ||--o{ store_entitlements : grants
  store_products ||--o{ store_entitlements : owns
  store_wallet_accounts ||--o{ store_ledger : projects
  store_orders ||--o{ store_refunds : refunds
  store_payment_channels ||--o{ store_recharge_orders : accepts
  store_creators ||--o{ store_products : publishes
  store_order_items ||--o{ store_creator_earnings : earns
  store_creator_earnings ||--o{ store_withdrawals : settles
  store_creators ||--o{ store_payout_accounts : receives
```

钱包余额分为 paid/gift，`store_ledger` 通过幂等键和事务函数记录变化；订单项保留商品版本与价格快照；私有交付文件依赖已购权益后签发短时 URL。

## 状态与权限

- 商品：`draft → pending → on_sale`；也支持 `rejected / off_sale / sold_out`。
- 订单：`pending → paid → delivering → delivered`；交付失败、取消、退款中和已退款为独立终态/分支。
- 充值：`pending_payment → submitted → approved`；审核分支包括 `need_more / amount_mismatch / rejected / expired / canceled`。
- 退款：`pending → approved → completed`，或 `rejected / canceled`。
- 提现：`pending → approved → paying → paid`；拒绝、失败、取消、未知状态均保留人工处理路径。
- 用户 API 从会话取得用户身份；后台通过 `store.read / store.manage / store.funds` 权限检查，资金动作额外要求重新认证。商城表启用 RLS 且没有客户端策略，设计预期是只经服务端 service-role API 读写。新迁移将所有 `SECURITY DEFINER` 资金 RPC 明确收紧为仅 `service_role` 执行。

## 本次修复

- 金额换算使用整数分/整数币；不可整枚兑换的金额明确拒绝，不再静默向下取整。
- 商城展示统一称为“黑卡币”；新币值规则为 ¥1 = 1 黑卡币，内部 `points` 字段保留兼容。
- 兑换比例和规则版本对普通后台配置锁定。版本 2 迁移在发现旧商品、交易、账本或非零余额时失败退出，不缩放既有资产；会将最低提现门槛按旧人民币价值精确换算，无法精确换算时同样中止。
- 人工充值改为数据库原子 RPC：创建充值记录与入账在同一事务，外部交易号可幂等重试；重试按既有充值快照校验，不因后续汇率版本切换重新计算历史入账；同一订单同时只允许一笔未结退款。
- 充值/退款审核使用条件状态更新；并发状态变化时返回 409，不再把未更新记录报成成功。
- 管理设置 UI 的 camelCase 到 API snake_case 映射已补齐；币值固定项只读。

## 数据库迁移与回滚

按顺序新增四份迁移：

1. `supabase/migrations/20261207010000_store_rpc_security.sql`：先撤销浏览器角色执行资金 RPC 的权限，并保留服务端 service-role 调用。
2. `supabase/migrations/20261207020000_store_transaction_safety.sql`：添加退款/人工充值并发保护与原子入账 RPC；检测到历史重复记录时停止。
3. `supabase/migrations/20261207030000_store_currency_v2.sql`：新币值切换；检测到商品或交易资产时停止，不改余额或历史订单。
4. `supabase/migrations/20261207040000_store_customer_features.sql`：评价、举报、规格购买与部分退款；报告只接受数组凭证，单用户每日限制 10 条。

对应回滚位于 `supabase/rollback/20261207020000_store_transaction_safety.sql` 和 `supabase/rollback/20261207030000_store_currency_v2.sql`。先回退应用代码，再按 03→02 顺序处理。币值回滚只允许在版本 2 尚未产生商品、账本、充值、订单、收益、提现或非零余额时执行，否则中止。交易保护回滚仅允许无充值/退款记录时移除新约束；RPC 权限收紧刻意保留。

- 按本任务边界没有将任何迁移应用到 Supabase，也没有部署、推送或真实充值/提现。

## 验证边界

- 当前 MCP Supabase 项目不是已证实的生产数据库。后续需由维护者在只读方式下确认 Ubuntu 部署的服务端 Supabase 项目，再在隔离数据库演练历史商城迁移和新增迁移，审阅旧的 100:1 配置及商品/交易/余额资产后，才能安排生产迁移与 RLS 验收。
- 无可用隔离 Supabase 测试项目，尚未运行真实 Supabase 并发事务、RLS、Storage 权限、支付回调或 APP WebView 验收。
- 仓库未提供可使用的真实支付沙箱凭证；不验证真实支付、退款或提现。

## 提示词验收项记录

环境：本地 `/workspace/fanka` 源码；未连接生产数据执行写操作。`npm test`、TypeScript、ESLint、UI 检查、Next.js 生产构建和三个 Playwright 浏览器场景均在本机执行。商城迁移另在临时 PGlite PostgreSQL WASM 实例执行。下表的“阻塞”表示仍缺真实 Supabase 测试项目或生产库只读快照，不能以本地 SQL 仿真替代。

| 编号 | 结果 | 证据 / 阻塞原因 |
|---|---|---|
| A01 | 阻塞 | 已新增带资产检查与回滚保护的迁移；MCP 项目无商城表，生产站点 API 则有商品数据，但无法直接识别其数据库，未运行新库/旧库事务演练。 |
| A02 | 阻塞 | 需要数据库约束及非法状态转换集成测试；缺少隔离数据库。 |
| A03 | 部分通过 | 匿名 `GET /api/v1/store?view=wallet` 与管理员概览均返回 401；登录用户、创作者及不同管理员角色的正反权限测试未做。 |
| A04 | 阻塞 | 未对线上余额、订单或权益做写入/迁移；站点 API 暴露旧 100:1 配置，真实数据库快照和历史资产映射仍需确认。 |
| A05 | 部分通过 | `tests/store-currency-and-safety.test.mjs` 覆盖 1/10/100 元换算、旧汇率函数行为及不可精确换算拒绝；线上匿名 settings GET 仍显示旧 100:1 / v1 配置。新版本兑换尚未部署，真实充值与订单版本隔离未测。 |
| A06 | 阻塞 | 未运行充值回调、伪造回调、超时及重复确认集成测试；商城数据库与支付沙箱不可用。 |
| A07 | 阻塞 | 生产站点目前可读商品详情；未执行购买，价格、余额、库存与权益事务仍需在隔离可写测试库验证。 |
| A08 | 阻塞 | 人工充值与退款并发防护已添加唯一索引/RPC；数据库并发压测未运行。 |
| A09 | 阻塞 | 扣款、权益、交付的事务一致性需在数据库演练。 |
| A10 | 阻塞 | 退款与权益撤销依赖真实订单和数据库状态，未运行集成测试。 |
| A11 | 阻塞 | 创作者收益、冻结、退款冲正和重复结算未做事务演练。 |
| A12 | 阻塞 | 未建立测试账本，无法进行余额/订单/收益对账。 |
| A13 | 阻塞 | 商品修订与审核隔离未进行多角色数据库测试。 |
| A14 | 阻塞 | 本地未执行真实 Storage 上传/失败重试和上下架流程。 |
| A15 | 未测试 | 页面搜索/筛选/分页的浏览器交互与请求取消未做端到端验证。 |
| A16 | 阻塞 | 只验证匿名钱包返回 401；订单、登录钱包、权益、售后状态未使用账号写入/操作。 |
| A17 | 部分通过 | 匿名管理员概览返回 401；后台配置生效、授权管理员操作和数据库审计未做服务端集成验证。 |
| A18 | 未测试 | 代码保留现有 SharePanel 与商品详情路由；二维码扫描、图片导出及多分享模板未实测。 |
| A19 | 未测试 | Android WebView、深链、下载与分享桥接未在设备上实测。 |
| A20 | 未测试 | Android 账号切换与缓存隔离未在设备上实测。 |
| A21 | 未测试 | 未提供多设备视觉截图；320px、平板、桌面、键盘、字体缩放及深浅色需浏览器验收。 |
| A22 | 未测试 | 已有详情页和购买栏响应式样式，但未做浏览器视口遮挡检查。 |
| A23 | 未测试 | 未开展弱网、性能、动画及错误恢复测量。 |
| A24 | 未测试 | 本轮未运行阅读、翻卡、精选、发布、评论、私信、通知回归。 |
| A25 | 阻塞 | 完整的发布→审核→充值→购买→交付→分享→退款→收益链路需要可写测试库及测试用户。 |
| A26 | 部分通过 | 本机 188 项单元/源码测试、TypeScript、ESLint（0 错误，警告见第二轮记录）、UI 规范检查、Next.js 生产构建及 30 项 Playwright 场景通过；真实数据库权限、支付和 Android WebView 仍未测。 |

本机 Supabase 容器启动因镜像拉取限流及磁盘空间不足失败，未对线上或仓库中的用户数据产生影响。随后以临时 PGlite 实例创建 Supabase 兼容的最小角色、profiles 与 storage fixture，执行商城基线、全部四份新迁移与对应功能回滚：通过 SKU 原子扣款、库存扣减、重复购买幂等、售罄不扣款、人工充值幂等、分次退款、最终退款撤销权益和创作者收益冲正；另验证币值迁移遇到已有商品时会中止并保留旧配置、服务角色权限，以及含业务数据时回滚保护。过程中发现并修复了部分退款后完成最后一笔退款时权益未撤销的问题。该方式没有 Supabase Auth/PostgREST/Storage 服务，不能代替真实 RLS、对象权限和并发网络测试。

## 后续补齐：本轮商城功能缺口

本轮在原工作树上追加了下列闭环，未改变生产数据，也未应用迁移：

- 商城首屏：按收藏过的分类与创作者做轻量、可解释的个性化排序，加入新鲜度和创作者/分类多样性；无兴趣信号时仍可浏览精选及在售内容。
- 搜索与列表：类型、价格区间、排序、最近搜索和分页状态在服务器查询中生效；筛选切换防止旧请求覆盖新结果。
- 商品媒体与 SKU：支持最多 10 项展示图片/视频、私有存储、签名链接、图片放大查看、规格价格和库存。购买时由行锁下的数据库 RPC 校验价格/库存并原子扣款、建订单/权益/收益；旧版三参数购买 RPC 仍保留。
- 购买确认：二次确认页展示规格、服务端校验价、余额及支付后余额；余额不足转充值时保留商品详情返回地址。
- 评价与举报：仅已交付购买者可评价；公开评价需管理员审核。商品举报有固定原因、可选私有图片凭证，用户每日提交上限 10 条，同一商品的未结举报去重；后台可审核、处理并查看限时签名凭证。
- 售后：支持按金额申请部分或全额退款，数据库按原实付/赠币构成退回，并按比例冲正未结创作者收益；创作者收益冻结/已付或余额不足时拒绝自动完成，要求管理员人工核对。全额退款会撤销权益，前端有确认提示。
- 订单：状态筛选、稳定排序和分页；新增订单详情与售后记录页，后端依照当前用户过滤订单。
- 回滚：新增 `supabase/rollback/20261207040000_store_customer_features.sql`。遇到规格订单、部分退款、评价、举报或收益冲正数据会拒绝删表/恢复旧交易函数；空数据情况下恢复旧 RPC，并保留兼容字段与商品 metadata。
- 创作者商品上传修复：封面以私有桶稳定对象路径保存，返回时按需签发短期地址；编辑已存在商品会保留原资源文件和展示媒体。保存接口统一校验对象路径归属并检查文件实际存在，避免上传后保存失败、封面签名过期和编辑商品误清空交付文件。
- 浏览器回归修复：更新启动 E2E 场景以匹配当前移动端导航、资料区语义和三级设置层级；修正的是过时测试选择器，页面行为检查通过。

本轮验证记录以最终命令输出为准；本地 PGlite 执行不能替代真实 Supabase RLS/Storage/Auth 集成验证。迁移仍仅在仓库中，尚未应用到任何线上数据库。

### 当前仍受环境/外部系统限制的工作

- 新增 SQL 与回滚 SQL 未能在 PostgreSQL/Supabase 本地实例执行。本工作区没有 `psql` 或可用 Postgres 镜像；曾有的本地 Supabase 拉取失败且磁盘受限。不能把静态测试描述成事务演练。
- 未识别 Ubuntu 生产服务实际连接的 Supabase 项目，亦无隔离的旧库快照；迁移资产保护、并发购买/退款、RLS/Storage 正反权限及金额对账均未验证。禁止直接套用迁移。
- 没有真实支付沙箱或支付供应商凭证，不实现/不模拟真实收款、退款、提现；管理员充值、打款与后台人工核验仅保留原受控路径。
- 未在 Android 设备、WebView、微信内置浏览器或真实下载/分享桥接上验收；不以网页构建结果代替 APK 验收。
- 商品评分、举报以及订单详情前后端已新增，但需要接迁移后的可写测试账号才能验证真实数据库行为；无法验证现有线上表里的历史异常数据。
- 图片凭证上传依赖现有 Supabase 私有 `store-proofs` bucket；在目标数据库应用迁移并确认 bucket 权限前，线上上传不可宣称已可用。

没有修改分支基点、推送 GitHub 或部署服务器；本轮改动尚未提交，保留在 `codex/store-rebuild-latest` 工作区供后续验收。

## 第二轮代码审计与浏览器回归（2026-12-07）

- 修正 `MasonryFeed` 视口变更期间的即时布局快照：先用当前容器宽度同步渲染目标列数，测量布局在随后提交；过期 `ResizeObserver` 记录不再回写旧列布局。验证容器宽度对应列数：375/430px 为 2 列，768px 为 3 列，1024px 及以上为 4 列；桌面详情断点为 1/2/3/4 列（375、430、768、1024、1280、1440、1920px），没有横向溢出。
- 修复 E2E 的旧版选择器和并行首帧等待：评论入口断言不再查找已移除的常驻 `.detail-comments`；桌面设置使用当前账号菜单入口并检查实际的设置中心；详情区域在读取布局框前等待可见。保留真实列数及溢出断言，没有为了测试隐藏布局失败。
- 移除本轮排查临时日志和 Masonry 调试属性。修复后的全套 Playwright：30/30 通过（2 worker）；此前的第一次并行跑有 1 个布局首帧时序失败，加入可见性等待后全量重跑通过。
- `npm test`：188/188；`npm run typecheck`：通过；`npm run check:ui`：通过（R1/R2 为 0；项目现存 R3 高层级 z-index 30 处、R4 emoji 49 处）；`npm run lint`：0 error、47 warnings；`git diff --check`：通过。`npm run build`：通过，Next.js 15.5.28 编译完成并生成 125 个静态页面及动态/API 路由。
- E2E 的本地 API 服务日志包含无测试 Supabase 后端时的广告/账号恢复降级响应（401/503）；对应场景仍通过。这不是生产数据库可用性的证据。

### 仍未完成且不能靠本机代码测试替代的项目

- 真实生产 Supabase 项目身份未确认，缺隔离项目与旧库快照；新增迁移还未在真实 Supabase Auth/PostgREST/RLS/Storage 上演练。未向任何线上数据库写入，也未更改生产配置。
- 爱发电/支付商户凭证和支付沙箱未提供；当前代码是受控的人工核验资金流程，不能称为自动收款、自动退款或自动提现已上线。生产商城仍处于旧的测试币值配置。
- Android APK、原生桥接、真实 WebView、下载与系统分享未在设备上测试。
- 生产构建通过只说明当前代码可构建；未部署，且没有生产完整订单链路验收。以上外部验证仍需先核对生产 DB 并准备隔离环境和支付沙箱。

没有把这些外部条件标成已完成；没有执行数据库迁移、推送代码或部署服务器。
