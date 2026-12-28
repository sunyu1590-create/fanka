import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requirePermission } from "@/lib/server/require-permission";
import { completeAiChat } from "@/lib/server/ai-provider";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function bjMonthString() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 7);
}

async function resolveTargetUser(admin: ReturnType<typeof adminClient>, query: string) {
  const q = query.trim();
  if (!q) throw new ApiError(400, "请输入用户 ID、昵称或邮箱");
  if (UUID_RE.test(q)) {
    const { data } = await admin.from("profiles").select("id,nickname,email,membership_tier,membership_until").eq("id", q).maybeSingle();
    if (!data) throw new ApiError(404, "未找到该用户 ID");
    return data;
  }
  const safeQ = q.replace(/[%,_()."\\*;:\u0000-\u001f\u007f]/g, "");
  if (!safeQ) throw new ApiError(400, "请输入有效的用户 ID、昵称或邮箱");
  const { data } = await admin
    .from("profiles")
    .select("id,nickname,email,membership_tier,membership_until")
    .or(`nickname.ilike.%${safeQ}%,email.ilike.%${safeQ}%`)
    .limit(2);
  if (!data?.length) throw new ApiError(404, "未找到匹配的用户，请检查昵称、邮箱或改用完整 UUID");
  if (data.length > 1) throw new ApiError(409, `匹配到多位用户（例如 ${data[0].nickname || data[0].email}），请输入更精确的邮箱或完整用户 ID`);
  return data[0];
}

/**
 * 会员后台扩展：权益与 AI 创作额度、灰度功能开关、套餐价格与减免、赞赏码、打赏墙、学生记录与题库、会员要闻。
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "reports.manage");
    const mode = req.nextUrl.searchParams.get("mode") || "overview";
    const admin = adminClient();

    if (mode === "benefits") {
      const [benefitsRes, flagsRes, grantsRes] = await Promise.all([
        admin.from("member_benefits").select("key,title,summary,tier,category,limit_value,unit,sort_order,active,updated_at").order("sort_order"),
        admin.from("feature_flags").select("key,title,description,tier,enabled,sort_order,updated_at").order("sort_order"),
        admin.from("member_ai_credit_grants").select("id,user_id,period,amount,used,source,expires_at,created_at").order("created_at", { ascending: false }).limit(80),
      ]);
      dbError(benefitsRes.error);
      dbError(flagsRes.error);
      dbError(grantsRes.error);
      const userIds = [...new Set((grantsRes.data || []).map((row) => row.user_id).filter(Boolean))] as string[];
      const { data: profiles } = userIds.length
        ? await admin.from("profiles").select("id,nickname,email,membership_tier").in("id", userIds)
        : { data: [] as { id: string; nickname: string | null; email: string | null; membership_tier: string | null }[] };
      const profileMap = Object.fromEntries((profiles || []).map((row) => [row.id, row]));
      return {
        benefits: benefitsRes.data || [],
        flags: flagsRes.data || [],
        grants: (grantsRes.data || []).map((row) => {
          const p = profileMap[row.user_id];
          return {
            ...row,
            nickname: p?.nickname || p?.email || "用户",
            membership_tier: p?.membership_tier || "free",
          };
        }),
      };
    }

    if (mode === "plans") {
      const { data, error } = await admin
        .from("membership_plans")
        .select("tier,name,price_cents,list_price_cents,discount_percent,discount_note,duration_days,benefits,active")
        .order("sort_order");
      dbError(error);
      return { items: data || [] };
    }

    if (mode === "sponsor") {
      const [codes, wall] = await Promise.all([
        admin.from("sponsor_codes").select("id,channel,title,description,image_path,amount_hint,enabled,sort_order,updated_at").order("sort_order"),
        admin.from("sponsor_wall_entries").select("id,sponsor_name,display_name,channel,amount_cents,message,show_amount,published,created_at").order("created_at", { ascending: false }).limit(100),
      ]);
      dbError(codes.error);
      dbError(wall.error);
      const signed = await Promise.all(
        (codes.data || []).map(async (row) => {
          if (!row.image_path) return { ...row, image_url: "" };
          const { data: url } = await admin.storage.from("heika-sponsor").createSignedUrl(row.image_path, 60 * 60);
          return { ...row, image_url: url?.signedUrl || "" };
        }),
      );
      return { codes: signed, wall: wall.data || [] };
    }

    if (mode === "students") {
      const [records, attempts] = await Promise.all([
        admin.from("student_verifications").select("id,user_id,school,student_no,real_name,status,pro_days,membership_from,membership_until,granted_at,note,created_at").order("created_at", { ascending: false }).limit(200),
        admin.from("student_quiz_attempts").select("id,user_id,attempt_no,score,total,passed,created_at").order("created_at", { ascending: false }).limit(300),
      ]);
      dbError(records.error);
      dbError(attempts.error);
      const userIds = [...new Set([...(records.data || []).map((row) => row.user_id), ...(attempts.data || []).map((row) => row.user_id)])] as string[];
      const { data: profiles } = userIds.length
        ? await admin.from("profiles").select("id,nickname,email").in("id", userIds)
        : { data: [] as { id: string; nickname: string | null; email: string | null }[] };
      const names = Object.fromEntries((profiles || []).map((row) => [row.id, row.nickname || row.email || "用户"]));
      return {
        records: (records.data || []).map((row) => ({ ...row, nickname: names[row.user_id] || "用户" })),
        attempts: (attempts.data || []).map((row) => ({ ...row, nickname: names[row.user_id] || "用户" })),
      };
    }

    if (mode === "questions") {
      const { data, error } = await admin
        .from("student_quiz_questions")
        .select("id,question,options,answer_index,category,difficulty,source_note,active,created_at")
        .order("created_at", { ascending: false })
        .limit(300);
      dbError(error);
      return { items: data || [] };
    }

    if (mode === "notices") {
      const { data, error } = await admin
        .from("member_notices")
        .select("id,title,summary,content,category,source_label,source_url,member_only,min_tier,published_at,active")
        .order("published_at", { ascending: false })
        .limit(60);
      dbError(error);
      return { items: data || [] };
    }

    throw new ApiError(400, "模式无效");
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requirePermission(req, "reports.manage");
    const body = await jsonBody(req);
    const action = String(body.action || "");
    const admin = adminClient();

    if (action === "benefit.save") {
      const key = String(body.key || "").trim();
      if (!key) throw new ApiError(400, "缺少权益键名");
      const limitRaw = body.limitValue;
      const limitValue = limitRaw === null || limitRaw === undefined || limitRaw === "" ? null : Math.max(0, Math.round(Number(limitRaw)));
      if (limitValue !== null && (!Number.isFinite(limitValue) || limitValue > 100000)) throw new ApiError(400, "额度上限需在 0–100000 之间");
      const tier = ["free", "plus", "pro"].includes(String(body.tier)) ? String(body.tier) : "pro";
      const category = ["content", "explore", "social", "support"].includes(String(body.category)) ? String(body.category) : "content";
      const payload = {
        title: String(body.title || "").trim(),
        summary: String(body.summary || "").trim(),
        tier,
        category,
        limit_value: limitValue,
        unit: String(body.unit || "").trim() || null,
        sort_order: Number(body.sortOrder ?? 0),
        active: body.active !== false,
        updated_at: new Date().toISOString(),
      };
      if (!payload.title || !payload.summary) throw new ApiError(400, "权益标题与说明都要填写");
      const { data, error } = await admin
        .from("member_benefits")
        .upsert({ key, ...payload }, { onConflict: "key" })
        .select()
        .single();
      dbError(error);
      await admin.from("moderation_audit_logs").insert({
        actor_id: user.id,
        action: "member_benefit_updated",
        target_type: "member_benefit",
        target_id: key,
        reason: `更新权益 ${payload.title}（${tier.toUpperCase()}，额度 ${limitValue ?? "不限"}，${payload.active ? "启用" : "停用"}）`,
      });
      return data;
    }

    if (action === "flag.save") {
      const key = String(body.key || "").trim();
      if (!key) throw new ApiError(400, "缺少功能开关键名");
      const tier = ["free", "plus", "pro"].includes(String(body.tier)) ? String(body.tier) : "pro";
      const payload = {
        title: String(body.title || "").trim(),
        description: String(body.description || "").trim(),
        tier,
        enabled: Boolean(body.enabled),
        sort_order: Number(body.sortOrder ?? 0),
        updated_at: new Date().toISOString(),
      };
      if (!payload.title) throw new ApiError(400, "请填写功能名称");
      const { data, error } = await admin
        .from("feature_flags")
        .upsert({ key, ...payload }, { onConflict: "key" })
        .select()
        .single();
      dbError(error);
      await admin.from("moderation_audit_logs").insert({
        actor_id: user.id,
        action: "feature_flag_updated",
        target_type: "feature_flag",
        target_id: key,
        reason: `${payload.enabled ? "开启" : "关闭"}灰度功能 ${payload.title}（${tier.toUpperCase()}）`,
      });
      return data;
    }

    if (action === "ai_credit.grant") {
      const target = await resolveTargetUser(admin, String(body.userQuery || ""));
      const amount = Math.round(Number(body.amount || 0));
      if (!Number.isInteger(amount) || amount < 1 || amount > 10000) throw new ApiError(400, "发放次数需为 1–10000 的整数");
      const validDaysRaw = body.validDays;
      const validDays = validDaysRaw === null || validDaysRaw === undefined || validDaysRaw === "" ? null : Math.round(Number(validDaysRaw));
      if (validDays !== null && (!Number.isInteger(validDays) || validDays < 1 || validDays > 3650)) throw new ApiError(400, "有效天数需为 1–3650，或留空表示长期有效");
      const expiresAt = validDays ? new Date(Date.now() + validDays * 24 * 3600 * 1000).toISOString() : null;
      const { data, error } = await admin
        .from("member_ai_credit_grants")
        .insert({
          user_id: target.id,
          period: bjMonthString(),
          amount,
          source: "manual",
          used: 0,
          expires_at: expiresAt,
        })
        .select("id,user_id,period,amount,used,source,expires_at,created_at")
        .single();
      dbError(error);
      await admin.from("moderation_audit_logs").insert({
        actor_id: user.id,
        action: "ai_credit_granted",
        target_type: "profile",
        target_id: target.id,
        reason: `手动发放 ${amount} 次 AI 创作额度给 ${target.nickname || target.email || target.id}${validDays ? `（${validDays} 天有效）` : "（长期有效）"}`,
      });
      return data;
    }

    if (action === "ai_credit.revoke") {
      const id = String(body.id || "");
      if (!id) throw new ApiError(400, "缺少额度包 ID");
      const { data, error } = await admin
        .from("member_ai_credit_grants")
        .update({ expires_at: new Date().toISOString() })
        .eq("id", id)
        .select("id,user_id,amount,used")
        .single();
      dbError(error);
      await admin.from("moderation_audit_logs").insert({
        actor_id: user.id,
        action: "ai_credit_revoked",
        target_type: "member_ai_credit_grant",
        target_id: id,
        reason: `管理员提前失效 AI 额度包（原额度 ${data?.amount ?? 0}，已用 ${data?.used ?? 0}）`,
      });
      return data;
    }

    if (action === "plan.save") {
      const tier = String(body.tier || "");
      if (!["free", "plus", "pro"].includes(tier)) throw new ApiError(400, "会员等级无效");
      const payload = {
        price_cents: Math.max(0, Math.round(Number(body.priceCents || 0))),
        list_price_cents: body.listPriceCents === null || body.listPriceCents === undefined ? null : Math.max(0, Math.round(Number(body.listPriceCents))),
        discount_percent: Math.min(100, Math.max(0, Math.round(Number(body.discountPercent || 0)))),
        discount_note: String(body.discountNote || "限时减免").slice(0, 20),
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await admin.from("membership_plans").update(payload).eq("tier", tier).select().single();
      dbError(error);
      return data;
    }

    if (action === "sponsor.save") {
      const id = String(body.id || "");
      const payload = {
        channel: String(body.channel || "wechat"),
        title: String(body.title || "").trim(),
        description: String(body.description || "").trim() || null,
        amount_hint: String(body.amountHint || body.amount_hint || "").trim() || null,
        enabled: body.enabled !== false,
        sort_order: Number(body.sortOrder ?? body.sort_order ?? 0),
        updated_at: new Date().toISOString(),
      };
      if (!payload.title) throw new ApiError(400, "请填写标题");
      if (id) {
        const { data, error } = await admin.from("sponsor_codes").update(payload).eq("id", id).select().single();
        dbError(error);
        return data;
      }
      const { data, error } = await admin.from("sponsor_codes").insert(payload).select().single();
      dbError(error);
      return data;
    }

    if (action === "sponsor.image") {
      const id = String(body.id || "");
      const file = body.file as File | undefined;
      if (!file || !file.size) throw new ApiError(400, "请选择图片");
      if (file.size > 2 * 1024 * 1024) throw new ApiError(400, "图片不能超过 2 MB");
      const buffer = new Uint8Array(await file.arrayBuffer());
      const extension = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
      const path = `codes/${id}.${extension}`;
      const { error } = await admin.storage.from("heika-sponsor").upload(path, buffer, { contentType: file.type || "image/png", upsert: true });
      dbError(error);
      const { data, error: updateError } = await admin.from("sponsor_codes").update({ image_path: path, updated_at: new Date().toISOString() }).eq("id", id).select().single();
      dbError(updateError);
      return data;
    }

    if (action === "sponsor.delete") {
      const id = String(body.id || "");
      const { data: row } = await admin.from("sponsor_codes").select("image_path").eq("id", id).maybeSingle();
      if (row?.image_path) await admin.storage.from("heika-sponsor").remove([row.image_path]);
      const { error } = await admin.from("sponsor_codes").delete().eq("id", id);
      dbError(error);
      return { ok: true };
    }

    if (action === "wall.save") {
      const id = String(body.id || "");
      const payload = {
        sponsor_name: String(body.sponsorName || body.sponsor_name || "").trim(),
        display_name: String(body.displayName || body.display_name || "").trim() || null,
        channel: String(body.channel || "other"),
        amount_cents: body.amountCents ?? body.amount_cents ? Math.max(0, Math.round(Number(body.amountCents ?? body.amount_cents))) : null,
        message: String(body.message || "").trim() || null,
        show_amount: body.showAmount !== false && body.show_amount !== false,
        published: body.published !== false,
        recorded_by: user.id,
      };
      if (!payload.sponsor_name) throw new ApiError(400, "请填写支持者名称");
      if (id) {
        const { data, error } = await admin.from("sponsor_wall_entries").update(payload).eq("id", id).select().single();
        dbError(error);
        return data;
      }
      const { data, error } = await admin.from("sponsor_wall_entries").insert(payload).select().single();
      dbError(error);
      return data;
    }

    if (action === "wall.delete") {
      const id = String(body.id || "");
      const { error } = await admin.from("sponsor_wall_entries").delete().eq("id", id);
      dbError(error);
      return { ok: true };
    }

    if (action === "question.save") {
      const id = String(body.id || "");
      const options = Array.isArray(body.options) ? body.options.map((item: unknown) => String(item).trim()).filter(Boolean) : [];
      if (options.length < 2) throw new ApiError(400, "至少需要两个选项");
      const answerIndex = Number(body.answerIndex ?? body.answer_index ?? 0);
      if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) throw new ApiError(400, "正确答案无效");
      const payload = {
        question: String(body.question || "").trim(),
        options,
        answer_index: answerIndex,
        category: String(body.category || "ai"),
        difficulty: String(body.difficulty || "medium"),
        source_note: String(body.sourceNote || body.source_note || "").trim() || null,
        active: body.active !== false,
      };
      if (!payload.question) throw new ApiError(400, "请填写题目");
      if (id) {
        const { data, error } = await admin.from("student_quiz_questions").update(payload).eq("id", id).select().single();
        dbError(error);
        return data;
      }
      const { data, error } = await admin.from("student_quiz_questions").insert(payload).select().single();
      dbError(error);
      return data;
    }

    if (action === "question.delete") {
      const id = String(body.id || "");
      const { error } = await admin.from("student_quiz_questions").delete().eq("id", id);
      dbError(error);
      return { ok: true };
    }

    if (action === "notice.save") {
      const id = String(body.id || "");
      const rawSourceUrl = String(body.sourceUrl || body.source_url || "").trim();
      let sourceUrl: string | null = null;
      if (rawSourceUrl) {
        if (/[\u0000-\u001f\u007f\s\\]/.test(rawSourceUrl)) {
          throw new ApiError(400, "原文链接格式无效");
        }
        let parsedSourceUrl: URL;
        try {
          parsedSourceUrl = new URL(rawSourceUrl);
        } catch {
          throw new ApiError(400, "原文链接格式无效");
        }
        if (
          (parsedSourceUrl.protocol !== "http:" && parsedSourceUrl.protocol !== "https:") ||
          parsedSourceUrl.username ||
          parsedSourceUrl.password
        ) {
          throw new ApiError(400, "原文链接仅支持不含账号凭证的 http/https 地址");
        }
        sourceUrl = parsedSourceUrl.toString();
      }
      const payload = {
        title: String(body.title || "").trim(),
        summary: String(body.summary || "").trim(),
        content: String(body.content || "").trim() || null,
        category: String(body.category || "ai"),
        source_label: String(body.sourceLabel || body.source_label || "").trim() || null,
        source_url: sourceUrl,
        member_only: body.memberOnly !== false && body.member_only !== false,
        min_tier: ["free", "plus", "pro"].includes(String(body.minTier || body.min_tier)) ? String(body.minTier || body.min_tier) : "pro",
        active: body.active !== false,
        published_at: body.publishedAt ? new Date(String(body.publishedAt)).toISOString() : new Date().toISOString(),
        created_by: user.id,
      };
      if (!payload.title || !payload.summary) throw new ApiError(400, "标题与摘要都要填写");
      if (id) {
        const { data, error } = await admin.from("member_notices").update(payload).eq("id", id).select().single();
        dbError(error);
        return data;
      }
      const { data, error } = await admin.from("member_notices").insert(payload).select().single();
      dbError(error);
      return data;
    }

    if (action === "notice.delete") {
      const id = String(body.id || "");
      if (!id) throw new ApiError(400, "缺少要闻 ID");
      const { error } = await admin.from("member_notices").delete().eq("id", id);
      dbError(error);
      return { ok: true };
    }

    // AI 一键生成要闻草稿：只生成草稿并返回给后台，管理员确认后再发布。
    if (action === "notice.ai.generate") {
      const topic = String(body.topic || "").trim().slice(0, 200);
      const category = ["ai", "product", "community", "event"].includes(String(body.category)) ? String(body.category) : "ai";
      const completion = await completeAiChat({
        purpose: "member_notice",
        source: "admin_system",
        maxTokens: 1600,
        temperature: 0.6,
        jsonObject: true,
        messages: [
          {
            role: "system",
            content: [
              "你是黑卡 HEIKA 的中文内容编辑，负责撰写「会员要闻」——每两天一期，讲清最近的 AI 模型动态与黑卡产品进展。",
              "只输出 JSON，字段为 title、summary、content、category、source_label：",
              "title 是 12-28 字的标题，不要用书名号以外的引号包裹；",
              "summary 是 60-110 字的导语；",
              "content 是 260-520 字的正文，纯文本分段，段间用换行，不要 Markdown 语法；",
              "category 只能是 ai / product / community / event 之一；",
              "source_label 是 4-10 字的栏目名，例如 模型观察、技术拆解、产品笔记。",
              "内容要具体、可执行，不写空话套话，不编造具体产品名称、参数或数字。",
            ].join(""),
          },
          {
            role: "user",
            content: topic
              ? `请围绕这个主题写一期要闻：${topic}`
              : "请写一期关于最近大模型能力变化与实际影响的要闻。",
          },
        ],
      });
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(completion.output) as Record<string, unknown>;
      } catch {
        throw new ApiError(502, "AI 返回的内容不是有效 JSON，请重试");
      }
      const title = String(parsed.title || "").trim();
      const summary = String(parsed.summary || "").trim();
      const content = String(parsed.content || "").trim();
      if (!title || !summary) throw new ApiError(502, "AI 返回的内容缺少标题或摘要，请重试");
      const generatedCategory = ["ai", "product", "community", "event"].includes(String(parsed.category))
        ? String(parsed.category)
        : category;
      return {
        draft: {
          title: title.slice(0, 120),
          summary: summary.slice(0, 400),
          content: content.slice(0, 4000),
          category: generatedCategory,
          source_label: String(parsed.source_label || "").trim().slice(0, 40) || null,
        },
        model: completion.model,
        usage: { inputTokens: completion.inputTokens, outputTokens: completion.outputTokens, elapsedMs: completion.elapsedMs },
      };
    }

    if (action === "student.note") {
      const id = String(body.id || "");
      const { data, error } = await admin.from("student_verifications").update({ note: String(body.note || "").trim() || null, updated_at: new Date().toISOString() }).eq("id", id).select().single();
      dbError(error);
      return data;
    }

    if (action === "student.grant") {
      const target = await resolveTargetUser(admin, String(body.userQuery || ""));
      const school = String(body.school || "").trim();
      const studentNo = String(body.studentNo || "").trim();
      const realName = String(body.realName || "").trim();
      const proDays = Math.min(365, Math.max(1, Math.round(Number(body.proDays || 90))));
      const note = String(body.note || "管理员人工补发").trim().slice(0, 200);
      if (!school || !studentNo || !realName) throw new ApiError(400, "学校、学号、姓名都需要填写");
      const { data: existing } = await admin.from("student_verifications").select("id").eq("user_id", target.id).maybeSingle();
      if (existing) throw new ApiError(409, "该用户已有学生认证记录");
      const from = new Date();
      const currentUntil = target.membership_until ? new Date(target.membership_until) : null;
      const base = target.membership_tier === "pro" && currentUntil && currentUntil.getTime() > from.getTime() ? currentUntil : from;
      const until = new Date(base.getTime() + proDays * 24 * 3600 * 1000);
      const { data: verification, error } = await admin
        .from("student_verifications")
        .insert({
          user_id: target.id,
          school,
          student_no: studentNo,
          real_name: realName,
          attempts_used: 0,
          status: "approved",
          pro_days: proDays,
          membership_from: from.toISOString(),
          membership_until: until.toISOString(),
          granted_at: from.toISOString(),
          note,
        })
        .select("id,user_id,school,student_no,real_name,status,pro_days,membership_until,note,created_at")
        .single();
      dbError(error);
      await admin
        .from("profiles")
        .update({ membership_tier: "pro", membership_until: until.toISOString() })
        .eq("id", target.id);
      await admin.from("moderation_audit_logs").insert({
        actor_id: user.id,
        action: "student_membership_granted",
        target_type: "profile",
        target_id: target.id,
        reason: `人工补发学生 Pro 会员 ${proDays} 天（${school} · ${realName}）：${note}`,
      });
      return verification;
    }

    throw new ApiError(400, "操作无效");
  });
}
