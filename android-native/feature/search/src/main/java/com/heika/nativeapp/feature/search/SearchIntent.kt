package com.heika.nativeapp.feature.search

data class SearchLaunchRequest(
    val term: String = "",
    val scope: String = "all",
)

/**
 * 跨页面发起一次统一搜索（发现、AI 中心、合集、应用中心、话题、详情页均统一汇入 SearchScreen）。
 * 搜索页创建时消费一次，避免返回后重复触发。
 */
object SearchIntent {
    @Volatile
    private var pending: SearchLaunchRequest? = null

    fun send(term: String, scope: String = "all") {
        val cleanTerm = term.trim()
        val cleanScope = scope.trim().ifBlank { "all" }
        pending = SearchLaunchRequest(term = cleanTerm, scope = cleanScope)
    }

    fun sendScope(scope: String) {
        val cleanScope = scope.trim().ifBlank { "all" }
        pending = SearchLaunchRequest(term = "", scope = cleanScope)
    }

    fun consumeRequest(): SearchLaunchRequest? {
        val value = pending
        pending = null
        return value
    }

    fun consume(): String? = consumeRequest()?.term?.takeIf { it.isNotBlank() }
}
