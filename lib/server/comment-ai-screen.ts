import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/server/api";
import { completeAiChat } from "@/lib/server/ai-provider";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";
import {
  normalizeCommentForScreen,
  quickScreenComment,
  type CommentScreenVerdict,
} from "@/lib/comment-abuse-filter";

export type CommentAiMode = "auto_delete" | "auto_hide" | "flag_only";

export type CommentAiPolicy = {
  enabled: boolean;
  mode: CommentAiMode;
  abuse_threshold: number;
  keywords_block: boolean;
};

export const DEFAULT_COMMENT_AI_POLICY: CommentAiPolicy = {
  enabled: true,
  mode: "auto_delete",
  abuse_threshold: 0.72,
  keywords_block: true,
};

const POLICY_CACHE_TTL_MS = 15_000;
const policyHolder = globalThis as unknown as {
  __heikaCommentAiPolicy?: { at: number; policy: CommentAiPolicy };
};

export function invalidateCommentAiPolicyCache() {
  policyHolder.__heikaCommentAiPolicy = undefined;
}

export function isMissingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  return /column .* does not exist|could not find the .* column|schema cache/i.test(error.message || "");
}

export function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  return /relation .* does not exist|could not find the table/i.test(error.message || "");
}

function normalizePolicy(raw: unknown): CommentAiPolicy {
  const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const enabled = typeof rec.enabled === "boolean" ? rec.enabled : DEFAULT_COMMENT_AI_POLICY.enabled;
  const rawMode = String(rec.mode || DEFAULT_COMMENT_AI_POLICY.mode);
  const mode: CommentAiMode =
    rawMode === "auto_hide" || rawMode === "flag_only" || rawMode === "auto_delete"
      ? rawMode
      : DEFAULT_COMMENT_AI_POLICY.mode;
  const num = Number(rec.abuse_threshold);
  const abuse_threshold = Number.isFinite(num)
    ? Math.max(0.3, Math.min(0.99, Number(num.toFixed(2))))
    : DEFAULT_COMMENT_AI_POLICY.abuse_threshold;
  const keywords_block =
    typeof rec.keywords_block === "boolean" ? rec.keywords_block : DEFAULT_COMMENT_AI_POLICY.keywords_block;
  return { enabled, mode, abuse_threshold, keywords_block };
}

export async function loadCommentAiPolicy(admin: SupabaseClient): Promise<CommentAiPolicy> {
  const now = Date.now();
  const cached = policyHolder.__heikaCommentAiPolicy;
  if (cached && now - cached.at < POLICY_CACHE_TTL_MS) return cached.policy;

  try {
    const { data, error } = await admin
      .from("system_flags")
      .select("value")
      .eq("key", "comment_ai_policy")
      .maybeSingle();
    if (error) return DEFAULT_COMMENT_AI_POLICY;
    const policy = normalizePolicy(data?.value);
    policyHolder.__heikaCommentAiPolicy = { at: now, policy };
    return policy;
  } catch {
    return DEFAULT_COMMENT_AI_POLICY;
  }
}

