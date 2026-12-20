package com.heika.nativeapp.feature.messages

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import org.json.JSONObject
import java.io.File

/**
 * 私聊图片/文件本地保留：开启后自动下载并永久保存在应用私有目录，服务端过期清理后仍可查看。
 * 默认上限 1 GB，可在设置 → 存储与缓存中调整（100 MB / 500 MB / 1 GB / 2 GB）。
 */
object DmLocalKeep {
    private const val PREFS = "heika_dm_keep"
    private const val KEY_ENABLED = "enabled"
    private const val KEY_WIFI_ONLY = "wifi_only"
    private const val KEY_LIMIT_MB = "limit_mb"
    private const val KEY_INDEX = "index"

    const val DEFAULT_LIMIT_MB = 1024
    val LIMIT_OPTIONS = listOf(100, 500, 1024, 2048)

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun dir(context: Context) = File(context.applicationContext.filesDir, "dm-keep").apply { mkdirs() }

    fun isEnabled(context: Context) = prefs(context).getBoolean(KEY_ENABLED, true)
    fun setEnabled(context: Context, enabled: Boolean) = prefs(context).edit().putBoolean(KEY_ENABLED, enabled).apply()

    fun isWifiOnly(context: Context) = prefs(context).getBoolean(KEY_WIFI_ONLY, true)
    fun setWifiOnly(context: Context, wifiOnly: Boolean) = prefs(context).edit().putBoolean(KEY_WIFI_ONLY, wifiOnly).apply()

    fun limitMb(context: Context) = prefs(context).getInt(KEY_LIMIT_MB, DEFAULT_LIMIT_MB)
    fun setLimitMb(context: Context, mb: Int) = prefs(context).edit().putInt(KEY_LIMIT_MB, mb.coerceIn(50, 4096)).apply()
    fun limitBytes(context: Context) = limitMb(context).toLong() * 1024L * 1024L

    private fun readIndex(context: Context): JSONObject {
        val raw = prefs(context).getString(KEY_INDEX, null)
        return runCatching { if (raw.isNullOrBlank()) JSONObject() else JSONObject(raw) }.getOrDefault(JSONObject())
    }

    private fun writeIndex(context: Context, index: JSONObject) {
        prefs(context).edit().putString(KEY_INDEX, index.toString()).apply()
    }

    fun localFile(context: Context, messageId: String): File? {
        val entry = readIndex(context).optJSONObject(messageId) ?: return null
        val path = entry.optString("file")
        if (path.isBlank()) return null
        val file = File(path)
        return if (file.exists() && file.length() > 0) file else null
    }

    fun usageBytes(context: Context): Long =
        dir(context).listFiles()?.filter { it.isFile && it.name != "index.json" }?.sumOf { it.length() } ?: 0L

    private fun networkAllowed(context: Context): Boolean {
        if (!isWifiOnly(context)) return true
        return runCatching {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return@runCatching true
            val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return@runCatching false
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
        }.getOrDefault(true)
    }

    fun canKeepNow(context: Context, sizeBytes: Long): Boolean {
        if (!isEnabled(context)) return false
        if (!networkAllowed(context)) return false
        if (sizeBytes > 0 && sizeBytes > limitBytes(context)) return false
        return true
    }

    /** 保存一条私聊内容到本地；超过总预算时按最久未看淘汰。 */
    fun keep(context: Context, messageId: String, name: String, bytes: ByteArray): Boolean {
        if (bytes.isEmpty() || !canKeepNow(context, bytes.size.toLong())) return false
        return runCatching {
            val ext = name.substringAfterLast('.', "").lowercase().takeIf { it.isNotBlank() && it.length <= 5 } ?: "bin"
            val file = File(dir(context), "$messageId.$ext")
            file.writeBytes(bytes)
            val index = readIndex(context)
            index.put(messageId, JSONObject()
                .put("file", file.absolutePath)
                .put("name", name)
                .put("size", bytes.size.toLong())
                .put("ts", System.currentTimeMillis()))
            evict(context, index)
            writeIndex(context, index)
            true
        }.getOrDefault(false)
    }

    private fun evict(context: Context, index: JSONObject) {
        val max = limitBytes(context)
        var total = usageBytes(context)
        if (total <= max) return
        val entries = index.keys().asSequence().mapNotNull { key ->
            val obj = index.optJSONObject(key) ?: return@mapNotNull null
            Triple(key, obj.optLong("ts"), obj.optString("file"))
        }.sortedBy { it.second }
        for ((key, _, path) in entries) {
            if (total <= max) break
            val file = File(path)
            val size = if (file.exists()) file.length() else 0L
            runCatching { file.delete() }
            index.remove(key)
            total -= size
        }
    }

    fun clear(context: Context) {
        dir(context).listFiles()?.forEach { runCatching { it.delete() } }
        writeIndex(context, JSONObject())
    }
}
