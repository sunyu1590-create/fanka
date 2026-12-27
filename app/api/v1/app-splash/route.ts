import { NextRequest, NextResponse } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import {
  loadAppSplashConfig,
  toPublicAppSplash,
  type AppSplashPlatform,
} from "@/lib/server/app-splash";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const params = req.nextUrl.searchParams;
    const rawPlatform = params.get("platform")?.trim().toLowerCase();
    const platform: AppSplashPlatform | null =
      rawPlatform === "native" || rawPlatform === "lite" ? rawPlatform : null;
    const rawAppCode = params.get("appCode")?.trim();
    const parsedCode = rawAppCode ? Number(rawAppCode) : NaN;
    const appCode = Number.isFinite(parsedCode) && parsedCode > 0 ? Math.round(parsedCode) : null;

    const admin = adminClient();
    const cfg = await loadAppSplashConfig(admin);
    return NextResponse.json(
      { data: toPublicAppSplash(cfg, { platform, appCode }) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      {
        data: {
          active: false,
          enabled: false,
          version: 0,
          rotationMode: "random_no_repeat",
          items: [],
          mediaType: "image",
          mediaUrl: null,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
