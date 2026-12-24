"use client";

import {
  Activity,
  AlertTriangle,
  ArchiveRestore,
  BarChart3,
  Bell,
  Boxes,
  ChevronRight,
  Cpu,
  CreditCard,
  Crown,
  Database,
  FileCheck2,
  FileCode2,
  FileWarning,
  Flag,
  FolderCog,
  Gauge,
  Gift,
  Globe,
  GraduationCap,
  HardDrive,
  Headphones,
  Heart,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Lock,
  Megaphone,
  MessageSquareWarning,
  Network,
  Palette,
  Receipt,
  RefreshCcw,
  Rocket,
  Scale,
  ScrollText,
  Settings2,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  TrendingUp,
  UserCheck,
  UserCog,
  Users,
  Video,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { ADMIN_HUB_GROUPS, ADMIN_TITLES, type AdminTab, Group } from "./AdminUIKit";

const DESCRIPTIONS: Record<string, string> = {
  "ai-review": "AI 初审、人工复审、历史与异常",
  content: "待审作品复审、全量作品检索与批量下架删除",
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
  appeals: "内容、账号与举报申诉",
  comments: "搜索、隐藏与恢复评论",
  keywords: "发布与互动拦截规则",
  users: "账号、角色与发言限制",
  membership: "卡密批次、用户等级调整、订单人工核验与附件额度",
  "membership-benefits": "AI 创作额度配置与发放、会员权益清单、多模型工作台等灰度开关",
  "membership-sponsor": "微信/支付宝赞赏码上传管理与打赏墙人工对账录入",
  "membership-students": "学生会员自动发放记录、答题记录查询、人工补发与题库维护",
  "membership-notices": "会员要闻编辑、AI 一键生成草稿与可见等级设置",
  support: "客服工单处理、用户数据导出申请队列、FAQ 与快捷回复",
  "community-access": "认证标识与入驻邀请",
  "topic-events": "共创活动管理",
  "popup-announcement": "全站/访客弹窗公告编辑与开关",
  "official-notices": "公告编辑与发送",
  "exploration-ad": "探索页顶部广告位",
  "ads": "广告主、计划、素材、绑定与审核队列",
  "ads-billing": "结算单生成、锁定与 CSV 导出",
  "ai-space": "资源审核与分类目录",
  "ai-resource-center": "批量审核与摘要任务",
  "ai-usage": "Token、费用与响应时间",
  "ai-settings": "模型与密钥配置",
  audit: "操作人、对象与动作多维检索与完整留痕审计",
  "apps-center": "待审应用核验、多图预览、协议与分发渠道审核及上架管理",
  "app-download": "网页与 APP 版本信息",
  "home-banners": "首页图片与视频轮播、尺寸与运营数据",
  "app-splash": "APP 自定义图片/视频开屏配置、安全区预览与频控",
  "cover-templates": "官方封面模板与历史补齐",
  tcp: "连接状态、端口与进程归属",
  ips: "独立 IP、请求量与归属分析",
  "network-notice": "服务区域说明、网络检测阈值与提醒周期",
  traffic: "资源类型、接口与网络层流量",
  "ip-rules": "黑白名单、封禁与限速",
  "account-limits": "账号级能力限制，避免误封共享 IP",
  "video-beta": "视频发布 Beta 白名单、手动开通与 HKV 邀请码管理",
  videos: "全量视频巡检、超管粘贴链接秒删与批量清理作者作品",
  services: "服务健康、运行时间与操作",
  deployments: "部署版本与历史记录",
  emergency: "维护模式与单项功能启停",
  trash: "删除恢复、保留期与永久清理",
  "review-stats": "自动通过率、复审率与 AI 推翻比例",
  "review-policy": "提示词版本、生效与回滚",
  "access-logs": "请求明细与错误摘要",
  "alert-rules": "阈值、持续时间与冷却配置",
  "store-overview": "GMV、订单趋势、退款率与资金概览",
  "store-products": "上架审核、价格与合规校验",
  "store-orders": "订单流水、履约状态与异常单",
  "store-recharges": "充值凭证核验与入账记录",
  "store-refunds": "退款审批、原因与自动原路退回",
  "store-creators": "创作者认证、分成比例与结算状态",
  "store-withdrawals": "提现审批、账户核验与打款记录",
  "store-channels": "微信/支付宝等支付渠道参数配置",
  "store-settings": "抽佣比例、结算周期与风控规则",
  "store-reconcile": "平台流水与渠道账单差额核对",
  "store-audit": "资金变动与财务操作完整审计",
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

type IconTone = "blue" | "emerald" | "violet" | "gold" | "amber" | "coral";

const ITEM_META: Record<string, { icon: LucideIcon; tone: IconTone }> = {
  // monitor
  "system-monitor": { icon: Gauge, tone: "emerald" },
  process: { icon: Cpu, tone: "blue" },
  tasks: { icon: Layers, tone: "violet" },
  tcp: { icon: Network, tone: "blue" },
  ips: { icon: Globe, tone: "blue" },
  traffic: { icon: TrendingUp, tone: "emerald" },
  "network-notice": { icon: Bell, tone: "amber" },
  services: { icon: Activity, tone: "emerald" },
  deployments: { icon: Rocket, tone: "violet" },
  emergency: { icon: AlertTriangle, tone: "coral" },
  alerts: { icon: ShieldAlert, tone: "coral" },
  "alert-rules": { icon: Wrench, tone: "amber" },
  // review
  "apps-center": { icon: Boxes, tone: "blue" },
  videos: { icon: Video, tone: "coral" },
  "ai-review": { icon: Sparkles, tone: "violet" },
  content: { icon: FileCheck2, tone: "emerald" },
  "decor-review": { icon: Palette, tone: "amber" },
  "review-stats": { icon: BarChart3, tone: "blue" },
  "review-policy": { icon: FileCode2, tone: "violet" },
  "comm-center": { icon: ShieldCheck, tone: "emerald" },
  "comm-events": { icon: FileWarning, tone: "coral" },
  "comm-shares": { icon: Share2, tone: "blue" },
  "comm-accounts": { icon: UserCog, tone: "amber" },
  "super-center": { icon: Scale, tone: "gold" },
  "super-cases": { icon: ArchiveRestore, tone: "violet" },
  "super-policy": { icon: FileCode2, tone: "blue" },
  "super-appeals": { icon: RefreshCcw, tone: "amber" },
  "super-audit": { icon: ScrollText, tone: "emerald" },
  "ai-usage": { icon: BarChart3, tone: "blue" },
  "ai-settings": { icon: Settings2, tone: "gold" },
  "ai-batch": { icon: Layers, tone: "violet" },
  "ai-classify": { icon: FolderCog, tone: "emerald" },
  "ai-space": { icon: Sparkles, tone: "violet" },
  "ai-resource-center": { icon: Database, tone: "blue" },
  // access
  "ip-rules": { icon: ShieldAlert, tone: "coral" },
  "account-limits": { icon: Lock, tone: "amber" },
  "video-beta": { icon: Video, tone: "violet" },
  keywords: { icon: Flag, tone: "violet" },
  // business
  users: { icon: Users, tone: "blue" },
  "community-access": { icon: UserCheck, tone: "emerald" },
  reports: { icon: Flag, tone: "coral" },
  messages: { icon: MessageSquareWarning, tone: "amber" },
  appeals: { icon: Scale, tone: "violet" },
  comments: { icon: MessageSquareWarning, tone: "blue" },
  "app-download": { icon: Rocket, tone: "gold" },
  // business-ops
  "store-overview": { icon: Store, tone: "gold" },
  "store-products": { icon: ShoppingBag, tone: "blue" },
  "store-orders": { icon: Receipt, tone: "emerald" },
  "store-recharges": { icon: CreditCard, tone: "emerald" },
  "store-refunds": { icon: RefreshCcw, tone: "coral" },
  "store-creators": { icon: Users, tone: "violet" },
  "store-withdrawals": { icon: Wallet, tone: "amber" },
  "store-channels": { icon: CreditCard, tone: "blue" },
  "store-settings": { icon: Settings2, tone: "gold" },
  "store-reconcile": { icon: Scale, tone: "emerald" },
  "store-audit": { icon: ScrollText, tone: "violet" },
  ads: { icon: Megaphone, tone: "amber" },
  "ads-billing": { icon: Receipt, tone: "blue" },
  "exploration-ad": { icon: Sparkles, tone: "gold" },
  membership: { icon: Crown, tone: "gold" },
  "membership-benefits": { icon: Gift, tone: "violet" },
  "membership-sponsor": { icon: Heart, tone: "coral" },
  "membership-students": { icon: GraduationCap, tone: "emerald" },
  "membership-notices": { icon: Megaphone, tone: "blue" },
  distribution: { icon: TrendingUp, tone: "blue" },
  cost: { icon: Wallet, tone: "amber" },
  support: { icon: Headphones, tone: "emerald" },
  "home-banners": { icon: ImageIcon, tone: "violet" },
  "app-splash": { icon: Sparkles, tone: "gold" },
  "topic-events": { icon: Sparkles, tone: "amber" },
  "popup-announcement": { icon: Megaphone, tone: "amber" },
  "official-notices": { icon: Bell, tone: "blue" },
  // media
  storage: { icon: HardDrive, tone: "blue" },
  trash: { icon: Trash2, tone: "coral" },
  "media-service": { icon: Activity, tone: "emerald" },
  "cover-templates": { icon: ImageIcon, tone: "violet" },
  // logs
  "access-logs": { icon: ScrollText, tone: "blue" },
  audit: { icon: KeyRound, tone: "gold" },
};

/** 一级导航的二级入口页：对齐标准范例的 iOS 分组列表卡（微色图标底盒 + 双行标题 + 右侧计数与箭头）。 */
export default function AdminHub({
  tab,
  counts,
  onNavigate,
}: {
  tab: Exclude<AdminTab, "overview">;
  counts: Partial<Record<string, number>>;
  onNavigate: (section: string) => void;
}) {
  return (
    <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 20 }}>
      {ADMIN_HUB_GROUPS[tab].map((group) => (
        <div key={group.title}>
          <div className="ab-section__head" style={{ padding: "0 4px", marginBottom: 9 }}>
            <h2 className="ab-section__title" style={{ fontSize: 15, fontWeight: 650, color: "var(--ab-ink)" }}>{group.title}</h2>
            <span className="ab-section__meta">{group.items.length} 项</span>
          </div>
          <Group>
            {group.items.map((key) => {
              const count = counts[key] || 0;
              const meta = ITEM_META[key] || { icon: Layers, tone: "blue" as IconTone };
              const Icon = meta.icon;
              return (
                <button key={key} type="button" className="ab-row" onClick={() => onNavigate(key)}>
                  <span className={`ab-row__icon tone-${meta.tone}`} aria-hidden="true">
                    <Icon size={17} strokeWidth={1.9} />
                  </span>
                  <span className="ab-row__body">
                    <span className="ab-row__title">{ADMIN_TITLES[key] || key}</span>
                    <span className="ab-row__meta">{DESCRIPTIONS[key] || ""}</span>
                  </span>
                  {count > 0 ? <span className="ab-chip bad">{count}</span> : null}
                  <ChevronRight size={16} className="ab-row__chev" aria-hidden="true" />
                </button>
              );
            })}
          </Group>
        </div>
      ))}
    </div>
  );
}
