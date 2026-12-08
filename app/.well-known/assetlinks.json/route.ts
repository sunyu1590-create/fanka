import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const pkg = process.env.ANDROID_APP_PACKAGE_NAME || "com.heika.community";
  const fingerprints = (process.env.ANDROID_APP_SHA256_CERT_FINGERPRINTS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const body = fingerprints.length
    ? [
        {
          relation: ["delegate_permission/common.handle_all_urls"],
          target: {
            namespace: "android_app",
            package_name: pkg,
            sha256_cert_fingerprints: fingerprints,
          },
        },
      ]
    : [];
  return NextResponse.json(body, {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
