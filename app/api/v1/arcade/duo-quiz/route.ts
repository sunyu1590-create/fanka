import { NextRequest } from "next/server";
import { context, ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { pickThreeQuizQuestions } from "@/lib/arcade-catalog";
import { isMissingArcadeTable, makeExchangeCode } from "@/lib/arcade-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const code = (req.nextUrl.searchParams.get("code") || "").trim().toUpperCase();
    const admin = adminClient();

    if (code) {
      const { data, error } = await admin
        .from("arcade_duo_quizzes")
        .select("id,code,questions,score,status,creator_id,partner_id,creator_answers,partner_answers,created_at")
        .eq("code", code)
        .maybeSingle();
      if (error && isMissingArcadeTable(error)) throw new ApiError(503, "默契测验初始化中");
      if (!data) throw new ApiError(404, "没找到这个默契口令");
      const showResult = data.status === "matched";
      return {
        quiz: {
          code: String(data.code),
          questions: data.questions,
          status: String(data.status),
          score: data.score,
          isCreator: Boolean(user && String(data.creator_id) === user.id),
          creatorAnswers: showResult || (user && String(data.creator_id) === user.id) ? data.creator_answers : null,
          partnerAnswers: showResult ? data.partner_answers : null,
        },
      };
    }

    if (!user) return { signedIn: false, recent: [], sampleQuestions: pickThreeQuizQuestions() };
    const { data, error } = await admin
      .from("arcade_duo_quizzes")
      .select("code,status,score,created_at")
      .or(`creator_id.eq.${user.id},partner_id.eq.${user.id}`)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error && isMissingArcadeTable(error)) {
      return { signedIn: true, recent: [], sampleQuestions: pickThreeQuizQuestions() };
    }
    return {
      signedIn: true,
      recent: data || [],
      sampleQuestions: pickThreeQuizQuestions(),
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "create");
    const admin = adminClient();

    if (action === "create") {
      const questions = Array.isArray(body.questions) ? body.questions.slice(0, 3) : pickThreeQuizQuestions();
      const answers = Array.isArray(body.answers) ? body.answers.map(String).slice(0, 3) : [];
      if (answers.length !== 3 || answers.some((a) => a !== "a" && a !== "b")) {
        throw new ApiError(400, "先答完这 3 道小题再生成口令吧");
      }
      const code = makeExchangeCode();
      const { error } = await admin.from("arcade_duo_quizzes").insert({
        code,
        creator_id: user.id,
        questions,
        creator_answers: answers,
        status: "waiting",
      });
      if (error && isMissingArcadeTable(error)) throw new ApiError(503, "默契测验初始化中");
      if (error) throw new ApiError(500, "创建口令失败，请重试");
      return { code, questions, notice: `已生成双人默契口令 ${code}` };
    }

    if (action === "answer") {
      const code = String(body.code || "").trim().toUpperCase();
      const answers = Array.isArray(body.answers) ? body.answers.map(String).slice(0, 3) : [];
      if (answers.length !== 3 || answers.some((a) => a !== "a" && a !== "b")) {
        throw new ApiError(400, "先选完 3 题答案哦");
      }
      const { data: row } = await admin
        .from("arcade_duo_quizzes")
        .select("*")
        .eq("code", code)
        .maybeSingle();
      if (!row) throw new ApiError(404, "没找到这个口令");
      if (String(row.creator_id) === user.id) throw new ApiError(400, "快发给朋友来答，不能自己跟自己测哦");
      if (row.status === "matched") throw new ApiError(400, "这个口令已经揭晓过结果啦");

      const creatorAns = (row.creator_answers as string[]) || [];
      let matches = 0;
      for (let i = 0; i < 3; i += 1) {
        if (creatorAns[i] === answers[i]) matches += 1;
      }
      const score = matches === 3 ? 100 : matches === 2 ? 78 : matches === 1 ? 45 : 22;

      const { data: matched, error: matchErr } = await admin
        .from("arcade_duo_quizzes")
        .update({
          partner_id: user.id,
          partner_answers: answers,
          score,
          status: "matched",
        })
        .eq("id", row.id)
        .eq("status", "waiting")
        .select("id")
        .maybeSingle();
      if (matchErr) throw new ApiError(500, "提交失败，请重试");
      if (!matched) throw new ApiError(409, "这个口令已经揭晓过结果啦");

      return {
        code,
        score,
        matches,
        questions: row.questions,
        creatorAnswers: creatorAns,
        partnerAnswers: answers,
        notice: `默契度 ${score}%！`,
      };
    }

    throw new ApiError(400, "不支持的操作");
  });
}
