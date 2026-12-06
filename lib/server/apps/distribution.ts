export type ChannelRecord = {
  id: string;
  channel_type: string;
  os: string;
  arch: string;
  label: string;
  url: string | null;
  hosted_file_id: string | null;
  wechat_appid: string | null;
  wechat_path: string | null;
  priority: number;
  availability: "active" | "degraded" | "unavailable";
  review_status: "pending" | "approved" | "rejected";
  fallback_channel_id: string | null;
};

export type ChannelRecommendation = {
  recommended: ChannelRecord | null;
  reason: string;
  alternatives: ChannelRecord[];
};

/**
 * 可解释的服务端分发渠道选择规则：
 * 1. 仅允许 review_status === 'approved' 且 availability !== 'unavailable' 的渠道参与分发；
 * 2. 优先匹配目标 OS 与架构（含 universal），其次 web/wechat_mini 等跨平台渠道；
 * 3. 同等匹配度下按 availability='active' 优先，再按 priority 降序；
 * 4. 始终返回其余可用备选渠道，供用户在前端手动切换。
 */
export function selectDistributionChannel(
  channels: readonly ChannelRecord[],
  target: { os?: string; arch?: string } = {},
): ChannelRecommendation {
  const valid = channels.filter(
    (c) => c.review_status === "approved" && c.availability !== "unavailable",
  );
  if (!valid.length) {
    return { recommended: null, reason: "当前没有已审核通过且可用的分发渠道", alternatives: [] };
  }

  const reqOs = (target.os || "web").toLowerCase();
  const reqArch = (target.arch || "universal").toLowerCase();

  const scored = valid.map((c) => {
    let score = c.priority;
    let matchReason = "按默认优先级推荐";

    if (c.os === reqOs && c.arch === reqArch) {
      score += 1000;
      matchReason = `精确匹配当前平台 (${reqOs}/${reqArch})`;
    } else if (c.os === reqOs && c.arch === "universal") {
      score += 800;
      matchReason = `匹配当前平台 (${reqOs}/通用架构)`;
    } else if (c.os === "universal" || c.os === "web") {
      score += 400;
      matchReason = `跨平台通用渠道 (${c.os})`;
    }

    if (c.availability === "active") score += 100;
    if (c.channel_type === "hosted_file") score += 20;

    return { channel: c, score, matchReason };
  });

  scored.sort((a, b) => b.score - a.score);
  const [best, ...rest] = scored;
  return {
    recommended: best.channel,
    reason: best.matchReason,
    alternatives: rest.map((r) => r.channel),
  };
}
