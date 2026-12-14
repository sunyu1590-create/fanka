package com.heika.lite

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * 轻量版静默更新检查器：读取官网 /dl/manifest.json 中的 lite 节点，
 * 每 12 小时最多检查一次，发现更高 versionCode 时弹出轻提示。
 */
internal object LiteUpdateChecker {

    private const val MANIFEST_URL = "${BuildConfig.WEB_APP_ORIGIN}/dl/manifest.json"
    private const val CHECK_INTERVAL_MS = 12L * 60L * 60L * 1000L
    private val executor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

    data class LiteRelease(
        val version: String,
        val code: Int,
        val fileUrl: String,
        val notes: List<String>
    )

    fun checkIfNeeded(activity: Activity, prefs: LitePrefs, diagnostics: LiteDiagnostics) {
        val now = System.currentTimeMillis()
        if (now - prefs.lastUpdateCheckMs < CHECK_INTERVAL_MS) return
        prefs.lastUpdateCheckMs = now

        executor.execute {
            val release = fetchRemoteRelease() ?: return@execute
            if (release.code <= BuildInfo.VERSION_CODE) return@execute
            if (release.code == prefs.dismissedUpdateCode) return@execute
            diagnostics.record("lite_update_available", release.code.toLong())

            mainHandler.post {
                if (activity.isFinishing || activity.isDestroyed) return@post
                showUpdateDialog(activity, prefs, release)
            }
        }
    }

    private fun fetchRemoteRelease(): LiteRelease? = runCatching {
        val conn = (URL(MANIFEST_URL).openConnection() as HttpURLConnection).apply {
            connectTimeout = 5000
            readTimeout = 5000
            requestMethod = "GET"
            setRequestProperty("Accept", "application/json")
        }
        try {
            if (conn.responseCode !in 200..299) return@runCatching null
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val root = JSONObject(body)
            val lite = root.optJSONObject("lite") ?: return@runCatching null
            val code = lite.optInt("code", 0)
            val version = lite.optString("version", "").trim()
            val file = lite.optString("file", "heika-lite-latest.apk").trim()
            if (code <= 0 || version.isEmpty() || file.isEmpty()) return@runCatching null
            val notesArr = lite.optJSONArray("notes")
            val notes = buildList {
                if (notesArr != null) {
                    for (i in 0 until notesArr.length()) {
                        val line = notesArr.optString(i, "").trim()
                        if (line.isNotEmpty()) add("• $line")
                    }
                }
            }
            val downloadUrl = if (file.startsWith("https://")) file
            else "${BuildConfig.WEB_APP_ORIGIN}/dl/${file.trimStart('/')}"
            LiteRelease(version = version, code = code, fileUrl = downloadUrl, notes = notes)
        } finally {
            conn.disconnect()
        }
    }.getOrNull()

    private fun showUpdateDialog(activity: Activity, prefs: LitePrefs, release: LiteRelease) {
        val message = buildString {
            append("发现 HEIKA Lite 新版本 v${release.version}（当前 v${BuildInfo.VERSION_NAME}）")
            if (release.notes.isNotEmpty()) {
                append("\n\n")
                append(release.notes.joinToString("\n"))
            }
        }
        AlertDialog.Builder(activity)
            .setTitle("发现轻量版更新")
            .setMessage(message)
            .setPositiveButton("立即下载") { _, _ ->
                runCatching {
                    activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(release.fileUrl)))
                }
            }
            .setNegativeButton("暂不提醒") { _, _ ->
                prefs.dismissedUpdateCode = release.code
            }
            .setNeutralButton("稍后", null)
            .show()
    }
}
