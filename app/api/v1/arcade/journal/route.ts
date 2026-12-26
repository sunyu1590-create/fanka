import { NextRequest } from "next/server";
import { context, ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { isMissingArcadeTable } from "@/lib/arcade-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    if (!user) return { signedIn: false, pages: [] };
    const admin = adminClient();
    const kind = req.nextUrl.searchParams.get("kind");
    let q = admin
      .from("arcade_journal_pages")
      .select("id,kind,title,bg_theme,payload,created_at,updated_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(40);
    if (kind === "scrapbook" || kind === "poster" || kind === "collage") {
      q = q.eq("kind", kind);
    }
    const { data, error } = await q;
    if (error && isMissingArcadeTable(error)) {
      return { signedIn: true, pages: [], migrationReady: false };
    }
    return { signedIn: true, migrationReady: true, pages: data || [] };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const id = body.id ? String(body.id) : null;
    const kind =
      body.kind === "poster" || body.kind === "collage" ? body.kind : "scrapbook";
    const title = String(body.title || "我的手账").trim().slice(0, 24) || "我的手账";
    const bgTheme = String(body.bgTheme || "linen").slice(0, 24);
    const payload =
      body.payload && typeof body.payload === "object" ? body.payload : {};

    const admin = adminClient();
    const nowIso = new Date().toISOString();

    if (id) {
      const { data, error } = await admin
        .from("arcade_journal_pages")
        .update({ title, bg_theme: bgTheme, payload, updated_at: nowIso })
        .eq("id", id)
        .eq("user_id", user.id)
        .select("*")
        .maybeSingle();
      if (error && isMissingArcadeTable(error)) throw new ApiError(503, "云端手账初始化中");
      if (error) throw new ApiError(500, "保存失败");
      return { page: data, notice: "已更新保存" };
    }

    const { data, error } = await admin
      .from("arcade_journal_pages")
      .insert({ user_id: user.id, kind, title, bg_theme: bgTheme, payload, updated_at: nowIso })
      .select("*")
      .single();
    if (error && isMissingArcadeTable(error)) throw new ApiError(503, "云端手账初始化中");
    if (error) throw new ApiError(500, "保存失败");
    return { page: data, notice: "已收进我的作品册" };
  });
}

export async function DELETE(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const id = req.nextUrl.searchParams.get("id") || "";
    if (!id) throw new ApiError(400, "缺少作品编号");
    const admin = adminClient();
    await admin.from("arcade_journal_pages").delete().eq("id", id).eq("user_id", user.id);
    return { ok: true, notice: "已删除" };
  });
}
