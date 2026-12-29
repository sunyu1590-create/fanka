"use client";

import { useEffect, useState } from "react";
import { cloudRequest } from "@/lib/cloud";
import { emitGlobalNotice } from "./NoticeCenterProvider";
import "./notifications.css";

type CreatorDailyMode = "auto" | "on" | "off";

type NotificationSettingsPayload = {
  commentsEnabled?: boolean;
  creatorIncentiveEnabled?: boolean;
  creatorMilestoneEnabled?: boolean;
  creatorDailyMode?: string;
  dailyAutoEligible?: boolean;
  daily30dViews?: number;
};

function parseDailyMode(raw: unknown): CreatorDailyMode {
  return raw === "on" || raw === "off" || raw === "auto" ? raw : "auto";
}

const DAILY_OPTIONS: Array<{ id: CreatorDailyMode; label: string }> = [
  { id: "auto", label: "自动" },
  { id: "on", label: "开启" },
  { id: "off", label: "关闭" },
];

export default function NotificationSettings({ accountId, messagesEnabled, onMessagesChange, onNotice }: { accountId: string | null; messagesEnabled: boolean; onMessagesChange: () => void; onNotice: (message: string) => void }) {
  const [commentsEnabled, setCommentsEnabled] = useState(true);
  const [creatorIncentiveEnabled, setCreatorIncentiveEnabled] = useState(true);
  const [creatorMilestoneEnabled, setCreatorMilestoneEnabled] = useState(true);
  const [creatorDailyMode, setCreatorDailyMode] = useState<CreatorDailyMode>("auto");
  const [dailyAutoEligible, setDailyAutoEligible] = useState<boolean | null>(null);
  const [daily30dViews, setDaily30dViews] = useState<number | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const reportError = (msg: string) => { if (msg.trim()) emitGlobalNotice(msg, { kind: "error" }); };

  useEffect(() => {
    setPermission("Notification" in window ? Notification.permission : "unsupported");
  }, []);
  useEffect(() => {
    if (!accountId) return;
    let active = true;
    setLoading(true);
    void cloudRequest("/api/v1/settings/notifications").then((data: NotificationSettingsPayload | null) => {
      if (!active) return;
      if (!data) { reportError("登录状态已失效，请重新登录"); return; }
      setCommentsEnabled(data.commentsEnabled !== false);
      setCreatorIncentiveEnabled(data.creatorIncentiveEnabled !== false);
      setCreatorMilestoneEnabled(data.creatorMilestoneEnabled !== false);
      setCreatorDailyMode(parseDailyMode(data.creatorDailyMode));
      setDailyAutoEligible(typeof data.dailyAutoEligible === "boolean" ? data.dailyAutoEligible : null);
      setDaily30dViews(typeof data.daily30dViews === "number" && Number.isFinite(data.daily30dViews) ? data.daily30dViews : null);
    }).catch((cause) => { if (active) reportError(cause instanceof Error ? cause.message : "读取通知设置失败"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [accountId]);

  const patchPreference = async (key: string, payload: Record<string, boolean | CreatorDailyMode>, rollback: () => void) => {
    if (!accountId || savingKey || loading) return;
    setSavingKey(key);
    try {
      const result = await cloudRequest("/api/v1/settings/notifications", payload, "PATCH");
      if (!result) throw new Error("登录状态已失效，请重新登录");
      onNotice("已同步至账号");
    } catch {
      rollback();
      reportError("同步失败，请重试");
    } finally { setSavingKey(null); }
  };

  const toggleComments = () => {
    const prev = commentsEnabled;
    const next = !prev;
    setCommentsEnabled(next);
    void patchPreference("comments", { commentsEnabled: next }, () => setCommentsEnabled(prev));
  };

  const toggleIncentive = () => {
    const prev = creatorIncentiveEnabled;
    const next = !prev;
    setCreatorIncentiveEnabled(next);
    void patchPreference("incentive", { creatorIncentiveEnabled: next }, () => setCreatorIncentiveEnabled(prev));
  };

  const toggleMilestone = () => {
    const prev = creatorMilestoneEnabled;
    const next = !prev;
    setCreatorMilestoneEnabled(next);
    void patchPreference("milestone", { creatorMilestoneEnabled: next }, () => setCreatorMilestoneEnabled(prev));
  };

  const changeDailyMode = (next: CreatorDailyMode) => {
    if (next === creatorDailyMode) return;
    const prev = creatorDailyMode;
    setCreatorDailyMode(next);
    void patchPreference("daily", { creatorDailyMode: next }, () => setCreatorDailyMode(prev));
  };

  const requestPermission = async () => {
    if (permission === "unsupported") return onNotice("此浏览器不支持通知");
    try {
      const next = await Notification.requestPermission();
      setPermission(next);
      if (next === "granted") onNotice("已保存至此设备");
    } catch { reportError("无法请求浏览器通知权限"); }
  };

  const showDailyHelper = dailyAutoEligible !== null || daily30dViews !== null;

  return <div className="notification-settings">
    <div className="settings-module"><div className="settings-module-heading"><strong>提醒方式</strong></div>
      <div className="switch-row"><span><strong>私信消息</strong><small>此设备在页面保持连接期间提醒；浏览器关闭后的后台推送暂未开放。</small></span><button type="button" role="switch" aria-checked={messagesEnabled} aria-label="私信消息" className={`toggle-switch ${messagesEnabled ? "on" : ""}`} onClick={onMessagesChange}><i/></button></div>
      <div className="switch-row"><span><strong>评论与回复通知</strong><small>{accountId ? "控制通知中心中新评论与回复的站内提醒" : "登录后可同步和管理此项偏好"}</small></span>{accountId ? <button type="button" role="switch" aria-checked={commentsEnabled} aria-label="评论与回复通知" disabled={loading || Boolean(savingKey)} className={`toggle-switch ${commentsEnabled ? "on" : ""}`} onClick={toggleComments}><i/></button> : <small>登录后设置</small>}</div>
      <div className="switch-row notification-unavailable"><span><strong>每日探索提醒</strong><small>该功能正在完善中</small></span><small>未开放</small></div>
    </div>
    <div className="settings-module"><div className="settings-module-heading"><strong>创作者通知</strong></div>
      <div className="switch-row"><span><strong>创作者激励通知</strong><small>{accountId ? "优质作品扶持、曝光奖励到账时提醒" : "登录后可同步和管理此项偏好"}</small></span>{accountId ? <button type="button" role="switch" aria-checked={creatorIncentiveEnabled} aria-label="创作者激励通知" disabled={loading || Boolean(savingKey)} className={`toggle-switch ${creatorIncentiveEnabled ? "on" : ""}`} onClick={toggleIncentive}><i/></button> : <small>登录后设置</small>}</div>
      <div className="switch-row"><span><strong>粉丝与作品里程碑通知</strong><small>{accountId ? "粉丝数或作品互动达成里程碑时推送并支持生成海报" : "登录后可同步和管理此项偏好"}</small></span>{accountId ? <button type="button" role="switch" aria-checked={creatorMilestoneEnabled} aria-label="粉丝与作品里程碑通知" disabled={loading || Boolean(savingKey)} className={`toggle-switch ${creatorMilestoneEnabled ? "on" : ""}`} onClick={toggleMilestone}><i/></button> : <small>登录后设置</small>}</div>
      <div className="switch-row">
        <span>
          <strong>创作者日报</strong>
          <small>{accountId ? "自动（曝光达标自动开启）/ 开启 / 关闭" : "登录后可同步和管理此项偏好"}</small>
          {accountId && showDailyHelper && (
            <small className="nc-settings-helper">
              {`自动规则：近 30 天曝光 ≥ 100 或昨日 ≥ 30 自动推送${daily30dViews !== null ? `；当前近 30 天：${daily30dViews}` : ""}${dailyAutoEligible !== null ? `（${dailyAutoEligible ? "已达标" : "未达标"}）` : ""}`}
            </small>
          )}
        </span>
        {accountId ? (
          <div className="nc-daily-segment" role="radiogroup" aria-label="创作者日报">
            {DAILY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={creatorDailyMode === opt.id}
                disabled={loading || Boolean(savingKey)}
                className={creatorDailyMode === opt.id ? "is-active" : ""}
                onClick={() => changeDailyMode(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : <small>登录后设置</small>}
      </div>
    </div>
    <div className="settings-module notification-permission-row"><div className="settings-module-heading"><strong>通知权限</strong><small>{permission === "granted" ? "已允许" : permission === "denied" ? "已拒绝" : permission === "unsupported" ? "浏览器不支持" : "尚未授权"}</small></div>
      {permission === "denied" ? <p className="settings-note">请在浏览器的网站权限中允许通知，再回来使用私信提醒。</p> : permission === "granted" ? <p className="settings-note">系统权限已允许；提醒仍受上方私信设置控制。</p> : <button type="button" className="secondary-button" disabled={permission === "unsupported"} onClick={() => void requestPermission()}>允许此设备通知</button>}
    </div>
  </div>;
}
