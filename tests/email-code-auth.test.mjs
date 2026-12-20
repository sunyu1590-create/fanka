import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (path) => readFileSync(join(root, path), "utf8");

test("邮箱验证码迁移：手机号独立表、验证码表与仅 service_role 可用的查询函数", () => {
  const sql = read("supabase/migrations/20261216093000_email_code_auth_and_phone.sql");
  assert.match(sql, /create table if not exists public\.account_phones/);
  assert.match(sql, /create unique index if not exists account_phones_phone_uidx/);
  assert.match(sql, /alter table public\.account_phones enable row level security/);
  assert.match(sql, /create table if not exists public\.email_verification_codes/);
  assert.match(sql, /purpose text not null check \(purpose in \('signup', 'login', 'reset'\)\)/);
  assert.match(sql, /code_hash text not null/);
  assert.match(sql, /create or replace function public\.auth_user_id_by_email/);
  assert.match(sql, /create or replace function public\.auth_user_email_by_id/);
  assert.match(sql, /revoke all on function public\.auth_user_id_by_email\(text\) from public/);
  assert.match(sql, /grant execute on function public\.auth_user_id_by_email\(text\) to service_role/);
  // 手机号不能放进 profiles（前端可读）
  assert.doesNotMatch(sql, /alter table public\.profiles add column.*phone/i);
});

