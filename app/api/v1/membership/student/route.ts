import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

const QUIZ_SIZE = 21;
const PASS_RATE = 0.8;
const MAX_ATTEMPTS = 3;
const PRO_DAYS = 90;

type Action = "status" | "start" | "submit" | "apply";

/**
 * 学生减免（AI 见面活动）。
 *
 * 流程：答 21 题（题目与选项随机打乱）→ 80% 及以上通过（每账号共 3 次机会）
 * → 填写学校 / 学号 / 姓名 → 自动发放 3 个月 Pro 会员（可与现有会员叠加）。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req, true);
    const body = await jsonBody(req);
    const action = String(body.action || "status") as Action;

    if (action === "status") {
      const { data: attempts } = await db
        .from("student_quiz_attempts")
        .select("attempt_no,score,total,passed,created_at")
        .eq("user_id", user!.id)
        .order("attempt_no", { ascending: false });
      const { data: verification } = await db
        .from("student_verifications")
        .select("id,school,student_no,real_name,status,pro_days,membership_from,membership_until,granted_at,created_at")
        .eq("user_id", user!.id)
        .maybeSingle();
      const used = attempts?.length || 0;
      return {
        attemptsUsed: used,
        attemptsLeft: Math.max(0, MAX_ATTEMPTS - used),
        maxAttempts: MAX_ATTEMPTS,
        requiredTotal: QUIZ_SIZE,
        passRate: PASS_RATE,
        verification: verification || null,
        eligible: !verification && used < MAX_ATTEMPTS,
      };
    }

    if (action === "start") {
      const { data: verification } = await db.from("student_verifications").select("id").eq("user_id", user!.id).maybeSingle();
      if (verification) throw new ApiError(409, "你已经领取过学生会员，无法重复参加");
      const { count } = await db
        .from("student_quiz_attempts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user!.id);
      if ((count || 0) >= MAX_ATTEMPTS) throw new ApiError(429, `机会已用完（每账号共 ${MAX_ATTEMPTS} 次），可以到客服中心反馈`);
      // 题库用 service role 读取：答案列不向客户端开放。
      const admin = adminClient();
      const { data: questions, error } = await admin
        .from("student_quiz_questions")
        .select("id,question,options,category,difficulty,answer_index")
        .eq("active", true)
        .limit(QUIZ_SIZE);
      dbError(error);
      if (!questions?.length) throw new ApiError(503, "题库暂时不可用，请稍后重试");

      // 题目顺序与每个题的选项顺序都随机打乱。
      const shuffled = shuffle(questions).map((row) => {
        const options = Array.isArray(row.options) ? (row.options as string[]) : [];
        const pairs = options.map((text, index) => ({ text, index }));
        const ordered = shuffle(pairs);
        return {
          id: row.id,
          question: row.question,
          category: row.category,
          options: ordered.map((item) => item.text),
          // 正确答案在打乱后的新下标（仅服务端保留，不下发）
          _answer: ordered.findIndex((item) => item.index === Number((row as { answer_index?: number }).answer_index)),
        };
      });
      return {
        attemptNo: (count || 0) + 1,
        total: shuffled.length,
        // 下发题目时剔除答案字段
        questions: shuffled.map(({ _answer, ...rest }) => rest),
      };
    }

    if (action === "submit") {
      const answers = (body.answers || {}) as Record<string, number>;
      const { data: attempts } = await db
        .from("student_quiz_attempts")
        .select("attempt_no")
        .eq("user_id", user!.id)
        .order("attempt_no", { ascending: false })
        .limit(1);
      const attemptNo = (attempts?.[0]?.attempt_no || 0) + 1;
      if (attemptNo > MAX_ATTEMPTS) throw new ApiError(429, `机会已用完（每账号共 ${MAX_ATTEMPTS} 次）`);

      const admin = adminClient();
      const { data: questions, error } = await admin
        .from("student_quiz_questions")
        .select("id,answer_index")
        .eq("active", true)
        .limit(QUIZ_SIZE);
      dbError(error);
      if (!questions?.length) throw new ApiError(503, "题库暂时不可用，请稍后重试");

      let score = 0;
      const wrong: { id: string; reason: string }[] = [];
      for (const question of questions || []) {
        const picked = Number(answers[question.id]);
        if (Number.isInteger(picked) && picked === Number(question.answer_index)) score += 1;
        else wrong.push({ id: question.id, reason: "回答错误" });
      }
      const total = questions?.length || 0;
      const passed = total > 0 && score / total >= PASS_RATE;
      const { error: insertError } = await db.from("student_quiz_attempts").insert({
        user_id: user!.id,
        attempt_no: attemptNo,
        score,
        total,
        passed,
        wrong_questions: wrong,
      });
      dbError(insertError);
      return {
        attemptNo,
        score,
        total,
        rate: total ? score / total : 0,
        passed,
        attemptsLeft: Math.max(0, MAX_ATTEMPTS - attemptNo),
        wrongCount: wrong.length,
      };
    }

    if (action === "apply") {
      const school = String(body.school || "").trim();
      const studentNo = String(body.studentNo || "").trim();
      const realName = String(body.realName || "").trim();
      if (!school) throw new ApiError(400, "请填写学校");
      if (!studentNo) throw new ApiError(400, "请填写学号");
      if (!realName) throw new ApiError(400, "请填写姓名");

      const { data: passedAttempt } = await db
        .from("student_quiz_attempts")
        .select("id,passed")
        .eq("user_id", user!.id)
        .eq("passed", true)
        .order("attempt_no", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!passedAttempt) throw new ApiError(400, "请先通过答题测试再提交信息");

      const { data: existing } = await db.from("student_verifications").select("id").eq("user_id", user!.id).maybeSingle();
      if (existing) throw new ApiError(409, "你已经领取过学生会员");

      const from = new Date();
      const until = new Date(from.getTime() + PRO_DAYS * 24 * 3600 * 1000);
      const { data: verification, error } = await db
        .from("student_verifications")
        .insert({
          user_id: user!.id,
          school,
          student_no: studentNo,
          real_name: realName,
          attempts_used: MAX_ATTEMPTS,
          passed_attempt_id: passedAttempt.id,
          status: "approved",
          pro_days: PRO_DAYS,
          membership_from: from.toISOString(),
          membership_until: until.toISOString(),
          granted_at: from.toISOString(),
          note: "自动发放",
        })
        .select("id,membership_from,membership_until")
        .single();
      dbError(error);

      // 自动发放：与现有会员叠加（顺延到期时间），并补一张可叠加的 30 天会员券。
      await grantProMembership(user!.id, from, until);
      await db.from("member_coupons").insert({
        user_id: user!.id,
        title: "学生见面礼 · Pro 会员 30 天",
        description: "AI 见面活动专属优惠，可与其它优惠叠加使用。",
        discount_percent: 100,
        scope: "pro",
        source: "student",
        stackable: true,
        starts_at: from.toISOString(),
        expires_at: new Date(from.getTime() + 30 * 24 * 3600 * 1000).toISOString(),
      });

      return { verification, proDays: PRO_DAYS };
    }

    throw new ApiError(400, "操作无效");
  });
}

/** 发放 Pro 会员：已有 Pro 则顺延到期时间（可与现有会员叠加）。 */
async function grantProMembership(userId: string, from: Date, until: Date) {
  const admin = adminClient();
  const { data: profile } = await admin.from("profiles").select("membership_tier,membership_until").eq("id", userId).maybeSingle();
  const tier = String((profile as { membership_tier?: string } | null)?.membership_tier || "free");
  const currentUntil = (profile as { membership_until?: string } | null)?.membership_until;
  const base = tier === "pro" && currentUntil && new Date(currentUntil).getTime() > from.getTime()
    ? new Date(currentUntil)
    : from;
  const finalUntil = new Date(Math.max(base.getTime(), until.getTime()));
  await admin
    .from("profiles")
    .update({ membership_tier: "pro", membership_until: finalUntil.toISOString() })
    .eq("id", userId);
}

function shuffle<T>(items: T[]): T[] {
  const array = [...items];
  for (let index = array.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [array[index], array[swap]] = [array[swap], array[index]];
  }
  return array;
}
