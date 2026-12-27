package com.heika.nativeapp.feature.messages

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

internal data class ChatRiskDismissSnapshot(
    val dismissedAt: Long = 0L,
    val seenRiskIds: Set<String> = emptySet(),
    val riskCount: Int = 0,
)

/**
 * 私聊敏感风险提醒持久化快照（与 Web 严格一致）。
 * 按 conversationId 记录 { dismissedAt, seenRiskIds[], riskCount }，
 * 退出会话或重启 APP 后，仅针对新增的对方敏感消息重新提醒。
 */
internal object ChatRiskDismissStore {
    private const val PREFS_NAME = "heika_chat_risk_dismissed"

    fun load(context: Context, conversationId: String): ChatRiskDismissSnapshot {
        if (conversationId.isBlank()) return ChatRiskDismissSnapshot()
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(conversationId, null).orEmpty()
        if (raw.isBlank()) return ChatRiskDismissSnapshot()
        return runCatching {
            val json = JSONObject(raw)
            val arr = json.optJSONArray("seenRiskIds")
            val seen = buildSet {
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val id = arr.optString(i, "").trim()
                        if (id.isNotEmpty()) add(id)
                    }
                }
            }
            ChatRiskDismissSnapshot(
                dismissedAt = json.optLong("dismissedAt", 0L),
                seenRiskIds = seen,
                riskCount = json.optInt("riskCount", seen.size),
            )
        }.getOrDefault(ChatRiskDismissSnapshot())
    }

    fun save(
        context: Context,
        conversationId: String,
        seenRiskIds: Set<String>,
        riskCount: Int,
        dismissedAt: Long = System.currentTimeMillis(),
    ): ChatRiskDismissSnapshot {
        val snapshot = ChatRiskDismissSnapshot(
            dismissedAt = dismissedAt,
            seenRiskIds = seenRiskIds,
            riskCount = riskCount,
        )
        if (conversationId.isBlank()) return snapshot
        val payload = JSONObject().apply {
            put("dismissedAt", dismissedAt)
            put("seenRiskIds", JSONArray().apply {
                seenRiskIds.sorted().forEach { put(it) }
            })
            put("riskCount", riskCount)
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(conversationId, payload.toString())
            .apply()
        return snapshot
    }
}
