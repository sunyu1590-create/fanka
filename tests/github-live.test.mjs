import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  GITHUB_SEARCH_QUOTAS,
  computeGithubHeatScore,
  createGithubOAuthState,
  normalizeRepoKey,
  parseRepoInput,
  verifyGithubOAuthState,
} from "../lib/server/github-live-core.ts";

test("normalizeRepoKey and parseRepoInput validate GitHub owner/repo safely", () => {
  assert.equal(normalizeRepoKey("NextJS", "Next.js"), "nextjs/next.js");
  assert.equal(normalizeRepoKey("..", "evil"), null);
  assert.equal(normalizeRepoKey("owner", "repo/extra"), null);

  const fromUrl = parseRepoInput({ repo: "https://github.com/pmndrs/jotai.git" });
  assert.deepEqual(fromUrl, { owner: "pmndrs", repo: "jotai", repoKey: "pmndrs/jotai" });

  const fromWwwQuery = parseRepoInput({ repo: "https://www.github.com/vercel/next.js?tab=readme#top" });
  assert.deepEqual(fromWwwQuery, { owner: "vercel", repo: "next.js", repoKey: "vercel/next.js" });

  const fromParts = parseRepoInput({ owner: "vercel", repoName: "next.js" });
  assert.deepEqual(fromParts, { owner: "vercel", repo: "next.js", repoKey: "vercel/next.js" });

  assert.equal(parseRepoInput({ repo: "invalid-only-one-segment" }), null);
});

test("computeGithubHeatScore weights unique viewers, caps spam, and respects quota constants", () => {
  assert.equal(GITHUB_SEARCH_QUOTAS.guestAllSearchDaily, 3);
  assert.equal(GITHUB_SEARCH_QUOTAS.authedUnboundLiveSearch, 2);
  assert.equal(GITHUB_SEARCH_QUOTAS.cacheTtlDays, 30);

  const cold = computeGithubHeatScore({ uniqueViewers: 1, viewHits: 50, searchHits: 0 });
  const warm = computeGithubHeatScore({ uniqueViewers: 5, viewHits: 6, searchHits: 4 });
  const searchCapped = computeGithubHeatScore({ uniqueViewers: 0, viewHits: 0, searchHits: 999 });
  assert.equal(cold, 8); // 1*3 + min(50, 5) + 0
  assert.equal(warm, 25); // 5*3 + 6 + 4
  assert.equal(searchCapped, 30); // searchHits capped at 30
  assert.ok(warm > cold);
  assert.ok(warm >= GITHUB_SEARCH_QUOTAS.defaultTodoHeatScore);
});

test("createGithubOAuthState and verifyGithubOAuthState sign, validate, and reject tampering or expiry", () => {
  const secret = "test-secret-key-for-github-oauth-state-123456";
  process.env.WEB_SESSION_TICKET_SECRET = secret;
  const state = createGithubOAuthState("user-123", "/apps/discover?q=react");
  const verified = verifyGithubOAuthState(state);
  assert.deepEqual(verified, { userId: "user-123", returnTo: "/apps/discover?q=react" });

  // Open-redirect guards
  const externalState = createGithubOAuthState("user-123", "https://evil.example");
  assert.equal(verifyGithubOAuthState(externalState).returnTo, "/apps/discover");
  const protocolRelState = createGithubOAuthState("user-123", "//evil.example/path");
  assert.equal(verifyGithubOAuthState(protocolRelState).returnTo, "/apps/discover");

  // Tampered signature must fail
  assert.throws(() => verifyGithubOAuthState(`${state}x`));

  // Expired state must fail
  const expiredPayload = Buffer.from(
    JSON.stringify({ uid: "user-123", ret: "/apps/discover", exp: Date.now() - 1000 }),
    "utf8",
  ).toString("base64url");
  const expiredSig = createHmac("sha256", secret).update(expiredPayload).digest("base64url");
  assert.throws(() => verifyGithubOAuthState(`${expiredPayload}.${expiredSig}`), /过期/);
});
