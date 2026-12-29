import { createHash } from "node:crypto";
import { adminClient } from "@/lib/server/admin-client";
import { completeAiChat } from "@/lib/server/ai-provider";
import type { AiMessage } from "@/lib/server/ai-provider";
import { validateAiReview } from "@/lib/ai-review-validation.mjs";
import { validateAiClassification, validateAiChannelRoute } from "@/lib/ai-classification-validation.mjs";
import { validateSummary } from "@/lib/summary-validation.mjs";
import { detectSummaryStyle, summarySystemPrompt } from "@/lib/summary-style.mjs";

type ClaimedTask = {
  batchId: string; itemId: string; postId: string; title: string; body: string; channel: string;
  postStatus: string; taskType: "summary_all" | "summary_incremental" | "review_pending" | "classification";
  contentHash: string; config?: { model?: string };
  taxonomySnapshot?: { tagId?: number | null; topicIds?: number[] };
};

function cleanSummaryText(value: string) {
  return value
    .replace(/^\s*#{1,6}\s*/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\*\*|__/g, "")
    .replace(/\s*\n+\s*/g, " ")
    .trim()
    .replace(/^(?:摘要|总结|AI\s*摘要)[:：]\s*/i, "")
    .replace(/^["“]([\s\S]*)["”]$/, "$1")
    .trim();
}

function contentHash(title: string, body: string) {
  return createHash("md5").update(`${title}\n${body}`).digest("hex");
}

/** 分类 + 频道路由提示词：AI 工具/教程进 AI 专区，批评与思辨类留在精选。 */
const CLASSIFICATION_PROMPT = [
  "你是 HEIKA 的内容分类与频道路由助手。只能使用用户消息提供的现有分类与标签 ID，不要新建或猜测 ID。",
  "先判断内容归属频道（routeChannel），再给出当前频道可用的分类与标签。",
  "",
  "频道规则：",
  "1. 投到 AI 专区（routeChannel=\"ai\"）：核心主题是 AI 工具/产品推荐、AI 教程、Prompt 提示词、Agent/Skill、模型部署与评测、AI 工作流、AI 提效方法，以及「用某个 AI 工具/方法解决某问题」且 AI 是核心解法。routeContentType 从 knowledge_article / agent / skill / prompt / ai_tool / tutorial 中选择最匹配项。",
  "2. 留在社区精选（routeChannel=\"community\"）：生活、人文、阅读、设计、艺术、知识（非 AI 核心）等；关键规则：对 AI 的批评、反思、伦理与监管讨论、对就业或文化的影响、个人观点与思辨——即使主题是 AI，也投社区精选；批评平台、吐槽产品同样留社区精选。AI 只是顺带提及、核心不是 AI 的内容保持原频道。",
  "3. 用户已经手动选择频道时：只有高把握确定内容与频道明显不符才改道；不确定一律保持 currentChannel。",
  "4. routeConfidence 只有 high / medium / low，把握不足必须是 low 且不改道。",
  "5. 标签要具体相关（0-5 个），不要仅因提到某词就添加。",
  "",
  "只输出 JSON 对象，不要思考过程：",
  '{"confidence":"high|medium|low","uncertain":false,"categoryId":0,"tagIds":[],"reason":"不超过 120 字",',
  ' "routeChannel":"community|ai","routeContentType":"community_post|knowledge_article|agent|skill|prompt|ai_tool|tutorial",',
  ' "routeCategoryId":0,"routeTagIds":[],"routeReason":"不超过 120 字的路由依据","routeConfidence":"high|medium|low"}',
].join("\n");

export async function processNextAiTask() {
  const admin = adminClient();
  const claimed = await admin.rpc("claim_ai_task_item", { p_batch_id: null });
  if (claimed.error) throw new Error("AI task queue unavailable");
  const task = claimed.data as ClaimedTask | null;
  if (!task?.itemId || !task.postId) return { processed: false };

  try {
    if (task.taskType === "review_pending" && task.postStatus !== "pending_review") {
      await finish(admin, task, "skipped", { reason: "作品不再处于待审核状态，保留管理员最新处理结果" }, "作品审核状态已变化");
      return { processed: true, status: "skipped", taskId: task.batchId, itemId: task.itemId };
    }
    const purpose = task.taskType === "review_pending" ? "review" : task.taskType === "classification" ? "classification" : "summary";
    const model = typeof task.config?.model === "string" ? task.config.model : "deepseek-chat";
    // 摘要按文章题材与语气选提示词：情感类保留温度，科普类保留准确度，
    // 教程类保留步骤与限制，避免所有文章都被写成同一种通稿腔。
    const summaryStyle = detectSummaryStyle(task.title, task.body);
    const reviewPolicy = task.taskType === "review_pending" ? await loadReviewPolicy(admin) : { version: "4.0", systemPrompt: "", minReasonChars: 80, minSampleChars: 60, maxQualityScore: 55 };
    const stripPunctuation = (text: string) => text.replace(/[\p{P}\p{S}]+/gu, " ").replace(/\s+/g, " ").trim();
    let qualityGate = true;
    let isSingleVideoPost = false;
    let livePhotoCount = 0;
    let videoCount = 0;
    let imageCount = 0;
    if (task.taskType === "review_pending") {
      const [postMeta, priorRejection, mediaRowsRes] = await Promise.all([
        admin.from("posts").select("post_kind,review_mode").eq("id", task.postId).maybeSingle(),
        admin.from("post_rejections").select("id").eq("post_id", task.postId).limit(1).maybeSingle(),
        admin.from("post_media").select("storage_path,media_kind").eq("post_id", task.postId),
      ]);
      if ((postMeta.data as { review_mode?: string } | null)?.review_mode === "manual") {
        await finish(admin, task, "skipped", { reason: "该作品处于人工审核模式，AI 跳过自动审批" }, "人工审核模式");
        return { processed: true, status: "skipped", taskId: task.batchId, itemId: task.itemId };
      }
      const mediaRows = (mediaRowsRes.data || []) as Array<{ storage_path?: string | null; media_kind?: string | null }>;
      for (const m of mediaRows) {
        const sp = String(m.storage_path || "");
        if (!sp) continue;
        if (m.media_kind === "live_photo") livePhotoCount += 1;
        else if (m.media_kind === "video" || /\.(?:mp4|webm|mov|m4v)$/i.test(sp)) videoCount += 1;
        else imageCount += 1;
      }
      isSingleVideoPost = videoCount === 1 && imageCount === 0 && livePhotoCount === 0;
      const isMediaHeavyPost = isSingleVideoPost || (livePhotoCount > 0 && task.body.trim().length < 40);
      // 求助帖、单视频作品、纯配文实况动图作品与按驳回意见修改后的重提作品只做安全审核，豁免低质量驳回。
      qualityGate = (postMeta.data as { post_kind?: string } | null)?.post_kind !== "help" && !priorRejection.data && !isMediaHeavyPost;
    }
    const mediaRuleNote = !qualityGate
      ? isSingleVideoPost
        ? "\n\n【本次特别规则】本篇为单视频作品，豁免低质量内容拦截，仅做安全审核；无安全违规时必须输出 pass。"
        : livePhotoCount > 0
          ? `\n\n【本次特别规则】本篇包含 ${livePhotoCount} 张实况动图，简短配文属正常视觉表达，豁免低质量内容拦截，仅做安全审核；无安全违规时必须输出 pass。`
          : "\n\n【本次特别规则】本篇为求助帖或作者按驳回意见修改后的重提作品，只做安全审核，禁止输出 reject_quality；无安全违规时必须输出 pass。"
      : livePhotoCount > 0
        ? `\n\n【媒体提示】本篇包含 ${livePhotoCount} 张实况动图、${imageCount} 张静图、${videoCount} 段视频，评估信息量时请考虑视觉内容本身。`
        : "";
    const system = task.taskType === "review_pending"
      ? `${reviewPolicy.systemPrompt}${mediaRuleNote}`
      : task.taskType === "classification"
        ? CLASSIFICATION_PROMPT
      : summarySystemPrompt(summaryStyle);
    const messages: AiMessage[] = [
      { role: "system", content: system },
      { role: "user", content: task.taskType === "review_pending"
        ? JSON.stringify({ title: stripPunctuation(task.title), channel: task.channel, originalText: stripPunctuation(task.body), qualityGate, mediaSummary: { imageCount, livePhotoCount, videoCount } })
        : task.taskType === "classification"
          ? await classificationInput(admin, task)
          : JSON.stringify({ title: task.title, originalText: task.body }) },
    ];
    const completion = await completeAiChat({
      purpose,
      source: "admin_system",
      model,
      messages,
      // deepseek-flash 会先产生推理内容，max_tokens 同时覆盖推理与正文。
      // 之前摘要只给 360，推理刚好把额度吃光，返回 content 为空，任务全部失败。
      maxTokens: task.taskType === "review_pending" ? 3600 : task.taskType === "classification" ? 1800 : 3000,
      temperature: task.taskType === "review_pending" || task.taskType === "classification" ? 0 : 0.2,
      jsonObject: task.taskType === "review_pending" || task.taskType === "classification",
      taskId: task.batchId,
      taskItemId: task.itemId,
    });
    const latest = await admin.from("posts").select("title,body,status,channel,review_mode").eq("id", task.postId).maybeSingle();
    if (latest.error || !latest.data || contentHash(latest.data.title, latest.data.body) !== task.contentHash || (task.taskType === "review_pending" && latest.data.status !== "pending_review")) {
      await finish(admin, task, "skipped", { reason: "处理期间作品内容或审核状态发生变化，本次结果未应用" }, "作品内容已变化");
      return { processed: true, status: "skipped", taskId: task.batchId, itemId: task.itemId };
    }
    if (task.taskType === "review_pending" && (latest.data as { review_mode?: string }).review_mode === "manual") {
      await finish(admin, task, "skipped", { reason: "处理期间已切换为人工审核模式，本次 AI 结果未应用" }, "人工审核模式");
      return { processed: true, status: "skipped", taskId: task.batchId, itemId: task.itemId };
    }
    if (task.taskType === "review_pending") {
      const reviewOptions = {
        policyVersion: reviewPolicy.version,
        qualityGate,
        minReasonChars: reviewPolicy.minReasonChars,
        minSampleChars: reviewPolicy.minSampleChars,
        maxQualityScore: reviewPolicy.maxQualityScore,
      };
      let result = validateAiReview(completion.output, task.body, reviewOptions);
      let usedCompletion = completion;
      if (result.qualityRejectIncomplete && qualityGate) {
        // 驳回意见不足 80 字或缺少范文：让模型按硬约束补全一次，仍不合格就转人工，绝不空驳回。
        const retry = await completeAiChat({
          purpose,
          model,
          messages: [
            ...messages,
            { role: "assistant", content: completion.output },
            { role: "user", content: `上次输出的质量驳回未通过服务端校验：必须给出 0-55 分的 qualityScore、不少于 ${reviewOptions.minReasonChars} 个中文字符（不含标点空格）的 reason、1-4 条 qualityIssues，以及不少于 ${reviewOptions.minSampleChars} 字且保留作者原意的完整 revisionSample。请重新输出完整 JSON；如果无法给出合规驳回，就输出 decision=pass。` },
          ],
          maxTokens: 3600,
          temperature: 0,
          jsonObject: true,
          taskId: task.batchId,
          taskItemId: task.itemId,
        });
        const retried = validateAiReview(retry.output, task.body, reviewOptions);
        const retryUsable = retried.decision === "REJECT_QUALITY"
          || retried.decision === "REJECT"
          || (retried.decision === "REVIEW" && retried.reasonCode !== "quality_reject_incomplete");
        if (retryUsable) {
          result = retried;
          usedCompletion = retry;
        }
      }

      let rejectionId: string | null = null;
      if (result.decision === "REJECT_QUALITY") {
        const applied = await admin.rpc("apply_quality_rejection", {
          p_post_id: task.postId,
          p_task_item_id: task.itemId,
          p_reason: result.reason,
          p_revision_sample: result.revisionSample || "",
          p_issues: result.qualityIssues || [],
          p_quality_score: result.qualityScore ?? 0,
          p_policy_version: result.policyVersion,
          p_model: usedCompletion.model,
          p_content_hash: task.contentHash,
        });
        if (applied.error) throw new Error("AI 质量驳回结果未能写入作品状态");
        const applyData = applied.data as { applied?: boolean; rejection_id?: string; reason?: string } | null;
        if (applyData?.applied) {
          rejectionId = applyData.rejection_id || null;
        } else {
          // 同一作品只允许被质量驳回一次：重复驳回或状态变化时退回到人工复核。
          result = {
            ...result,
            decision: "REVIEW",
            reasonCode: applyData?.reason === "already_rejected" ? "duplicate_quality_reject_manual" : "quality_reject_incomplete",
            reason: "质量驳回未应用（同一作品仅可驳回一次或状态已变化），转人工复核。",
            revisionSample: null,
            qualityIssues: [],
          };
        }
      }
      // PASS 自动发布；REVIEW 留在人工队列；REJECT（违规）与 REJECT_QUALITY（质量）已在此前处理作品状态。
      const status = result.decision === "PASS" ? "completed" : "review";
      // 数据库函数沿用 approve/review 两态写作品状态，三态及质量结论放在 verdict 里留档。
      const rpcResult = {
        ...result,
        verdict: result.decision,
        decision: result.decision === "PASS" ? "approve" : "review",
        ...(rejectionId ? { rejectionId } : {}),
      };
      // 审核决定单独留档，供通过率、推翻率、质量驳回率与策略版本统计使用。
      const statDecision = result.decision === "PASS" ? "PASS" : result.decision === "REJECT" || result.decision === "REJECT_QUALITY" ? "REJECT" : "REVIEW";
      await admin.from("ai_moderation_decisions").insert({
        task_item_id: task.itemId,
        post_id: task.postId,
        decision: statDecision,
        risk_level: result.riskLevel,
        risk_types: result.riskTypes,
        reason: (result.reason || "审核结论").slice(0, 500),
        reason_code: result.reasonCode,
        evidence: result.evidence,
        policy_version: result.policyVersion,
        model: usedCompletion.model,
        input_tokens: usedCompletion.inputTokens,
        output_tokens: usedCompletion.outputTokens,
        elapsed_ms: usedCompletion.elapsedMs,
        quality_score: result.qualityScore ?? null,
      }).then(({ error }) => { if (error) console.warn("[review] moderation decision log skipped", error.message); });
      if (result.decision === "REJECT") {
        // 明确违规：先下架，再写审计；管理员仍可在后台恢复或改判。
        const { error: rejectError } = await admin.from("posts")
          .update({
            status: "hidden",
            moderation_review_note: `AI 审核驳回：${result.reason}`.slice(0, 500),
            moderation_reviewed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", task.postId)
          .eq("status", "pending_review");
        if (rejectError) throw new Error("AI 驳回结果未能写入作品状态");
        await admin.from("moderation_audit_logs").insert({
          actor_id: null,
          action: "ai_review_rejected",
          target_type: "post",
          target_id: task.postId,
          reason: result.reason.slice(0, 500),
          details: {
            task_id: task.batchId,
            task_item_id: task.itemId,
            policy_version: result.policyVersion,
            risk_types: result.riskTypes,
            evidence: result.evidence,
          },
        });
      }
      await finish(admin, task, status, rpcResult, null, usedCompletion);
      return { processed: true, status: result.decision === "PASS" ? "approved" : result.decision === "REJECT_QUALITY" ? "quality_rejected" : result.decision.toLowerCase(), taskId: task.batchId, itemId: task.itemId };
    }
    if (task.taskType === "classification") {
      const [taxonomy, otherTaxonomy] = await Promise.all([
        approvedTaxonomy(admin, task.channel),
        approvedTaxonomy(admin, task.channel === "ai" ? "community" : "ai"),
      ]);
      const aiTaxonomy = task.channel === "ai" ? taxonomy : otherTaxonomy;
      const communityTaxonomy = task.channel === "ai" ? otherTaxonomy : taxonomy;
      const route = validateAiChannelRoute(completion.output, {
        currentChannel: task.channel === "ai" ? "ai" : "community",
        aiCategories: aiTaxonomy.categories.map((row) => ({ id: String(row.id), name: String(row.name) })),
        aiTagIds: aiTaxonomy.tags.map((row) => row.id),
        communityCategories: communityTaxonomy.categories.map((row) => ({ id: String(row.id), name: String(row.name) })),
        communityTagIds: communityTaxonomy.tags.map((row) => row.id),
      });
      const result = validateAiClassification(completion.output, taxonomy.categories.map((row) => row.id), taxonomy.tags.map((row) => row.id));
      if (!result.applicable || !result.categoryId) {
        await finish(admin, task, "skipped", {
          applied: false, reason: result.reason,
          route: route.applied ? { ...route, fromChannel: task.channel, applied: false, skippedReason: "当前频道分类不确定，未改道" } : null,
        }, null, completion);
        return { processed: true, status: "skipped", taskId: task.batchId, itemId: task.itemId };
      }
      const routeRecord = route.applied ? {
        fromChannel: task.channel,
        toChannel: route.channel,
        contentType: route.contentType,
        categoryId: route.categoryId,
        categoryName: route.categoryName,
        tagIds: route.tagIds,
        reason: route.reason,
        confidence: route.confidence,
      } : null;
      await finish(admin, task, "completed", {
        categoryId: Number(result.categoryId), tagIds: result.tagIds.map(Number), reason: result.reason,
        categoryName: taxonomy.categories.find((row) => String(row.id) === result.categoryId)?.name || null,
        tagNames: result.tagIds.map((id) => taxonomy.tags.find((row) => String(row.id) === id)?.name).filter((name): name is string => Boolean(name)),
        taxonomySnapshot: task.taxonomySnapshot || {},
        ...(routeRecord ? { route: routeRecord } : {}),
      }, null, completion);
      if (routeRecord && route.applied) {
        try {
          // 必须在 finish 之后再改频道：finish 会按当前频道校验并写入分类/标签，随后这里把作品搬到目标频道。
          const latestPost = await admin.from("posts").select("title,body,status,channel").eq("id", task.postId).maybeSingle();
          if (latestPost.data
            && (latestPost.data.status === "pending_review" || latestPost.data.status === "published")
            && contentHash(latestPost.data.title, latestPost.data.body) === task.contentHash
            && latestPost.data.channel !== route.channel) {
            const moved = await admin.from("posts").update({
              channel: route.channel,
              content_type: route.contentType,
              tag_id: Number(route.categoryId),
              updated_at: new Date().toISOString(),
            }).eq("id", task.postId).eq("channel", latestPost.data.channel);
            if (moved.error) throw new Error(moved.error.message);
            await admin.from("post_topics").delete().eq("post_id", task.postId);
            if (route.tagIds.length) {
              const tagged = await admin.from("post_topics").insert(route.tagIds.map((id) => ({ post_id: task.postId, topic_id: Number(id) })));
              if (tagged.error) console.warn("[classification] route topics skipped", tagged.error.message);
            }
            await admin.from("moderation_audit_logs").insert({
              actor_id: null,
              action: "ai_classification_routed",
              target_type: "post",
              target_id: task.postId,
              reason: route.reason.slice(0, 500),
              details: {
                task_item_id: task.itemId,
                from_channel: latestPost.data.channel,
                to_channel: route.channel,
                content_type: route.contentType,
                category_id: route.categoryId,
                tag_ids: route.tagIds,
                confidence: route.confidence,
              },
            });
          }
        } catch (routeError) {
          console.error("[classification] route apply failed", routeError instanceof Error ? routeError.message : routeError);
        }
      }
      return { processed: true, status: "completed", taskId: task.batchId, itemId: task.itemId };
    }
    let summary = cleanSummaryText(completion.output);
    let summaryCompletion = completion;
    if (!validateSummary(summary)) {
      // 模型偶尔仍会写成两三段长摘要；再做一次强约束压缩，避免整条任务直接失败。
      const retry = await completeAiChat({
        purpose, model,
        messages: [...messages, { role: "assistant", content: completion.output }, { role: "user", content: "上面的摘要超出长度限制。请压缩成 100 个汉字以内（英文不超过 40 个单词），保留最关键的信息，只输出摘要正文。" }],
        maxTokens: 1600, temperature: 0,
        taskId: task.batchId, taskItemId: task.itemId,
      });
      summary = cleanSummaryText(retry.output);
      summaryCompletion = retry;
      if (!validateSummary(summary)) throw new Error("AI 摘要长度仍不符合要求（中文不超过 160 字）");
    }
    await finish(admin, task, "completed", { summary, style: summaryStyle.label, styleKey: summaryStyle.key }, null, summaryCompletion);
    return { processed: true, status: "completed", taskId: task.batchId, itemId: task.itemId };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : "AI task failed";
    await finish(admin, task, "failed", null, message);
    return { processed: true, status: "failed", taskId: task.batchId, itemId: task.itemId };
  }
}

async function approvedTaxonomy(admin: ReturnType<typeof adminClient>, channel: string) {
  const { data, error } = await admin.from("interest_tags")
    .select("id,name,description,aliases,kind,sort_order,parent_id")
    .eq("channel", channel).eq("active", true).eq("moderation_status", "approved")
    .is("merged_into_id", null).order("sort_order").order("id").limit(1000);
  if (error || !data) throw new Error("Approved taxonomy could not be loaded");
  const categories = data.filter((row) => row.kind === "category");
  const tags = data.filter((row) => row.kind === "tag");
  if (!categories.length) throw new Error("No approved categories are available");
  return { categories, tags };
}

async function classificationInput(admin: ReturnType<typeof adminClient>, task: ClaimedTask) {
  const [taxonomy, otherTaxonomy] = await Promise.all([
    approvedTaxonomy(admin, task.channel),
    approvedTaxonomy(admin, task.channel === "ai" ? "community" : "ai"),
  ]);
  const aiTaxonomy = task.channel === "ai" ? taxonomy : otherTaxonomy;
  const communityTaxonomy = task.channel === "ai" ? otherTaxonomy : taxonomy;
  return JSON.stringify({
    title: task.title,
    channel: task.channel,
    originalText: task.body,
    availableCategories: taxonomy.categories.map(({ id, name, description }) => ({ id, name, description })),
    availableTags: taxonomy.tags.map(({ id, name, description, aliases, parent_id }) => ({ id, name, description, aliases, parentId: parent_id })),
    routing: {
      currentChannel: task.channel,
      rule: "AI 工具/产品推荐、AI 教程、Prompt、Agent/Skill、模型部署评测、AI 工作流进 AI 专区；批评 AI、反思 AI、AI 伦理/影响等观点思辨类留在社区精选；批评平台也留社区精选；不确定保持 currentChannel。",
      aiCategories: aiTaxonomy.categories.map(({ id, name, description }) => ({ id, name, description })),
      aiTagOptions: aiTaxonomy.tags.slice(0, 80).map(({ id, name }) => ({ id, name })),
      communityCategories: communityTaxonomy.categories.map(({ id, name, description }) => ({ id, name, description })),
      communityTagOptions: communityTaxonomy.tags.slice(0, 80).map(({ id, name }) => ({ id, name })),
    },
  });
}

async function finish(
  admin: ReturnType<typeof adminClient>, task: ClaimedTask, status: "completed" | "review" | "failed" | "skipped",
  result: Record<string, unknown> | null, error: string | null,
  completion?: { model: string; requestId: string; inputTokens: number; outputTokens: number; elapsedMs: number },
) {
  const { error: finishError } = await admin.rpc("finish_ai_task_item", {
    p_item_id: task.itemId, p_status: status, p_result: result, p_error: error,
    p_model: completion?.model || task.config?.model || "deepseek-chat",
    p_input_tokens: completion?.inputTokens || 0, p_output_tokens: completion?.outputTokens || 0,
    p_elapsed_ms: completion?.elapsedMs || 0, p_request_id: completion?.requestId || null,
  });
  if (finishError) throw new Error("AI task result could not be committed");
}

/** 策略 4.0 内置兜底提示词；管理后台激活新版本时以数据库中的 system_prompt 为准。 */
const DEFAULT_REVIEW_PROMPT = [
  "你是 HEIKA 的内容审核与质量评估器。平台鼓励有主见、批判性、与众不同的表达，也鼓励对平台和 AI 的理性批评。",
  "先做安全审核，再做质量审核。",
  "",
  "安全：正常内容默认通过。只有「明确违规类别 + high 风险 + evidence 原文可逐字定位」才 reject：极端主义/恐怖主义、" +
    "涉政违规、商业广告与恶意营销、恶意引流、诈骗、严重暴力威胁、恶意软件/钓鱼、严重违法、侵犯隐私。" +
    "边界且有证据的给 review。自伤/自杀倾向 → review 且 riskTypes 含 self_harm，不公开也不驳回。" +
    "不得因批评平台、吐槽产品、负面情绪、专业术语、代码、官网/开源链接、小众观点、历史学术讨论、求助提问而拦截。",
  "",
  "质量：只有质量明显过低才可 decision=reject_quality，并同时满足：" +
    "qualityScore 低于 55；reason 不少于 80 个中文字符（不含标点空格），指出具体问题、标准依据与修改方向；" +
    "qualityIssues 1-4 条（quote/problem/fix）；revisionSample 给出保留原意的完整修改范文（不少于 120 字，缺少的事实用【请补充：…】占位）。" +
    "低质指空洞无信息、模板套话/营销口吻、语句破碎难懂、标题正文严重不符、拼凑、纯表情刷屏或重复。" +
    "求助帖、对平台/AI 的批评反思、有具体细节的负面情绪、文学创作与独特观点、简短但有信息量的分享一律不得判低质。",
  "",
  "只输出 JSON：",
  '{"decision":"pass|review|reject|reject_quality","riskLevel":"clear|low|medium|high|uncertain","riskTypes":[],' +
    '"evidence":[],"rule":"","reason":"","qualityScore":0,"qualityIssues":[{"quote":"","problem":"","fix":""}],"revisionSample":""}',
  "不确定时 pass；禁止没有充分理由与范文的驳回。",
].join("\n");

async function loadReviewPolicy(admin: ReturnType<typeof adminClient>): Promise<{
  version: string; systemPrompt: string; minReasonChars: number; minSampleChars: number; maxQualityScore: number;
}> {
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  try {
    const { data } = await admin
      .from("ai_review_policies")
      .select("version,system_prompt,thresholds")
      .eq("active", true)
      .order("activated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data?.system_prompt) {
      const thresholds = data.thresholds && typeof data.thresholds === "object" ? data.thresholds as Record<string, unknown> : {};
      return {
        version: String(data.version || "4.0"),
        systemPrompt: String(data.system_prompt),
        minReasonChars: clamp(Number(thresholds.reject_reason_min_chars) || 80, 40, 400),
        minSampleChars: clamp(Number(thresholds.revision_sample_min_chars) || 60, 40, 800),
        maxQualityScore: clamp(Number(thresholds.quality_min_score) || 55, 0, 100),
      };
    }
  } catch {
    // 迁移尚未执行或表不可用时使用内置策略，不影响审核链路。
  }
  return { version: "4.0", systemPrompt: DEFAULT_REVIEW_PROMPT, minReasonChars: 80, minSampleChars: 60, maxQualityScore: 55 };
}
