import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requirePermission } from "@/lib/server/require-permission";

export const dynamic = "force-dynamic";

/**
 * 会员后台扩展：套餐价格与减免、赞赏码、打赏墙、学生记录与题库。
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "reports.manage");
    const mode = req.nextUrl.searchParams.get("mode") || "overview";
    const admin = adminClient();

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
          const { data: url } = await admin.storage.from("heika-sponsor").createSignedUrl(row.image_path, 60 * 60);
          return { ...row, image_url: url?.signedUrl || "" };
        }),
      );
      return { codes: signed, wall: wall.data || [] };
    }

    if (mode === "students") {
      const [records, attempts] = await Promise.all([
        admin.from("student_verifications").select("id,user_id,school,student_no,real_name,status,pro_days,membership_from,membership_until,granted_at,created_at").order("created_at", { ascending: false }).limit(200),
        admin.from("student_quiz_attempts").select("id,user_id,attempt_no,score,total,passed,created_at").order("created_at", { ascending: false }).limit(300),
      ]);
      dbError(records.error);
      dbError(attempts.error);
      const userIds = [...new Set([...(records.data || []).map((row) => row.user_id), ...(attempts.data || []).map((row) => row.user_id)])] as string[];
      const { data: profiles } = userIds.length
        ? await admin.from("profiles").select("id,nickname,email").in("id", userIds)
        : { data: [] as { id: string; nickname: string; email: string }[] };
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
        .select("id,title,summary,content,category,source_label,source_url,member_only,published_at,active")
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
        amount_hint: String(body.amountHint || "").trim() || null,
        enabled: body.enabled !== false,
        sort_order: Number(body.sortOrder || 0),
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
        sponsor_name: String(body.sponsorName || "").trim(),
        display_name: String(body.displayName || "").trim() || null,
        channel: String(body.channel || "other"),
        amount_cents: body.amountCents ? Math.max(0, Math.round(Number(body.amountCents))) : null,
        message: String(body.message || "").trim() || null,
        show_amount: body.showAmount !== false,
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
      const answerIndex = Number(body.answerIndex ?? 0);
      if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) throw new ApiError(400, "正确答案无效");
      const payload = {
        question: String(body.question || "").trim(),
        options,
        answer_index: answerIndex,
        category: String(body.category || "ai"),
        difficulty: String(body.difficulty || "medium"),
        source_note: String(body.sourceNote || "").trim() || null,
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
      const payload = {
        title: String(body.title || "").trim(),
        summary: String(body.summary || "").trim(),
        content: String(body.content || "").trim() || null,
        category: String(body.category || "ai"),
        source_label: String(body.sourceLabel || "").trim() || null,
        source_url: String(body.sourceUrl || "").trim() || null,
        member_only: body.memberOnly !== false,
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

    if (action === "student.note") {
      const id = String(body.id || "");
      const { data, error } = await admin.from("student_verifications").update({ note: String(body.note || "").trim() || null, updated_at: new Date().toISOString() }).eq("id", id).select().single();
      dbError(error);
      return data;
    }

    throw new ApiError(400, "操作无效");
  });
}
