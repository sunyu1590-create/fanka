"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import NoticeBanner, {
  type NoticeBannerItem,
  type NoticeKind,
  type NoticeOptions,
} from "./NoticeBanner";
import { userMessage } from "@/lib/user-message";

export const HEIKA_NOTICE_EVENT = "heika:notice";

export type GlobalNoticeEventDetail = NoticeOptions & {
  body: string;
};

type NoticeCenterContextValue = {
  pushNotice: (body: string, options?: NoticeOptions) => void;
};

const NoticeCenterContext = createContext<NoticeCenterContextValue | null>(null);

function inferNoticeKind(body: string, explicit?: NoticeKind): NoticeKind {
  if (explicit) return explicit;
  if (/(失败|错误|无效|不能|暂不可用|未保存|未能|连不上)/.test(body)) return "error";
  if (/(券|碎片|奖励|经验|等级|会员|好运|保底|扭出|摇出|合成|端盒|宝箱)/.test(body)) return "reward";
  if (/(点赞|赞了|赞同|抱抱|喜欢|心动)/.test(body)) return "like";
  if (/(评论|回复|回信|夸夸|留言|纸条|明信片|漂流瓶)/.test(body)) return "comment";
  if (/(收藏|书签|图鉴|印章|摆进)/.test(body)) return "bookmark";
  if (/(关注|粉丝)/.test(body)) return "follow";
  if (/(评分|评级|星级)/.test(body)) return "rating";
  if (/(私信|新消息|消息)/.test(body)) return "message";
  if (/(图片|视频|作品|草稿|发布|上传)/.test(body)) return "content";
  if (/(账号|登录|安全|密码|同步|交换码|口令)/.test(body)) return "account";
  if (/(成功|已保存|已发布|已领取|已收到|已开启|已复制|已更新|解锁|进化|打卡|贴上|送出|完成)/.test(body)) return "success";
  return "general";
}

function inferNoticeTitle(kind: NoticeKind, hasActivate: boolean): string {
  if (!hasActivate) return kind === "error" ? "操作未完成" : "操作完成";
  switch (kind) {
    case "error":
      return "操作未完成";
    case "like":
      return "点赞提醒";
    case "comment":
      return "互动提醒";
    case "bookmark":
      return "收藏提醒";
    case "follow":
      return "关注动态";
    case "rating":
      return "评分提醒";
    case "message":
      return "社区动态";
    case "reward":
      return "探索进度";
    case "content":
      return "内容提醒";
    case "account":
      return "账号提醒";
    case "success":
      return "操作完成";
    default:
      return "HEIKA 提醒";
  }
}

/**
 * Emit a notification into the single global Notice Center from anywhere
 * (including decoupled rooms, viewers, or components outside React context).
 */
export function emitGlobalNotice(body: string, options: NoticeOptions = {}): void {
  if (typeof window === "undefined") return;
  const cleaned = (body || "").trim();
  if (!cleaned) return;
  window.dispatchEvent(
    new CustomEvent<GlobalNoticeEventDetail>(HEIKA_NOTICE_EVENT, {
      detail: { ...options, body: cleaned },
    }),
  );
}

export function useNoticeCenter(): NoticeCenterContextValue {
  const ctx = useContext(NoticeCenterContext);
  if (ctx) return ctx;
  return {
    pushNotice: (body, options) => emitGlobalNotice(body, options),
  };
}

/**
 * Global unified Notice Center provider.
 * Renders a single NoticeBanner portal above nav bars, drawers, and overlays.
 */
export default function NoticeCenterProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const [notice, setNotice] = useState<NoticeBannerItem | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const seqRef = useRef(0);
  const currentRef = useRef<NoticeBannerItem | null>(null);
  const queueRef = useRef<NoticeBannerItem[]>([]);
  const leavingRef = useRef(false);
  const autoTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const dismissRef = useRef<() => void>(() => {});

  useEffect(() => {
    setMounted(true);
    return () => {
      if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
    };
  }, []);

  const present = useCallback((item: NoticeBannerItem) => {
    currentRef.current = item;
    leavingRef.current = false;
    setNotice(item);
    setLeaving(false);
    setExpanded(false);
    if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
    const ms =
      item.kind === "message"
        ? 4600
        : item.kind === "error"
          ? 4200
          : item.body.length > 26
            ? 4400
            : 3200;
    autoTimerRef.current = window.setTimeout(() => dismissRef.current(), ms);
  }, []);

  const dismiss = useCallback(() => {
    if (!currentRef.current || leavingRef.current) return;
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    leavingRef.current = true;
    setLeaving(true);
    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      leavingRef.current = false;
      const next = queueRef.current.shift() || null;
      currentRef.current = null;
      if (next) present(next);
      else {
        setNotice(null);
        setLeaving(false);
        setExpanded(false);
      }
    }, 220);
  }, [present]);

  dismissRef.current = dismiss;

  const expand = useCallback(() => {
    setExpanded((v) => !v);
    if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
    autoTimerRef.current = window.setTimeout(() => dismissRef.current(), 6500);
  }, []);

  const pushNotice = useCallback(
    (rawMsg: string, options: NoticeOptions = {}) => {
      const cleaned = userMessage(rawMsg, rawMsg).trim();
      if (!cleaned) return;
      const kind = inferNoticeKind(cleaned, options.kind);
      const title = options.title || inferNoticeTitle(kind, Boolean(options.onActivate));
      const item: NoticeBannerItem = {
        ...options,
        id: ++seqRef.current,
        title,
        body: cleaned,
        createdAt: Date.now(),
        kind,
      };
      if (
        (currentRef.current?.title === title && currentRef.current?.body === cleaned) ||
        queueRef.current.some((q) => q.title === title && q.body === cleaned)
      ) {
        return;
      }
      if (!currentRef.current) {
        present(item);
      } else if (queueRef.current.length < 12) {
        queueRef.current.push(item);
      } else if (!queueRef.current.some((q) => q.title === "更多提醒")) {
        queueRef.current[queueRef.current.length - 1] = {
          id: ++seqRef.current,
          title: "更多提醒",
          body: "还有新的提醒，请前往消息中心查看。",
          createdAt: Date.now(),
          kind: "general",
        };
      }
    },
    [present],
  );

  useEffect(() => {
    const onGlobalNotice = (event: Event) => {
      const detail = (event as CustomEvent<GlobalNoticeEventDetail>).detail;
      if (!detail?.body) return;
      const { body, ...opts } = detail;
      pushNotice(body, opts);
    };
    window.addEventListener(HEIKA_NOTICE_EVENT, onGlobalNotice);
    return () => window.removeEventListener(HEIKA_NOTICE_EVENT, onGlobalNotice);
  }, [pushNotice]);

  return (
    <NoticeCenterContext.Provider value={{ pushNotice }}>
      {children}
      {mounted && typeof document !== "undefined" && notice
        ? createPortal(
            <div
              className="heika-global-notice-layer"
              style={{
                position: "fixed",
                inset: 0,
                pointerEvents: "none",
                zIndex: 9999,
              }}
            >
              <div style={{ pointerEvents: "auto" }}>
                <NoticeBanner
                  key={notice.id}
                  notice={notice}
                  leaving={leaving}
                  expanded={expanded}
                  onExpand={expand}
                  onDismiss={dismiss}
                />
              </div>
            </div>,
            document.body,
          )
        : null}
    </NoticeCenterContext.Provider>
  );
}
