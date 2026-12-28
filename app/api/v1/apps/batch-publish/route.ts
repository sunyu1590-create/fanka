import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 禁用公开别名，防止绕过反向代理对 /api/v1/internal/* 的访问限制。 */
export async function POST() {
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}
