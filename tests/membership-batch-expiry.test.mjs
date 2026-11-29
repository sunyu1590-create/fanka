import test from "node:test";
import assert from "node:assert/strict";
import {
  QUICK_EXPIRY_DAYS,
  defaultBatchExpiryInputValue,
  isFutureExpiry,
  localInputToISO,
  quickExpiryInputValue,
} from "../lib/membership-batch-expiry.ts";

test("本地时间转 ISO 不偏移：带显式时区，且与本地解释的时间戳一致", () => {
  const iso = localInputToISO("2026-12-29T23:59");
  assert.ok(iso, "合法输入必须能转换");
  // 必须带显式时区偏移（±HH:MM），不能是隐式 UTC 的 Z
  assert.match(iso, /[+-]\d{2}:\d{2}$/);
  // 转换结果的时间戳必须与「按本地时区解释该墙钟时间」完全一致，没有隐式偏移
  const local = new Date(2026, 11, 29, 23, 59, 0, 0);
  assert.equal(Date.parse(iso), local.getTime());
});

test("非法输入返回 null，不会静默产出错误时间", () => {
  assert.equal(localInputToISO(""), null);
  assert.equal(localInputToISO("not-a-date"), null);
  assert.equal(localInputToISO("2026/12/29 23:59"), null);
});

test("默认截止时间为今天 +30 天 23:59（本地），且晚于当前时刻", () => {
  const now = new Date(2026, 10, 29, 12, 0, 0, 0); // 2026-11-29 12:00 本地
  const value = defaultBatchExpiryInputValue(now);
  assert.match(value, /^\d{4}-\d{2}-\d{2}T23:59$/);
  assert.ok(isFutureExpiry(value, now), "默认截止时间必须在未来");
  const diffDays = (Date.parse(localInputToISO(value)) - now.getTime()) / 86400000;
  // +30 天 23:59 距离当天中午约 30.5 天，允许半天容差
  assert.ok(diffDays >= 29.5 && diffDays <= 31, `默认截止时间应约为 30 天后，实际 ${diffDays} 天`);
});

test("快捷按钮 7/30/90 天结果正确且都在未来", () => {
  const now = new Date(2026, 10, 29, 9, 30, 0, 0);
  assert.deepEqual([...QUICK_EXPIRY_DAYS], [7, 30, 90]);
  for (const days of QUICK_EXPIRY_DAYS) {
    const value = quickExpiryInputValue(now, days);
    assert.match(value, /^\d{4}-\d{2}-\d{2}T23:59$/);
    assert.ok(isFutureExpiry(value, now), `${days} 天快捷截止时间必须在未来`);
    const diff = (Date.parse(localInputToISO(value)) - now.getTime()) / 86400000;
    assert.ok(diff >= days - 1 && diff <= days + 1, `${days} 天快捷按钮应约为 ${days} 天后，实际 ${diff} 天`);
  }
});

test("校验：过去的时间被拒绝，未来的时间通过", () => {
  const now = new Date(2026, 10, 29, 12, 0, 0, 0);
  assert.equal(isFutureExpiry("2026-11-14T14:32", now), false, "已过期时间必须被拒绝");
  assert.equal(isFutureExpiry("2026-11-29T11:59", now), false, "早于当前时刻必须被拒绝");
  assert.equal(isFutureExpiry("2026-12-29T23:59", now), true);
  assert.equal(isFutureExpiry("bad-input", now), false);
});
