"use client";

import {
  Archive,
  ArrowsCounterClockwise,
  Bell,
  CaretRight,
  ChartBar,
  ChatCenteredText,
  Cpu,
  CreditCard,
  Crown,
  Cube,
  Database,
  FileCode,
  FileText,
  Flag,
  Folder,
  Gauge,
  GearSix,
  Gift,
  Globe,
  GraduationCap,
  HardDrive,
  Headphones,
  Heart,
  Image as ImageIcon,
  Key,
  LockKey,
  Megaphone,
  Palette,
  Planet,
  Pulse,
  Receipt,
  RocketLaunch,
  Scales,
  Scroll,
  ShareNetwork,
  ShieldCheck,
  ShieldWarning,
  ShoppingBag,
  Sparkle,
  Stack,
  Storefront,
  Trash,
  TrendUp,
  UserCheck,
  UserGear,
  Users,
  VideoCamera,
  Wallet,
  Warning,
  Wrench,
  type AdminIcon,
} from "./AdminIcons";
import { ADMIN_TITLES, filterHubGroupsForRole, type AdminTab } from "./AdminUIKit";
import type { StaffRole } from "@/lib/server/require-permission";

const DESCRIPTIONS: Record<string, string> = {
  "ai-review": "AI 初审、人工复审、历史与异常",
  content: "待审作品复审、全量检索与批量下架",
  "decor-review": "创意工坊投稿复审",
  "ai-batch": "总结、审核与分类批量任务",
  "ai-classify": "分类建议与应用记录",
  monitor: "CPU、内存、磁盘与 API 性能",
  process: "宿主机进程与容器资源占用",
  tasks: "媒体、AI、扫描与发布任务",
  "media-service": "上传下载、流量与传输任务",
  storage: "容量分类、健康检查与热门资源",
  cost: "服务器、存储、流量与 AI 费用",
  alerts: "当前告警与历史记录",
  reports: "作品与评论举报",
  messages: "私信举报处理",
  "feedback-admin": "用户反馈工单、诊断解析、快捷回复与版本回访",
  appeals: "内容、账号与举报申诉",
  comments: "搜索、隐藏与恢复评论",
  keywords: "发布与互动拦截规则",
  users: "账号、角色与发言限制",
  membership: "卡密批次、等级调整与订单核验",
  "membership-benefits": "AI 额度发放、会员权益与灰度开关",
  "membership-sponsor": "赞赏码上传与打赏墙人工对账",
  "membership-students": "学生会员自动发放与题库维护",
  "membership-notices": "会员要闻编辑、AI 草稿与可见等级",
  support: "客服工单、数据导出队列与快捷回复",
  "community-access": "认证标识与入驻邀请",
  "topic-events": "共创活动管理",
  "popup-announcement": "全站/访客弹窗公告编辑与开关",
  "official-notices": "公告编辑与发送",
  "exploration-ad": "探索页顶部广告位",
  ads: "广告主、计划、素材与审核队列",
  "ads-billing": "结算单生成、锁定与 CSV 导出",
  "ai-space": "资源审核与分类目录",
  "ai-resource-center": "批量审核与摘要任务",
  "ai-usage": "Token、费用与响应时间",
  "ai-settings": "模型与密钥配置",
  audit: "操作人、对象与动作多维留痕",
  "apps-center": "待审应用核验、协议与分发审核",
  "app-download": "网页与 APP 版本信息",
  "home-banners": "首页图片视频轮播与运营数据",
  "app-splash": "APP 开屏配置、安全区预览与频控",
  "cover-templates": "官方封面模板与历史补齐",
  "audio-consents": "背景音乐版权签署留痕与一键下架",
  tcp: "连接状态、端口与进程归属",
  ips: "独立 IP、请求量与归属分析",
  "network-notice": "服务区域说明与网络检测阈值",
  traffic: "资源类型、接口与网络层流量",
  "ip-rules": "黑白名单、封禁与限速",
  "account-limits": "账号级能力限制，防误封共享 IP",
  "video-beta": "视频 Beta 白名单与 HKV 邀请码",
  videos: "全量视频巡检、秒删与批量清理",
  services: "服务健康、运行时间与操作",
  deployments: "部署版本与历史记录",
  emergency: "维护模式与单项功能启停",
  trash: "删除恢复、保留期与永久清理",
  "review-stats": "自动通过率、复审率与推翻比例",
  "review-policy": "提示词版本、生效与回滚",
  "access-logs": "请求明细与错误摘要",
  "alert-rules": "阈值、持续时间与冷却配置",
  "store-overview": "GMV、订单趋势、退款率与资金概览",
  "store-products": "上架审核、价格与合规校验",
  "store-orders": "订单流水、履约状态与异常单",
  "store-recharges": "充值凭证核验与入账记录",
  "store-refunds": "退款审批、原因与原路退回",
  "store-creators": "创作者认证、分成比例与结算",
  "store-withdrawals": "提现审批、账户核验与打款",
  "store-channels": "微信/支付宝支付渠道参数配置",
  "store-settings": "抽佣比例、结算周期与风控规则",
  "store-reconcile": "平台流水与渠道账单差额核对",
  "store-audit": "资金变动与财务操作审计",
  "comm-center": "通信链路风险态势总览",
  "comm-events": "私信与外链风险事件队列",
  "comm-shares": "用户外部分享链接管控",
  "comm-accounts": "高频/异常通信账号处置",
  "super-center": "跨模块综合处置与复核台",
  "super-cases": "AI 误判与人工纠错样本库",
  "super-policy": "审核规则与版本对比回滚",
  "super-appeals": "重大封禁与误杀恢复申诉",
  "super-audit": "超级处置动作完整留痕",
  distribution: "推荐权重、冷启动与分发策略",
};

