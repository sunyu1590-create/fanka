import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { isAudioMediaPath, mediaBucketForPath, POST_VIDEO_BUCKET } from "../lib/media-path.ts";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const nodeRequire = createRequire(import.meta.url);

function loadAudioTranscodeModule() {
  const source = read("lib/server/audio-transcode.ts");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: "audio-transcode.ts",
  });
  const mod = { exports: {} };
  const fakeVideoCompression = {
    isFfmpegAvailable: async () => false,
    LOUDNORM_FILTER: "loudnorm=I=-16:TP=-1.5:LRA=11",
    withFfmpegSlot: async (fn) => fn(),
  };
  const customRequire = (id) => {
    if (id === "@/lib/server/video-compression") return fakeVideoCompression;
    return nodeRequire(id);
  };
  const fn = new Function("require", "module", "exports", outputText);
  fn(customRequire, mod, mod.exports);
  return mod.exports;
}

function createFakeAdmin({ consents = [], blobs = [] } = {}) {
  return {
    from(table) {
      const filters = [];
      const builder = {
        select() { return builder; },
        eq(col, val) { filters.push([col, val]); return builder; },
        order() { return builder; },
        limit() { return builder; },
        async maybeSingle() {
          const rows = table === "audio_copyright_consents"
            ? consents
            : table === "audio_blobs"
              ? blobs
              : [];
          const hit = rows.find((row) => filters.every(([c, v]) => row[c] === v)) || null;
          return { data: hit, error: null };
        },
      };
      return builder;
    },
  };
}

test("media-path classifies webm and shared audio paths in post-videos bucket", () => {
  const hex = "a".repeat(64);
  for (const ext of ["m4a", "mp3", "aac", "ogg", "wav", "webm"]) {
    const p = `shared/${hex}.${ext}`;
    assert.equal(isAudioMediaPath(p), true, `expected ${ext} to match isAudioMediaPath`);
    assert.equal(mediaBucketForPath(p), POST_VIDEO_BUCKET);
  }
  assert.equal(isAudioMediaPath("shared/foo.jpg"), false);
  assert.equal(isAudioMediaPath("shared/foo.mp4"), false);
});

test("audio-transcode exports exact constants, regexes, sha256Hex, and URL builder", () => {
  const mod = loadAudioTranscodeModule();
  const validHex = "0123456789abcdef".repeat(4);
  const uuid1 = "11111111-2222-3333-4444-555555555555";
  const uuid2 = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

  assert.equal(mod.AUDIO_CONSENT_PHRASE, "我已知晓并同意");
  assert.equal(mod.AUDIO_TERMS_VERSION, "v1-2026-12-25");

  assert.equal(mod.VALID_SHA256_RE.test(validHex), true);
  assert.equal(mod.VALID_SHA256_RE.test(validHex.toUpperCase()), true);
  assert.equal(mod.VALID_SHA256_RE.test("abc123"), false);
  assert.equal(mod.VALID_SHA256_RE.test("g".repeat(64)), false);

  for (const ext of ["m4a", "mp3", "aac", "ogg", "wav", "webm"]) {
    assert.equal(mod.SHARED_AUDIO_PATH_RE.test(`shared/${validHex}.${ext}`), true);
    assert.equal(mod.USER_AUDIO_PATH_RE.test(`${uuid1}/${uuid2}.${ext}`), true);
  }
  assert.equal(mod.SHARED_AUDIO_PATH_RE.test(`shared/../${validHex}.m4a`), false);
  assert.equal(mod.SHARED_AUDIO_PATH_RE.test(`${uuid1}/${uuid2}.m4a`), false);
  assert.equal(mod.SHARED_AUDIO_PATH_RE.test(`shared/${validHex}.flac`), false);
  assert.equal(mod.USER_AUDIO_PATH_RE.test(`shared/${validHex}.m4a`), false);
  assert.equal(mod.USER_AUDIO_PATH_RE.test(`${uuid1}/not-a-uuid.m4a`), false);

  const expectedHash = createHash("sha256").update("hello").digest("hex");
  assert.equal(mod.sha256Hex(Buffer.from("hello")), expectedHash);
  assert.equal(mod.normalizeSha256(`  ${validHex.toUpperCase()}  `), validHex);
  assert.equal(mod.normalizeSha256("bad"), null);

  assert.equal(
    mod.buildAudioMediaUrl(`shared/${validHex}.m4a`),
    `/api/v1/media?path=${encodeURIComponent(`shared/${validHex}.m4a`)}&redirect=1`,
  );
  assert.equal(mod.sanitizeAudioTitle("Summer Vibe.mp3"), "Summer Vibe");
  assert.equal(mod.sanitizeAudioTitle(""), "背景音乐");
});

