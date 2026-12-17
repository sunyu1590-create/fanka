import { adminClient } from "./admin-client";
import { sendPlainEmail } from "./aliyun-mail";

/**
 * 统一结果通知：站内通知中心 + 邮件 + APP 推送。
 *
 * - 站内通知：写入 app_notifications，APP 端轮询到后转本地推送
 * - 邮件：用户有邮箱时发送，失败不影响其它通道
 * - APP 推送：与站内通知同源（APP 轮询即触发系统通知）
 */
export type ResultNotification = {
  userId: string;
  type: string;
  title: string;
  body: string;
  /** 关联实体 id（工单 / 申诉），用于去重 */
  entityId?: string;
  link?: string;
};

export async function sendResultNotification(notification: ResultNotification): Promise<void> {
  const admin = adminClient();
  const entityId = notification.entityId || notification.userId;

  // 1) 站内通知中心
  try {
    await admin.from("app_notifications").upsert(
      {
        recipient_id: notification.userId,
        notification_type: notification.type,
        entity_id: entityId,
        title: notification.title,
      },
      { onConflict: "recipient_id,notification_type,entity_id" },
    );
  } catch (error) {
    console.error("[notify] 站内通知写入失败", error instanceof Error ? error.message : error);
  }

  // 2) 邮件
  try {
    const { data: profile } = await admin.from("profiles").select("email").eq("id", notification.userId).maybeSingle();
    const email = String((profile as { email?: string } | null)?.email || "");
    if (email.includes("@")) {
      const html = `<!doctype html><html lang="zh-CN"><body style="margin:0;padding:24px;background:#f5f6f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',Arial,sans-serif">
<div style="max-width:460px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px">
<div style="font-size:13px;color:#8a8f98;letter-spacing:.4px;margin-bottom:18px">HEIKA 黑卡</div>
<div style="font-size:19px;font-weight:700;color:#111111;margin-bottom:10px">${escapeHtml(notification.title)}</div>
<p style="font-size:13px;line-height:1.8;color:#555b66;margin:0 0 16px">${escapeHtml(notification.body)}</p>
<p style="font-size:12px;line-height:1.7;color:#7a808a;margin:0">这封邮件由黑卡客服系统自动发送。</p>
</div></body></html>`;
      await sendPlainEmail({ to: email, subject: `【HEIKA】${notification.title}`, html });
    }
  } catch (error) {
    console.error("[notify] 邮件发送失败", error instanceof Error ? error.message : error);
  }
}

function escapeHtml(value: string) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