export async function enforcePostCommentMode(
  admin: SupabaseClient,
  postId: string,
  userId: string,
  isStaff: boolean,
): Promise<{ holdHidden: boolean; mode: "open" | "slow" | "review" | "closed" }> {
  const { data: post, error } = await admin
    .from("posts")
    .select("comment_mode,comment_slow_seconds")
    .eq("id", postId)
    .maybeSingle();
  if (error) {
    if (isMissingColumnError(error)) return { holdHidden: false, mode: "open" };
    return { holdHidden: false, mode: "open" };
  }
  const rawMode = String(post?.comment_mode || "open");
  const mode: "open" | "slow" | "review" | "closed" =
    rawMode === "closed" || rawMode === "slow" || rawMode === "review" ? rawMode : "open";
  if (isStaff) return { holdHidden: false, mode };
  if (mode === "closed") {
    throw new ApiError(403, "作者或管理员已暂时关闭本作品评论区");
  }
  if (mode === "slow") {
    const slowSeconds = Math.max(0, Math.min(3600, Number(post?.comment_slow_seconds) || 0));
    if (slowSeconds > 0) {
      const { data: latest } = await admin
        .from("comments")
        .select("created_at")
        .eq("post_id", postId)
        .eq("author_id", userId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latest?.created_at) {
        const elapsed = (Date.now() - new Date(latest.created_at).getTime()) / 1000;
        if (elapsed < slowSeconds) {
          const remaining = Math.max(1, Math.ceil(slowSeconds - elapsed));
          throw new ApiError(429, `本作品已开启慢速评论模式，请在 ${remaining} 秒后再发`, {
            code: "comment_slow_mode",
            details: { limitType: "post_comment_slow", retryAfterSeconds: remaining },
            headers: { "Retry-After": String(remaining) },
          });
        }
      }
    }
  }
  return { holdHidden: mode === "review", mode };
}

export async function checkKeywordRulesAndCount(
  admin: SupabaseClient,
  text: string,
  scope: "post" | "comment" | "message" | "profile",
): Promise<{ id: string; keyword: string; scopes: string[] } | null> {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const compact = normalizeCommentForScreen(raw);

  try {
    let rows: Array<{ id: string; keyword: string; scopes: string[]; hit_count?: number | null }> = [];
    const primary = await admin
      .from("moderation_keyword_rules")
      .select("id,keyword,scopes,hit_count")
      .eq("enabled", true)
      .contains("scopes", [scope])
      .limit(500);
    if (primary.error) {
      if (!isMissingColumnError(primary.error)) return null;
      const fallback = await admin
        .from("moderation_keyword_rules")
        .select("id,keyword,scopes")
        .eq("enabled", true)
        .contains("scopes", [scope])
        .limit(500);
      if (fallback.error) return null;
      rows = (fallback.data || []) as typeof rows;
    } else {
      rows = (primary.data || []) as typeof rows;
    }

    let matched: (typeof rows)[number] | null = null;
    for (const row of rows) {
      const kw = String(row.keyword || "").trim();
      if (!kw) continue;
      const kwLower = kw.toLowerCase();
      const kwCompact = normalizeCommentForScreen(kw);
      const isHit = lower.includes(kwLower) || (kwCompact.length >= 2 && compact.includes(kwCompact));
      if (isHit && (!matched || kw.length > matched.keyword.length)) {
        matched = row;
      }
    }
    if (!matched) return null;

    // Non-blocking hit telemetry update
    void (async () => {
      try {
        const nextCount = Math.max(0, Number(matched.hit_count) || 0) + 1;
        await admin
          .from("moderation_keyword_rules")
          .update({ hit_count: nextCount, last_hit_at: new Date().toISOString() })
          .eq("id", matched.id);
      } catch {
        // Ignore telemetry write errors
      }
    })();

    return { id: matched.id, keyword: matched.keyword, scopes: matched.scopes || [scope] };
  } catch {
    return null;
  }
}

function isActionableFlag(flag: CommentScreenVerdict["flag"]): flag is "abuse" | "harassment" | "spam" {
  return flag === "abuse" || flag === "harassment" || flag === "spam";
}

async function persistCommentAiMeta(
  admin: SupabaseClient,
  commentId: string,
  verdict: CommentScreenVerdict,
) {
  try {
    await admin
      .from("comments")
      .update({
        ai_flag: verdict.flag,
        ai_score: Number(verdict.score.toFixed(3)),
        ai_reason: (verdict.reason || "").slice(0, 200) || null,
        ai_checked_at: new Date().toISOString(),
      })
      .eq("id", commentId);
  } catch {
    // Graceful skip if columns not yet migrated
  }
}

