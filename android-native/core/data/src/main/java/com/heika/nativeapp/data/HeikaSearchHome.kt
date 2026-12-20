package com.heika.nativeapp.data

import org.json.JSONObject

/** 搜索首页「黑卡热搜」的一条词条；推荐态没有真实人数时 users 为 0。 */
data class HeikaTrendingTerm(
    val term: String,
    val count: Int = 0,
    val users: Int = 0,
)

data class HeikaSearchTrending(
    val mode: String = "recommended",
    val items: List<HeikaTrendingTerm> = emptyList(),
    val reason: String? = null,
) {
    val isHot: Boolean get() = mode == "hot"

    companion object {
        fun from(json: JSONObject): HeikaSearchTrending {
            val array = json.optJSONArray("items")
            val items = (0 until (array?.length() ?: 0)).mapNotNull { index ->
                val row = array?.optJSONObject(index) ?: return@mapNotNull null
                val term = row.optString("term").trim()
                if (term.isBlank()) null else HeikaTrendingTerm(
                    term = term,
                    count = row.optInt("count"),
                    users = row.optInt("users"),
                )
            }
            return HeikaSearchTrending(
                mode = json.optString("mode", "recommended").ifBlank { "recommended" },
                items = items,
                reason = json.optString("reason").takeIf(String::isNotBlank),
            )
        }
    }
}
