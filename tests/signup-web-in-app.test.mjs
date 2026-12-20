import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");

test("APP 端注册统一走网页版，登录仍用原生页", () => {
  const screen = read("android-native/core/ui/src/main/java/com/heika/nativeapp/auth/AccountScreen.kt");
  // 注册入口直接跳网页版
  assert.match(screen, /onOpenSignupWeb/);
  assert.match(screen, /注册统一走网页版/);
  // 原生页保留登录能力
  assert.match(screen, /邮箱或手机号/);
  assert.match(screen, /AccountFlow\.LOGIN -> viewModel\.signIn/);
  // 原生不再有注册表单
  assert.doesNotMatch(screen, /SignUpStep/);
  assert.doesNotMatch(screen, /CaptchaSlider/);

  const app = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
  assert.match(app, /composable\("signup-web"\)/);
  assert.match(app, /auth=signup/);
  assert.match(app, /onOpenSignupWeb = \{ nav\.navigate\("signup-web"\) \}/);
});

test("网页注册成功后自动回传 APP 并完成登录", () => {
  // 网页端：签发票据 + 通过原生桥通知
  const messages = read("components/Messages.tsx");
  assert.match(messages, /notifyNativeSignUp/);
  assert.match(messages, /\/api\/v1\/auth\/web-session\/issue/);
  assert.match(messages, /type: "signed-up", ticket/);

  // 服务端：网页换 APP 票据
  const issue = read("app/api/v1/auth/web-session/issue/route.ts");
  assert.match(issue, /createWebSessionTicket/);
  assert.match(issue, /context\(req\)/);

  // APP：用票据换独立会话并登录
  const repo = read("android-native/core/data/src/main/java/com/heika/nativeapp/auth/AuthRepository.kt");
  assert.match(repo, /suspend fun signInWithWebTicket/);
  assert.match(repo, /\/api\/v1\/auth\/web-session\/exchange/);

  const vm = read("android-native/feature/web/src/main/java/com/heika/nativeapp/feature/web/SignupWebViewModel.kt");
  assert.match(vm, /fun completeSignUp/);
  assert.match(vm, /auth\.signInWithWebTicket/);

  const app = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
  assert.match(app, /"signed-up" ->/);
  assert.match(app, /signupViewModel\.completeSignUp/);
});

test("网页端支持 auth=signup 直达注册视图", () => {
  const community = read("components/Community.tsx");
  assert.match(community, /initialAuthView/);
  assert.match(community, /get\("auth"\)/);
  assert.match(community, /initialAuthView=\{initialAuthView\}/);

  const messages = read("components/Messages.tsx");
  assert.match(messages, /initialAuthView\?: AuthView/);
  assert.match(messages, /useState<AuthView>\(initialAuthView \|\| "login"\)/);
});

test("拼图验证背景素材已入库（黑卡品牌图）", () => {
  const css = read("app/captcha.css");
  assert.match(css, /\.captcha-hole/);
  assert.match(css, /\.captcha-piece/);
  // 缺口压暗 + 金色描边，拼图块带高光描边
  assert.match(css, /filter: brightness/);
  assert.match(css, /#e8b464/);
  // 裁切参数由组件内联下发
  const web = read("components/CaptchaSlider.tsx");
  assert.match(web, /backgroundPosition/);
  assert.match(web, /backgroundSize/);
});