async function applyCommentAiAction(
  admin: SupabaseClient,
  params: {
    commentId: string;
    postId: string;
    authorId: string;
    body: string;
    policy: CommentAiPolicy;
    verdict: CommentScreenVerdict;
    source: "rule" | "llm";
  },
): Promise<{ autoDeleted: boolean; autoHidden: boolean }> {
  const { commentId, postId, authorId, body, policy, verdict, source } = params;
  const nowIso = new Date().toISOString();
  const reasonText = `AI 自动识别：${verdict.reason || "疑似违规言论"}（置信度 ${Math.round(verdict.score * 100)}%）`;

  if (policy.mode === "flag_only") {
    await persistCommentAiMeta(admin, commentId, verdict);
    await admin.from("moderation_audit_logs").insert({
      actor_id: null,
      action: "comment_ai_flagged",
      target_type: "comment",
      target_id: commentId,
      reason: reasonText,
      details: {
        post_id: postId,
        author_id: authorId,
        source,
        ai_flag: verdict.flag,
        ai_score: verdict.score,
        ai_reason: verdict.reason,
        rollback_available: false,
      },
    }).then(() => undefined, () => undefined);
    return { autoDeleted: false, autoHidden: false };
  }

  if (policy.mode === "auto_hide") {
    const upd = await admin
      .from("comments")
      .update({
        status: "hidden",
        ai_flag: verdict.flag,
        ai_score: Number(verdict.score.toFixed(3)),
        ai_reason: (verdict.reason || "").slice(0, 200) || null,
        ai_checked_at: nowIso,
      })
      .eq("id", commentId)
      .is("deleted_at", null);
    if (upd.error && isMissingColumnError(upd.error)) {
      await admin.from("comments").update({ status: "hidden" }).eq("id", commentId).is("deleted_at", null);
    }
    await admin.from("moderation_audit_logs").insert({
      actor_id: null,
      action: "comment_ai_auto_hidden",
      target_type: "comment",
      target_id: commentId,
      reason: reasonText,
      details: {
        post_id: postId,
        author_id: authorId,
        source,
        before: { body, status: "visible", deleted_at: null },
        after: { status: "hidden", ai_flag: verdict.flag, ai_score: verdict.score, ai_reason: verdict.reason },
        rollback_available: true,
      },
    }).then(() => undefined, () => undefined);
    await dispatchUserInboxNotice(admin, {
      userId: authorId,
      title: "评论已进入人工复核",
      body: `你发布的一条评论被系统识别为「${verdict.reason || "疑似违规"}」，目前已暂时隐藏并等待人工复核。\n\n若你认为存在误判，可提交申诉。`,
      actionLabel: "去申诉",
      actionUrl: "/?settings=feedback",
    });
    return { autoDeleted: false, autoHidden: true };
  }

  // auto_delete
  const upd = await admin
    .from("comments")
    .update({
      body: "",
      deleted_at: nowIso,
      pinned: false,
      pinned_at: null,
      deletion_source: "ai_auto",
      deleted_body_backup: body,
      ai_flag: verdict.flag,
      ai_score: Number(verdict.score.toFixed(3)),
      ai_reason: (verdict.reason || "").slice(0, 200) || null,
      ai_checked_at: nowIso,
    })
    .eq("id", commentId)
    .is("deleted_at", null);
  if (upd.error && isMissingColumnError(upd.error)) {
    await admin
      .from("comments")
      .update({ body: "", deleted_at: nowIso, pinned: false, pinned_at: null })
      .eq("id", commentId)
      .is("deleted_at", null);
  }
  await admin.from("moderation_audit_logs").insert({
    actor_id: null,
    action: "comment_ai_auto_deleted",
    target_type: "comment",
    target_id: commentId,
    reason: reasonText,
    details: {
      post_id: postId,
      author_id: authorId,
      source,
      before: { body, status: "visible", deleted_at: null },
      after: { deleted_at: nowIso, status: "visible", deletion_source: "ai_auto", ai_flag: verdict.flag, ai_score: verdict.score },
      rollback_available: true,
    },
  }).then(() => undefined, () => undefined);
  await dispatchUserInboxNotice(admin, {
    userId: authorId,
    title: "评论已被系统自动删除",
    body: `你发布的一条评论因「${verdict.reason || "包含辱骂或违规内容"}」已被 AI 治理系统自动删除。\n\n若你认为属于误删，请点击下方按钮提交申诉，管理员可一键复核并恢复原文。`,
    actionLabel: "去申诉",
    actionUrl: "/?settings=feedback",
  });
  return { autoDeleted: true, autoHidden: false };
}