test("阿里云邮件推送：RPC 签名与 SingleSendMail 参数", () => {
  const mail = read("lib/server/aliyun-mail.ts");
  assert.match(mail, /SingleSendMail/);
  assert.match(mail, /HMAC-SHA1/);
  assert.match(mail, /crypto\.createHmac\("sha1"/);
  assert.match(mail, /ALIYUN_DM_ACCESS_KEY_ID/);
  assert.match(mail, /ALIYUN_DM_ACCESS_KEY_SECRET/);
  assert.match(mail, /ALIYUN_DM_ACCOUNT/);
  // 阿里云要求的特殊编码：空格 %20、星号 %2A、波浪号还原
  assert.match(mail, /replace\(\/\\\+\/g, "%20"\)/);
  assert.match(mail, /replace\(\/\\\*\/g, "%2A"\)/);
  assert.match(mail, /replace\(\/%7E\/g, "~"\)/);
  assert.match(mail, /AddressType: 1/);
  assert.match(mail, /ReplyToAddress: "false"/);
  // 凭据不能写死在代码里
  assert.doesNotMatch(mail, /LTAI[0-9A-Za-z]{10,}/);
  assert.doesNotMatch(mail, /fohwhf[A-Za-z0-9]{10,}/);
});

test("邮箱验证码规则：6 位数字、5 分钟、限频、哈希存储", () => {
  const codes = read("lib/server/email-codes.ts");
  assert.match(codes, /CODE_TTL_SECONDS = 300/);
  assert.match(codes, /CODE_COOLDOWN_SECONDS = 60/);
  assert.match(codes, /MAX_CODES_PER_EMAIL_HOUR = 5/);
  assert.match(codes, /MAX_CODES_PER_IP_HOUR = 3/);
  assert.match(codes, /MAX_CODES_PER_IP_DAY = 10/);
  assert.match(codes, /max.*IP|当前网络一小时内获取验证码次数过多/i);
  assert.match(codes, /当前网络今日获取验证码次数已达上限/);
  assert.match(codes, /recordEmailSend/);
  assert.match(codes, /MAX_ATTEMPTS = 5/);
  assert.match(codes, /crypto\.randomInt\(0, 1000000\)/);
  assert.match(codes, /createHash\("sha256"\)/);
  assert.match(codes, /auth_user_id_by_email/);
  // 找回密码不暴露邮箱是否注册
  assert.match(codes, /purpose === "reset" && !existingUid/);
});

test("认证接口：验证码发信、验证码登录自动建号、手机号/邮箱统一登录、验证码改密与绑定手机", () => {
  for (const path of [
    "app/api/v1/auth/otp/request/route.ts",
    "app/api/v1/auth/otp/login/route.ts",
    "app/api/v1/auth/login/route.ts",
    "app/api/v1/auth/reset-with-code/route.ts",
    "app/api/v1/auth/phone/route.ts",
  ]) {
    assert.ok(existsSync(join(root, path)), `缺少接口 ${path}`);
  }
  const otpLogin = read("app/api/v1/auth/otp/login/route.ts");
  assert.match(otpLogin, /auth_user_id_by_email/);
  assert.match(otpLogin, /issueSessionForEmail/);
  assert.match(otpLogin, /created: true/);
  assert.match(otpLogin, /claimSignupSlot/);

  const login = read("app/api/v1/auth/login/route.ts");
  assert.match(login, /account_phones/);
  assert.match(login, /auth_user_email_by_id/);
  assert.match(login, /signInWithPassword/);

  const register = read("app/api/v1/auth/register/route.ts");
  // 分步注册：手机号后置为可选项，昵称可缺省；第 2 步票据与第 3 步建号都支持
  assert.match(register, /tryNormalizePhone/);
  assert.match(register, /consumeEmailCode\(\{ email, purpose: "signup", code \}\)/);
  assert.match(register, /signup_tickets/);
  // 注册发码必须先过人机验证
  const otpRequest = read("app/api/v1/auth/otp/request/route.ts");
  assert.match(otpRequest, /consumeCaptchaTicket/);
  assert.match(otpRequest, /captchaTicket/);
  // 滑块拼图：服务端只下发渲染参数，校验落点与轨迹
  const captcha = read("lib/server/captcha.ts");
  assert.match(captcha, /export async function createCaptchaChallenge/);
  assert.match(captcha, /export async function verifyCaptchaChallenge/);
  assert.match(captcha, /CAPTCHA_TOLERANCE/);
  assert.match(captcha, /isPlausibleTrace/);
  assert.match(captcha, /export async function consumeCaptchaTicket/);

  const session = read("lib/server/issue-session.ts");
  assert.match(session, /generateLink/);
  assert.match(session, /hashed_token/);
  assert.match(session, /verifyOtp/);

  const phoneRoute = read("app/api/v1/auth/phone/route.ts");
  assert.match(phoneRoute, /context\(req, true\)/);
  assert.match(phoneRoute, /upsert/);
});

test("网页登录注册：手机号或邮箱登录、邮箱验证码登录、注册分三步并带人机验证", () => {
  const messages = read("components/Messages.tsx");
  assert.match(messages, /otp-login/);
  assert.match(messages, /邮箱或手机号/);
  assert.match(messages, /\/api\/v1\/auth\/login/);
  assert.match(messages, /\/api\/v1\/auth\/otp\/request/);
  assert.match(messages, /\/api\/v1\/auth\/otp\/login/);
  assert.match(messages, /\/api\/v1\/auth\/reset-with-code/);
  assert.match(messages, /邮箱验证码登录/);
  assert.match(messages, /setSession\(/);
  // 旧用户验证码登录不再显示昵称 / 邀请码；这两个字段只属于注册流程
  assert.doesNotMatch(messages, /昵称（新用户选填）/);
  assert.doesNotMatch(messages, /入驻邀请码（新用户选填）/);
  assert.match(messages, /body: JSON\.stringify\(\{ email: email\.trim\(\), code: otp\.trim\(\) \}\)/);
  assert.match(messages, /入驻邀请码 <small>选填<\/small>/);
  assert.match(messages, /auth-page/);
  // 分步注册：邮箱 → 验证码 → 设置密码；人机验证票据 + 验证码校验票据
  assert.match(messages, /signupStep/);
  assert.match(messages, /setSignupStep\("code"\)/);
  assert.match(messages, /\/api\/v1\/auth\/verify-code/);
  assert.match(messages, /ticket: signupTicket/);
  assert.match(messages, /<CaptchaSlider/);
  assert.match(messages, /captchaTicket/);
  // 昵称后置
  assert.doesNotMatch(messages, /auth-field-label">昵称</);
  // 邮箱注册教程入口
  assert.match(messages, /\/help\/register/);
  assert.match(messages, /auth-tabs/);
  const authCss = read("app/auth-v2.css");
  // 整页样式：不再有浮窗卡片、毛玻璃与英文 eyebrow
  assert.match(authCss, /\.page\.auth-page/);
  assert.match(authCss, /min-height: 100dvh/);
  assert.doesNotMatch(authCss, /\.auth-card/);
  assert.doesNotMatch(authCss, /backdrop-filter/);
  assert.doesNotMatch(messages, /WELCOME BACK/);
  assert.doesNotMatch(messages, /HEIKA ACCOUNT/);
  assert.match(read("app/layout.tsx"), /auth-v2\.css/);
  // 旧的 Supabase OTP 发信入口已不再使用
  assert.doesNotMatch(messages, /signInWithOtp\(/);
  assert.doesNotMatch(messages, /db\.auth\.verifyOtp\(/);

  const prefs = read("components/MessagingPreferences.tsx");
  assert.match(prefs, /\/api\/v1\/auth\/phone/);
  assert.match(prefs, /登录手机号/);
});

test("安卓端：统一登录、邮箱验证码登录与注册手机号校验", () => {
  const repo = read("android-native/core/data/src/main/java/com/heika/nativeapp/auth/AuthRepository.kt");
  assert.match(repo, /\/api\/v1\/auth\/login/);
  assert.match(repo, /\/api\/v1\/auth\/otp\/request/);
  assert.match(repo, /\/api\/v1\/auth\/otp\/login/);
  assert.match(repo, /fun register\(/);
  // 手机号与昵称后置：不再强填
  assert.match(repo, /apply \{ phone\.trim\(\)\.takeIf\(String::isNotBlank\)/);
  assert.match(repo, /fun signInWithEmailCode/);
  // 原生端人机验证与分步注册
  assert.match(repo, /\/api\/v1\/auth\/captcha\/challenge/);
  assert.match(repo, /\/api\/v1\/auth\/captcha\/verify/);
  assert.match(repo, /\/api\/v1\/auth\/verify-code/);
  // 手机号后置为选填（网页版注册第 3 步），原生端只保留登录
  assert.match(repo, /apply \{ phone\.trim\(\)\.takeIf\(String::isNotBlank\)/);

  const vm = read("android-native/core/ui/src/main/java/com/heika/nativeapp/auth/AccountViewModel.kt");
  assert.match(vm, /EMAIL_CODE/);
  assert.match(vm, /fun signInWithEmailCode/);
  assert.match(vm, /fun requestLoginCode/);

  const screen = read("android-native/core/ui/src/main/java/com/heika/nativeapp/auth/AccountScreen.kt");
  assert.match(screen, /邮箱或手机号/);
  // 注册改走网页版：原生页不再有注册表单，只保留登录
  assert.match(screen, /onOpenSignupWeb/);
  assert.doesNotMatch(screen, /绑定手机号（选填，用于换设备登录）/);
  assert.match(screen, /邮箱验证码/);
  // 验证码登录不显示昵称 / 邀请码；整页扁平样式，不再用浮窗玻璃卡片包裹表单
  assert.doesNotMatch(screen, /昵称（新用户选填）/);
  assert.doesNotMatch(screen, /入驻邀请码（新用户选填）/);
  assert.doesNotMatch(screen, /HeikaLiquidGlassBox/);
  assert.doesNotMatch(screen, /HeikaLiquidSegmentedBar/);
});

test("邮件日志与后台监控：健康检查邮件状态、用户详情账号密码与今日邮件", () => {
  const sql = read("supabase/migrations/20261216110000_email_send_logs_and_admin_account.sql");
  assert.match(sql, /create table if not exists public\.email_send_logs/);
  assert.match(sql, /status text not null check \(status in \('sent', 'failed'\)\)/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /create or replace function public\.admin_user_auth_profile\(p_uid uuid\)/);
  assert.match(sql, /grant execute on function public\.admin_user_auth_profile\(uuid\) to service_role/);
  assert.match(sql, /password_algorithm/);
  assert.doesNotMatch(sql, /'password_hash',\s*u\.encrypted_password/);

  const logs = read("lib/server/email-logs.ts");
  assert.match(logs, /email_send_logs/);
  assert.match(logs, /recordEmailSend/);

  const health = read("app/api/v1/admin/health/route.ts");
  assert.match(health, /email_send_logs/);
  assert.match(health, /isMailConfigured/);
  assert.match(health, /sent24h/);
  assert.match(health, /failed24h/);
  assert.match(health, /lastFailure/);

  const users = read("app/api/v1/admin/users/route.ts");
  assert.match(users, /today_emails/);
  assert.match(users, /email_verification_codes/);
  assert.match(users, /account_phones/);

  const detail = read("app/api/v1/admin/users/[id]/route.ts");
  assert.match(detail, /admin_user_auth_profile/);
  assert.match(detail, /account:/);
  assert.match(detail, /password:/);
  assert.match(detail, /emails:/);
  assert.match(detail, /email_send_logs/);

  const adminUi = read("components/admin/AdminUsersWorkbench.tsx");
  assert.match(adminUi, /今日邮件/);
  assert.match(adminUi, /账号与密码/);
  assert.match(adminUi, /邮件发送记录/);
  const cc = read("components/admin/ControlCenter2.tsx");
  assert.match(cc, /healthData\??\.email/);
  assert.match(cc, /邮件服务/);
});
