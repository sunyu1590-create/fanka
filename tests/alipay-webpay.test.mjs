import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  amountEquals,
  businessFieldsMatch,
  centsToYuanText,
  classifyNotifyEventKind,
  expectedSellerMatches,
  formatAlipayTimestamp,
  isPaidTradeNotification,
  normalizeAmountText,
  resolveAlipayKeyType,
  resolveAlipayNotifyUrl,
  sanitizeNotifyParams,
  yuanTextToCents,
} from "../lib/alipay-helpers.ts";

test("formatAlipayTimestamp always formats Beijing time (GMT+8) as yyyy-MM-dd HH:mm:ss", () => {
  assert.equal(formatAlipayTimestamp(new Date("2026-12-31T06:00:14Z")), "2026-12-31 14:00:14");
  assert.equal(formatAlipayTimestamp(new Date("2026-12-31T20:05:07Z")), "2027-01-01 04:05:07");
});

test("cents/yuan fixed-point conversions and comparisons avoid floating-point drift", () => {
  assert.equal(centsToYuanText(1200), "12.00");
  assert.equal(centsToYuanText(1), "0.01");
  assert.equal(yuanTextToCents("16.00"), 1600);
  assert.equal(yuanTextToCents("16.5"), 1650);
  assert.equal(normalizeAmountText("012.3"), "12.30");
  assert.equal(normalizeAmountText("-1.00"), null);
  assert.equal(amountEquals("12.00", "12.0"), true);
  assert.equal(amountEquals("12.00", "12.01"), false);
});

test("resolveAlipayNotifyUrl omits empty, placeholder, and loopback URLs", () => {
  const prev = process.env.ALIPAY_NOTIFY_URL;
  try {
    delete process.env.ALIPAY_NOTIFY_URL;
    assert.equal(resolveAlipayNotifyUrl(), undefined);

    process.env.ALIPAY_NOTIFY_URL = "http://localhost:3000/api/v1/membership/alipay/notify";
    assert.equal(resolveAlipayNotifyUrl(), undefined);

    process.env.ALIPAY_NOTIFY_URL = "https://your-domain.com/alipay/notify";
    assert.equal(resolveAlipayNotifyUrl(), undefined);

    process.env.ALIPAY_NOTIFY_URL = "https://heika.cloud/api/v1/membership/alipay/notify";
    assert.equal(resolveAlipayNotifyUrl(), "https://heika.cloud/api/v1/membership/alipay/notify");
  } finally {
    if (prev === undefined) delete process.env.ALIPAY_NOTIFY_URL;
    else process.env.ALIPAY_NOTIFY_URL = prev;
  }
});

test("isPaidTradeNotification excludes refund and close events", () => {
  assert.equal(isPaidTradeNotification({ trade_status: "TRADE_SUCCESS" }), true);
  assert.equal(isPaidTradeNotification({ trade_status: "TRADE_FINISHED" }), true);
  assert.equal(isPaidTradeNotification({ trade_status: "WAIT_BUYER_PAY" }), false);
  assert.equal(isPaidTradeNotification({ trade_status: "TRADE_CLOSED" }), false);
  assert.equal(isPaidTradeNotification({ trade_status: "TRADE_SUCCESS", out_biz_no: "REF1" }), false);
  assert.equal(isPaidTradeNotification({ trade_status: "TRADE_SUCCESS", gmt_refund: "2026-12-29 10:00:00" }), false);
  assert.equal(isPaidTradeNotification({ trade_status: "TRADE_SUCCESS", refund_fee: "12.00" }), false);

  assert.equal(classifyNotifyEventKind({ trade_status: "TRADE_SUCCESS", refund_fee: "1.00" }), "refund");
  assert.equal(classifyNotifyEventKind({ trade_status: "TRADE_CLOSED" }), "close");
  assert.equal(classifyNotifyEventKind({ trade_status: "TRADE_SUCCESS" }), "payment");
});

test("businessFieldsMatch enforces app_id, out_trade_no, fixed-point amount, and seller", () => {
  const cfg = { appId: "9021000123", sellerId: "2088102100000001", sellerEmail: undefined };
  const order = { outTradeNo: "HK20261229AABBCCDDEE", amountCents: 1200 };
  assert.equal(
    businessFieldsMatch(order, {
      app_id: "9021000123",
      out_trade_no: "HK20261229AABBCCDDEE",
      total_amount: "12.00",
      seller_id: "2088102100000001",
    }, cfg),
    true,
  );
  assert.equal(
    businessFieldsMatch(order, {
      app_id: "9021000123",
      out_trade_no: "HK20261229AABBCCDDEE",
      total_amount: "12.01",
      seller_id: "2088102100000001",
    }, cfg),
    false,
  );
  assert.equal(expectedSellerMatches(cfg, "wrong", undefined), false);
});

test("sanitizeNotifyParams strips sign and sign_type", () => {
  const cleaned = sanitizeNotifyParams({ out_trade_no: "HK1", sign: "SECRET", sign_type: "RSA2" });
  assert.equal(cleaned.out_trade_no, "HK1");
  assert.equal("sign" in cleaned, false);
  assert.equal("sign_type" in cleaned, false);
});

test("resolveAlipayKeyType defaults to PKCS1, supports PKCS8, and rejects invalid values", () => {
  assert.equal(resolveAlipayKeyType(undefined), "PKCS1");
  assert.equal(resolveAlipayKeyType(""), "PKCS1");
  assert.equal(resolveAlipayKeyType("   "), "PKCS1");
  assert.equal(resolveAlipayKeyType("pkcs1"), "PKCS1");
  assert.equal(resolveAlipayKeyType("PKCS8"), "PKCS8");
  assert.equal(resolveAlipayKeyType(" pkcs8 "), "PKCS8");
  assert.equal(resolveAlipayKeyType("RSA"), null);
});

function walkSourceFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) results.push(...walkSourceFiles(full));
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry)) results.push(full);
  }
  return results;
}

test("cloudRequest callers never pass fetch-style { method, body } objects", () => {
  const bad = [];
  for (const root of ["app", "components"]) {
    for (const file of walkSourceFiles(root)) {
      const content = readFileSync(file, "utf8");
      if (/cloudRequest\([^)]*\{\s*method\s*:/.test(content)) {
        bad.push(file);
      }
    }
  }
  assert.deepEqual(bad, []);
});