const ITEM_ICON: Record<string, AdminIcon> = {
  "system-monitor": Gauge,
  process: Cpu,
  tasks: Stack,
  tcp: Planet,
  ips: Globe,
  traffic: TrendUp,
  "network-notice": Bell,
  services: Pulse,
  deployments: RocketLaunch,
  emergency: Warning,
  alerts: ShieldWarning,
  "alert-rules": Wrench,
  "apps-center": Cube,
  videos: VideoCamera,
  "ai-review": Sparkle,
  content: FileText,
  "decor-review": Palette,
  "review-stats": ChartBar,
  "review-policy": FileCode,
  "comm-center": ShieldCheck,
  "comm-events": Warning,
  "comm-shares": ShareNetwork,
  "comm-accounts": UserGear,
  "super-center": Scales,
  "super-cases": Archive,
  "super-policy": FileCode,
  "super-appeals": ArrowsCounterClockwise,
  "super-audit": Scroll,
  "ai-usage": ChartBar,
  "ai-settings": GearSix,
  "ai-batch": Stack,
  "ai-classify": Folder,
  "ai-space": Sparkle,
  "ai-resource-center": Database,
  "ip-rules": ShieldWarning,
  "account-limits": LockKey,
  "video-beta": VideoCamera,
  keywords: Flag,
  users: Users,
  "community-access": UserCheck,
  reports: Flag,
  messages: ChatCenteredText,
  appeals: Scales,
  comments: ChatCenteredText,
  "app-download": RocketLaunch,
  "store-overview": Storefront,
  "store-products": ShoppingBag,
  "store-orders": Receipt,
  "store-recharges": CreditCard,
  "store-refunds": ArrowsCounterClockwise,
  "store-creators": Users,
  "store-withdrawals": Wallet,
  "store-channels": CreditCard,
  "store-settings": GearSix,
  "store-reconcile": Scales,
  "store-audit": Scroll,
  ads: Megaphone,
  "ads-billing": Receipt,
  "exploration-ad": Sparkle,
  membership: Crown,
  "membership-benefits": Gift,
  "membership-sponsor": Heart,
  "membership-students": GraduationCap,
  "membership-notices": Megaphone,
  distribution: TrendUp,
  cost: Wallet,
  support: Headphones,
  "home-banners": ImageIcon,
  "app-splash": Sparkle,
  "topic-events": Sparkle,
  "popup-announcement": Megaphone,
  "official-notices": Bell,
  storage: HardDrive,
  trash: Trash,
  "media-service": Pulse,
  "cover-templates": ImageIcon,
  "access-logs": Scroll,
  audit: Key,
};

/** 二级功能域目录：Swiss 1px 网格线矩阵（单色 Phosphor 图标 + 自动补齐末尾空格避免断层） */
export default function AdminHub({
  tab,
  counts,
  onNavigate,
  role = "admin",
}: {
  tab: Exclude<AdminTab, "overview">;
  counts: Partial<Record<string, number>>;
  onNavigate: (section: string) => void;
  role?: StaffRole | string;
}) {
  const groups = filterHubGroupsForRole(role)[tab] || [];
  return (
    <div className="ap-hub-wrap">
      {groups.map((group) => {
        const isFour = group.items.length === 4;
        const rem = isFour ? 0 : group.items.length % 3;
        const fillers = rem === 0 ? 0 : 3 - rem;
        return (
          <section key={group.title}>
            <div className="ap-section-head">
              <h2>{group.title}</h2>
              <span>{group.items.length}</span>
            </div>
            <div className={`ap-hub-grid${isFour ? " ap-hub-grid--4" : ""}`}>
              {group.items.map((key) => {
                const count = counts[key] || 0;
                const Icon = ITEM_ICON[key] || Stack;
                return (
                  <button key={key} type="button" className="ap-hub-tile" onClick={() => onNavigate(key)}>
                    <span className="ap-hub-tile__icon" aria-hidden="true">
                      <Icon size={16} />
                    </span>
                    <span className="ap-hub-tile__body">
                      <span className="ap-hub-tile__title">{ADMIN_TITLES[key] || key}</span>
                      <span className="ap-hub-tile__desc">{DESCRIPTIONS[key] || ""}</span>
                    </span>
                    {count > 0 ? <span className="ap-chip is-bad">{count}</span> : null}
                    <CaretRight size={14} className="ap-hub-tile__chev" aria-hidden="true" />
                  </button>
                );
              })}
              {fillers > 0 ? Array.from({ length: fillers }).map((_, i) => (
                <div key={`filler-${i}`} className="ap-hub-filler" aria-hidden="true" />
              )) : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}
