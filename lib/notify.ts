/**
 * 黑卡 HEIKA · 统一通知管理器（Notification Manager，第四阶段全局管理引擎）
 * 所有页面的轻量操作反馈统一经此入口分发，渲染宿主（如 NoticeBanner、
 * Nexus 场景内嵌提示）监听 heika:notify 事件自行呈现，保证：
 *   - 同内容合并（防重复堆叠）
 *   - 队列限流（默认最多 12 条待播，溢出合并为一条汇总）
 *   - 类型自动判定（error/like/comment/bookmark/follow/rating/message/reward/content/account/success/general）
 *   - 标题自动归纳（操作完成/操作未完成/各类型提醒）
 * 与 Community.tsx 既有 toast 行为保持一致；新页面应直接调用 notify()。
 */
export type NotifyKind = "general" | "success" | "error" | "message" | "content" | "reward" | "account" | "like" | "comment" | "bookmark" | "follow" | "rating";
export type NotifyOptions = { title?: string; kind?: NotifyKind };
export type NotifyPayload = {
  title: string;
  body: string;
  kind: NotifyKind;
  createdAt: number;
  priority: boolean;
};

export const NOTIFY_EVENT = "heika:notify";
const MAX_QUEUE = 12;
const queue: NotifyPayload[] = [];
let overflowNotice: NotifyPayload | null = null;

const ERROR_RE = /(失败|错误|无效|不能|暂不可用|未保存|未能|超时|异常)/;
const SUCCESS_RE = /(成功|已保存|已发布|已领取|完成|已生效|已复制|已收藏|已取消收藏|已删除|已提交|已开启|已关闭|已停用|已恢复|已撤销|已发放|已通过|已驳回|已下架|已上架|已更新|已应用|已核验|已处理|已启用|已重置|已清理|已取消|已发送|已创建|已移除|已调整|已同步|已标记|已修改|已生成|已绑定|已解绑|已重启|已写入|已暂停)/;
const PRIORITY_KINDS: NotifyKind[] = ["error", "account", "like", "comment"];

function detectKind(body: string): NotifyKind {
  if (ERROR_RE.test(body)) return "error";
  if (/(点赞|赞了|赞同)/.test(body)) return "like";
  if (/(评论|回复)/.test(body)) return "comment";
  if (/(收藏|书签)/.test(body)) return "bookmark";
  if (/(关注|粉丝)/.test(body)) return "follow";
  if (/(评分|评级|星级)/.test(body)) return "rating";
  if (/(私信|新消息|消息)/.test(body)) return "message";
  if (/(奖励|经验|等级|会员)/.test(body)) return "reward";
  if (/(图片|视频|作品|草稿|发布|上传)/.test(body)) return "content";
  if (/(账号|登录|安全|密码)/.test(body)) return "account";
  if (SUCCESS_RE.test(body)) return "success";
  return "general";
}

function titleFor(kind: NotifyKind, fallback: string): string {
  switch (kind) {
    case "error": return "操作未完成";
    case "success": return "操作完成";
    case "like": return "点赞提醒";
    case "comment": return "评论提醒";
    case "bookmark": return "收藏提醒";
    case "follow": return "关注动态";
    case "rating": return "评分提醒";
    case "message": return "社区动态";
    case "reward": return "探索进度";
    case "content": return "内容提醒";
    case "account": return "账号提醒";
    default: return fallback;
  }
}

function dispatch(payload: NotifyPayload) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<NotifyPayload>(NOTIFY_EVENT, { detail: payload }));
}

/**
 * 统一轻量通知入口。返回 false 表示消息为空被忽略。
 * 相同（title+body）在待播队列中只保留一条；队列满时合并为一条汇总提示。
 */
export function notify(message: string, options: NotifyOptions = {}): boolean {
  const body = message.trim();
  if (!body) return false;
  const kind: NotifyKind = options.kind || detectKind(body);
  const title = options.title || titleFor(kind, "HEIKA 提醒");
  const payload: NotifyPayload = { title, body, kind, createdAt: Date.now(), priority: PRIORITY_KINDS.includes(kind) };
  if (queue.some((item) => item.title === title && item.body === body)) return true;
  if (queue.length >= MAX_QUEUE) {
    if (!overflowNotice) {
      overflowNotice = { title: "更多提醒", body: "还有新的提醒，请前往消息中心查看。", kind: "general", createdAt: Date.now(), priority: false };
      queue.push(overflowNotice);
      dispatch(overflowNotice);
    }
    return true;
  }
  queue.push(payload);
  dispatch(payload);
  return true;
}

/** 渲染宿主在展示完一条后调用，驱动队列推进 */
export function ackNotify(payload: NotifyPayload) {
  const index = queue.findIndex((item) => item.title === payload.title && item.body === payload.body);
  if (index >= 0) queue.splice(index, 1);
  if (overflowNotice && !queue.includes(overflowNotice)) overflowNotice = null;
}

/** 订阅统一通知事件（渲染宿主使用），返回取消订阅函数 */
export function subscribeNotify(listener: (payload: NotifyPayload) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => listener((event as CustomEvent<NotifyPayload>).detail);
  window.addEventListener(NOTIFY_EVENT, handler);
  return () => window.removeEventListener(NOTIFY_EVENT, handler);
}
