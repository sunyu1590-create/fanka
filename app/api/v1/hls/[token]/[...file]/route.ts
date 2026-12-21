import { NextRequest, NextResponse } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { verifyHlsToken } from "@/lib/server/hls-token";
import { HLS_BUCKET } from "@/lib/server/hls-worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_REL_FILE_RE = /^(?:master\.m3u8|(?:480p|720p)\/(?:index\.m3u8|seg_\d{3,6}\.ts))$/;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string; file: string[] }> },
) {
  const { token, file } = await context.params;
  const verified = verifyHlsToken(token);
  if (!verified) {
    return NextResponse.json({ error: "HLS token invalid or expired" }, { status: 403 });
  }

  const relPath = Array.isArray(file) ? file.join("/") : "";
  if (!ALLOWED_REL_FILE_RE.test(relPath)) {
    return NextResponse.json({ error: "Invalid HLS resource path" }, { status: 400 });
  }

  const storagePath = `${verified.prefix}/${relPath}`;
  const isPlaylist = relPath.endsWith(".m3u8");

  try {
    const admin = adminClient();
    const { data, error } = await admin.storage.from(HLS_BUCKET).download(storagePath);
    if (error || !data) {
      return NextResponse.json({ error: "HLS resource not found" }, { status: 404 });
    }
    const bytes = Buffer.from(await data.arrayBuffer());
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": isPlaylist ? "application/vnd.apple.mpegurl" : "video/mp2t",
        "Cache-Control": isPlaylist
          ? "private, max-age=300, stale-while-revalidate=600"
          : "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Length": String(bytes.byteLength),
      },
    });
  } catch (err) {
    console.warn("[hls-proxy] failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "HLS proxy error" }, { status: 502 });
  }
}
