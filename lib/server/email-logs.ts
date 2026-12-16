import { adminClient } from "./admin-client";
import type { VerificationPurpose } from "./aliyun-mail";

export type EmailSendStatus = "sent" | "failed";

/**
 * 写入一条邮件发送日志（成功或失败）。
 * 仅用于健康检查监控与管理端统计，写日志失败不能阻断发信主流程。
 */
export async function recordEmailSend({
  email,
  purpose,
  status,
  ip,
  error,
}: {
  email: string;
  purpose: VerificationPurpose;
  status: EmailSendStatus;
  ip?: string | null;
  error?: string | null;
}) {
  try {
    await adminClient()
      .from("email_send_logs")
      .insert({
        email,
        purpose,
        status,
        request_ip: ip || null,
        error: error ? error.slice(0, 300) : null,
      });
  } catch (cause) {
    console.warn("[email-logs] record failed", cause instanceof Error ? cause.message : cause);
  }
}
