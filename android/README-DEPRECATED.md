# ⚠️ 已归档（DEPRECATED）

本目录是早期 Android 客户端工程（版本停留于 2.16.0 / versionCode 73），**已不再维护**。

## 现役客户端

- 现役原生客户端：[`android-native/`](../android-native)（2.35.0 / versionCode 104，gradle 为唯一版本真源）
- 现役 CI 工作流：`.github/workflows/android-apk.yml`（监听 `android-native/**`）
- 轻量客户端：[`android-lite/`](../android-lite)

## 归档原因

避免工程混淆（ISSUE_TRACKER R3）：旧目录与现役 android-native 并存易误开发。代码保留仅作历史存档，如需参考请从 git 历史读取，不要在本目录内新增或修改代码。

> 若确认无参考价值，后续可整体移除本目录（需用户决策）。