test("resolveValidAudioConsent supports typed phrase and one-time reuse per terms_version", async () => {
  const mod = loadAudioTranscodeModule();
  const userId = "11111111-2222-3333-4444-555555555555";
  const adminNoPrior = createFakeAdmin({ consents: [] });

  const typed = await mod.resolveValidAudioConsent(adminNoPrior, userId, "我已知晓并同意", "v1-2026-12-25");
  assert.deepEqual(typed, {
    accepted: true,
    consentText: "我已知晓并同意",
    termsVersion: "v1-2026-12-25",
    reusedConsent: false,
  });

  const missing = await mod.resolveValidAudioConsent(adminNoPrior, userId, "", "v1-2026-12-25");
  assert.equal(missing.accepted, false);

  const adminWithPrior = createFakeAdmin({
    consents: [
      { user_id: userId, terms_version: "v1-2026-12-25", created_at: "2026-12-26T00:00:00Z" },
    ],
  });
  const reused = await mod.resolveValidAudioConsent(adminWithPrior, userId, "", "v1-2026-12-25");
  assert.deepEqual(reused, {
    accepted: true,
    consentText: "我已知晓并同意",
    termsVersion: "v1-2026-12-25",
    reusedConsent: true,
  });

  const newTerms = await mod.resolveValidAudioConsent(adminWithPrior, userId, "", "v2-2027-01-01");
  assert.equal(newTerms.accepted, false);
});

test("findAudioBlobByHash matches original_sha256, content_sha256, and returns taken_down rows", async () => {
  const mod = loadAudioTranscodeModule();
  const orig = "1".repeat(64);
  const content = "2".repeat(64);
  const taken = "3".repeat(64);
  const admin = createFakeAdmin({
    blobs: [
      { id: "b1", original_sha256: orig, content_sha256: content, storage_path: `shared/${content}.m4a`, status: "active" },
      { id: "b2", original_sha256: taken, content_sha256: "4".repeat(64), storage_path: `shared/${"4".repeat(64)}.m4a`, status: "taken_down" },
    ],
  });

  const byOrig = await mod.findAudioBlobByHash(admin, orig, null);
  assert.equal(byOrig?.id, "b1");

  const byContent = await mod.findAudioBlobByHash(admin, "9".repeat(64), content);
  assert.equal(byContent?.id, "b1");

  const byTaken = await mod.findAudioBlobByHash(admin, taken);
  assert.equal(byTaken?.status, "taken_down");

  const invalid = await mod.findAudioBlobByHash(admin, "short", "bad");
  assert.equal(invalid, null);
});

test("migration, media route, library-state, admin takedown, and backfill satisfy contracts", () => {
  const sql = read("supabase/migrations/20261230180000_audio_blobs_dedup_and_bgm_rls.sql");
  assert.match(sql, /create table if not exists public\.audio_blobs/i);
  assert.match(sql, /alter table public\.audio_blobs enable row level security/i);
  assert.match(sql, /to service_role/i);
  assert.match(sql, /audio_copyright_consents_user_terms_idx/);
  assert.match(sql, /audio_copyright_consents_storage_status_idx/);
  assert.match(sql, /media\.motion_video_path = objects\.name/);
  assert.match(sql, /post\.bgm_path = objects\.name/);
  assert.match(sql, /not coalesce\(post\.bgm_disabled, false\)/);

  const mediaRoute = read("app/api/v1/media/route.ts");
  assert.match(mediaRoute, /AUDIO_MEDIA_EXT_RE = \/\\\.\(\?:m4a\|mp3\|aac\|ogg\|wav\|webm\)\$\/i/);
  assert.match(mediaRoute, /shared\\\/\[0-9a-f\]\{64\}/);
  assert.match(mediaRoute, /\.eq\("bgm_path", path\)\s*\.eq\("bgm_disabled", false\)/);
  assert.equal((mediaRoute.match(/appMedia\.allowed \|\| isStagingMedia \|\| isAudioPath \? adminClient\(\) : db/g) || []).length, 2);

  const libState = read("app/api/v1/library-state/route.ts");
  assert.match(libState, /shared\\\/\[0-9a-f\]\{64\}/);
  assert.match(libState, /from\("audio_blobs"\)/);

  const adminConsents = read("app/api/v1/admin/audio-consents/route.ts");
  assert.match(adminConsents, /from\("audio_blobs"\)/);
  assert.match(adminConsents, /\.eq\("storage_path", row\.storage_path\)/);
  assert.match(adminConsents, /\.eq\("bgm_path", row\.storage_path\)/);

  const backfill = read("scripts/backfill-bgm-transcode.mjs");
  assert.match(backfill, /--dry-run/);
  assert.match(backfill, /res\.status !== 206/);
  assert.match(backfill, /loudnorm=I=-16:TP=-1\.5:LRA=11/);
});
