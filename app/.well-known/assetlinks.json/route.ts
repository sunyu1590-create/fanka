import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const parseFingerprints = (raw: string | undefined) =>
    (raw || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const primaryPkg = process.env.ANDROID_APP_PACKAGE_NAME || "com.heika.community";
  const primaryFingerprints = parseFingerprints(process.env.ANDROID_APP_SHA256_CERT_FINGERPRINTS);
  const litePkg = process.env.ANDROID_LITE_PACKAGE_NAME || "com.heika.lite";
  const liteFingerprints = parseFingerprints(process.env.ANDROID_LITE_SHA256_CERT_FINGERPRINTS);
  const effectiveLiteFingerprints = liteFingerprints.length ? liteFingerprints : primaryFingerprints;

  const body: Array<{
    relation: string[];
    target: { namespace: string; package_name: string; sha256_cert_fingerprints: string[] };
  }> = [];

  if (primaryFingerprints.length) {
    body.push({
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: primaryPkg,
        sha256_cert_fingerprints: primaryFingerprints,
      },
    });
  }
  if (effectiveLiteFingerprints.length && litePkg !== primaryPkg) {
    body.push({
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: litePkg,
        sha256_cert_fingerprints: effectiveLiteFingerprints,
      },
    });
  }
  return NextResponse.json(body, {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
