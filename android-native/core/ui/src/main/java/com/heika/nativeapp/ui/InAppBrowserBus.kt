package com.heika.nativeapp.ui

import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

data class InAppBrowserRequest(
    val url: String,
    val title: String = "",
    val requireExternalWarning: Boolean = true,
)

/**
 * 统一的端内浏览器打开总线：各业务模块只需调用 InAppBrowserBus.open(url)，
 * 由根导航容器接管并推入带微信风格「••• | ✕」胶囊的端内 WebView 页面。
 */
object InAppBrowserBus {
    private val _requests = MutableSharedFlow<InAppBrowserRequest>(extraBufferCapacity = 8)
    val requests: SharedFlow<InAppBrowserRequest> = _requests.asSharedFlow()

    fun open(url: String, title: String = "", requireExternalWarning: Boolean = true): Boolean {
        val trimmed = url.trim()
        if (!trimmed.startsWith("https://", ignoreCase = true) && !trimmed.startsWith("http://", ignoreCase = true)) {
            return false
        }
        return _requests.tryEmit(
            InAppBrowserRequest(
                url = trimmed,
                title = title.trim(),
                requireExternalWarning = requireExternalWarning,
            ),
        )
    }
}
