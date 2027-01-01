import fs from "node:fs";
import path from "node:path";
import tls from "node:tls";
import { NextRequest } from "next/server";
import { respond, ApiError, jsonBody } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { requireReauth } from "@/lib/server/reauth";
import { adminClient } from "@/lib/server/admin-client";
import { isMissingTableError } from "@/lib/server/comment-ai-screen";
import { DEFAULT_COMMENT_AI_POLICY } from "@/lib/server/comment-ai-screen";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SERVICES = [
  { key: "web", label: "Web 服务", kind: "web", container: "fanka" },
  { key: "api", label: "业务 API", kind: "api", container: "fanka" },
  { key: "ai-worker", label: "AI 任务服务", kind: "ai", container: "fanka-ai-worker" },
  { key: "metrics", label: "监控采集", kind: "worker", container: "fanka-metrics" },
  { key: "database", label: "数据库", kind: "db", container: "supabase-db" },
  { key: "storage", label: "媒体存储", kind: "media", container: "supabase-storage" },
  { key: "auth", label: "认证服务", kind: "auth", container: "supabase-auth" },
  { key: "rest", label: "数据 API", kind: "rest", container: "supabase-rest" },
  { key: "realtime", label: "实时服务", kind: "realtime", container: "realtime-dev.supabase-realtime" },
  { key: "caddy", label: "反向代理", kind: "web", container: "caddy" },
];

type ProbePoint = { ok: boolean; latency_ms: number | null; probed_at: string };
type SelfCheck = { key: string; label: string; status: "ok" | "warn" | "bad"; detail: string; advice: string };

async function httpProbe(url: string, headers: Record<string, string> = {}, timeoutMs = 2000): Promise<{ ok: boolean; ms: number; status: number | null; error: string | null }> {
  const started = Date.now();
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
    return { ok: res.status < 500, ms: Math.max(1, Date.now() - started), status: res.status, error: res.status >= 500 ? `HTTP ${res.status}` : null };
  } catch (err) {
    return { ok: false, ms: Math.max(1, Date.now() - started), status: null, error: err instanceof Error ? err.message : "不可达" };
  }
}

async function probeLocalTlsDays(): Promise<{ ok: boolean; days: number | null; error: string | null }> {
  return new Promise((resolve) => {
    const socket = tls.connect(
      { host: "127.0.0.1", port: 443, servername: "heika.cloud", rejectUnauthorized: false, timeout: 1500 },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          socket.end();
          if (!cert?.valid_to) return resolve({ ok: false, days: null, error: "未读取到证书" });
          const days = Math.floor((new Date(cert.valid_to).getTime() - Date.now()) / 86_400_000);
          resolve({ ok: Number.isFinite(days) && days > 0, days: Number.isFinite(days) ? days : null, error: null });
        } catch {
          socket.end();
          resolve({ ok: false, days: null, error: "解析证书失败" });
        }
      },
    );
    socket.on("error", (err) => resolve({ ok: false, days: null, error: err.message }));
    socket.on("timeout", () => {
      socket.destroy();
      resolve({ ok: false, days: null, error: "TLS 检测超时" });
    });
  });
}

function sampleHistory(rows: ProbePoint[], maxPoints = 24): ProbePoint[] {
  if (rows.length <= maxPoints) return rows;
  const out: ProbePoint[] = [];
  const step = (rows.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i += 1) {
    out.push(rows[Math.round(i * step)]);
  }
  return out;
}

