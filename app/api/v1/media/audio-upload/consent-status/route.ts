import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import {
  AUDIO_CONSENT_PHRASE,
  AUDIO_TERMS_VERSION,
  hasUserAcceptedAudioConsent,
} from "@/lib/server/audio-transcode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const res = await respond(async () => {
    const { user } = await context(req);
    const termsVersion = (req.nextUrl.searchParams.get("terms_version") || AUDIO_TERMS_VERSION).trim().slice(0, 40) || AUDIO_TERMS_VERSION;
    const status = await hasUserAcceptedAudioConsent(adminClient(), user!.id, termsVersion);
    return {
      accepted: status.accepted,
      terms_version: status.termsVersion,
      accepted_at: status.acceptedAt,
      phrase: AUDIO_CONSENT_PHRASE,
    };
  });
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
