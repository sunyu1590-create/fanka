import { NextRequest } from "next/server";
import { ApiError, context, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { markdownPreservationIssues } from "@/lib/markdown-preservation.mjs";
import { completeAiChat, detectAiSource } from "@/lib/server/ai-provider";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { consumeMemberAiCredits, refundMemberAiCredits, resolveMemberBenefits } from "@/lib/server/member-benefits";

export const runtime = "nodejs";
export const maxDuration = 60;

const modes = {
  title: { label: "标题建议", instruction: "给这篇内容提供 5 个简洁、真实、不标题党的中文标题。每行一个。" },
  outline: { label: "写作提纲", instruction: "根据作者提供的真实素材，整理一份清晰自然的中文写作提纲，包含开头、展开和收尾。不要虚构经历。" },
  polish: { label: "润色正文", instruction: "在不改变事实和原意的前提下润色中文正文，保留作者的个人语气，不添加不存在的信息。" },
  continue: { label: "内容续写", instruction: "沿用作者的语气和结构，接着现有正文继续写，不重复已有段落，不增加未经提供的事实。" },
  markdown: { label: "Markdown 优化", instruction: "只优化 Markdown 结构与排版，保持原意。必须逐字保留代码块及语言标识、表格中的数据、链接地址和图片地址；不得重写代码逻辑、删除结构或补造内容。" },
  topics: { label: "推荐话题", instruction: "推荐最多 5 个适合这篇内容的中文话题，每行一个，格式为 #话题。只返回话题。" },
} as const;

type WorkbenchModel = {
  id: string;
  label: string;
  description: string;
  tier: "free" | "pro";
};

const DEFAULT_WORKBENCH_MODELS: WorkbenchModel[] = [
  { id: "deepseek-chat", label: "DeepSeek Chat", description: "均衡流畅，适合日常润色、标题与续写", tier: "free" },
  { id: "deepseek-reasoner", label: "DeepSeek Reasoner", description: "深度推理，适合提纲拆解与逻辑梳理", tier: "pro" },
];

async function listWorkbenchModels(): Promise<WorkbenchModel[]> {
  const admin = adminClient();
  const { data } = await admin.from("ai_model_configs").select("model");
  const extraIds = [...new Set((data || []).map((row) => String(row.model || "").trim()).filter(Boolean))]
    .filter((id) => !DEFAULT_WORKBENCH_MODELS.some((m) => m.id === id));
  return [
    ...DEFAULT_WORKBENCH_MODELS,
    ...extraIds.map((id) => ({ id, label: id, description: "后台已配置模型", tier: "pro" as const })),
  ];
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req, false);
    const [models, benefits] = await Promise.all([
      listWorkbenchModels(),
      user ? resolveMemberBenefits(db, user.id) : Promise.resolve(null),
    ]);
    const multiModelAllowed = Boolean(
      benefits && (benefits.isUnlimited || benefits.featureFlags.some((f) => f.key === "multi_model_workbench")),
    );
    return {
      models,
      multiModelAllowed,
      tier: benefits?.tier || "free",
      aiCredits: benefits?.aiCredits || { total: 0, used: 0, remaining: 0, period: "" },
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("ai");
    const { db, user } = await context(req);
    await requireAbility(user!.id, "ai");
    const body = await jsonBody(req);
    const mode = body.mode as keyof typeof modes;
    if (!Object.hasOwn(modes, mode)) throw new ApiError(400, "创作模式无效");
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 160) : "";
    const content = typeof body.content === "string" ? body.content.trim().slice(0, 6000) : "";
    const category = typeof body.category === "string" ? body.category.trim().slice(0, 40) : "生活";
    const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
    if (!title && !content && !prompt) throw new ApiError(400, "先填写标题、正文或修改要求，再让 AI 帮你整理");
    const history = Array.isArray(body.messages) ? body.messages.slice(-8).flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const item = entry as Record<string, unknown>;
      if ((item.role !== "user" && item.role !== "assistant") || typeof item.content !== "string") return [];
      const text = item.content.trim().slice(0, 2400);
      return text ? [{ role: item.role, content: text } as { role: "user" | "assistant"; content: string }] : [];
    }) : [];

    const availableModels = await listWorkbenchModels();
    const availableIds = new Set(availableModels.map((m) => m.id));
    const modelLabelMap = Object.fromEntries(availableModels.map((m) => [m.id, m.label]));

    const requestedModels = Array.isArray(body.models)
      ? [...new Set(body.models.map((item: unknown) => String(item || "").trim()).filter((id: string) => availableIds.has(id)))].slice(0, 2)
      : typeof body.model === "string" && availableIds.has(body.model.trim())
        ? [body.model.trim()]
        : [];

    const wantsMultiOrProModel = requestedModels.length > 1 || requestedModels.some((id) => id !== "deepseek-chat");
    if (wantsMultiOrProModel) {
      const benefits = await resolveMemberBenefits(db, user!.id);
      const allowedMulti = benefits.isUnlimited || benefits.featureFlags.some((f) => f.key === "multi_model_workbench");
      if (!allowedMulti) {
        throw new ApiError(403, "多模型创作工作台是 Pro 会员专属权益，升级后可切换并对比多个模型结果");
      }
    }

    const { data: allowed, error: quotaError } = await db.rpc("consume_ai_workbench_slot", { p_user_id: user!.id });
    if (quotaError) throw new ApiError(503, "AI 调用额度校验失败，请稍后重试");
    if (!allowed) throw new ApiError(429, "AI 请求太频繁了，请稍后再试；每分钟最多 4 次，每日最多 60 次");

    // 真实扣减账号 AI 创作额度（单模型扣 1 次，多模型对比按模型数扣减；上游失败自动退回）
    const creditCost = requestedModels.length > 1 ? requestedModels.length : 1;
    const creditCheck = await consumeMemberAiCredits(db, user!.id, creditCost);
    if (!creditCheck.ok) {
      const rem = creditCheck.aiCredits.remaining;
      throw new ApiError(
        403,
        rem <= 0
          ? "本月 AI 创作额度已用完，请升级会员或联系管理员补充额度包"
          : `当前剩余 AI 创作额度不足（剩余 ${rem} 次，本次需要 ${creditCost} 次）`,
      );
    }
    let finalAiCredits = creditCheck.aiCredits;

    const purpose = mode === "markdown" ? "markdown" : mode === "title" ? "title" : "polish";
    // 推理模型会先消耗一轮推理 token；给足额度，避免正文被截成空字符串。
    const maxTokens = mode === "markdown" ? 4000 : mode === "polish" ? 3000 : mode === "continue" ? 2000 : 1000;
    const chatMessages = [
      { role: "system" as const, content: `你是黑卡 HEIKA 的中文创作助手。${modes[mode].instruction}不输出英文解释，不要声称内容已发布。` },
      { role: "user" as const, content: `当前草稿上下文（仅供理解，只有明确要求时才修改）：\n分类：${category}\n标题：${title || "（未填写）"}\n正文：${content || "（未填写）"}` },
      ...history,
      { role: "user" as const, content: prompt || `请根据上面的当前草稿执行「${modes[mode].label}」。只返回结果。` },
    ];

    if (requestedModels.length > 1) {
      let settled: PromiseSettledResult<{
        model: string;
        label: string;
        output: string;
        warning: string | undefined;
        requestId: string;
        usage: { inputTokens: number; outputTokens: number; elapsedMs: number };
      }>[];
      try {
        settled = await Promise.allSettled(
          requestedModels.map(async (modelId) => {
            const res = await completeAiChat({
              purpose,
              source: detectAiSource(req, "web"),
              model: modelId,
              maxTokens,
              temperature: 0.7,
              messages: chatMessages,
            });
            const preservationIssues = mode === "markdown" && content ? markdownPreservationIssues(content, res.output) : [];
            return {
              model: res.model,
              label: modelLabelMap[modelId] || res.model,
              output: res.output,
              warning: preservationIssues.length ? `检测到${preservationIssues.join("、")}，替换前请核对。` : undefined,
              requestId: res.requestId,
              usage: { inputTokens: res.inputTokens, outputTokens: res.outputTokens, elapsedMs: res.elapsedMs },
            };
          }),
        );
      } catch (err) {
        await refundMemberAiCredits(user!.id, creditCost);
        throw err;
      }

      const results = settled.map((item, idx) => {
        const modelId = requestedModels[idx];
        if (item.status === "fulfilled") return { ...item.value, error: undefined };
        return {
          model: modelId,
          label: modelLabelMap[modelId] || modelId,
          output: "",
          warning: undefined,
          requestId: "",
          usage: undefined,
          error: item.reason instanceof Error ? item.reason.message : "该模型暂时响应失败",
        };
      });
      const succeededCount = results.filter((r) => r.output.trim()).length;
      if (succeededCount < creditCost) {
        const refundCount = creditCost - succeededCount;
        await refundMemberAiCredits(user!.id, refundCount);
        finalAiCredits = {
          ...finalAiCredits,
          used: Math.max(0, finalAiCredits.used - refundCount),
          remaining: finalAiCredits.remaining + refundCount,
        };
      }
      const primary = results.find((r) => r.output.trim());
      if (!primary) throw new ApiError(502, results[0]?.error || "多模型均未返回可用结果，请重试");

      return {
        output: primary.output,
        mode,
        multiModel: true,
        results,
        warning: primary.warning,
        requestId: primary.requestId,
        model: primary.model,
        usage: primary.usage,
        aiCredits: finalAiCredits,
      };
    }

    let result;
    try {
      result = await completeAiChat({
        purpose,
        source: detectAiSource(req, "web"),
        model: requestedModels[0],
        maxTokens,
        temperature: 0.7,
        messages: chatMessages,
      });
    } catch (err) {
      await refundMemberAiCredits(user!.id, creditCost);
      throw err;
    }
    const output = result.output;
    const preservationIssues = mode === "markdown" && content ? markdownPreservationIssues(content, output) : [];
    return {
      output,
      mode,
      multiModel: false,
      warning: preservationIssues.length ? `已生成，但检测到${preservationIssues.join("、")}；替换前请核对代码块、链接与表格。` : undefined,
      preservationIssues,
      requestId: result.requestId,
      model: result.model,
      usage: { inputTokens: result.inputTokens, outputTokens: result.outputTokens, elapsedMs: result.elapsedMs },
      aiCredits: finalAiCredits,
    };
  });
}
