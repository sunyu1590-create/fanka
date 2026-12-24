import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { loadAppSplashConfig, toPublicAppSplash } from "@/lib/server/app-splash";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const admin = adminClient();
    const cfg = await loadAppSplashConfig(admin);
    return NextResponse.json(
      { data: toPublicAppSplash(cfg) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { data: { active: false, enabled: false, version: 0, mediaType: "image", mediaUrl: null } },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
