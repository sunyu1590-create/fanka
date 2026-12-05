export type PublishErrorCode =
  | "rate_limited"
  | "quota_exhausted"
  | "moderation_rejected"
  | "permission_denied"
  | "upload_failed"
  | "network_error"
  | "service_unavailable"
  | "validation_error"
  | "conflict_error"
  | "unknown_error";

export type ClassifiedPublishError = {
  code: PublishErrorCode;
  userMessage: string;
  retryable: boolean;
  retryAfterSeconds?: number;
};

export function classifyPublishError(input: {
  status?: number;
  code?: string;
  message?: string;
  retryAfterSeconds?: number;
}): ClassifiedPublishError {
  const status = input.status || 0;
  const code = (input.code || "").toLowerCase();
  const msg = (input.message || "").toLowerCase();

  if (status === 429 || code === "rate_limit_exceeded" || /rate limit|过于频繁|频率上限/.test(msg)) {
    return {
      code: "rate_limited",
      userMessage: input.message || "发布过于频繁，请稍后再试",
      retryable: true,
      retryAfterSeconds: input.retryAfterSeconds,
    };
  }
  if (code === "quota_exhausted" || /名额已用完|额度已用完|配额/.test(msg)) {
    return {
      code: "quota_exhausted",
      userMessage: input.message || "当前业务额度已用完",
      retryable: false,
    };
  }
  if (code === "moderation_rejected" || /审核未通过|违规|驳回/.test(msg)) {
    return {
      code: "moderation_rejected",
      userMessage: input.message || "内容未能通过安全审核，请修改后重试",
      retryable: false,
    };
  }
  if (status === 401 || status === 403 || code === "permission_denied" || /权限|被限制|登录/.test(msg)) {
    return {
      code: "permission_denied",
      userMessage: input.message || "当前账号暂无权限执行此操作",
      retryable: false,
    };
  }
  if (/上传|附件|图片尚未/.test(msg)) {
    return {
      code: "upload_failed",
      userMessage: input.message || "资源上传未完成，可保留草稿并重试失败项",
      retryable: true,
    };
  }
  if (status === 0 || /network|failed to fetch|timeout|中断|连接/.test(msg)) {
    return {
      code: "network_error",
      userMessage: "网络连接中断，本地草稿已保留，恢复网络后可查询状态或重试",
      retryable: true,
    };
  }
  if (status >= 500 || /内部错误|暂不可用|过载/.test(msg)) {
    return {
      code: "service_unavailable",
      userMessage: "服务暂时繁忙，本地草稿已保留，请稍后重试",
      retryable: true,
    };
  }
  if (status === 409) {
    return {
      code: "conflict_error",
      userMessage: input.message || "任务状态发生冲突，请刷新后查看最新结果",
      retryable: false,
    };
  }
  if (status === 400) {
    return {
      code: "validation_error",
      userMessage: input.message || "内容格式有误，请返回编辑检查",
      retryable: false,
    };
  }
  return {
    code: "unknown_error",
    userMessage: input.message || "发布状态未知，建议先查询服务端任务状态再决定是否重试",
    retryable: true,
  };
}
