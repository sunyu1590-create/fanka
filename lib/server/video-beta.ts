import crypto from "node:crypto";
import { adminClient } from "@/lib/server/admin-client";

export function hashVideoBetaCode(raw: string): string {
  return crypto.createHash("sha256").update(raw.trim().toUpperCase()).digest("hex");
}

export function generateVideoBetaCode(): string {
  const bytes = crypto.randomBytes(6).toString("hex").toUpperCase();
  return `HKV-${bytes.slice(0, 4)}-${bytes.slice(4, 8)}-${bytes.slice(8, 12)}`;
}

export async function getVideoBetaAccess(userId: string): Promise<{
  allowed: boolean;
  source: "admin" | "manual" | "invite" | null;
}> {
  if (!userId) return { allowed: false, source: null };
  const admin = adminClient();

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) {
    console.warn("[video-beta] profile lookup failed:", profileError.message);
  }

  const role = String(profile?.role || "").toLowerCase();
  if (role === "admin" || role === "super_admin") {
    return { allowed: true, source: "admin" };
  }

  const { data: grant, error: grantError } = await admin
    .from("video_beta_grants")
    .select("source,revoked_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (grantError) {
    console.warn("[video-beta] grant lookup failed:", grantError.message);
    return { allowed: false, source: null };
  }

  if (grant && !grant.revoked_at) {
    const src = grant.source === "admin" || grant.source === "invite" ? grant.source : "manual";
    return { allowed: true, source: src };
  }
  return { allowed: false, source: null };
}
