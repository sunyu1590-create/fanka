import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");

test("注册人机验证：滑块拼图协议与服务端票据闭环", () => {
  const captcha = read("lib/server/captcha.ts");
  // 服务端渲染背景与拼图切片，答案仅存服务端数据库且不下发给客户端
  assert.match(captcha, /export async function createCaptchaChallenge/);
  assert.match(captcha, /pieceImage/);
  assert.doesNotMatch(captcha, /return\s*\{[^}]*\banswerX\b[^}]*\}/);
  assert.doesNotMatch(captcha, /export type CaptchaChallenge = \{[^}]*\banswerX\b[^}]*\}/);
  // 背景使用黑卡品牌素材，不再自造抽象卡片
  assert.match(captcha, /CAPTCHA_BACKGROUNDS/);
  assert.match(captcha, /\/captcha\/heika-/);
  assert.doesNotMatch(captcha, /CaptchaCard/);
  // 落点容差 + 轨迹真实性双重校验
  assert.match(captcha, /CAPTCHA_TOLERANCE/);
  assert.match(captcha, /export function isPlausibleTrace/);
  assert.match(captcha, /CAPTCHA_MIN_TRACE_POINTS/);
  assert.match(captcha, /CAPTCHA_MIN_TRACE_MS/);
  // 票据一次性
  assert.match(captcha, /export async function consumeCaptchaTicket/);

  const migration = read("supabase/migrations/20261217140000_captcha_and_signup_tickets.sql");
  assert.match(migration, /create table if not exists public\.captcha_challenges/);
  assert.match(migration, /create table if not exists public\.signup_tickets/);

  const challenge = read("app/api/v1/auth/captcha/challenge/route.ts");
  assert.match(challenge, /createCaptchaChallenge/);
  const verify = read("app/api/v1/auth/captcha/verify/route.ts");
  assert.match(verify, /verifyCaptchaChallenge/);

  // 发邮箱验证码必须核销票据
  const otp = read("app/api/v1/auth/otp/request/route.ts");
  assert.match(otp, /consumeCaptchaTicket\(ticket, "signup"\)/);

  // 网页端与原生端都实现了拼图组件
  const web = read("components/CaptchaSlider.tsx");
  assert.match(web, /cloudFetch\("\/api\/v1\/auth\/captcha\/challenge"/);
  assert.match(web, /x: scene\.width \? offset \/ scene\.width : 0/);
  // 拼图块与带缺口背景均由服务端渲染成 Data URL 后下发，杜绝前端泄露 answerX
  assert.match(web, /scene\.background/);
  assert.match(web, /scene\.pieceImage/);
  assert.doesNotMatch(web, /answerX/);
});

test("分步注册：邮箱 → 验证码 → 设置密码，昵称与手机号后置", () => {
  // 服务端：验证码校验票据
  const verifyCode = read("app/api/v1/auth/verify-code/route.ts");
  assert.match(verifyCode, /consumeEmailCode/);
  assert.match(verifyCode, /signup_tickets/);

  // 注册接口凭票据建号，昵称/手机号可缺省
  const register = read("app/api/v1/auth/register/route.ts");
  assert.match(register, /signup_tickets/);
  assert.match(register, /tryNormalizePhone/);
  assert.match(register, /used: true/);

  // 网页端三步
  const messages = read("components/Messages.tsx");
  assert.match(messages, /signupStep/);
  assert.match(messages, /"email" \| "code" \| "profile"/);
  assert.match(messages, /\/api\/v1\/auth\/verify-code/);
  assert.match(messages, /captchaOpen/);
  assert.match(messages, /auth-steps/);

  // 原生端只保留登录，注册走网页版
  const screen = read("android-native/core/ui/src/main/java/com/heika/nativeapp/auth/AccountScreen.kt");
  assert.match(screen, /onOpenSignupWeb/);
  assert.doesNotMatch(screen, /SignUpStep/);
  assert.doesNotMatch(screen, /CaptchaSlider/);
});

test("邮箱注册帮助中心：教程页与两端入口", () => {
  const page = read("app/help/register/page.tsx");
  assert.match(page, /QQ 邮箱/);
  assert.match(page, /网易 163 邮箱/);
  assert.match(page, /Gmail/);
  assert.match(page, /常见问题/);
  assert.match(page, /收不到验证码/);

  const css = read("app/help/help.css");
  assert.match(css, /\.help-guide/);
  assert.match(css, /\.help-faq-item/);

  // 网页端注册页挂入口
  const messages = read("components/Messages.tsx");
  assert.match(messages, /\/help\/register/);

  // 原生端用网页容器打开同一份教程
  const app = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
  assert.match(app, /composable\("help-register"\)/);
  assert.match(app, /path = "\/help\/register/);
});
