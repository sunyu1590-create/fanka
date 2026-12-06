import { ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { AppDomainError } from "./errors.ts";

/**
 * HEIKA APPS 服务端数据访问适配层。
 * 按 docs/supabase-deprecated.md 约束，新业务模块不直接依赖旧客户端 SDK，
 * 统一通过本适配层调用既有服务端客户端，便于后续整体切换至直连 Postgres。
 */
export function appsAdminDb() {
  return adminClient();
}

export function appsRespond(fn: () => Promise<unknown>) {
  return respond(async () => {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof AppDomainError) {
        throw new ApiError(error.status, error.message, {
          code: error.code,
          details: error.details,
        });
      }
      throw error;
    }
  });
}