function parseLlmVerdict(output: string): CommentScreenVerdict | null {
  try {
    const clean = output.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(clean) as Record<string, unknown>;
    const rawFlag = String(parsed.flag || "safe").toLowerCase();
    const flag: CommentScreenVerdict["flag"] =
      rawFlag === "abuse" || rawFlag === "harassment" || rawFlag === "spam" || rawFlag === "review"
        ? rawFlag
        : "safe";
    const num = Number(parsed.score);
    const score = Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : flag === "safe" ? 0.05 : 0.5;
    const reason = String(parsed.reason || "").trim().slice(0, 120);
    return { flag, score, reason };
  } catch {
    return null;
  }
}

export async function screenCommentAsyncOrSync(
  admin: SupabaseClient,
  input: { commentId: string; postId: string; authorId: string; body: string },
): Promise<{ autoDeleted: boolean; autoHidden: boolean; verdict: CommentScreenVerdict }> {
  const text = String(input.body || "").trim();
  const policy = await loadCommentAiPolicy(admin);
  if (!policy.enabled || !text) {
    return { autoDeleted: false, autoHidden: false, verdict: { flag: "safe", score: 0, reason: "" } };
  }

  const verdict = quickScreenComment(text);
  if (isActionableFlag(verdict.flag) && verdict.score >= policy.abuse_threshold) {
    const applied = await applyCommentAiAction(admin, {
      commentId: input.commentId,
      postId: input.postId,
      authorId: input.authorId,
      body: text,
      policy,
      verdict,
      source: "rule",
    });
    return { ...applied, verdict };
  }

  // Persist soft review flag right away if matched, then verify asynchronously via LLM.
  if (verdict.flag === "review") {
    void persistCommentAiMeta(admin, input.commentId, verdict);
  }

  if (text.length >= 4) {
    void (async () => {
      try {
        const completion = await completeAiChat({
          purpose: "review",
          source: "admin_system",
          jsonObject: true,
          maxTokens: 160,
          temperature: 0,
          messages: [
            {
              role: "system",
              content:
                '你是社区评论安全审核助手。请识别辱骂攻击(abuse)、人身骚扰/诅咒(harassment)、广告引流/黑产垃圾(spam)、疑似擦边待人工复核(review)或正常评论(safe)。仅输出 JSON：{"flag":"safe|abuse|harassment|spam|review","score":0.0到1.0,"reason":"不超过20字的简短中文说明"}。避免误杀正常吐槽、网络热梗和善意讨论。',
            },
            { role: "user", content: text.slice(0, 600) },
          ],
        });
        const llmVerdict = parseLlmVerdict(completion.output);
        if (!llmVerdict) return;
        if (isActionableFlag(llmVerdict.flag) && llmVerdict.score >= policy.abuse_threshold) {
          await applyCommentAiAction(admin, {
            commentId: input.commentId,
            postId: input.postId,
            authorId: input.authorId,
            body: text,
            policy,
            verdict: llmVerdict,
            source: "llm",
          });
        } else {
          await persistCommentAiMeta(admin, input.commentId, llmVerdict);
        }
      } catch (err) {
        console.warn("[comment-ai-screen] async LLM check skipped:", err instanceof Error ? err.message : err);
      }
    })();
  }

  return { autoDeleted: false, autoHidden: false, verdict };
}
