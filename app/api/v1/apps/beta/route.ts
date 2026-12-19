import { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

export type BetaInvite = {
  code: string;
  appId: string;
  appName: string;
  maxUses: number;
  usedBy: string[];
  active: boolean;
  createdAt: string;
};

function keyFor(appId: string) {
  return `app_beta_codes:${appId}`;
}

async function assertAppManager(admin: ReturnType<typeof adminClient>, userId: string, appId: string) {
  const { data: profile } = await admin.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (profile?.role === "admin") return;
  const { data: app } = await admin.from("apps").select("developer_id").eq("id", appId).is("deleted_at", null).maybeSingle();
  if (!app?.developer_id) throw new ApiError(403, "无权管理该应用的内测码");
  const { data: dev } = await admin.from("developers").select("owner_user_id").eq("id", app.developer_id).maybeSingle();
  if (dev?.owner_user_id !== userId) throw new ApiError(403, "无权管理该应用的内测码");
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const appId = req.nextUrl.searchParams.get("appId") || "";
    if (!appId) return { items: [] };
    const admin = adminClient();
    await assertAppManager(admin, user!.id, appId);
    const { data, error } = await admin
      .from("app_platform_settings")
      .select("value")
      .eq("key", keyFor(appId))
      .maybeSingle();
    dbError(error);
    const items = Array.isArray((data?.value as { items?: unknown } | null)?.items)
      ? ((data?.value as { items: BetaInvite[] }).items)
      : [];
    return { items };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const body = await jsonBody(req);
    const action = String(body.action || "create");
    const appId = String(body.appId || "").trim();
    if (!appId) throw new Error("缺少应用 ID");

    const admin = adminClient();
    const key = keyFor(appId);
    const { data, error: readErr } = await admin
      .from("app_platform_settings")
      .select("value")
      .eq("key", key)
      .maybeSingle();
    dbError(readErr);

    const items: BetaInvite[] = Array.isArray((data?.value as { items?: unknown } | null)?.items)
      ? [...((data?.value as { items: BetaInvite[] }).items)]
      : [];
    const now = new Date().toISOString();

    if (action === "create" || action === "revoke") {
      await assertAppManager(admin, user!.id, appId);
    }

    if (action === "create") {
      const raw = randomBytes(4).toString("hex").toUpperCase();
      const code = `HK-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
      const invite: BetaInvite = {
        code,
        appId,
        appName: String(body.appName || "内测应用").slice(0, 60),
        maxUses: Math.max(1, Math.min(500, Number(body.maxUses || 20))),
        usedBy: [],
        active: true,
        createdAt: now,
      };
      items.unshift(invite);
    } else if (action === "revoke") {
      const code = String(body.code || "").trim().toUpperCase();
      const target = items.find((i) => i.code === code);
      if (target) target.active = false;
    } else if (action === "redeem") {
      const code = String(body.code || "").trim().toUpperCase();
      const target = items.find((i) => i.code === code && i.active);
      if (!target) throw new Error("内测码无效或已失效");
      if (!target.usedBy.includes(user!.id)) {
        if (target.usedBy.length >= target.maxUses) throw new Error("该内测码名额已满");
        target.usedBy.push(user!.id);
      }
      const { error: wErr } = await admin.from("app_platform_settings").upsert({
        key,
        value: { items: items.slice(0, 30) },
        updated_by: user!.id,
        updated_at: now,
      });
      dbError(wErr);
      return { redeemed: true, code: target.code, appId };
    }

    const bounded = items.slice(0, 30);
    const { error: writeErr } = await admin.from("app_platform_settings").upsert({
      key,
      value: { items: bounded },
      updated_by: user!.id,
      updated_at: now,
    });
    dbError(writeErr);
    return { items: bounded };
  });
}
