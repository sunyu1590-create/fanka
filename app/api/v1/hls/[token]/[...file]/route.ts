import { NextRequest, NextResponse } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { verifyHlsToken } from "@/lib/server/hls-token";
import { HLS_BUCKET } from "@/lib/server/hls-worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_REL_FILE_RE = /^(?:master\.m3u8|(?:480p|720p)\/(?:index\.m3u8|seg_\d{3,6}\.ts))$/;

export async function GET(
  req: NextRequest,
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
  const rangeHeader = req.headers.get("range");

  try {
    const admin = adminClient();
    const { data, error } = await admin.storage.from(HLS_BUCKET).createSignedUrl(storagePath, 300);
    if (error || !data?.signedUrl) {
      return NextResponse.json({ error: "HLS resource not found" }, { status: 404 });
    }
    const upstreamResp = await fetch(data.signedUrl, {
      redirect: "manual",
      headers: rangeHeader ? { Range: rangeHeader } : undefined,
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(30_000)]),
    });
    if (upstreamResp.status === 416) {
      const headers = new Headers();
      const contentRange = upstreamResp.headers.get("content-range");
      if (contentRange) headers.set("Content-Range", contentRange);
      headers.set("Accept-Ranges", "bytes");
      headers.set("X-Content-Type-Options", "nosniff");
      return new NextResponse(null, { status: 416, headers });
    }
    if (!upstreamResp.ok) {
      const status = upstreamResp.status === 404 || upstreamResp.status === 400 ? 404 : 502;
      return NextResponse.json({ error: status === 404 ? "HLS resource not found" : "HLS upstream error" }, { status });
    }
    const headers = new Headers({
      "Content-Type": isPlaylist ? "application/vnd.apple.mpegurl" : "video/mp2t",
      "Accept-Ranges": upstreamResp.headers.get("accept-ranges") || "bytes",
      "Cache-Control": isPlaylist
        ? "private, max-age=300, stale-while-revalidate=600"
        : "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    });
    const contentLength = upstreamResp.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);
    const contentRange = upstreamResp.headers.get("content-range");
    if (contentRange) headers.set("Content-Range", contentRange);
    return new NextResponse(upstreamResp.body, {
      status: upstreamResp.status === 206 ? 206 : 200,
      headers,
    });
  } catch (err) {
    console.warn("[hls-proxy] failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "HLS proxy error" }, { status: 502 });
  }
}
