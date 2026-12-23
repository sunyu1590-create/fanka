import { NextRequest } from "next/server";
import { ApiError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requireAdmin } from "@/lib/server/require-admin";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requireAdmin(req);
    const admin = adminClient();
    const [batches, reviewItems, metrics, preview] = await Promise.all([
      admin.from("ai_task_batches").select("*").order("created_at", { ascending: false }).limit(30),
      admin.from("ai_task_items").select("id,batch_id,post_id,status,result,result_history,error_message,content_state,updated_at,created_at").eq("status", "review").is("archived_at", null).order("updated_at", { ascending: false }).limit(100),
      admin.rpc("get_ai_resource_summary"),
      admin.rpc("get_ai_batch_preview"),
    ]);
    if (batches.error || reviewItems.error || metrics.error) throw new ApiError(503, "AI 任务数据暂不可用，请确认数据库迁移已由部署人员应用");
    // 预览计数缺失时不阻塞任务列表加载：前端会把未知数量降级为「按当前条件处理」。
    if (preview.error) console.warn("[ai-tasks] batch preview unavailable", preview.error.message);
    const batchIds = (batches.data || []).map((batch) => batch.id);
    const classificationBatchIds = (batches.data || []).filter((batch) => batch.task_type === "classification").map((batch) => batch.id);
    const failedBatchIds = (batches.data || []).filter((batch) => Number(batch.failed_count) > 0).map((batch) => batch.id);
    const [usage, classificationRows, failedItems] = await Promise.all([
      batchIds.length ? admin.rpc("get_ai_task_usage", { p_batch_ids: batchIds }) : Promise.resolve({ data: {}, error: null }),
      classificationBatchIds.length
        ? admin.from("ai_task_items").select("id,batch_id,post_id,status,result,result_history,error_message,updated_at").in("batch_id", classificationBatchIds).order("updated_at", { ascending: false }).limit(100)
        : Promise.resolve({ data: [], error: null }),
      failedBatchIds.length
        ? admin.from("ai_task_items").select("batch_id,error_message,updated_at").in("batch_id", failedBatchIds).eq("status", "failed").order("updated_at", { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (usage.error) throw new ApiError(503, "批量任务 Token 用量暂不可读取");
    if (classificationRows.error) throw new ApiError(503, "自动分类记录暂不可读取");
    const postIds = [...new Set((reviewItems.data || []).map((item) => item.post_id).filter((id): id is string => Boolean(id)))];
    const posts = postIds.length
      ? await admin.from("posts").select("id,title,body,channel,status,author_id,profiles!posts_author_id_fkey(nickname)").in("id", postIds)
      : { data: [], error: null };
    if (posts.error) throw new ApiError(503, "人工复审作品暂不可读取");
    const postById = new Map((posts.data || []).map((post) => [post.id, post]));
    // 「作品不可用」必须给出可核对的原因：作品被删除（post_id 已被外键置空）与
    // 作品记录存在但读取不到（数据异常）是两件事，前者只能关闭审核项，后者可重新分析。
    const postNotice = (postId: string | null, post: unknown) =>
      post ? null : postId ? "post_unreadable" : "post_deleted";
    const items = (reviewItems.data || []).map((item) => {
      const post = item.post_id ? postById.get(item.post_id) || null : null;
      return { ...item, post, postNotice: postNotice(item.post_id, post) };
    });
    const currentPostIds = [...new Set((batches.data || []).map((batch) => batch.current_post_id).filter((id): id is string => Boolean(id)))];
    const currentPosts = currentPostIds.length
      ? await admin.from("posts").select("id,title").in("id", currentPostIds)
      : { data: [], error: null };
    if (currentPosts.error) throw new ApiError(503, "当前 AI 任务进度暂不可读取");
    const titleByPostId = new Map((currentPosts.data || []).map((post) => [post.id, post.title]));
    const usageByBatch = (usage.data || {}) as Record<string, unknown>;
    const classifiedPostIds = [...new Set((classificationRows.data || []).map((item) => item.post_id).filter((id): id is string => Boolean(id)))];
    const classifiedPosts = classifiedPostIds.length
      ? await admin.from("posts").select("id,title,channel").in("id", classifiedPostIds)
      : { data: [], error: null };
    if (classifiedPosts.error) throw new ApiError(503, "自动分类作品信息暂不可读取");
    const classifiedPostById = new Map((classifiedPosts.data || []).map((post) => [post.id, post]));
    const classificationItems = (classificationRows.data || []).map((item) => {
      const post = item.post_id ? classifiedPostById.get(item.post_id) || null : null;
      return { ...item, post, postNotice: postNotice(item.post_id, post) };
    });
    const lastErrorByBatch = new Map<string, string>();
    for (const item of failedItems.data || []) {
      if (!lastErrorByBatch.has(item.batch_id) && item.error_message) lastErrorByBatch.set(item.batch_id, item.error_message);
    }

    // 按调用端（网页端 / 安卓 APP 端 / 应用中心 / 后台系统）与细粒度用途实时聚合
    const rawUsageRes = await admin
      .from("ai_usage_events")
      .select("request_id,task_id,source,purpose,model,status,elapsed_ms,input_tokens,output_tokens,output_tokens_per_second,total_tokens,estimated_cost,currency,created_at")
      .order("created_at", { ascending: false })
      .limit(5000);
    let usageRows: Array<Record<string, unknown>> = [];
    if (!rawUsageRes.error && Array.isArray(rawUsageRes.data)) {
      usageRows = rawUsageRes.data as Array<Record<string, unknown>>;
    } else {
      // 兼容尚未执行 source 列迁移的旧库
      const fallbackRes = await admin
        .from("ai_usage_events")
        .select("request_id,task_id,purpose,model,status,elapsed_ms,input_tokens,output_tokens,output_tokens_per_second,total_tokens,estimated_cost,currency,created_at")
        .order("created_at", { ascending: false })
        .limit(5000);
      usageRows = (fallbackRes.data || []) as Array<Record<string, unknown>>;
    }
    const inferSource = (row: Record<string, unknown>): "web" | "android_app" | "apps_center" | "admin_system" => {
      const explicit = String(row.source || "");
      if (explicit === "web" || explicit === "android_app" || explicit === "apps_center" || explicit === "admin_system") {
        return explicit;
      }
      const p = String(row.purpose || "");
      if (p.startsWith("apps_")) return "apps_center";
      if (!row.task_id && ["polish", "markdown", "title", "support_chat"].includes(p)) return "web";
      return "admin_system";
    };
    const sourceOrder = ["web", "android_app", "apps_center", "admin_system"] as const;
    type SourceAcc = {
      source: (typeof sourceOrder)[number];
      input_tokens: number;
      output_tokens: number;
      total_tokens: number;
      requests: number;
      success: number;
      failure: number;
      purposeMap: Map<string, { purpose: string; input_tokens: number; output_tokens: number; total_tokens: number; requests: number }>;
    };
    const sourceMap = new Map<string, SourceAcc>(
      sourceOrder.map((src) => [src, { source: src, input_tokens: 0, output_tokens: 0, total_tokens: 0, requests: 0, success: 0, failure: 0, purposeMap: new Map() }]),
    );
    for (const row of usageRows) {
      const src = inferSource(row);
      const acc = sourceMap.get(src)!;
      const inTok = Number(row.input_tokens) || 0;
      const outTok = Number(row.output_tokens) || 0;
      const totTok = Number(row.total_tokens) || inTok + outTok;
      acc.input_tokens += inTok;
      acc.output_tokens += outTok;
      acc.total_tokens += totTok;
      acc.requests += 1;
      if (row.status === "success") acc.success += 1;
      else acc.failure += 1;
      const p = String(row.purpose || "other");
      const pAcc = acc.purposeMap.get(p) || { purpose: p, input_tokens: 0, output_tokens: 0, total_tokens: 0, requests: 0 };
      pAcc.input_tokens += inTok;
      pAcc.output_tokens += outTok;
      pAcc.total_tokens += totTok;
      pAcc.requests += 1;
      acc.purposeMap.set(p, pAcc);
    }
    const bySource = sourceOrder.map((src) => {
      const acc = sourceMap.get(src)!;
      return {
        source: acc.source,
        input_tokens: acc.input_tokens,
        output_tokens: acc.output_tokens,
        total_tokens: acc.total_tokens,
        requests: acc.requests,
        success: acc.success,
        failure: acc.failure,
        purposes: [...acc.purposeMap.values()].sort((a, b) => b.total_tokens - a.total_tokens),
      };
    });
    const baseMetrics = (metrics.data && typeof metrics.data === "object" ? metrics.data : {}) as Record<string, unknown>;
    const enrichedRecent = usageRows.slice(0, 30).map((row) => ({
      request_id: String(row.request_id || ""),
      source: inferSource(row),
      purpose: String(row.purpose || "other"),
      model: String(row.model || ""),
      status: String(row.status || "success"),
      elapsed_ms: Number(row.elapsed_ms) || 0,
      input_tokens: Number(row.input_tokens) || 0,
      output_tokens: Number(row.output_tokens) || 0,
      output_tokens_per_second: row.output_tokens_per_second == null ? null : Number(row.output_tokens_per_second),
      total_tokens: Number(row.total_tokens) || 0,
      estimated_cost: row.estimated_cost == null ? null : Number(row.estimated_cost),
      currency: row.currency ? String(row.currency) : null,
      created_at: String(row.created_at || ""),
    }));
    const enrichedMetrics = {
      ...baseMetrics,
      bySource,
      recent: enrichedRecent.length ? enrichedRecent : (baseMetrics.recent || []),
    };
    return { batches: (batches.data || []).map((batch) => ({ ...batch, current_post_title: batch.current_post_id ? titleByPostId.get(batch.current_post_id) || null : null, task_usage: usageByBatch[batch.id] || null, last_error: lastErrorByBatch.get(batch.id) || null })), reviewItems: items, classificationItems, metrics: enrichedMetrics, preview: preview.data || null };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requireAdmin(req);
    const body = await jsonBody(req);
    const taskType = String(body.taskType || "");
    if (!["summary_all", "summary_incremental", "review_pending", "classification"].includes(taskType)) throw new ApiError(400, "AI 任务类型无效");
    const includeExisting = body.includeExisting === true;
    const admin = adminClient();
    const purpose = taskType === "review_pending" ? "review" : taskType === "classification" ? "classification" : "summary";
    const config = await admin.from("ai_model_configs").select("model").eq("purpose", purpose).single();
    if (config.error || !config.data?.model) throw new ApiError(503, "AI 模型配置暂不可用，请确认管理配置和数据库迁移");
    const inserted = await admin.from("ai_task_batches").insert({
      task_type: taskType,
      created_by: user.id,
      status: "queued",
      config_snapshot: { model: config.data.model },
    }).select("id,task_type,status,config_snapshot,created_at").single();
    if (inserted.error) {
      if (inserted.error.code === "23505") throw new ApiError(409, "同类 AI 批量任务正在运行或等待中");
      throw new ApiError(503, "无法创建 AI 批量任务");
    }
    const queued = taskType === "review_pending"
      ? await admin.rpc("enqueue_ai_review_items", { p_batch_id: inserted.data.id })
      : taskType === "classification"
        // 自动分类默认只补未分类/正文已变更的作品；管理员勾选「包含已处理内容」后按最新规则全量重跑。
        ? await admin.rpc("enqueue_ai_classification_items", { p_batch_id: inserted.data.id, p_include_existing: includeExisting })
        // 全量任务默认重新生成已有摘要；只有管理员显式勾掉“重新生成已有总结”才退化为补缺。
        // 之前默认 false，全部文章都有摘要时全量任务会 0 条入队，看起来像按钮失效。
        : await admin.rpc("enqueue_ai_summary_items", { p_batch_id: inserted.data.id, p_include_existing: taskType === "summary_all" && body.includeExisting !== false });
    if (queued.error) {
      await admin.from("ai_task_batches").update({ status: "failed", completed_at: new Date().toISOString() }).eq("id", inserted.data.id);
      throw new ApiError(503, taskType === "classification" ? "任务已记录，但无法建立分类队列；请确认数据库迁移已应用" : "任务已记录，但无法建立处理队列；请检查数据库迁移");
    }
    // 建好队列直接开跑：工作进程只认 running 批次，停在 queued 会像「点了没反应」。
    const totalCount = Number(queued.data || 0);
    if (totalCount > 0) {
      const started = await admin.from("ai_task_batches")
        .update({ status: "running", started_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", inserted.data.id).eq("status", "queued").select("id,status").maybeSingle();
      if (started.data) return { ...inserted.data, status: "running", totalCount };
    }
    return { ...inserted.data, totalCount };
  });
}
