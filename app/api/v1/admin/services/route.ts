import { NextRequest } from "next/server";
import { respond, ApiError, jsonBody } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { requireReauth } from "@/lib/server/reauth";
import { adminClient } from "@/lib/server/admin-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SERVICES = [
  { key: "web", label: "Web 服务", kind: "web", container: "fanka" },
  { key: "api", label: "业务 API", kind: "api", container: "fanka" },
  { key: "ai-worker", label: "AI 任务服务", kind: "ai", container: "fanka-ai-worker" },
  { key: "metrics", label: "监控采集", kind: "worker", container: "fanka-metrics" },
  { key: "database", label: "数据库", kind: "db", container: "supabase-db" },
  { key: "storage", label: "媒体存储", kind: "media", container: "supabase-storage" },
  { key: "edge", label: "反向代理", kind: "web", container: "caddy" },
];

/** 服务器与服务状态：优先读取宿主机进程表，对数据库与媒体存储补充实时可达性探活。 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "server.read");
    const admin = adminClient();
    const forceProbe = req.nextUrl.searchParams.get("probe") === "1";
    const targetService = req.nextUrl.searchParams.get("service") || "";
    const nowIso = new Date().toISOString();

    const dbStarted = Date.now();
    const [
      { data: processes, error: processError },
      { data: registry, error: registryError },
      { data: deployments },
      { data: flags, error: flagsError },
    ] = await Promise.all([
      admin.from("system_processes").select("service_key,label,scope,status,pid,process_count,cpu_percent,mem_bytes,started_at,captured_at"),
      admin.from("server_services").select("*"),
      admin.from("server_deployments").select("id,version,image,status,note,deployed_at").order("deployed_at", { ascending: false }).limit(20),
      admin.from("system_flags").select("key,value,updated_at"),
    ]);
    const dbProbeMs = Math.max(1, Date.now() - dbStarted);
    const dbReachable = !flagsError || !processError || !registryError;

    const byKey = new Map((registry || []).map((row) => [row.key, row]));
    const processByKey = new Map((processes || []).map((row) => [row.service_key, row]));

    const storageKnown = byKey.get("storage")?.status === "running" || processByKey.get("storage")?.status === "running";
    const needStorageProbe = forceProbe || targetService === "storage" || targetService === "media" || !storageKnown;
    let storageProbe: { ok: boolean; ms: number; buckets: number; error: string | null } | null = null;
    if (needStorageProbe) {
      const storageStarted = Date.now();
      try {
        const { data: buckets, error } = await admin.storage.listBuckets();
        storageProbe = {
          ok: !error,
          ms: Math.max(1, Date.now() - storageStarted),
          buckets: buckets?.length ?? 0,
          error: error?.message || null,
        };
      } catch (err) {
        storageProbe = {
          ok: false,
          ms: Math.max(1, Date.now() - storageStarted),
          buckets: 0,
          error: err instanceof Error ? err.message : "存储服务探活异常",
        };
      }
    }

    const services = SERVICES.map((service) => {
      const registered = byKey.get(service.key);
      const proc = processByKey.get(service.key);

      let status = registered?.status || (proc?.status === "running" ? "running" : proc?.status || "unknown");
      let health = registered?.health || (proc?.status === "running" ? "healthy" : "unknown");
      let updatedAt = registered?.updated_at || proc?.captured_at || null;
      let probeMs: number | null = null;
      let probeSource: "registry" | "host_process" | "live_probe" | "runtime" | "unconfigured" =
        registered?.status ? "registry" : proc?.status ? "host_process" : "unconfigured";
      let detail = registered?.status
        ? "来自服务注册表上报"
        : proc?.status
          ? "来自宿主机进程采集"
          : "宿主机探针暂未上报";

      if ((service.key === "web" || service.key === "api") && (status === "unknown" || forceProbe)) {
        status = "running";
        health = "healthy";
        updatedAt = nowIso;
        probeMs = 1;
        probeSource = "runtime";
        detail = service.key === "web" ? "当前 Web 实例运行中" : "当前业务接口响应正常";
      } else if (service.key === "database" && (status === "unknown" || forceProbe || targetService === "db" || targetService === "database")) {
        status = dbReachable ? "running" : "failed";
        health = dbReachable ? "healthy" : "unhealthy";
        updatedAt = nowIso;
        probeMs = dbProbeMs;
        probeSource = "live_probe";
        detail = dbReachable ? `数据库连接正常 · ${dbProbeMs} ms` : (flagsError?.message || "数据库探测异常");
      } else if (service.key === "storage" && storageProbe && (status === "unknown" || forceProbe || targetService === "storage" || targetService === "media")) {
        status = storageProbe.ok ? "running" : "failed";
        health = storageProbe.ok ? "healthy" : "unhealthy";
        updatedAt = nowIso;
        probeMs = storageProbe.ms;
        probeSource = "live_probe";
        detail = storageProbe.ok
          ? `对象存储可达 · ${storageProbe.buckets} 个存储桶 · ${storageProbe.ms} ms`
          : (storageProbe.error || "对象存储探测异常");
      }

      return {
        ...service,
        status,
        health,
        version: registered?.version || null,
        started_at: registered?.started_at || proc?.started_at || null,
        cpu_percent: proc?.cpu_percent == null ? null : Number(proc.cpu_percent),
        mem_bytes: proc?.mem_bytes == null ? null : Number(proc.mem_bytes),
        pid: proc?.pid == null ? null : Number(proc.pid),
        updated_at: updatedAt,
        probe_ms: probeMs,
        probe_source: probeSource,
        detail,
      };
    });

    const onlineCount = services.filter((item) => item.status === "running").length;
    const siteMode = (flags || []).find((row) => row.key === "site_mode")?.value || { mode: "normal" };
    const features = (flags || []).find((row) => row.key === "features")?.value || {};

    return {
      services,
      summary: {
        online: onlineCount,
        total: services.length,
      },
      deployments: deployments || [],
      site_mode: siteMode,
      features,
      uptime_seconds: Math.round(process.uptime()),
      node_version: process.version,
      note: "服务状态综合进程采集与实时可达性探活。",
    };
  });
}

/** 维护模式与功能开关：写入数据库后由各业务接口实时读取，不依赖前端隐藏。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requirePermission(req, "server.manage");
    const body = await jsonBody(req);
    const action = String(body.action || "");
    // 重启服务与全站维护会中断线上访问，必须二次验证。
    if (action === "restart" || action === "flags") requireReauth(req, user.id);
    const admin = adminClient();

    if (action === "flags") {
      const mode = String((body.mode as string) || "normal");
      if (!["normal", "readonly", "eco", "maintenance"].includes(mode)) throw new ApiError(400, "模式无效");
      const features = body.features && typeof body.features === "object" ? body.features : null;
      if (features) {
        const allowed = ["register", "publish", "comment", "dm", "upload", "download", "ai", "apk"];
        for (const key of Object.keys(features)) {
          if (!allowed.includes(key)) throw new ApiError(400, `未知功能开关：${key}`);
        }
      }
      const { error: modeError } = await admin.from("system_flags").upsert({
        key: "site_mode", value: { mode }, updated_by: user.id, updated_at: new Date().toISOString(),
      }, { onConflict: "key" });
      if (modeError) throw new ApiError(500, "维护模式写入失败");
      if (features) {
        const { data: current } = await admin.from("system_flags").select("value").eq("key", "features").maybeSingle();
        const merged = { ...(current?.value as Record<string, boolean> || {}), ...features };
        const { error } = await admin.from("system_flags").upsert({
          key: "features", value: merged, updated_by: user.id, updated_at: new Date().toISOString(),
        }, { onConflict: "key" });
        if (error) throw new ApiError(500, "功能开关写入失败");
      }
      await admin.from("admin_action_logs").insert({
        actor_id: user.id, action: "system_flags_update", target: "system_flags",
        detail: { mode, features },
      });
      return { mode, features: features || "unchanged" };
    }

    if (action === "restart") {
      const key = String(body.key || "");
      const target = SERVICES.find((service) => service.key === key);
      if (!target) throw new ApiError(400, "未知服务");
      // 运维代理未安装时明确返回不可用，不伪造执行成功。
      try {
        const result = await callOpsAgent("/restart", { container: target.container });
        await admin.from("admin_action_logs").insert({
          actor_id: user.id, action: "service_restart", target: target.container,
          detail: { key, result },
        });
        return { restarted: true, ...result };
      } catch (error) {
        throw new ApiError(503, `运维代理不可用：${error instanceof Error ? error.message : "未安装"}`);
      }
    }

    throw new ApiError(400, "未知操作");
  });
}

/** 通过 UNIX socket 调用宿主机受限代理（只允许白名单容器）。 */
async function callOpsAgent(path: string, payload: Record<string, unknown>) {
  const http = await import("node:http");
  const token = process.env.OPS_AGENT_TOKEN || "";
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const request = http.request({
      socketPath: process.env.OPS_AGENT_SOCKET || "/run/heika-ops.sock",
      path, method: "POST", timeout: 15_000,
      headers: { "content-type": "application/json", "x-ops-token": token },
    }, (response) => {
      let text = "";
      response.on("data", (chunk) => { text += chunk; });
      response.on("end", () => {
        try {
          const parsed = JSON.parse(text || "{}");
          if ((response.statusCode || 500) >= 400) reject(new Error(parsed.error || `HTTP ${response.statusCode}`));
          else resolve(parsed);
        } catch {
          reject(new Error(`代理返回无效内容（HTTP ${response.statusCode}）`));
        }
      });
    });
    request.on("error", (error) => reject(error));
    request.on("timeout", () => { request.destroy(); reject(new Error("代理响应超时")); });
    request.end(JSON.stringify(payload));
  });
}
