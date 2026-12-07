import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { publishSubmissionHash } from "../lib/server/publish-idempotency.ts";

test("submission hashes ignore object key order and change with submitted content", () => {
  const first = publishSubmissionHash({ channel: "community", content: { title: "A", body: "B" }, media: ["u/a.jpg"] });
  const reordered = publishSubmissionHash({ media: ["u/a.jpg"], content: { body: "B", title: "A" }, channel: "community" });
  const changed = publishSubmissionHash({ channel: "community", content: { title: "A", body: "changed" }, media: ["u/a.jpg"] });
  assert.equal(first, reordered);
  assert.notEqual(first, changed);
  assert.match(first, /^[a-f0-9]{64}$/);
});

test("submission migration scopes unique keys by author and leaves old rows nullable", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261207021154_publish_submission_idempotency.sql", import.meta.url), "utf8");
  assert.match(sql, /add column if not exists submission_key uuid/i);
  assert.match(sql, /on public\.posts \(author_id, submission_key\)\s+where submission_key is not null/i);
  assert.doesNotMatch(sql, /add column if not exists submission_(?:key|hash|completed_at)\s+\w+\s+not null/i);
});

test("submission lookup is owner-scoped and does not report partially saved work as complete", async () => {
  const route = await readFile(new URL("../app/api/v1/library-state/route.ts", import.meta.url), "utf8");
  assert.match(route, /\.eq\("author_id", user!\.id\)[\s\S]*?\.eq\("submission_key", key\)/);
  assert.match(route, /if \(!data\.submission_completed_at\) return \{ post: null, status: "processing" \}/);
});
