package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.data.AppAcquireResult
import com.heika.nativeapp.data.AppCollectionItem
import com.heika.nativeapp.data.AppDetail
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.ui.HeikaNoticeBus
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AppDetailState(
    val loading: Boolean = true,
    val slug: String = "",
    val detail: AppDetail? = null,
    val subscribed: Boolean = false,
    val installLater: Boolean = false,
    val acquireSheetOpen: Boolean = false,
    val acquiring: Boolean = false,
    val acquireResult: AppAcquireResult? = null,
    val reviewRating: Int = 5,
    val reviewBody: String = "",
    val reviewSmoothness: Int = 5,
    val reviewDesign: Int = 5,
    val reviewValue: Int = 5,
    val editingReview: Boolean = false,
    val reviewBusy: Boolean = false,
    val collectionsOpen: Boolean = false,
    val collections: List<AppCollectionItem> = emptyList(),
    val collectionsBusy: Boolean = false,
    val moreMenuOpen: Boolean = false,
    val claimDialogOpen: Boolean = false,
    val reportDialogOpen: Boolean = false,
    val betaDialogOpen: Boolean = false,
    val previewImageUrl: String? = null,
    val error: String? = null,
)

@HiltViewModel
class AppDetailViewModel @Inject constructor(
    private val repo: AppsRepository,
    private val local: AppsLocalState,
) : ViewModel() {
    private val _state = MutableStateFlow(AppDetailState())
    val state: StateFlow<AppDetailState> = _state.asStateFlow()

    fun load(slug: String) {
        if (slug.isBlank()) return
        val cacheKey = "detail_$slug"
        viewModelScope.launch(HeikaCoroutineGuard) {
            val cached = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                local.readCachedJson(cacheKey)?.let(repo::parseAppDetailJson)
            }
            val sameLoaded = _state.value.detail?.app?.slug == slug
            val hasImmediate = sameLoaded || cached != null
            _state.update {
                val activeDetail = if (sameLoaded) it.detail else cached
                val my = activeDetail?.myReview
                it.copy(
                    loading = !hasImmediate,
                    slug = slug,
                    detail = activeDetail ?: it.detail,
                    reviewRating = my?.rating ?: it.reviewRating,
                    reviewBody = my?.body ?: it.reviewBody,
                    installLater = slug in local.installLaterSlugs(),
                    error = null,
                )
            }
            runCatching { repo.detail(slug, onRawJson = { raw -> local.writeCachedJson(cacheKey, raw) }) }
                .onSuccess { res ->
                    local.recordViewed(
                        slug = res.app.slug,
                        name = res.app.name,
                        tagline = res.app.tagline,
                        iconUrl = res.app.iconUrl,
                        categoryName = res.app.category?.name ?: HeikaLocale.t("独立应用"),
                    )
                    _state.update {
                        val my = res.myReview
                        it.copy(
                            loading = false,
                            detail = res,
                            reviewRating = my?.rating ?: 5,
                            reviewBody = my?.body.orEmpty(),
                            reviewSmoothness = my?.smoothness ?: 5,
                            reviewDesign = my?.design ?: 5,
                            reviewValue = my?.value ?: 5,
                            editingReview = false,
                            error = null,
                        )
                    }
                    runCatching { repo.subscriptions() }.onSuccess { (slugs, _) ->
                        _state.update { it.copy(subscribed = res.app.slug in slugs) }
                    }
                }
                .onFailure { err ->
                    if (!hasImmediate) {
                        _state.update { it.copy(loading = false, error = err.message ?: HeikaLocale.t("应用详情加载失败")) }
                    }
                }
        }
    }

    fun toggleFavorite() {
        val d = _state.value.detail ?: return
        val next = !d.favorited
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.favorite(d.app.slug, next) }
                .onSuccess {
                    _state.update {
                        it.copy(
                            detail = d.copy(favorited = next),
                            subscribed = if (next) true else it.subscribed,
                        )
                    }
                    HeikaNoticeBus.show(if (next) HeikaLocale.t("已收藏并默认开启更新提醒") else HeikaLocale.t("已取消收藏"))
                }
                .onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("操作失败")) }
        }
    }

    fun toggleInstallLater() {
        val app = _state.value.detail?.app ?: return
        val added = local.toggleInstallLater(app.slug, app.name, app.tagline, app.iconUrl)
        _state.update { it.copy(installLater = added) }
        HeikaNoticeBus.show(if (added) HeikaLocale.t("已加入稍后安装") else HeikaLocale.t("已从稍后安装移除"))
    }

    fun toggleSubscription() {
        val slug = _state.value.detail?.app?.slug ?: return
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.toggleSubscription(slug) }
                .onSuccess { sub ->
                    _state.update { it.copy(subscribed = sub) }
                    HeikaNoticeBus.show(if (sub) HeikaLocale.t("已订阅版本更新提醒") else HeikaLocale.t("已取消更新提醒"))
                }
                .onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("操作失败")) }
        }
    }

    fun setAcquireSheetOpen(open: Boolean) = _state.update { it.copy(acquireSheetOpen = open, acquireResult = null) }
    fun setMoreMenuOpen(open: Boolean) = _state.update { it.copy(moreMenuOpen = open) }
    fun setClaimDialogOpen(open: Boolean) = _state.update { it.copy(claimDialogOpen = open) }
    fun setReportDialogOpen(open: Boolean) = _state.update { it.copy(reportDialogOpen = open) }
    fun setBetaDialogOpen(open: Boolean) = _state.update { it.copy(betaDialogOpen = open) }
    fun setPreviewImageUrl(url: String?) = _state.update { it.copy(previewImageUrl = url) }
    fun setReviewRating(rating: Int) = _state.update { it.copy(reviewRating = rating.coerceIn(1, 5)) }
    fun setReviewBody(body: String) = _state.update { it.copy(reviewBody = body) }
    fun setReviewSmoothness(score: Int) = _state.update { it.copy(reviewSmoothness = score.coerceIn(1, 5)) }
    fun setReviewDesign(score: Int) = _state.update { it.copy(reviewDesign = score.coerceIn(1, 5)) }
    fun setReviewValue(score: Int) = _state.update { it.copy(reviewValue = score.coerceIn(1, 5)) }

    /** 进入编辑：已有评价时回填维度分，未评价时从 5 星起步。 */
    fun openReviewEditor() {
        _state.update { s ->
            val my = s.detail?.myReview
            if (my != null) {
                s.copy(
                    editingReview = true,
                    reviewRating = my.rating.coerceIn(1, 5),
                    reviewBody = my.body,
                    reviewSmoothness = my.smoothness ?: 5,
                    reviewDesign = my.design ?: 5,
                    reviewValue = my.value ?: 5,
                )
            } else {
                s.copy(editingReview = true, reviewRating = 5, reviewBody = "", reviewSmoothness = 5, reviewDesign = 5, reviewValue = 5)
            }
        }
    }

    fun cancelReviewEditor() {
        _state.update { s ->
            val my = s.detail?.myReview
            if (my != null) {
                s.copy(
                    editingReview = false,
                    reviewRating = my.rating.coerceIn(1, 5),
                    reviewBody = my.body,
                    reviewSmoothness = my.smoothness ?: 5,
                    reviewDesign = my.design ?: 5,
                    reviewValue = my.value ?: 5,
                )
            } else {
                s.copy(editingReview = false, reviewRating = 5, reviewBody = "", reviewSmoothness = 5, reviewDesign = 5, reviewValue = 5)
            }
        }
    }

    fun acquireChannel(channelId: String, onReady: (AppAcquireResult) -> Unit) {
        val slug = _state.value.detail?.app?.slug ?: return
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(acquiring = true) }
            runCatching { repo.acquire(slug, channelId) }
                .onSuccess { res ->
                    local.markAcquired(slug)
                    _state.update { it.copy(acquiring = false, acquireResult = res) }
                    onReady(res)
                }
                .onFailure { err ->
                    _state.update { it.copy(acquiring = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("获取失败"))
                }
        }
    }

    fun submitReview() {
        val d = _state.value.detail ?: return
        val body = _state.value.reviewBody.trim()
        if (body.length < 2) {
            HeikaNoticeBus.show(HeikaLocale.t("评价内容至少 2 个字"))
            return
        }
        val latestVer = d.app.versions.firstOrNull { it.latest }?.name ?: d.app.versions.firstOrNull()?.name.orEmpty()
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(reviewBusy = true) }
            val s = _state.value
            runCatching {
                repo.review(
                    slug = d.app.slug,
                    rating = s.reviewRating,
                    body = body,
                    versionName = latestVer,
                    smoothness = s.reviewSmoothness,
                    design = s.reviewDesign,
                    value = s.reviewValue,
                )
            }
                .onSuccess {
                    _state.update { it.copy(reviewBusy = false, editingReview = false) }
                    HeikaNoticeBus.show(if (d.myReview != null) HeikaLocale.t("评价已更新") else HeikaLocale.t("评价已发布"))
                    load(d.app.slug)
                }
                .onFailure { err ->
                    _state.update { it.copy(reviewBusy = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("评价失败"))
                }
        }
    }

    fun deleteReview() {
        val d = _state.value.detail ?: return
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.deleteReview(d.app.slug) }
                .onSuccess {
                    HeikaNoticeBus.show(HeikaLocale.t("评价已删除"))
                    load(d.app.slug)
                }
                .onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("删除失败")) }
        }
    }

    fun toggleReviewLike(reviewId: String) {
        val d = _state.value.detail ?: return
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.toggleReviewLike(d.app.slug, reviewId) }
                .onSuccess { (liked, likeCount) ->
                    _state.update { s ->
                        val cur = s.detail ?: return@update s
                        val nextReviews = cur.reviews.map { r ->
                            if (r.id == reviewId) r.copy(likedByMe = liked, likeCount = likeCount) else r
                        }
                        val nextMy = cur.myReview?.let { m ->
                            if (m.id == reviewId) m.copy(likedByMe = liked, likeCount = likeCount) else m
                        }
                        s.copy(detail = cur.copy(reviews = nextReviews, myReview = nextMy))
                    }
                }
                .onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("请先登录后点赞")) }
        }
    }

    fun submitReport(reason: String) {
        val slug = _state.value.detail?.app?.slug ?: return
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.report(slug, reason) }
                .onSuccess {
                    _state.update { it.copy(reportDialogOpen = false) }
                    HeikaNoticeBus.show(HeikaLocale.t("举报已提交审核"))
                }
                .onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("提交失败")) }
        }
    }

    fun submitClaim(reason: String, proofUrl: String) {
        val slug = _state.value.detail?.app?.slug ?: return
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.claimOwnership(slug, reason, proofUrl) }
                .onSuccess {
                    _state.update { it.copy(claimDialogOpen = false) }
                    HeikaNoticeBus.show(HeikaLocale.t("认领申请已提交"))
                }
                .onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("提交失败")) }
        }
    }

    fun redeemBeta(code: String) {
        val appId = _state.value.detail?.app?.id ?: return
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.redeemBetaCode(appId, code) }
                .onSuccess {
                    _state.update { it.copy(betaDialogOpen = false) }
                    HeikaNoticeBus.show(HeikaLocale.t("内测码兑换成功"))
                }
                .onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("兑换失败")) }
        }
    }

    fun openCollections() {
        _state.update { it.copy(collectionsOpen = true) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.collections() }.onSuccess { list ->
                _state.update { it.copy(collections = list) }
            }
        }
    }

    fun closeCollections() = _state.update { it.copy(collectionsOpen = false) }

    fun createCollection(title: String) {
        val slug = _state.value.detail?.app?.slug
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(collectionsBusy = true) }
            runCatching { repo.createCollection(title, appSlug = slug) }
                .onSuccess { list -> _state.update { it.copy(collections = list, collectionsBusy = false) } }
                .onFailure { _state.update { it.copy(collectionsBusy = false) } }
        }
    }

    fun toggleCollectionApp(collectionId: String, slug: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(collectionsBusy = true) }
            runCatching { repo.toggleCollectionApp(collectionId, slug) }
                .onSuccess { list -> _state.update { it.copy(collections = list, collectionsBusy = false) } }
                .onFailure { _state.update { it.copy(collectionsBusy = false) } }
        }
    }

    fun deleteCollection(id: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(collectionsBusy = true) }
            runCatching { repo.deleteCollection(id) }
                .onSuccess { list -> _state.update { it.copy(collections = list, collectionsBusy = false) } }
                .onFailure { _state.update { it.copy(collectionsBusy = false) } }
        }
    }
}
