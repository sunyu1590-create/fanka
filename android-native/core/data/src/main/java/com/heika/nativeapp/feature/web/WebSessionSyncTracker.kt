package com.heika.nativeapp.feature.web

/** 记录当前已同步到 WebView 的账号 ID，同账号二次打开网页直接复用本地会话，退出登录时重置。 */
object WebSessionSyncTracker {
    @Volatile
    var lastSyncedUserId: String? = null
}
