package com.heika.nativeapp.data

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import kotlin.math.round

/**
 * 原生端马尔可夫路由转移预测器 + 弱网自适应守卫（与网页端 lib/route-predictor.ts 同源算法）：
 * - 记录用户跨页面/跨 Tab 跳转转移频次，应用 0.95 指数衰减适应最新习惯；
 * - 结合系统 ConnectivityManager 判定是否处于非计费/非省流网络，在空闲期按概率预热下一页数据。
 */
data class PredictedNativeRoute(
    val route: String,
    val probability: Double,
)

class NativeRoutePredictor(
    private val maxSources: Int = 32,
    private val maxTargetsPerSource: Int = 6,
    private val decayFactor: Double = 0.95,
) {
    private val lock = Any()
    private val table = LinkedHashMap<String, MutableMap<String, Double>>()

    fun recordTransition(fromRoute: String, toRoute: String) {
        val from = normalize(fromRoute) ?: return
        val to = normalize(toRoute) ?: return
        if (from == to) return

        synchronized(lock) {
            val row = table.getOrPut(from) { LinkedHashMap() }
            val decayed = LinkedHashMap<String, Double>()
            row.forEach { (target, weight) ->
                val next = round(weight * decayFactor * 1000.0) / 1000.0
                if (next >= 0.15) decayed[target] = next
            }
            decayed[to] = round(((decayed[to] ?: 0.0) + 1.0) * 1000.0) / 1000.0

            val trimmed = decayed.entries
                .sortedByDescending { it.value }
                .take(maxTargetsPerSource)
                .associateTo(LinkedHashMap()) { it.key to it.value }
            table[from] = trimmed

            if (table.size > maxSources) {
                val keep = table.entries
                    .sortedByDescending { entry -> entry.value.values.sum() }
                    .take(maxSources)
                    .map { it.key }
                    .toSet()
                table.keys.retainAll(keep)
            }
        }
    }

    fun predictNext(
        currentRoute: String,
        limit: Int = 2,
        minProbability: Double = 0.25,
    ): List<PredictedNativeRoute> {
        val current = normalize(currentRoute) ?: return emptyList()
        val cappedLimit = limit.coerceIn(1, 5)
        synchronized(lock) {
            val row = table[current] ?: return emptyList()
            val total = row.values.sum()
            if (total <= 0.0) return emptyList()
            return row.entries
                .asSequence()
                .filter { it.key != current && it.value > 0.0 }
                .map { PredictedNativeRoute(it.key, it.value / total) }
                .filter { it.probability >= minProbability }
                .sortedByDescending { it.probability }
                .take(cappedLimit)
                .toList()
        }
    }

    private fun normalize(raw: String): String? {
        val trimmed = raw.trim().trimEnd('/').ifEmpty { "/" }
        if (trimmed.startsWith("/api/") || trimmed.startsWith("/admin")) return null
        return trimmed
    }

    companion object {
        /** 网络自适应守卫：省流模式或断网时禁止后台预取；Wi-Fi/非计费网允许更积极的预测预热。 */
        fun isPrefetchAllowed(context: Context): Boolean {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
            if (cm.restrictBackgroundStatus == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED) {
                return false
            }
            val network = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(network) ?: return false
            if (!caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) return false
            return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) ||
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
        }
    }
}
