package com.heika.lite

import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.webkit.WebView
import android.widget.Toast

/**
 * 便携版专属运行诊断面板：
 * 展示版本、WebView 内核、性能模式、缓存占用及近期诊断事件，
 * 并提供一键切换性能模式、清缓存、复制诊断日志功能。
 */
internal object LiteDiagnosticsDialog {

    fun show(
        activity: Activity,
        webView: WebView?,
        diagnostics: LiteDiagnostics,
        budgetMb: Int,
        onModeChanged: (PerformanceMode) -> Unit,
        onClearCache: () -> Unit
    ) {
        val cacheBytes = LiteWebViewFactory.directorySize(activity.cacheDir)
        val splashBytes = LiteWebViewFactory.directorySize(LiteWebViewFactory.splashCacheDir(activity))
        val cacheMb = LiteWebViewFactory.formatBytesMb(cacheBytes)
        val splashMb = LiteWebViewFactory.formatBytesMb(splashBytes)
        val events = diagnostics.recent(8)
        val eventLines = buildString {
            for (i in 0 until events.length()) {
                append('\n').append(events.optString(i))
            }
        }

        val summary = buildString {
            append("版本：v${BuildInfo.VERSION_NAME} (code ${BuildInfo.VERSION_CODE})\n")
            append("协议：Bridge v${BuildInfo.PROTOCOL_VERSION}\n")
            append("WebView：${DeviceProfile.webViewVersion()}\n")
            append("性能模式：${LiteRuntimeState.effectiveMode.wire}（偏好：${LiteRuntimeState.preference.wire}）\n")
            append("网页/HTTP 缓存：$cacheMb / 预算 ${budgetMb} MB\n")
            append("开屏素材缓存：$splashMb")
            if (eventLines.isNotBlank()) {
                append("\n\n最近诊断事件：$eventLines")
            }
        }

        AlertDialog.Builder(activity)
            .setTitle("HEIKA Lite 运行诊断")
            .setMessage(summary)
            .setPositiveButton("切换性能模式") { _, _ ->
                showModePicker(activity, onModeChanged)
            }
            .setNeutralButton("清理缓存") { _, _ ->
                if (webView != null) {
                    onClearCache()
                    Toast.makeText(activity, "已清理 HTTP / SW 缓存（保留登录态与草稿）", Toast.LENGTH_SHORT).show()
                }
            }
            .setNegativeButton("复制日志") { _, _ ->
                val clipboard = activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                clipboard.setPrimaryClip(ClipData.newPlainText("HEIKA Lite Diagnostics", summary))
                Toast.makeText(activity, "诊断信息已复制", Toast.LENGTH_SHORT).show()
            }
            .show()
    }

    private fun showModePicker(activity: Activity, onModeChanged: (PerformanceMode) -> Unit) {
        val modes = listOf(
            PerformanceMode.AUTO to "智能自动（推荐）",
            PerformanceMode.ULTRA_LIGHT to "极致轻量（省电低内存）",
            PerformanceMode.BALANCED to "均衡模式",
            PerformanceMode.FULL to "完整体验"
        )
        val labels = modes.map { it.second }.toTypedArray()
        val checked = modes.indexOfFirst { it.first == LiteRuntimeState.preference }.coerceAtLeast(0)

        AlertDialog.Builder(activity)
            .setTitle("选择性能模式")
            .setSingleChoiceItems(labels, checked) { dialog, which ->
                onModeChanged(modes[which].first)
                dialog.dismiss()
            }
            .setNegativeButton("取消", null)
            .show()
    }
}