/** 服务器与服务状态：优先读取宿主机进程表，补充真实轻量探活、24h 趋势与系统自检。 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "server.read");
    const admin = adminClient();
    const forceProbe = req.nextUrl.searchParams.get("probe") === "1";
    const targetService = req.nextUrl.searchParams.get("service") || "";
    const nowIso = new Date().toISOString();
    const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
    const anonKey = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || anonKey;
    const port = process.env.PORT || "3000";
    const since24hIso = new Date(Date.now() - 24 * 3600_000).toISOString();

    const dbStarted = Date.now();
    const [
      { data: processes, error: processError },
      { data: registry, error: registryError },
      { data: deployments },
      { data: flags, error: flagsError },
      historyRes,
    ] = await Promise.all([
      admin.from("system_processes").select("service_key,label,scope,status,pid,process_count,cpu_percent,mem_bytes,started_at,captured_at"),
      admin.from("server_services").select("*"),
      admin.from("server_deployments").select("id,version,image,status,note,deployed_at").order("deployed_at", { ascending: false }).limit(20),
      admin.from("system_flags").select("key,value,updated_at"),
      admin.from("service_probe_history").select("service_key,ok,latency_ms,probed_at").gte("probed_at", since24hIso).order("probed_at", { ascending: true }).limit(2500),
    ]);
    const dbProbeMs = Math.max(1, Date.now() - dbStarted);
    const dbReachable = !flagsError || !processError || !registryError;

    const byKey = new Map((registry || []).map((row) => [row.key, row]));
    const processByKey = new Map((processes || []).map((row) => [row.service_key, row]));

    const lookupProc = (key: string) => (key === "caddy" ? processByKey.get("caddy") || processByKey.get("edge") : processByKey.get(key));
    const lookupReg = (key: string) => (key === "caddy" ? byKey.get("caddy") || byKey.get("edge") : byKey.get(key));

    const storageKnown = lookupReg("storage")?.status === "running" || lookupProc("storage")?.status === "running";
    const needStorageProbe = forceProbe || targetService === "storage" || targetService === "media" || !storageKnown;
    const needAuthProbe = forceProbe || targetService === "auth" || Boolean(supabaseUrl);
    const needRestProbe = forceProbe || targetService === "rest" || Boolean(supabaseUrl);
    const needApiProbe = forceProbe || targetService === "api";
    const needCaddyProbe = forceProbe || targetService === "caddy" || targetService === "edge";

    const [storageProbe, authProbe, restProbe, apiProbe, caddyProbe, tlsCheck] = await Promise.all([
      needStorageProbe
        ? (async () => {
            const s0 = Date.now();
            try {
              const { data: buckets, error } = await admin.storage.listBuckets();
              return { ok: !error, ms: Math.max(1, Date.now() - s0), buckets: buckets?.length ?? 0, error: error?.message || null };
            } catch (err) {
              return { ok: false, ms: Math.max(1, Date.now() - s0), buckets: 0, error: err instanceof Error ? err.message : "存储服务探活异常" };
            }
          })()
        : Promise.resolve(null),
      needAuthProbe && supabaseUrl
        ? httpProbe(`${supabaseUrl}/auth/v1/health`, anonKey ? { apikey: anonKey } : {}, 2000)
        : Promise.resolve(null),
      needRestProbe && supabaseUrl
        ? httpProbe(`${supabaseUrl}/rest/v1/`, serviceKey ? { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } : {}, 2000)
        : Promise.resolve(null),
      needApiProbe
        ? httpProbe(`http://127.0.0.1:${port}/api/client-config`, {}, 1500)
        : Promise.resolve(null),
      needCaddyProbe
        ? httpProbe("http://127.0.0.1:80/", {}, 1200)
        : Promise.resolve(null),
      probeLocalTlsDays(),
    ]);

    const historyByService = new Map<string, ProbePoint[]>();
    if (!historyRes.error && Array.isArray(historyRes.data)) {
      for (const row of historyRes.data) {
        const key = row.service_key === "edge" ? "caddy" : String(row.service_key);
        const list = historyByService.get(key) || [];
        list.push({ ok: Boolean(row.ok), latency_ms: row.latency_ms == null ? null : Number(row.latency_ms), probed_at: String(row.probed_at) });
        historyByService.set(key, list);
      }
    }

    const probeRowsToInsert: Array<{ service_key: string; ok: boolean; latency_ms: number | null; detail: string; probed_at: string }> = [];

    const services = SERVICES.map((service) => {
      const registered = lookupReg(service.key);
      const proc = lookupProc(service.key);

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

      if (service.key === "web" && (status === "unknown" || forceProbe)) {
        status = "running";
        health = "healthy";
        updatedAt = nowIso;
        probeMs = 1;
        probeSource = "runtime";
        detail = "当前 Web 实例运行中";
      } else if (service.key === "api") {
        if (apiProbe) {
          status = apiProbe.ok ? "running" : "failed";
          health = apiProbe.ok ? "healthy" : "unhealthy";
          updatedAt = nowIso;
          probeMs = apiProbe.ms;
          probeSource = "live_probe";
          detail = apiProbe.ok ? `自检接口可达 · ${apiProbe.ms} ms` : (apiProbe.error || "API 探活失败");
        } else if (status === "unknown") {
          status = "running";
          health = "healthy";
          updatedAt = nowIso;
          probeMs = 1;
          probeSource = "runtime";
          detail = "当前业务接口响应正常";
        }
      } else if (service.key === "database") {
        status = dbReachable ? "running" : "failed";
        health = dbReachable ? "healthy" : "unhealthy";
        updatedAt = nowIso;
        probeMs = dbProbeMs;
        probeSource = "live_probe";
        detail = dbReachable ? `数据库连接正常 · ${dbProbeMs} ms` : (flagsError?.message || "数据库探测异常");
      } else if (service.key === "storage" && storageProbe) {
        status = storageProbe.ok ? "running" : "failed";
        health = storageProbe.ok ? "healthy" : "unhealthy";
        updatedAt = nowIso;
        probeMs = storageProbe.ms;
        probeSource = "live_probe";
        detail = storageProbe.ok
          ? `对象存储可达 · ${storageProbe.buckets} 个存储桶 · ${storageProbe.ms} ms`
          : (storageProbe.error || "对象存储探测异常");
      } else if (service.key === "auth" && authProbe) {
        status = authProbe.ok ? "running" : (proc?.status === "running" ? "running" : "failed");
        health = authProbe.ok ? "healthy" : "unhealthy";
        updatedAt = nowIso;
        probeMs = authProbe.ms;
        probeSource = "live_probe";
        detail = authProbe.ok ? `Auth 健康检查通过 · ${authProbe.ms} ms` : (authProbe.error || "认证服务异常");
      } else if (service.key === "rest" && restProbe) {
        status = restProbe.ok ? "running" : (proc?.status === "running" ? "running" : "failed");
        health = restProbe.ok ? "healthy" : "unhealthy";
        updatedAt = nowIso;
        probeMs = restProbe.ms;
        probeSource = "live_probe";
        detail = restProbe.ok ? `PostgREST 响应正常 · ${restProbe.ms} ms` : (restProbe.error || "数据 API 异常");
      } else if (service.key === "caddy" && caddyProbe && (status === "unknown" || forceProbe || targetService === "caddy" || targetService === "edge")) {
        const up = proc?.status === "running" || caddyProbe.ok;
        status = up ? "running" : "failed";
        health = up ? "healthy" : "unhealthy";
        updatedAt = nowIso;
        probeMs = caddyProbe.ok ? caddyProbe.ms : null;
        probeSource = proc?.status === "running" && !caddyProbe.ok ? "host_process" : "live_probe";
        detail = caddyProbe.ok
          ? `反向代理响应正常 · ${caddyProbe.ms} ms`
          : proc?.status === "running"
            ? "宿主机 Caddy 进程运行中（容器回环不可直连 80）"
            : (caddyProbe.error || "反向代理未响应");
      }

      if (probeSource === "live_probe" || probeSource === "runtime") {
        probeRowsToInsert.push({
          service_key: service.key,
          ok: status === "running",
          latency_ms: probeMs,
          detail: detail.slice(0, 160),
          probed_at: nowIso,
        });
      }

      const hist = sampleHistory(historyByService.get(service.key) || [], 24);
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
        history: hist,
      };
    });

    // Best-effort persist probe history & occasional prune (>24h)
    if (probeRowsToInsert.length && (!historyRes.error || !isMissingTableError(historyRes.error))) {
      void (async () => {
        try {
          await admin.from("service_probe_history").insert(probeRowsToInsert);
          if (forceProbe || Math.random() < 0.05) {
            await admin.from("service_probe_history").delete().lt("probed_at", since24hIso);
          }
        } catch {
          // Non-blocking telemetry
        }
      })();
    }

    // Build self-checks
    const expectedProcKeys = ["web", "ai-worker", "metrics", "database", "storage", "auth", "rest", "realtime", "caddy"];
    const missingProcKeys = expectedProcKeys.filter((k) => !lookupProc(k));
    const probeKeyDrift: SelfCheck = missingProcKeys.length === 0
      ? { key: "probe_key_drift", label: "进程键名对齐", status: "ok", detail: `全部 ${expectedProcKeys.length} 个服务进程键已上报`, advice: "无需处理" }
      : {
          key: "probe_key_drift",
          label: "进程键名对齐",
          status: missingProcKeys.length <= 2 ? "warn" : "bad",
          detail: `缺少上报：${missingProcKeys.join("、")}`,
          advice: "请确认 metrics-agent 已更新并重启，或检查对应容器是否在运行",
        };

    let diskCheck: SelfCheck;
    try {
      const stat = fs.statfsSync("/");
      const total = stat.blocks * stat.bsize;
      const free = stat.bavail * stat.bsize;
      const usedPct = total > 0 ? Number((((total - free) / total) * 100).toFixed(1)) : 0;
      const freeGb = (free / 1024 ** 3).toFixed(1);
      diskCheck = {
        key: "disk_space",
        label: "磁盘剩余空间",
        status: usedPct >= 93 ? "bad" : usedPct >= 85 ? "warn" : "ok",
        detail: `已用 ${usedPct}% · 剩余 ${freeGb} GB`,
        advice: usedPct >= 85 ? "建议清理旧构建镜像、临时媒体或延长前检查日志轮转" : "磁盘空间充足",
      };
    } catch {
      diskCheck = { key: "disk_space", label: "磁盘剩余空间", status: "warn", detail: "当前环境不支持 statfs 检测", advice: "可在宿主机执行 df -h 核查" };
    }

    const tlsSelfCheck: SelfCheck = tlsCheck.days != null
      ? {
          key: "tls_expiry",
          label: "HTTPS 证书有效期",
          status: tlsCheck.days < 15 ? "bad" : tlsCheck.days < 30 ? "warn" : "ok",
          detail: `heika.cloud 剩余 ${tlsCheck.days} 天`,
          advice: tlsCheck.days < 30 ? "请确认 Caddy 自动续期或 DNS 验证任务正常运行" : "证书有效期健康",
        }
      : {
          key: "tls_expiry",
          label: "HTTPS 证书有效期",
          status: "warn",
          detail: `本机回环未检测到 TLS 证书（${tlsCheck.error || "开发环境"}）`,
          advice: "生产环境由 Caddy 终结 HTTPS，若在线上出现请检查 443 端口",
        };

    let swCheck: SelfCheck;
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as { version?: string };
      const swText = fs.readFileSync(path.join(process.cwd(), "public/sw.js"), "utf8");
      const swMatch = /const\s+VERSION\s*=\s*['"]([^'"]+)['"]/.exec(swText);
      const pkgVer = String(pkg.version || "");
      const swVer = swMatch?.[1] || "";
      const synced = Boolean(pkgVer && swVer && pkgVer === swVer);
      swCheck = {
        key: "sw_version",
        label: "Service Worker 版本",
        status: synced ? "ok" : "warn",
        detail: `package.json: ${pkgVer || "未知"} / sw.js: ${swVer || "未知"}`,
        advice: synced ? "缓存版本已对齐" : "请运行 node scripts/sync-service-worker-version.mjs 同步版本",
      };
    } catch {
      swCheck = { key: "sw_version", label: "Service Worker 版本", status: "warn", detail: "读取版本文件失败", advice: "请确认 public/sw.js 与 package.json 可读" };
    }

    const aiPolicyRaw = (flags || []).find((row) => row.key === "comment_ai_policy")?.value as Record<string, unknown> | undefined;
    const aiEnabled = typeof aiPolicyRaw?.enabled === "boolean" ? aiPolicyRaw.enabled : DEFAULT_COMMENT_AI_POLICY.enabled;
    const aiMode = String(aiPolicyRaw?.mode || DEFAULT_COMMENT_AI_POLICY.mode);
    const aiThreshold = Number.isFinite(Number(aiPolicyRaw?.abuse_threshold)) ? Number(aiPolicyRaw?.abuse_threshold) : DEFAULT_COMMENT_AI_POLICY.abuse_threshold;
    const aiPolicyCheck: SelfCheck = {
      key: "ai_policy",
      label: "评论 AI 自动治理",
      status: aiEnabled ? "ok" : "warn",
      detail: aiEnabled ? `已启用 · 模式 ${aiMode} · 阈值 ${aiThreshold}` : "当前已关闭自动拦截",
      advice: aiEnabled ? "高置信辱骂将按策略实时处置并写入可回滚审计" : "如评论区出现刷屏辱骂，建议在评论治理中开启",
    };

    const selfChecks: SelfCheck[] = [probeKeyDrift, diskCheck, tlsSelfCheck, swCheck, aiPolicyCheck];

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
      self_checks: selfChecks,
      uptime_seconds: Math.round(process.uptime()),
      node_version: process.version,
      note: "服务状态综合进程采集、轻量实时探活与 24h 历史快照。",
    };
  });
}

/** 维护模式与功能开关：写入数据库后由各业务接口实时读取，不依赖前端隐藏。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requirePermission(req, "server.manage");
    const body = await jsonBody(req);
    const action = String(body.action || "");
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
      const rawKey = String(body.key || "");
      const key = rawKey === "edge" ? "caddy" : rawKey;
      const target = SERVICES.find((service) => service.key === key);
      if (!target) throw new ApiError(400, "未知服务");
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

async function callOpsAgent(pathName: string, payload: Record<string, unknown>) {
  const http = await import("node:http");
  const token = process.env.OPS_AGENT_TOKEN || "";
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const request = http.request({
      socketPath: process.env.OPS_AGENT_SOCKET || "/run/heika-ops.sock",
      path: pathName, method: "POST", timeout: 15_000,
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
