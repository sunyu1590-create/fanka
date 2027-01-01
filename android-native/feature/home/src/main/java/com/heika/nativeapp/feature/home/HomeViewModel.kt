package com.heika.nativeapp.feature.home

import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.db.DailyStateEntity
import dagger.hilt.android.lifecycle.HiltViewModel
import android.util.Log
import java.io.IOException
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import javax.inject.Inject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject

data class HomeUiState(
    val userId: String = GUEST_ID,
    val day: String = LocalDate.now().toString(),
    val candidateIds: List<Int> = emptyList(),
    val openedIds: List<Int> = emptyList(),
    val posts: Map<Int, HeikaPost> = emptyMap(),
    val allowance: Int = 5,
    val luckyBonus: Int = 0,
    val luckyRewardCardId: Int? = null,
    val luckyRewardAmount: Int = 0,
    /** 当前 24 小时周期剩余小时数（服务端 authoritative），0 表示无周期信息。 */
    val cycleHoursLeft: Int = 0,
    val loading: Boolean = true,
    val openingId: Int? = null,
    val error: String? = null,
    val notice: String? = null,
) {
    val remaining: Int get() = (allowance - openedIds.size).coerceAtLeast(0)
    companion object { const val GUEST_ID = "guest" }
}

@HiltViewModel
class HomeViewModel @Inject constructor(
    private val repository: HeikaRepository,
    private val auth: AuthRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(HomeUiState())
    val state = mutableState.asStateFlow()
    private val openMutex = Mutex()
    private val loadMutex = Mutex()
    private val flipRequestInFlight = AtomicBoolean(false)
    @Volatile private var lastSyncAt = 0L

    init {
        viewModelScope.launch(HeikaCoroutineGuard) {
            val session = auth.restore()
            load(session?.userId ?: HomeUiState.GUEST_ID)
            auth.session.drop(1).collect { changed ->
                val nextUser = changed?.userId ?: HomeUiState.GUEST_ID
                if (nextUser != mutableState.value.userId) {
                    val old = mutableState.value.userId
                    if (old != HomeUiState.GUEST_ID) repository.clearUserCache(old)
                    mutableState.value = HomeUiState(userId = nextUser, loading = true)
                    load(nextUser)
                }
            }
        }
    }

    fun reload() = viewModelScope.launch(HeikaCoroutineGuard) { load(mutableState.value.userId) }

    fun refreshIfStale() {
        if (System.currentTimeMillis() - lastSyncAt >= RESUME_REFRESH_INTERVAL_MS) reload()
    }

    // Do not block interactive flips behind slow background refreshes.
    private suspend fun load(userId: String) = loadMutex.withLock {
        loadLatest(userId)
    }

    private suspend fun loadLatest(userId: String) {
        lastSyncAt = System.currentTimeMillis()
        val requestId = UUID.randomUUID().toString()
        val startedAt = System.nanoTime()
        var contentRecoveryError: String? = null
        var day = LocalDate.now().toString()
        var local = repository.dailyState(userId, day)
        var candidates = local?.candidateIds?.split(',')?.mapNotNull(String::toIntOrNull).orEmpty()
        var opened = local?.openedIds?.split(',')?.mapNotNull(String::toIntOrNull).orEmpty()
        var posts = decodePosts(local?.openedPosts.orEmpty())
        var allowance = local?.allowance ?: 5
        var luckyBonus = local?.luckyBonus ?: 0
        var cycleHoursLeft = 0
        Log.i(TAG, "requestId=$requestId phase=restore_cache result=${if (local == null) "miss" else "hit"} opened=${opened.size} cachedContent=${posts.size}")
        mutableState.value = HomeUiState(
            userId = userId, day = day, candidateIds = candidates, openedIds = opened,
            posts = posts, allowance = allowance, luckyBonus = luckyBonus,
            cycleHoursLeft = cycleHoursLeft,
            loading = candidates.isEmpty(),
        )

        if (userId != HomeUiState.GUEST_ID) {
            val libraryResult = runCatching { repository.myLibraryState() }
            libraryResult.onSuccess { library ->
                val flipState = library.optJSONObject("dailyFlipState")
                val serverDay = flipState?.optString("localDate")?.takeIf { it.matches(Regex("\\d{4}-\\d{2}-\\d{2}")) }
                if (serverDay != null && serverDay != day) {
                    day = serverDay
                    local = repository.dailyState(userId, day)
                    candidates = local?.candidateIds?.split(',')?.mapNotNull(String::toIntOrNull).orEmpty()
                    opened = local?.openedIds?.split(',')?.mapNotNull(String::toIntOrNull).orEmpty()
                    posts = decodePosts(local?.openedPosts.orEmpty())
                }
                val bonus = flipState?.optInt("bonus")
                val fromServer = flipState?.optJSONArray("openedIds")?.let { ids ->
                    buildList { for (index in 0 until ids.length()) ids.optInt(index).takeIf { it > 0 }?.let(::add) }
                } ?: buildList {
                    // Backwards compatibility while an older API response is still in use.
                    val interactions = library.optJSONArray("interactions")
                    for (index in 0 until (interactions?.length() ?: 0)) {
                        val row = interactions?.optJSONObject(index) ?: continue
                        if (!row.optString("opened_at").startsWith(day)) continue
                        row.optJSONObject("posts")?.optInt("client_id")?.takeIf { it > 0 }?.let(::add)
                    }
                }
                if (flipState != null) {
                    luckyBonus = bonus?.coerceIn(0, 10) ?: 0
                    // 24 小时周期：服务端返回剩余秒数，向上取整到小时用于展示。
                    val secondsLeft = flipState.optInt("cycleSecondsRemaining", 0)
                    cycleHoursLeft = if (secondsLeft > 0) ((secondsLeft + 3599) / 3600).coerceIn(1, 24) else 0
                    allowance = flipState.optInt("allowance", DailyDeckLogic.allowanceFor(library.optJSONObject("profile")?.optString("membership_tier")) + luckyBonus)
                    opened = fromServer.distinct()
                } else {
                    allowance = DailyDeckLogic.allowanceFor(library.optJSONObject("profile")?.optString("membership_tier")) + luckyBonus
                    opened = (opened + fromServer).distinct().take(allowance + 10)
                }
                candidates = (fromServer + candidates).distinct()
            }
            libraryResult.onFailure {
                Log.w(TAG, "requestId=$requestId phase=sync_daily_state elapsedMs=${elapsedMs(startedAt)} result=error type=${errorType(it)}")
                if (posts.isEmpty()) mutableState.value = mutableState.value.copy(error = HeikaLocale.t("翻卡状态暂时无法同步，请检查网络后重试"))
            }
        }

        if (candidates.size < 50) {
            runCatching { repository.publicCardIds() }
                .onSuccess { ids ->
                    val ranked = DailyDeckLogic.preserveCandidateOrder(ids)
                    candidates = (candidates + ranked).distinct().take(50)
                }
                .onFailure {
                    Log.w(TAG, "requestId=$requestId phase=load_candidates elapsedMs=${elapsedMs(startedAt)} result=error type=${errorType(it)}")
                    if (posts.isEmpty()) mutableState.value = mutableState.value.copy(error = HeikaLocale.t("卡片列表暂时无法加载，请重试"))
                }
        }
        if (opened.isNotEmpty()) {
            val contentStartedAt = System.nanoTime()
            runCatching { repository.revealedCards(opened) }
                .onSuccess { fresh ->
                    posts = posts + fresh.associateBy(HeikaPost::id)
                    val missing = DailyDeckLogic.unresolvedOpenedIds(opened, posts.keys)
                    if (missing.isNotEmpty()) {
                        contentRecoveryError = "部分已翻开的内容暂时无法恢复，点击重试即可继续同步，不会重复扣减次数。"
                        Log.w(TAG, "requestId=$requestId phase=recover_opened_content elapsedMs=${elapsedMs(contentStartedAt)} result=partial missing=${missing.size}")
                    } else {
                        Log.i(TAG, "requestId=$requestId phase=recover_opened_content elapsedMs=${elapsedMs(contentStartedAt)} result=ok count=${fresh.size}")
                    }
                }
                .onFailure {
                    contentRecoveryError = "已翻开的内容暂时无法恢复，点击重试即可继续同步，不会重复扣减次数。"
                    Log.w(TAG, "requestId=$requestId phase=recover_opened_content elapsedMs=${elapsedMs(contentStartedAt)} result=error type=${errorType(it)}")
                }
        }
        val activeUserId = runCatching { auth.restore()?.userId ?: HomeUiState.GUEST_ID }.getOrDefault(userId)
        if (activeUserId != userId) return
        val prev = mutableState.value
        val mergedOpened = (opened + prev.openedIds).distinct()
        val mergedPosts = prev.posts + posts
        mutableState.value = HomeUiState(
            userId = userId,
            day = day,
            candidateIds = candidates,
            openedIds = if (prev.userId == userId) mergedOpened else opened,
            posts = if (prev.userId == userId) mergedPosts else posts,
            allowance = allowance,
            luckyBonus = luckyBonus,
            cycleHoursLeft = cycleHoursLeft,
            loading = false,
            openingId = if (prev.userId == userId) prev.openingId else null,
            error = contentRecoveryError
                ?: if (candidates.isEmpty() && posts.isEmpty()) prev.error else null,
        )
        persist()
        Log.i(TAG, "requestId=$requestId phase=load_daily_deck elapsedMs=${elapsedMs(startedAt)} candidates=${candidates.size} opened=${opened.size} cachedContent=${posts.size}")
    }

    fun flip(id: Int) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (!flipRequestInFlight.compareAndSet(false, true)) return@launch
        try {
            openMutex.withLock {
                val current = mutableState.value
                if (current.openingId != null || id in current.openedIds) return@withLock
                if (current.userId == HomeUiState.GUEST_ID && current.openedIds.size >= current.allowance) {
                    mutableState.value = current.copy(notice = HeikaLocale.t("今天的翻卡次数已用完，已解锁内容仍可查看"))
                    return@withLock
                }
                val requestId = UUID.randomUUID().toString()
                val startedAt = System.nanoTime()
                mutableState.value = current.copy(openingId = id, error = null, notice = null)
                runCatching { withTimeout(FLIP_TIMEOUT_MS) { confirmFlip(current, id, requestId) } }
                    .onSuccess { confirmed ->
                        Log.i(TAG, "requestId=$requestId phase=confirm_flip elapsedMs=${elapsedMs(startedAt)} result=ok")
                        val latest = mutableState.value
                        if (latest.userId != current.userId || latest.day != current.day || latest.openingId != id) return@onSuccess
                        val updatedDay = confirmed.localDate ?: current.day
                        val extra = confirmed.bonusAwarded
                        val opened = confirmed.openedIds ?: (latest.openedIds + id).distinct()
                        val bonus = confirmed.bonusTotal ?: (latest.luckyBonus + extra).coerceAtMost(10)
                        val allowance = confirmed.allowance ?: (latest.allowance + extra)
                        mutableState.value = latest.copy(
                            day = updatedDay,
                            openingId = null,
                            openedIds = opened,
                            posts = latest.posts + (id to confirmed.post),
                            luckyBonus = bonus,
                            allowance = allowance,
                            luckyRewardCardId = if (extra > 0) id else null,
                            luckyRewardAmount = if (extra > 0) extra else 0,
                            notice = if (extra > 0) HeikaLocale.t("幸运加成 +$extra 次") else null,
                        )
                        if (extra > 0) {
                            viewModelScope.launch {
                                kotlinx.coroutines.delay(3_200L)
                                val cur = mutableState.value
                                if (cur.luckyRewardCardId == id) {
                                    mutableState.value = cur.copy(luckyRewardCardId = null, luckyRewardAmount = 0)
                                }
                            }
                        }
                        persist()
                    }
                    .onFailure { error ->
                        Log.w(TAG, "requestId=$requestId phase=confirm_flip elapsedMs=${elapsedMs(startedAt)} result=error type=${errorType(error)}")
                        val latest = mutableState.value
                        if (latest.userId != current.userId || latest.openingId != id) return@onFailure
                        val friendlyError = when {
                            error is TimeoutCancellationException -> HeikaLocale.t("翻卡请求超时，请检查网络连接后重试")
                            error.message?.contains("401") == true -> HeikaLocale.t("登录状态已失效，请重新登录后再翻卡")
                            error.message?.contains("409") == true || error.message?.contains("次数已用完") == true ->
                                error.message?.take(120) ?: HeikaLocale.t("本周期翻卡次数已用完")
                            error.message?.contains("404") == true -> HeikaLocale.t("该卡片暂不可用，请换一张尝试")
                            else -> error.message?.take(120)?.takeIf { it.isNotBlank() } ?: HeikaLocale.t("卡片暂时无法翻开，请检查网络后重试")
                        }
                        mutableState.value = latest.copy(
                            openingId = null,
                            error = friendlyError,
                        )
                        // The server may have committed before a timeout. Re-read its
                        // authoritative state; if still not opened, preserve the failure reason
                        // so the card overlay never stalls on a spinner.
                        if (current.userId != HomeUiState.GUEST_ID) {
                            val reconcile = runCatching { withTimeout(RECONCILE_TIMEOUT_MS) { loadLatest(current.userId) } }
                            reconcile.onSuccess {
                                val after = mutableState.value
                                if (after.userId == current.userId && id !in after.openedIds && after.error == null) {
                                    mutableState.value = after.copy(error = friendlyError)
                                }
                            }.onFailure { recoveryError ->
                                val state = mutableState.value
                                if (state.userId == current.userId) {
                                    mutableState.value = state.copy(error = friendlyError)
                                }
                                Log.w(TAG, "requestId=$requestId phase=reconcile_flip elapsedMs=${elapsedMs(startedAt)} result=error type=${errorType(recoveryError)}")
                            }
                        }
                    }
            }
        } finally {
            flipRequestInFlight.set(false)
        }
    }

    private suspend fun confirmFlip(current: HomeUiState, id: Int, requestId: String): FlipConfirmation {
        if (current.userId == HomeUiState.GUEST_ID) {
            val post = repository.revealCard(id)
            if (post.id != id) throw IOException(HeikaLocale.t("返回的卡片与所选卡片不一致"))
            val extra = if (current.luckyBonus >= 10) 0 else DailyDeckLogic.luckyBonusFor(kotlin.random.Random.nextDouble()).coerceAtMost(10 - current.luckyBonus)
            return FlipConfirmation(post = post, bonusAwarded = extra, bonusTotal = current.luckyBonus + extra, allowance = current.allowance + extra)
        }
        if (auth.current()?.userId != current.userId) throw IOException(HeikaLocale.t("账号已切换，请重新加载首页"))
        val payload = repository.confirmDailyFlip(id, current.day, requestId)
        val postJson = payload.optJSONObject("post") ?: throw IOException("翻卡内容暂不可用，请重试")
        val post = HeikaPost.from(postJson)
        if (post.id != id) throw IOException(HeikaLocale.t("返回的卡片与所选卡片不一致"))
        val state = payload.optJSONObject("flipState")
        val serverOpenedIds = state?.optJSONArray("openedIds")?.let { ids ->
            buildList<Int> {
                for (index in 0 until ids.length()) {
                    val openedId = ids.optInt(index)
                    if (openedId > 0) add(openedId)
                }
            }
        }.orEmpty()
        val openedIds = if (serverOpenedIds.isNotEmpty()) {
            (serverOpenedIds + id).distinct()
        } else {
            (current.openedIds + id).distinct()
        }
        val localDate = state?.optString("localDate")
            ?.takeIf { it.matches(Regex("\\d{4}-\\d{2}-\\d{2}")) }
            ?: current.day
        val isUnlimited = state?.optBoolean("isUnlimited", false) == true
        val resolvedAllowance = when {
            state == null -> current.allowance
            isUnlimited || state.isNull("allowance") -> current.allowance.coerceAtLeast(999)
            else -> state.optInt("allowance", current.allowance).takeIf { it >= 0 } ?: current.allowance
        }
        return FlipConfirmation(
            post = post,
            localDate = localDate,
            openedIds = openedIds,
            bonusAwarded = if (state?.optBoolean("idempotent") == true) 0 else (state?.optInt("bonusAwarded") ?: 0).coerceIn(0, 10),
            bonusTotal = (state?.optInt("bonus") ?: current.luckyBonus).coerceIn(0, 10),
            allowance = resolvedAllowance,
        )
    }

    private data class FlipConfirmation(
        val post: HeikaPost,
        val localDate: String? = null,
        val openedIds: List<Int>? = null,
        val bonusAwarded: Int,
        val bonusTotal: Int? = null,
        val allowance: Int? = null,
    )

    fun clearMessages() { mutableState.value = mutableState.value.copy(error = null, notice = null) }

    private suspend fun persist() = withContext(Dispatchers.IO) {
        val current = mutableState.value
        runCatching {
            repository.saveDailyState(
                DailyStateEntity(
                    userId = current.userId,
                    day = current.day,
                    candidateIds = current.candidateIds.joinToString(","),
                    openedIds = current.openedIds.joinToString(","),
                    openedPosts = JSONObject().apply {
                        current.posts.filterKeys { it in current.openedIds }.forEach { (id, post) -> put(id.toString(), JSONObject(post.rawJson)) }
                    }.toString(),
                    allowance = current.allowance,
                    luckyBonus = current.luckyBonus,
                    cachedAt = System.currentTimeMillis(),
                ),
            )
        }
    }

    private fun decodePosts(source: String): Map<Int, HeikaPost> = runCatching {
        val json = JSONObject(source)
        buildMap {
            val keys = json.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                val post = json.optJSONObject(key) ?: continue
                val value = HeikaPost.from(post)
                put(value.id, value)
            }
        }
    }.getOrDefault(emptyMap())

    private fun elapsedMs(startedAt: Long): Long = (System.nanoTime() - startedAt) / 1_000_000L

    private fun errorType(error: Throwable): String =
        Regex("HTTP (\\d{3})").find(error.message.orEmpty())?.groupValues?.getOrNull(1)
            ?.let { "http_$it" }
            ?: error.javaClass.simpleName.take(48)

    private companion object {
        const val TAG = "HeikaDailyDeck"
        const val RESUME_REFRESH_INTERVAL_MS = 60_000L
        const val FLIP_TIMEOUT_MS = 12_000L
        const val RECONCILE_TIMEOUT_MS = 8_000L
    }

}
