import { NextRequest } from "next/server";
import { ApiError, jsonBody, respond } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { adminClient } from "@/lib/server/admin-client";
import { recordModerationAudit } from "@/lib/server/moderation-audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const selectFields = "enabled,region,message,version,cooldown_days,latency_threshold_ms,sample_count,sample_interval_ms,timeout_ms,updated_at";

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "network.manage");
    const { data, error } = await adminClient().from("network_notice_settings").select(selectFields).eq("id", "global").maybeSingle();
    if (error) throw new ApiError(503, "网络提示配置暂不可用");
    return data ?? { enabled: false, region: "", message: "", version: 1, cooldown_days: 7, latency_threshold_ms: 1800, sample_count: 3, sample_interval_ms: 250, timeout_ms: 3500 };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requirePermission(req, "network.manage");
    const body = await jsonBody(req);
    const region = typeof body.region === "string" ? body.region.trim() : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const enabled = body.enabled === true;
    if (region.length > 40) throw new ApiError(400, "服务区域最多 40 个字");
    if (message.length > 1000) throw new ApiError(400, "提示内容最多 1000 个字");
    if (enabled && (!region || !message)) throw new ApiError(400, "开启提示前请填写服务区域和提示内容");

    const int = (value: unknown, fallback: number, min: number, max: number, label: string) => {
      const parsed = Number(value ?? fallback);
      if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new ApiError(400, `${label}须为 ${min}–${max} 的整数`);
      return parsed;
    };
    const cooldownDays = int(body.cooldown_days, 7, 1, 60, "展示周期");
    const latencyThresholdMs = int(body.latency_threshold_ms, 1800, 300, 10000, "延迟阈值");
    const sampleCount = int(body.sample_count, 3, 1, 5, "采样次数");
    const sampleIntervalMs = int(body.sample_interval_ms, 250, 100, 1000, "采样间隔");
    const timeoutMs = int(body.timeout_ms, 3500, 1000, 10000, "单次超时");
    const db = adminClient();
    const current = await db.from("network_notice_settings").select(selectFields).eq("id", "global").maybeSingle();
    if (current.error) throw new ApiError(503, "读取网络提示配置失败");
    const previous = current.data;
    // Version is the user-facing notice revision. Tuning measurement/cooldown
    // must not override a user's "do not remind" choice.
    const noticeChanged = !previous || previous.enabled !== enabled || previous.region !== region || previous.message !== message;
    const version = Number(previous?.version || 0) + (noticeChanged ? 1 : 0);
    const { data, error } = await db.from("network_notice_settings").upsert({
      id: "global", enabled, region, message, version: Math.max(1, version),
      cooldown_days: cooldownDays, latency_threshold_ms: latencyThresholdMs,
      sample_count: sampleCount, sample_interval_ms: sampleIntervalMs, timeout_ms: timeoutMs,
      updated_at: new Date().toISOString(), updated_by: user.id,
    }, { onConflict: "id" }).select(selectFields).single();
    if (error) throw new ApiError(500, "保存网络提示配置失败");
    await recordModerationAudit(db, {
      actorId: user.id,
      action: "network_notice_updated",
      targetType: "network_notice",
      targetId: "global",
      reason: noticeChanged ? "更新网络提示文案或开关" : "调整弱网探测参数",
      details: {
        before: previous || null,
        after: data,
        rollback_available: Boolean(previous),
      },
    });
    return data;
  });
}
