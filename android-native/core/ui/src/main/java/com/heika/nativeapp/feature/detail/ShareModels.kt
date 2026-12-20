package com.heika.nativeapp.feature.detail

data class ShareContact(
    val id: String,
    val nickname: String,
    val avatar: String?,
    val conversationId: String?,
    val verified: Boolean,
    val canMessage: Boolean,
)

data class ShareTargetResult(val peerId: String, val ok: Boolean, val error: String?)

data class ShareUiState(
    val loading: Boolean = false,
    val contacts: List<ShareContact> = emptyList(),
    val sending: Boolean = false,
    val results: List<ShareTargetResult> = emptyList(),
    val notice: String? = null,
)
