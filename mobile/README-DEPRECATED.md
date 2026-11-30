# ⚠️ 已归档（DEPRECATED）

本目录是早期 Expo / React Native 移动端工程，**已不再维护**。

## 现役客户端

- 现役原生客户端：[`android-native/`](../android-native)（2.35.0 / versionCode 104，gradle 为唯一版本真源）
- 现役 CI 工作流：`.github/workflows/android-apk.yml`（监听 `android-native/**`）
- 轻量客户端：[`android-lite/`](../android-lite)

## 说明

`.github/workflows/build-android-apk.yml` 仍以 `mobile/**` 为触发路径并指向本目录，属历史遗留工作流，已由 android-apk.yml 取代。

避免工程混淆（ISSUE_TRACKER R3）：本目录代码保留仅作历史存档，请勿在本目录内新增或修改代码。如需参考请从 git 历史读取。

> 若确认无参考价值，后续可整体移除本目录（需用户决策）。
