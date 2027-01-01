package com.heika.nativeapp.data

import android.content.Context
import android.net.Uri
import com.heika.nativeapp.core.data.BuildConfig
import com.heika.nativeapp.auth.AuthRepository
import java.io.File
import java.io.IOException
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.ResponseBody
import okio.Buffer
import okio.BufferedSink
import okio.ForwardingSink
import okio.buffer
import org.json.JSONArray
import org.json.JSONObject
import retrofit2.Response

/** HEIKA APPS 应用中心数据层，复用网页端 /api/v1/apps 系列接口。 */
data class AppCategory(val id: String, val slug: String, val name: String)

data class AppDeveloper(
    val id: String,
    val slug: String,
    val name: String,
    val bio: String = "",
    val avatarUrl: String? = null,
    val websiteUrl: String? = null,
    val verified: Boolean = false,
)

data class AppChannel(
    val id: String,
    val type: String,
    val label: String,
    val url: String?,
    val fileId: String? = null,
    val platforms: List<String> = emptyList(),
    val requiresEntitlementKey: String? = null,
    val available: Boolean = true,
    val fileName: String? = null,
    val sizeBytes: Long = 0L,
    val sha256: String? = null,
)

data class AppVersion(
    val id: String,
    val name: String,
    val code: Int,
    val changelog: String,
    val minOs: String = "",
    val architectures: List<String> = emptyList(),
    val status: String = "active",
    val latest: Boolean = false,
    val createdAt: String = "",
)

data class AppMatchMeta(
    val field: String = "",
    val snippet: String? = null,
    val highlightTerm: String? = null,
)

data class AppSearchFacets(
    val category: Map<String, Int> = emptyMap(),
    val pricing: Map<String, Int> = emptyMap(),
    val platform: Map<String, Int> = emptyMap(),
    val channel: Map<String, Int> = emptyMap(),
    val openSource: Int = 0,
)

data class AppSuggestApp(
    val id: String,
    val slug: String,
    val name: String,
    val tagline: String,
    val iconUrl: String?,
    val categoryName: String? = null,
    val openSource: Boolean = false,
    val priceCoins: Int = 0,
)

data class AppSuggestCategory(
    val slug: String,
    val name: String,
    val count: Int,
)

data class AppSuggestResult(
    val hotKeywords: List<String> = emptyList(),
    val hotCategories: List<AppSuggestCategory> = emptyList(),
    val directApps: List<AppSuggestApp> = emptyList(),
    val keywords: List<String> = emptyList(),
)

data class HeikaAppItem(
    val id: String,
    val slug: String,
    val name: String,
    val tagline: String,
    val description: String,
    val iconUrl: String?,
    val coverUrl: String?,
    val screenshots: List<String>,
    val videoUrl: String? = null,
    val features: List<String>,
    val privacySummary: String = "",
    val permissions: List<String>,
    val sourceType: String = "original",
    val originalAuthor: String? = null,
    val originalUrl: String? = null,
    val repostCommitmentAcceptedAt: String? = null,
    val createdAt: String? = null,
    val license: String? = null,
    val pricingType: String,
    val priceCoins: Int,
    val openSource: Boolean,
    val featured: Boolean,
    val rating: Double,
    val ratingCount: Int,
    val viewCount: Int = 0,
    val acquisitions: Int,
    val favorites: Int,
    val category: AppCategory?,
    val developer: AppDeveloper?,
    val channels: List<AppChannel>,
    val versions: List<AppVersion>,
    val updatedAt: String = "",
    val matchMeta: AppMatchMeta? = null,
)

data class AppSection(val key: String, val title: String, val subtitle: String, val items: List<HeikaAppItem>)

data class AppCategoryHeader(
    val title: String = "本周精选",
    val subtitle: String = "编辑推荐",
    val isCategoryView: Boolean = false,
)

data class AppStoryPreviewApp(
    val id: String,
    val slug: String,
    val name: String,
    val iconUrl: String?,
)

data class AppStoryCard(
    val key: String,
    val kicker: String,
    val title: String,
    val subtitle: String,
    val coverUrl: String?,
    val accent: String,
    val insertAfter: String,
    val itemCount: Int,
    val previewApps: List<AppStoryPreviewApp>,
)

data class AppStoryDetail(
    val key: String,
    val kicker: String,
    val title: String,
    val subtitle: String,
    val coverUrl: String?,
    val accent: String,
    val itemCount: Int,
    val items: List<HeikaAppItem>,
)

data class AppsGuestQuota(
    val used: Int = 0,
    val limit: Int = 2,
    val remaining: Int = 2,
    val listCapped: Boolean = false,
)

data class AppsHome(
    val enabled: Boolean = true,
    val categories: List<AppCategory>,
    val categoryHeader: AppCategoryHeader = AppCategoryHeader(),
    val stories: List<AppStoryCard> = emptyList(),
    val sections: List<AppSection>,
    val items: List<HeikaAppItem>,
    val total: Int,
    val guestQuota: AppsGuestQuota? = null,
    val unfilteredQueryTotal: Int = total,
    val facets: AppSearchFacets = AppSearchFacets(),
    val didYouMean: String? = null,
)

data class AppReview(
    val id: String,
    val userId: String,
    val rating: Int,
    val body: String,
    val version: String,
    val nickname: String,
    val createdAt: String,
    val smoothness: Int? = null,
    val design: Int? = null,
    val value: Int? = null,
    val updatedAt: String = "",
    val likeCount: Int = 0,
    val likedByMe: Boolean = false,
)

data class AppSubScores(
    val smoothness: Double? = null,
    val design: Double? = null,
    val value: Double? = null,
    val count: Int = 0,
)

data class LinkedPostBrief(
    val id: String,
    val clientId: String,
    val title: String,
    val channel: String,
    val createdAt: String,
)

data class LinkedAppStripItem(
    val appId: String,
    val available: Boolean,
    val slug: String,
    val name: String,
    val tagline: String,
    val iconUrl: String?,
    val priceCoins: Int,
)

data class PostLinkedAppItem(
    val id: String,
    val slug: String,
    val name: String,
    val tagline: String = "",
    val iconUrl: String? = null,
    val linked: Boolean = false,
    val available: Boolean = true,
)

data class PostLinkedAppsResult(
    val items: List<PostLinkedAppItem>,
    val linkedIds: List<String>,
)

data class AppDetail(
    val app: HeikaAppItem,
    val reviews: List<AppReview>,
    val ratingBreakdown: Map<Int, Int>,
    val related: List<HeikaAppItem>,
    val linkedPosts: List<LinkedPostBrief> = emptyList(),
    val myReview: AppReview?,
    val favorited: Boolean,
    val isTeam: Boolean = false,
    val subscoreAverages: AppSubScores? = null,
)

data class AppAcquireResult(
    val mode: String,
    val url: String,
    val fileName: String? = null,
    val sizeBytes: Long = 0L,
    val sha256: String? = null,
    val channelType: String = "",
)

data class AppCollectionItem(
    val id: String,
    val title: String,
    val description: String,
    val isPublic: Boolean,
    val appSlugs: List<String>,
    val updatedAt: String,
)

data class MonthlyTaskItem(
    val id: String,
    val title: String,
    val rewardCoins: Int,
    val progress: Int,
    val target: Int,
    val completed: Boolean,
    val href: String,
)

data class MonthlyReportData(
    val enabled: Boolean = true,
    val campaignId: String = "",
    val title: String = "",
    val subtitle: String = "",
    val monthLabel: String,
    val monthlyAcquisitions: Int,
    val monthlyReviews: Int,
    val earnedPotentialCoins: Int,
    val totalRewardCoins: Int,
    val tasks: List<MonthlyTaskItem>,
)

data class AcquisitionRecordItem(
    val id: String,
    val appId: String,
    val appName: String,
    val appSlug: String,
    val appIconUrl: String?,
    val channelType: String,
    val createdAt: String,
)

data class FavoriteAppRecord(
    val appId: String,
    val appName: String,
    val appSlug: String,
    val appIconUrl: String?,
    val tagline: String,
    val createdAt: String,
)

data class AcquisitionsData(
    val acquisitions: List<AcquisitionRecordItem>,
    val favorites: List<FavoriteAppRecord>,
    val entitlementsCount: Int,
)

data class DevAppRevision(
    val id: String,
    val revisionNumber: Int,
    val status: String,
    val name: String,
    val tagline: String,
    val description: String,
    val iconUrl: String?,
    val coverUrl: String?,
    val reviewNote: String?,
)

data class DevAppItem(
    val id: String,
    val slug: String,
    val status: String,
    val categoryId: String?,
    val pricingType: String,
    val isOpenSource: Boolean,
    val license: String?,
    val sourceType: String,
    val viewCount: Int,
    val acquisitionCount: Int,
    val favoriteCount: Int,
    val ratingAverage: Double,
    val latestRevision: DevAppRevision?,
    val versions: List<AppVersion>,
    val channels: List<AppChannel>,
    val originalUrl: String? = null,
)

data class DevTransferItem(
    val id: String,
    val appId: String,
    val appName: String,
    val appSlug: String,
    val direction: String,
    val status: String,
    val fromUserId: String,
    val fromNickname: String,
    val toUserId: String,
    val toNickname: String,
    val reason: String,
    val createdAt: String,
)

data class DevReviewNotification(
    val appId: String,
    val appName: String,
    val revisionNumber: Int,
    val status: String,
    val reviewNote: String?,
    val reviewedAt: String,
)

data class DevAnalyticsPoint(val date: String, val views: Int, val acquisitions: Int)

data class DevFunnelStats(
    val discoverViews: Int = 0,
    val detailVisits: Int = 0,
    val acquireClicks: Int = 0,
    val actualDownloads: Int = 0,
    val conversionRatePct: Double = 0.0,
)

data class DevVersionSummaryItem(
    val appId: String,
    val slug: String = "",
    val appName: String,
    val iconUrl: String? = null,
    val status: String = "",
    val latestVersion: String = "1.0.0",
    val versionCount: Int = 1,
    val acquisitions: Int = 0,
    val views: Int = 0,
)

data class DevPerAppVersion(
    val versionName: String,
    val isLatest: Boolean = false,
    val status: String = "active",
)

data class DevPerAppAnalytics(
    val series7d: List<DevAnalyticsPoint> = emptyList(),
    val series30d: List<DevAnalyticsPoint> = emptyList(),
    val funnel: DevFunnelStats = DevFunnelStats(),
    val versions: List<DevPerAppVersion> = emptyList(),
)

data class DevTeamMember(
    val userId: String,
    val role: String = "maintainer",
    val createdAt: String = "",
)

data class GithubConnectionPublic(
    val connected: Boolean = false,
    val tokenStatus: String = "none",
    val githubLogin: String? = null,
    val githubName: String? = null,
    val githubAvatarUrl: String? = null,
    val connectedAt: String? = null,
    val oauthConfigured: Boolean = true,
)

data class GithubSearchQuotaInfo(
    val tier: String = "guest",
    val used: Int = 0,
    val limit: Int? = null,
    val remaining: Int? = null,
    val guestSearchUsed: Int = 0,
    val guestSearchLimit: Int = 3,
    val canLiveSearch: Boolean = true,
    val requireLogin: Boolean = false,
    val requireGithubAuth: Boolean = false,
)

data class GithubLiveSearchItem(
    val repoKey: String,
    val fullName: String,
    val owner: String,
    val repoName: String,
    val htmlUrl: String,
    val homepage: String? = null,
    val description: String = "",
    val language: String? = null,
    val license: String? = null,
    val stars: Int = 0,
    val forks: Int = 0,
    val topics: List<String> = emptyList(),
    val pushedAt: String? = null,
    val aiTitle: String? = null,
    val aiTagline: String? = null,
    val aiCategory: String? = null,
    val hydrated: Boolean = false,
    val promotedSlug: String? = null,
    val status: String = "remote",
)

data class GithubLiveSearchResult(
    val items: List<GithubLiveSearchItem> = emptyList(),
    val quota: GithubSearchQuotaInfo? = null,
    val connection: GithubConnectionPublic? = null,
    val error: String? = null,
    val errorCode: String? = null,
)

data class GithubReleaseAsset(
    val name: String,
    val url: String,
    val sizeBytes: Long = 0L,
)

data class GithubReleaseEntry(
    val tagName: String,
    val versionName: String,
    val name: String,
    val publishedAt: String? = null,
    val body: String = "",
    val htmlUrl: String = "",
)

data class GithubHydratedRepo(
    val repoKey: String,
    val fullName: String,
    val owner: String,
    val repoName: String,
    val ownerAvatarUrl: String? = null,
    val htmlUrl: String,
    val homepage: String? = null,
    val language: String? = null,
    val license: String? = null,
    val stars: Int = 0,
    val forks: Int = 0,
    val openIssues: Int = 0,
    val topics: List<String> = emptyList(),
    val versionName: String = "latest",
    val releaseNotes: String = "",
    val releaseAssets: List<GithubReleaseAsset> = emptyList(),
    val recentReleases: List<GithubReleaseEntry> = emptyList(),
    val readmeImages: List<String> = emptyList(),
    val aiTitle: String = "",
    val aiTagline: String = "",
    val aiDescription: String = "",
    val aiFeatures: List<String> = emptyList(),
    val aiCategory: String = "",
    val aiTranslated: Boolean = false,
    val status: String = "cached",
    val heatScore: Int = 0,
    val uniqueViewers: Int = 0,
    val promotedSlug: String? = null,
)

data class DevUserProfile(
    val id: String = "",
    val nickname: String = "",
    val bio: String = "",
    val avatarUrl: String? = null,
    val coverUrl: String? = null,
    val blackCoins: Int = 0,
    val favoriteCount: Int = 0,
)

data class DevGrowthBriefing(
    val dateLabel: String = "",
    val yesterdayViews: Int = 0,
    val yesterdayAcquisitions: Int = 0,
    val viewsDeltaPct: Int = 0,
    val pendingReviewCount: Int = 0,
    val publishedCount: Int = 0,
)

data class DevTrafficPool(
    val currentTier: String = "冷启动池",
    val currentLevel: Int = 1,
    val nextTier: String? = null,
    val progressPct: Int = 0,
    val nextRequirement: String = "",
    val coldCount: Int = 0,
    val discoverCount: Int = 0,
    val featuredCount: Int = 0,
    val heroCount: Int = 0,
)

data class DevIncentiveItem(
    val id: String,
    val title: String,
    val desc: String,
    val rewardCoins: Int,
    val current: Int,
    val target: Int,
    val unlocked: Boolean,
    val claimed: Boolean,
)

data class DevActiveBoost(
    val id: String,
    val appId: String,
    val appName: String,
    val slug: String,
    val cardType: String,
    val startedAt: String,
    val expiresAt: String,
    val estimatedExposure: Int,
)

data class DevCuratedTopic(
    val id: String,
    val title: String,
    val tag: String,
    val desc: String,
    val rewardHint: String,
)

data class DevTopicSubmission(
    val id: String,
    val appId: String,
    val appName: String,
    val slug: String,
    val topicId: String,
    val topicTitle: String,
    val note: String,
    val status: String,
    val submittedAt: String,
)

data class DevGrowthHubData(
    val dailyBriefing: DevGrowthBriefing = DevGrowthBriefing(),
    val trafficPool: DevTrafficPool = DevTrafficPool(),
    val incentives: List<DevIncentiveItem> = emptyList(),
    val totalEarnedCoins: Int = 0,
    val claimableCount: Int = 0,
    val availableBoostCards: Int = 0,
    val checkedInToday: Boolean = false,
    val streakDays: Int = 0,
    val activeBoosts: List<DevActiveBoost> = emptyList(),
    val availableTopics: List<DevCuratedTopic> = emptyList(),
    val topicSubmissions: List<DevTopicSubmission> = emptyList(),
)

data class DeveloperWorkspaceData(
    val registered: Boolean,
    val developer: AppDeveloper? = null,
    val userProfile: DevUserProfile? = null,
    val role: String = "owner",
    val members: List<DevTeamMember> = emptyList(),
    val categories: List<AppCategory> = emptyList(),
    val apps: List<DevAppItem> = emptyList(),
    val transfers: List<DevTransferItem> = emptyList(),
    val reviewNotifications: List<DevReviewNotification> = emptyList(),
    val series7d: List<DevAnalyticsPoint> = emptyList(),
    val series30d: List<DevAnalyticsPoint> = emptyList(),
    val funnel: DevFunnelStats? = null,
    val versionSummary: List<DevVersionSummaryItem> = emptyList(),
    val perAppAnalytics: Map<String, DevPerAppAnalytics> = emptyMap(),
    val storageUsedBytes: Long = 0L,
    val storageQuotaBytes: Long = 2L * 1024L * 1024L * 1024L,
    val totalViews: Int = 0,
    val totalAcquisitions: Int = 0,
    val verificationStatus: String? = null,
    val growthHub: DevGrowthHubData? = null,
)

data class DeveloperProfileData(
    val developer: AppDeveloper,
    val apps: List<HeikaAppItem>,
)

data class BetaCodeItem(
    val code: String,
    val appName: String,
    val maxUses: Int,
    val usedCount: Int,
    val active: Boolean,
    val createdAt: String,
)

data class UnifiedAppSearchData(
    val apps: List<HeikaAppItem>,
    val developers: List<AppDeveloper>,
)

@Singleton
class AppsRepository @Inject constructor(
    private val api: HeikaApi,
    private val auth: AuthRepository,
) {
    suspend fun list(
        view: String = "home",
        query: String = "",
        category: String = "",
        pricing: String = "",
        openSource: Boolean = false,
        platforms: List<String> = emptyList(),
        channels: List<String> = emptyList(),
        sort: String = "latest",
        page: Int = 1,
        onRawJson: ((String) -> Unit)? = null,
    ): AppsHome = withContext(Dispatchers.IO) {
        val path = buildString {
            append("/api/v1/apps?view=").append(view).append("&page=").append(page).append("&limit=24")
            append("&sort=").append(encode(sort))
            if (query.isNotBlank()) append("&q=").append(encode(query))
            if (category.isNotBlank() && category != "all") append("&category=").append(encode(category))
            if (pricing.isNotBlank() && pricing != "all") append("&pricing=").append(encode(pricing))
            if (openSource) append("&openSource=1")
            if (platforms.isNotEmpty()) append("&platform=").append(encode(platforms.joinToString(",")))
            if (channels.isNotEmpty()) append("&channel=").append(encode(channels.joinToString(",")))
        }
        val data = request(path) ?: JSONObject()
        if (onRawJson != null && (data.optJSONArray("sections")?.length() ?: 0) + (data.optJSONArray("items")?.length() ?: 0) > 0) {
            runCatching { onRawJson(data.toString()) }
        }
        parseAppsHome(data)
    }

    fun parseAppsHomeJson(rawJson: String): AppsHome? = runCatching {
        if (rawJson.isBlank()) return null
        parseAppsHome(JSONObject(rawJson))
    }.getOrNull()

    private fun parseAppsHome(data: JSONObject): AppsHome {
        val gq = data.optJSONObject("guestQuota")
        val facetsJson = data.optJSONObject("facets")
        val parsedFacets = AppSearchFacets(
            category = jsonIntMap(facetsJson?.optJSONObject("category")),
            pricing = jsonIntMap(facetsJson?.optJSONObject("pricing")),
            platform = jsonIntMap(facetsJson?.optJSONObject("platform")),
            channel = jsonIntMap(facetsJson?.optJSONObject("channel")),
            openSource = facetsJson?.optInt("openSource", 0) ?: 0,
        )
        val totalCount = data.optInt("total")
        val headerObj = data.optJSONObject("categoryHeader")
        val parsedHeader = AppCategoryHeader(
            title = headerObj?.optString("title")?.takeIf(String::isNotBlank) ?: "本周精选",
            subtitle = headerObj?.optString("subtitle")?.takeIf(String::isNotBlank) ?: "编辑推荐",
            isCategoryView = headerObj?.optBoolean("isCategoryView", false) ?: false,
        )
        val parsedStories = data.optJSONArray("stories").jsonObjects().mapNotNull { row ->
            val key = row.optString("key").takeIf(String::isNotBlank) ?: return@mapNotNull null
            AppStoryCard(
                key = key,
                kicker = row.optString("kicker").ifBlank { "本周推荐" },
                title = row.optString("title"),
                subtitle = row.optString("subtitle"),
                coverUrl = resolveAppMediaUrl(row.optString("coverUrl")),
                accent = row.optString("accent").ifBlank { "#8E96A4" },
                insertAfter = row.optString("insertAfter").ifBlank { "trending" },
                itemCount = row.optInt("itemCount", 0),
                previewApps = row.optJSONArray("previewApps").jsonObjects().map { pa ->
                    AppStoryPreviewApp(
                        id = pa.optString("id"),
                        slug = pa.optString("slug"),
                        name = pa.optString("name"),
                        iconUrl = resolveAppMediaUrl(pa.optString("iconUrl")),
                    )
                },
            )
        }
        return AppsHome(
            enabled = data.optBoolean("enabled", true),
            categories = data.optJSONArray("categories").jsonObjects().map(::category),
            categoryHeader = parsedHeader,
            stories = parsedStories,
            sections = data.optJSONArray("sections").jsonObjects().map { row ->
                AppSection(
                    key = row.optString("section_key"),
                    title = row.optString("title"),
                    subtitle = row.optString("subtitle"),
                    items = row.optJSONArray("items").jsonObjects().map(::app),
                )
            },
            items = data.optJSONArray("items").jsonObjects().map(::app),
            total = totalCount,
            guestQuota = gq?.let {
                AppsGuestQuota(
                    used = it.optInt("appAcquireUsed", 0),
                    limit = it.optInt("appAcquireLimit", 2),
                    remaining = it.optInt("appAcquireRemaining", 2),
                    listCapped = it.optBoolean("listCapped", false),
                )
            },
            unfilteredQueryTotal = data.optInt("unfilteredQueryTotal", totalCount),
            facets = parsedFacets,
            didYouMean = data.optString("didYouMean").takeIf { it.isNotBlank() && it != "null" },
        )
    }

    suspend fun suggest(query: String = ""): AppSuggestResult = withContext(Dispatchers.IO) {
        val path = if (query.isBlank()) "/api/v1/apps/suggest" else "/api/v1/apps/suggest?q=${encode(query.trim())}"
        val data = request(path) ?: JSONObject()
        AppSuggestResult(
            hotKeywords = strings(data.optJSONArray("hotKeywords")),
            hotCategories = data.optJSONArray("hotCategories").jsonObjects().map {
                AppSuggestCategory(
                    slug = it.optString("slug"),
                    name = it.optString("name"),
                    count = it.optInt("count", 0),
                )
            },
            directApps = data.optJSONArray("directApps").jsonObjects().map {
                AppSuggestApp(
                    id = it.optString("id"),
                    slug = it.optString("slug"),
                    name = it.optString("name"),
                    tagline = it.optString("tagline"),
                    iconUrl = resolveAppMediaUrl(it.optString("iconUrl")),
                    categoryName = it.optString("categoryName").takeIf { s -> s.isNotBlank() && s != "null" },
                    openSource = it.optBoolean("isOpenSource"),
                    priceCoins = it.optInt("priceCoins", 0),
                )
            },
            keywords = strings(data.optJSONArray("keywords")),
        )
    }

    suspend fun detail(slug: String, onRawJson: ((String) -> Unit)? = null): AppDetail = withContext(Dispatchers.IO) {
        val data = request("/api/v1/apps/${encode(slug)}") ?: JSONObject()
        val parsed = parseAppDetail(data)
        if (onRawJson != null) {
            runCatching { onRawJson(data.toString()) }
        }
        parsed
    }

    fun parseAppDetailJson(rawJson: String): AppDetail? = runCatching {
        if (rawJson.isBlank()) return null
        parseAppDetail(JSONObject(rawJson))
    }.getOrNull()

    private fun parseAppDetail(data: JSONObject): AppDetail {
        val app = data.optJSONObject("app")?.let(::app) ?: throw IOException("应用不存在")
        val breakdown = data.optJSONObject("ratingBreakdown")
        val subscoreJson = data.optJSONObject("subscoreAverages")
        return AppDetail(
            app = app,
            reviews = data.optJSONArray("reviews").jsonObjects().map(::review),
            ratingBreakdown = (1..5).associateWith { breakdown?.optInt(it.toString()) ?: 0 },
            related = data.optJSONArray("relatedApps").jsonObjects().map(::app),
            linkedPosts = data.optJSONArray("linkedPosts").jsonObjects().map {
                LinkedPostBrief(
                    id = it.optString("id"),
                    clientId = it.optString("client_id"),
                    title = it.optString("title"),
                    channel = it.optString("channel"),
                    createdAt = it.optString("created_at"),
                )
            },
            myReview = data.optJSONObject("myReview")?.let(::review),
            favorited = data.optBoolean("favorited"),
            isTeam = data.optBoolean("isTeam"),
            subscoreAverages = subscoreJson?.let {
                AppSubScores(
                    smoothness = it.optDoubleOrNull("smoothness"),
                    design = it.optDoubleOrNull("design"),
                    value = it.optDoubleOrNull("value"),
                    count = it.optInt("count", 0),
                )
            },
        )
    }

    suspend fun favorite(slug: String, value: Boolean) {
        post(slug, JSONObject().put("action", "favorite").put("value", value))
    }

    suspend fun review(
        slug: String,
        rating: Int,
        body: String,
        versionName: String = "",
        smoothness: Int? = null,
        design: Int? = null,
        value: Int? = null,
    ) {
        val payload = JSONObject()
            .put("action", "review")
            .put("rating", rating)
            .put("body", body)
            .put("versionName", versionName)
        smoothness?.let { payload.put("smoothness", it) }
        design?.let { payload.put("design", it) }
        value?.let { payload.put("value", it) }
        post(slug, payload)
    }

    suspend fun deleteReview(slug: String) {
        post(slug, JSONObject().put("action", "delete_review"))
    }

    suspend fun toggleReviewLike(slug: String, reviewId: String): Pair<Boolean, Int> {
        val data = post(slug, JSONObject().put("action", "like_review").put("reviewId", reviewId))
        return data.optBoolean("liked") to data.optInt("likeCount")
    }

    suspend fun report(slug: String, reason: String) {
        post(slug, JSONObject().put("action", "report").put("reason", reason))
    }

    suspend fun claimOwnership(slug: String, reason: String, proofUrl: String) {
        post(slug, JSONObject().put("action", "claim_ownership").put("reason", reason).put("proofUrl", proofUrl))
    }

    suspend fun acquire(slug: String, channelId: String, platform: String = "android"): AppAcquireResult {
        val data = post(slug, JSONObject().put("action", "acquire").put("channelId", channelId).put("platform", platform))
        return AppAcquireResult(
            mode = data.optString("mode"),
            url = data.optString("url"),
            fileName = data.optString("fileName").takeIf { it.isNotBlank() && it != "null" },
            sizeBytes = data.optLong("sizeBytes"),
            sha256 = data.optString("sha256").takeIf { it.isNotBlank() && it != "null" },
            channelType = data.optString("channelType"),
        )
    }

    suspend fun linkedApps(postId: String): List<LinkedAppStripItem> = withContext(Dispatchers.IO) {
        if (postId.isBlank()) return@withContext emptyList()
        val data = request("/api/v1/apps/linked?postId=${encode(postId)}") ?: JSONObject()
        data.optJSONArray("items").jsonObjects().map {
            LinkedAppStripItem(
                appId = it.optString("appId"),
                available = it.optBoolean("available", true),
                slug = it.optString("slug"),
                name = it.optString("name"),
                tagline = it.optString("tagline"),
                iconUrl = resolveAppMediaUrl(it.optString("iconUrl")),
                priceCoins = it.optInt("priceCoins"),
            )
        }
    }

    suspend fun fetchLinkedApps(postId: String, query: String? = null): PostLinkedAppsResult = withContext(Dispatchers.IO) {
        if (postId.isBlank()) return@withContext PostLinkedAppsResult(emptyList(), emptyList())
        val qs = query?.trim()?.takeIf(String::isNotBlank)?.let { "?q=${encode(it)}" }.orEmpty()
        val data = request("/api/v1/posts/${encode(postId)}/linked-apps$qs") ?: JSONObject()
        val linkedIdSet = linkedSetOf<String>()
        strings(data.optJSONArray("linkedAppIds")).forEach(linkedIdSet::add)
        strings(data.optJSONArray("linkedIds")).forEach(linkedIdSet::add)
        val linkedArr = data.optJSONArray("linked") ?: data.optJSONArray("linkedApps")
        linkedArr.jsonObjects().forEach { obj ->
            obj.optString("appId").ifBlank { obj.optString("id") }.takeIf(String::isNotBlank)?.let(linkedIdSet::add)
        }
        val rawItems = data.optJSONArray("items") ?: data.optJSONArray("apps") ?: data.optJSONArray("candidates") ?: linkedArr
        val parsed = rawItems.jsonObjects().mapNotNull { row ->
            val id = row.optString("id").ifBlank { row.optString("appId") }.takeIf(String::isNotBlank) ?: return@mapNotNull null
            val isLinked = row.optBoolean("linked", false) || id in linkedIdSet
            if (isLinked) linkedIdSet.add(id)
            PostLinkedAppItem(
                id = id,
                slug = row.optString("slug"),
                name = row.optString("name").ifBlank { row.optString("slug").ifBlank { "应用" } },
                tagline = row.optString("tagline"),
                iconUrl = resolveAppMediaUrl(row.optString("iconUrl").ifBlank { row.optString("icon_url") }),
                linked = isLinked,
                available = row.optBoolean("available", true),
            )
        }
        val existingIds = parsed.mapTo(mutableSetOf()) { it.id }
        val extras = linkedArr.jsonObjects().mapNotNull { row ->
            val id = row.optString("id").ifBlank { row.optString("appId") }.takeIf { it.isNotBlank() && it !in existingIds } ?: return@mapNotNull null
            PostLinkedAppItem(
                id = id,
                slug = row.optString("slug"),
                name = row.optString("name").ifBlank { row.optString("slug").ifBlank { "应用" } },
                tagline = row.optString("tagline"),
                iconUrl = resolveAppMediaUrl(row.optString("iconUrl").ifBlank { row.optString("icon_url") }),
                linked = true,
                available = row.optBoolean("available", true),
            )
        }
        PostLinkedAppsResult(
            items = extras + parsed,
            linkedIds = linkedIdSet.toList(),
        )
    }

    suspend fun updateLinkedApps(postId: String, appIds: List<String>): List<String> = withContext(Dispatchers.IO) {
        if (postId.isBlank()) return@withContext emptyList()
        val deduped = appIds.filter(String::isNotBlank).distinct()
        val payload = JSONObject().put("appIds", JSONArray(deduped))
        val data = request("/api/v1/posts/${encode(postId)}/linked-apps", "PUT", payload) ?: JSONObject()
        val serverIds = strings(data.optJSONArray("linkedAppIds")).ifEmpty { strings(data.optJSONArray("appIds")) }
        if (serverIds.isNotEmpty()) serverIds else deduped
    }

    suspend fun searchUnified(query: String): UnifiedAppSearchData = withContext(Dispatchers.IO) {
        val data = runCatching { request("/api/v1/apps/search-unified?q=${encode(query)}") }.getOrNull() ?: JSONObject()
        val parsedApps = data.optJSONArray("apps").jsonObjects().map(::app)
        val apps = if (parsedApps.isNotEmpty() || query.isBlank()) {
            parsedApps
        } else {
            runCatching { list(view = "discover", query = query, page = 1).items }.getOrDefault(emptyList())
        }
        UnifiedAppSearchData(
            apps = apps,
            developers = data.optJSONArray("developers").jsonObjects().map {
                AppDeveloper(
                    id = it.optString("id"),
                    slug = it.optString("slug"),
                    name = it.optString("displayName").ifBlank { it.optString("display_name") },
                    bio = it.optString("bio"),
                    avatarUrl = it.optString("avatarUrl").ifBlank { it.optString("avatar_url") }.takeIf { s -> s.isNotBlank() && s != "null" },
                    verified = it.optBoolean("verified"),
                )
            },
        )
    }

    suspend fun developerProfile(slug: String): DeveloperProfileData = withContext(Dispatchers.IO) {
        val data = request("/api/v1/apps/developers/${encode(slug)}") ?: JSONObject()
        val devObj = data.optJSONObject("developer") ?: throw IOException("开发者主页不存在")
        DeveloperProfileData(
            developer = AppDeveloper(
                id = devObj.optString("id"),
                slug = devObj.optString("slug"),
                name = devObj.optString("displayName"),
                bio = devObj.optString("bio"),
                avatarUrl = devObj.optString("avatarUrl").takeIf { it.isNotBlank() && it != "null" },
                websiteUrl = devObj.optString("websiteUrl").takeIf { it.isNotBlank() && it != "null" },
                verified = devObj.optBoolean("verified"),
            ),
            apps = data.optJSONArray("apps").jsonObjects().map(::app),
        )
    }

    suspend fun collections(): List<AppCollectionItem> = withContext(Dispatchers.IO) {
        val data = request("/api/v1/apps/collections") ?: JSONObject()
        data.optJSONArray("items").jsonObjects().map(::collectionItem)
    }

    suspend fun createCollection(title: String, description: String = "", appSlug: String? = null): List<AppCollectionItem> = withContext(Dispatchers.IO) {
        val body = JSONObject().put("action", "create").put("title", title).put("description", description)
        if (!appSlug.isNullOrBlank()) body.put("appSlugs", JSONArray().put(appSlug))
        val data = request("/api/v1/apps/collections", "POST", body) ?: JSONObject()
        data.optJSONArray("items").jsonObjects().map(::collectionItem)
    }

    suspend fun toggleCollectionApp(collectionId: String, appSlug: String): List<AppCollectionItem> = withContext(Dispatchers.IO) {
        val body = JSONObject().put("action", "toggle_app").put("collectionId", collectionId).put("appSlug", appSlug)
        val data = request("/api/v1/apps/collections", "POST", body) ?: JSONObject()
        data.optJSONArray("items").jsonObjects().map(::collectionItem)
    }

    suspend fun deleteCollection(collectionId: String): List<AppCollectionItem> = withContext(Dispatchers.IO) {
        val body = JSONObject().put("action", "delete").put("collectionId", collectionId)
        val data = request("/api/v1/apps/collections", "POST", body) ?: JSONObject()
        data.optJSONArray("items").jsonObjects().map(::collectionItem)
    }

    suspend fun subscriptions(): Pair<Set<String>, Set<String>> = withContext(Dispatchers.IO) {
        val data = request("/api/v1/apps/subscriptions") ?: JSONObject()
        strings(data.optJSONArray("slugs")).toSet() to strings(data.optJSONArray("scheduledReminders")).toSet()
    }

    suspend fun toggleSubscription(slug: String, kind: String = "slugs"): Boolean = withContext(Dispatchers.IO) {
        val data = request("/api/v1/apps/subscriptions", "POST", JSONObject().put("slug", slug).put("kind", kind)) ?: JSONObject()
        data.optBoolean("subscribed")
    }

    suspend fun monthlyReport(): MonthlyReportData = withContext(Dispatchers.IO) {
        val data = request("/api/v1/apps/monthly-report") ?: JSONObject()
        MonthlyReportData(
            enabled = data.optBoolean("enabled", true),
            campaignId = data.optString("campaignId"),
            title = data.optString("title"),
            subtitle = data.optString("subtitle"),
            monthLabel = data.optString("monthLabel"),
            monthlyAcquisitions = data.optInt("monthlyAcquisitions"),
            monthlyReviews = data.optInt("monthlyReviews"),
            earnedPotentialCoins = data.optInt("earnedPotentialCoins"),
            totalRewardCoins = data.optInt("totalRewardCoins"),
            tasks = data.optJSONArray("tasks").jsonObjects().map {
                MonthlyTaskItem(
                    id = it.optString("id"),
                    title = it.optString("title"),
                    rewardCoins = it.optInt("rewardCoins"),
                    progress = it.optInt("progress"),
                    target = it.optInt("target", 1),
                    completed = it.optBoolean("completed"),
                    href = it.optString("href"),
                )
            },
        )
    }

    suspend fun acquisitionsData(): AcquisitionsData = withContext(Dispatchers.IO) {
        val data = request("/api/v1/apps/developer?view=acquisitions") ?: JSONObject()
        val acq = data.optJSONArray("acquisitions").jsonObjects().map {
            AcquisitionRecordItem(
                id = it.optString("id"),
                appId = it.optString("app_id"),
                appName = it.optString("appName").ifBlank { "应用" },
                appSlug = it.optString("appSlug"),
                appIconUrl = resolveAppMediaUrl(it.optString("appIconUrl")),
                channelType = it.optString("channel_type"),
                createdAt = it.optString("created_at"),
            )
        }
        val fav = data.optJSONArray("favorites").jsonObjects().map {
            FavoriteAppRecord(
                appId = it.optString("app_id"),
                appName = it.optString("appName").ifBlank { "应用" },
                appSlug = it.optString("appSlug"),
                appIconUrl = resolveAppMediaUrl(it.optString("appIconUrl")),
                tagline = it.optString("tagline"),
                createdAt = it.optString("created_at"),
            )
        }
        AcquisitionsData(
            acquisitions = acq,
            favorites = fav,
            entitlementsCount = data.optJSONArray("entitlements")?.length() ?: 0,
        )
    }

    suspend fun workspaceData(): DeveloperWorkspaceData = withContext(Dispatchers.IO) {
        val data = request("/api/v1/apps/developer?view=workspace") ?: JSONObject()
        val profileObj = data.optJSONObject("userProfile")
        val parsedProfile = profileObj?.let { up ->
            val rawAvatar = up.optString("avatarUrl").ifBlank { up.optString("avatar_url") }
            val rawCover = up.optString("coverUrl").ifBlank { up.optString("cover_url") }
            val coins = if (up.has("blackCoins")) up.optInt("blackCoins", 0) else up.optInt("black_coins", 0)
            val favs = if (up.has("favoriteCount")) up.optInt("favoriteCount", 0) else up.optInt("favorite_count", 0)
            DevUserProfile(
                id = up.optString("id"),
                nickname = up.optString("nickname"),
                bio = up.optString("bio"),
                avatarUrl = resolveAppMediaUrl(rawAvatar),
                coverUrl = resolveAppMediaUrl(rawCover),
                blackCoins = coins,
                favoriteCount = favs,
            )
        }
        val devObj = data.optJSONObject("developer")
        if (devObj == null) {
            return@withContext DeveloperWorkspaceData(
                registered = false,
                userProfile = parsedProfile,
                categories = data.optJSONArray("categories").jsonObjects().map(::category),
            )
        }
        val stats = data.optJSONObject("stats")
        val analytics = data.optJSONObject("analytics")
        val apps = data.optJSONArray("apps").jsonObjects().map { row ->
            val revObj = row.optJSONObject("latestRevision") ?: row.optJSONArray("revisions")?.optJSONObject(0)
            DevAppItem(
                id = row.optString("id"),
                slug = row.optString("slug"),
                status = row.optString("status"),
                categoryId = row.optString("category_id").takeIf { it.isNotBlank() && it != "null" },
                pricingType = row.optString("pricing_type", "free"),
                isOpenSource = row.optBoolean("is_open_source"),
                license = row.optString("license").takeIf { it.isNotBlank() && it != "null" },
                sourceType = row.optString("source_type", "original"),
                viewCount = row.optInt("view_count"),
                acquisitionCount = row.optInt("acquisition_count"),
                favoriteCount = row.optInt("favorite_count"),
                ratingAverage = row.optDouble("rating_average"),
                originalUrl = row.optString("original_url").takeIf { it.isNotBlank() && it != "null" },
                latestRevision = revObj?.let { r ->
                    DevAppRevision(
                        id = r.optString("id"),
                        revisionNumber = r.optInt("revision_number", 1),
                        status = r.optString("status"),
                        name = r.optString("name"),
                        tagline = r.optString("tagline"),
                        description = r.optString("description"),
                        iconUrl = resolveAppMediaUrl(r.optString("icon_url")),
                        coverUrl = resolveAppMediaUrl(r.optString("cover_url")),
                        reviewNote = r.optString("review_note").takeIf { s -> s.isNotBlank() && s != "null" },
                    )
                },
                versions = row.optJSONArray("versions").jsonObjects().map { v ->
                    AppVersion(
                        id = v.optString("id"),
                        name = v.optString("version_name"),
                        code = v.optInt("version_code"),
                        changelog = v.optString("changelog"),
                        status = v.optString("status", "active"),
                        latest = v.optBoolean("is_latest"),
                        createdAt = v.optString("created_at"),
                    )
                },
                channels = row.optJSONArray("channels").jsonObjects().map { c ->
                    AppChannel(
                        id = c.optString("id"),
                        type = c.optString("channel_type"),
                        label = c.optString("label"),
                        url = c.optString("url").takeIf { s -> s.isNotBlank() && s != "null" },
                        available = c.optBoolean("is_available", true),
                    )
                },
            )
        }
        DeveloperWorkspaceData(
            registered = true,
            userProfile = parsedProfile,
            developer = AppDeveloper(
                id = devObj.optString("id"),
                slug = devObj.optString("slug"),
                name = devObj.optString("display_name"),
                bio = devObj.optString("bio"),
                avatarUrl = devObj.optString("avatar_url").takeIf { it.isNotBlank() && it != "null" },
                websiteUrl = devObj.optString("website_url").takeIf { it.isNotBlank() && it != "null" },
                verified = devObj.optBoolean("verified"),
            ),
            role = data.optString("role", "owner"),
            categories = data.optJSONArray("categories").jsonObjects().map(::category),
            apps = apps,
            transfers = data.optJSONArray("transfers").jsonObjects().map { t ->
                DevTransferItem(
                    id = t.optString("id"),
                    appId = t.optString("app_id"),
                    appName = t.optString("appName"),
                    appSlug = t.optString("appSlug"),
                    direction = t.optString("direction"),
                    status = t.optString("status"),
                    fromUserId = t.optString("from_user_id"),
                    fromNickname = t.optString("fromNickname"),
                    toUserId = t.optString("to_user_id"),
                    toNickname = t.optString("toNickname"),
                    reason = t.optString("reason"),
                    createdAt = t.optString("created_at"),
                )
            },
            reviewNotifications = data.optJSONArray("reviewNotifications").jsonObjects().map { n ->
                DevReviewNotification(
                    appId = n.optString("appId"),
                    appName = n.optString("appName"),
                    revisionNumber = n.optInt("revisionNumber", 1),
                    status = n.optString("status"),
                    reviewNote = n.optString("reviewNote").takeIf { s -> s.isNotBlank() && s != "null" },
                    reviewedAt = n.optString("reviewedAt"),
                )
            },
            series7d = analytics?.optJSONArray("series7d").jsonObjects().map {
                DevAnalyticsPoint(it.optString("label").ifBlank { it.optString("date") }, it.optInt("views"), it.optInt("acquisitions"))
            },
            series30d = analytics?.optJSONArray("series30d").jsonObjects().map {
                DevAnalyticsPoint(it.optString("label").ifBlank { it.optString("date") }, it.optInt("views"), it.optInt("acquisitions"))
            },
            members = data.optJSONArray("members").jsonObjects().map { m ->
                DevTeamMember(
                    userId = m.optString("user_id"),
                    role = m.optString("role", "maintainer"),
                    createdAt = m.optString("created_at"),
                )
            },
            funnel = analytics?.optJSONObject("funnel")?.let { f ->
                DevFunnelStats(
                    discoverViews = f.optInt("discoverViews"),
                    detailVisits = f.optInt("detailVisits"),
                    acquireClicks = f.optInt("acquireClicks"),
                    actualDownloads = f.optInt("actualDownloads"),
                    conversionRatePct = f.optDouble("conversionRatePct", 0.0),
                )
            },
            versionSummary = analytics?.optJSONArray("versionSummary").jsonObjects().map { vs ->
                DevVersionSummaryItem(
                    appId = vs.optString("appId"),
                    slug = vs.optString("slug"),
                    appName = vs.optString("appName").ifBlank { vs.optString("slug") },
                    iconUrl = resolveAppMediaUrl(vs.optString("iconUrl")),
                    status = vs.optString("status"),
                    latestVersion = vs.optString("latestVersion").ifBlank { "1.0.0" },
                    versionCount = vs.optInt("versionCount", 1),
                    acquisitions = vs.optInt("acquisitions"),
                    views = vs.optInt("views"),
                )
            },
            perAppAnalytics = buildMap {
                val perAppObj = analytics?.optJSONObject("perApp")
                if (perAppObj != null) {
                    val keys = perAppObj.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        val entry = perAppObj.optJSONObject(k) ?: continue
                        val f = entry.optJSONObject("funnel")
                        put(
                            k,
                            DevPerAppAnalytics(
                                series7d = entry.optJSONArray("series7d").jsonObjects().map {
                                    DevAnalyticsPoint(it.optString("label").ifBlank { it.optString("date") }, it.optInt("views"), it.optInt("acquisitions"))
                                },
                                series30d = entry.optJSONArray("series30d").jsonObjects().map {
                                    DevAnalyticsPoint(it.optString("label").ifBlank { it.optString("date") }, it.optInt("views"), it.optInt("acquisitions"))
                                },
                                funnel = DevFunnelStats(
                                    discoverViews = f?.optInt("discoverViews") ?: 0,
                                    detailVisits = f?.optInt("detailVisits") ?: 0,
                                    acquireClicks = f?.optInt("acquireClicks") ?: 0,
                                    actualDownloads = f?.optInt("actualDownloads") ?: 0,
                                    conversionRatePct = f?.optDouble("conversionRatePct", 0.0) ?: 0.0,
                                ),
                                versions = entry.optJSONArray("versions").jsonObjects().map { v ->
                                    DevPerAppVersion(
                                        versionName = v.optString("versionName").ifBlank { "1.0.0" },
                                        isLatest = v.optBoolean("isLatest"),
                                        status = v.optString("status", "active"),
                                    )
                                },
                            ),
                        )
                    }
                }
            },
            storageUsedBytes = stats?.optLong("storageUsedBytes")?.takeIf { it > 0L } ?: devObj.optLong("storage_used_bytes"),
            storageQuotaBytes = stats?.optLong("storageQuotaBytes")?.takeIf { it > 0L } ?: devObj.optLong("storage_quota_bytes", 2L * 1024L * 1024L * 1024L),
            totalViews = stats?.optInt("totalViews") ?: 0,
            totalAcquisitions = stats?.optInt("totalAcquisitions") ?: 0,
            verificationStatus = data.optJSONObject("verificationRequest")?.optString("status"),
            growthHub = data.optJSONObject("growthHub")?.let { gh ->
                val br = gh.optJSONObject("dailyBriefing")
                val tp = gh.optJSONObject("trafficPool")
                val tc = tp?.optJSONObject("tierCounts")
                val inc = gh.optJSONObject("incentives")
                val bp = gh.optJSONObject("boostPack")
                val ts = gh.optJSONObject("topicSubmissions")
                DevGrowthHubData(
                    dailyBriefing = DevGrowthBriefing(
                        dateLabel = br?.optString("dateLabel").orEmpty(),
                        yesterdayViews = br?.optInt("yesterdayViews") ?: 0,
                        yesterdayAcquisitions = br?.optInt("yesterdayAcquisitions") ?: 0,
                        viewsDeltaPct = br?.optInt("viewsDeltaPct") ?: 0,
                        pendingReviewCount = br?.optInt("pendingReviewCount") ?: 0,
                        publishedCount = br?.optInt("publishedCount") ?: 0,
                    ),
                    trafficPool = DevTrafficPool(
                        currentTier = tp?.optString("currentTier").orEmpty().ifBlank { "冷启动池" },
                        currentLevel = tp?.optInt("currentLevel", 1) ?: 1,
                        nextTier = tp?.optString("nextTier")?.takeIf { it.isNotBlank() && it != "null" },
                        progressPct = tp?.optInt("progressPct", 0) ?: 0,
                        nextRequirement = tp?.optString("nextRequirement").orEmpty(),
                        coldCount = tc?.optInt("cold") ?: 0,
                        discoverCount = tc?.optInt("discover") ?: 0,
                        featuredCount = tc?.optInt("featured") ?: 0,
                        heroCount = tc?.optInt("hero") ?: 0,
                    ),
                    incentives = inc?.optJSONArray("items").jsonObjects().map { it ->
                        DevIncentiveItem(
                            id = it.optString("id"),
                            title = it.optString("title"),
                            desc = it.optString("desc"),
                            rewardCoins = it.optInt("rewardCoins"),
                            current = it.optInt("current"),
                            target = it.optInt("target", 1),
                            unlocked = it.optBoolean("unlocked"),
                            claimed = it.optBoolean("claimed"),
                        )
                    },
                    totalEarnedCoins = inc?.optInt("totalEarnedCoins") ?: 0,
                    claimableCount = inc?.optInt("claimableCount") ?: 0,
                    availableBoostCards = bp?.optInt("availableCards") ?: 0,
                    checkedInToday = bp?.optBoolean("checkedInToday") ?: false,
                    streakDays = bp?.optInt("streakDays") ?: 0,
                    activeBoosts = bp?.optJSONArray("activeBoosts").jsonObjects().map { b ->
                        DevActiveBoost(
                            id = b.optString("id"),
                            appId = b.optString("appId"),
                            appName = b.optString("appName"),
                            slug = b.optString("slug"),
                            cardType = b.optString("cardType", "discovery"),
                            startedAt = b.optString("startedAt"),
                            expiresAt = b.optString("expiresAt"),
                            estimatedExposure = b.optInt("estimatedExposure", 350),
                        )
                    },
                    availableTopics = ts?.optJSONArray("availableTopics").jsonObjects().map { t ->
                        DevCuratedTopic(
                            id = t.optString("id"),
                            title = t.optString("title"),
                            tag = t.optString("tag"),
                            desc = t.optString("desc"),
                            rewardHint = t.optString("rewardHint"),
                        )
                    },
                    topicSubmissions = ts?.optJSONArray("submissions").jsonObjects().map { s ->
                        DevTopicSubmission(
                            id = s.optString("id"),
                            appId = s.optString("appId"),
                            appName = s.optString("appName"),
                            slug = s.optString("slug"),
                            topicId = s.optString("topicId"),
                            topicTitle = s.optString("topicTitle"),
                            note = s.optString("note"),
                            status = s.optString("status", "pending"),
                            submittedAt = s.optString("submittedAt"),
                        )
                    },
                )
            },
        )
    }

    suspend fun searchUsers(query: String): List<Pair<String, String>> = withContext(Dispatchers.IO) {
        val data = request("/api/v1/apps/developer?view=search_users&q=${encode(query)}") ?: JSONObject()
        data.optJSONArray("items").jsonObjects().map { it.optString("id") to it.optString("nickname") }
    }

    suspend fun developerAction(body: JSONObject): JSONObject = withContext(Dispatchers.IO) {
        request("/api/v1/apps/developer", "POST", body) ?: JSONObject()
    }

    suspend fun claimAppIncentive(incentiveId: String): JSONObject = developerAction(
        JSONObject().put("action", "claim_app_incentive").put("incentiveId", incentiveId),
    )

    suspend fun checkinAppBoost(): JSONObject = developerAction(
        JSONObject().put("action", "checkin_app_boost"),
    )

    suspend fun useAppBoostCard(appId: String, cardType: String = "discovery"): JSONObject = developerAction(
        JSONObject().put("action", "use_app_boost_card").put("appId", appId).put("cardType", cardType),
    )

    suspend fun submitAppTopic(appId: String, topicId: String, note: String = ""): JSONObject = developerAction(
        JSONObject().put("action", "submit_app_topic").put("appId", appId).put("topicId", topicId).put("note", note),
    )

    suspend fun getCloudDraft(): JSONObject? {
        val res = developerAction(JSONObject().put("action", "get_cloud_draft"))
        val draft = res.optJSONObject("draft") ?: return null
        val updatedAt = res.optLong("updatedAt", 0L)
        if (updatedAt > 0L && draft.optLong("updatedAtMs", 0L) <= 0L) {
            draft.put("updatedAtMs", updatedAt)
        }
        return draft
    }

    suspend fun saveCloudDraft(draft: JSONObject, updatedAt: Long = System.currentTimeMillis()): JSONObject =
        developerAction(
            JSONObject()
                .put("action", "save_cloud_draft")
                .put("draft", draft)
                .put("updatedAt", updatedAt),
        )

    suspend fun clearCloudDraft(): JSONObject =
        developerAction(JSONObject().put("action", "clear_cloud_draft"))

    suspend fun respondTransfer(transferId: String, decision: String, note: String = ""): JSONObject =
        developerAction(JSONObject().put("action", "respond_transfer").put("transferId", transferId).put("decision", decision).put("note", note))

    suspend fun initiateTransfer(appId: String, targetUserId: String, reason: String = ""): JSONObject =
        developerAction(JSONObject().put("action", "initiate_transfer").put("appId", appId).put("targetUserId", targetUserId).put("reason", reason))

    suspend fun syncGithubRelease(repoUrl: String, appId: String? = null): JSONObject {
        val payload = JSONObject().put("action", "sync_github_release").put("repoUrl", repoUrl)
        if (!appId.isNullOrBlank()) payload.put("appId", appId)
        return developerAction(payload)
    }

    suspend fun checkChannelsHealth(appId: String? = null): JSONObject {
        val payload = JSONObject().put("action", "check_channels_health")
        if (!appId.isNullOrBlank()) payload.put("appId", appId)
        return developerAction(payload)
    }

    suspend fun pushUpdateNotice(appId: String, note: String = ""): JSONObject =
        developerAction(JSONObject().put("action", "push_update_notice").put("appId", appId).put("note", note))

    suspend fun syncGithubRepo(repoUrl: String): JSONObject =
        developerAction(JSONObject().put("action", "sync_github_repo").put("repoUrl", repoUrl))

    suspend fun aiRepostGithub(repoUrl: String, useAi: Boolean = true, mirrorImages: Boolean = true): JSONObject =
        developerAction(
            JSONObject()
                .put("action", "ai_repost_github")
                .put("repoUrl", repoUrl)
                .put("useAi", useAi)
                .put("mirrorImages", mirrorImages),
        )

    /** 智能识别官网或 GitHub 链接元数据（服务端已做 SSRF 防护）。 */
    suspend fun inspectAppUrl(url: String): JSONObject = withContext(Dispatchers.IO) {
        request("/api/v1/apps/inspect-url", "POST", JSONObject().put("url", url.trim())) ?: JSONObject()
    }

    suspend fun registerDeveloper(displayName: String, bio: String, websiteUrl: String, contactEmail: String): JSONObject =
        developerAction(
            JSONObject()
                .put("action", "register_developer")
                .put("displayName", displayName)
                .put("bio", bio)
                .put("websiteUrl", websiteUrl)
                .put("contactEmail", contactEmail),
        )

    suspend fun betaCodes(appId: String): List<BetaCodeItem> = withContext(Dispatchers.IO) {
        val data = request("/api/v1/apps/beta?appId=${encode(appId)}") ?: JSONObject()
        data.optJSONArray("items").jsonObjects().map {
            BetaCodeItem(
                code = it.optString("code"),
                appName = it.optString("appName"),
                maxUses = it.optInt("maxUses", 20),
                usedCount = it.optJSONArray("usedBy")?.length() ?: 0,
                active = it.optBoolean("active", true),
                createdAt = it.optString("createdAt"),
            )
        }
    }

    suspend fun redeemBetaCode(appId: String, code: String): JSONObject = withContext(Dispatchers.IO) {
        request("/api/v1/apps/beta", "POST", JSONObject().put("action", "redeem").put("appId", appId).put("code", code)) ?: JSONObject()
    }

    suspend fun preferences(): JSONObject = withContext(Dispatchers.IO) {
        request("/api/v1/apps/preferences") ?: JSONObject()
    }

    suspend fun savePreferences(payload: JSONObject): JSONObject = withContext(Dispatchers.IO) {
        request("/api/v1/apps/preferences", "PUT", payload) ?: JSONObject()
    }

    suspend fun uploadAppImage(fileName: String, mimeType: String, bytes: ByteArray, onProgress: (Int) -> Unit = {}): String =
        withContext(Dispatchers.IO) {
            require(bytes.size in 1..(4 * 1024 * 1024)) { "单张图片须小于 4 MB" }
            val uploadId = UUID.randomUUID().toString()
            val body = MultipartBody.Builder().setType(MultipartBody.FORM)
                .addFormDataPart("file", fileName, bytes.toRequestBody(mimeType.toMediaType()))
                .addFormDataPart("upload_id", uploadId)
                .addFormDataPart("sort_order", "0")
                .addFormDataPart("staging", "1")
                .addFormDataPart("client_type", "android")
                .addFormDataPart("client_version", BuildConfig.VERSION_NAME)
                .build()
            val data = uploadMultipart("/api/v1/media", body, onProgress)
            val direct = data.optString("url").ifBlank { data.optString("publicUrl") }
            val objectPath = data.optString("path")
            when {
                direct.isNotBlank() -> direct
                objectPath.isNotBlank() -> "/api/v1/media?path=" +
                    java.net.URLEncoder.encode(objectPath, "UTF-8") + "&redirect=1"
                else -> throw IOException(HeikaLocale.t("未返回图片地址"))
            }
        }

    /** 上传应用中心动图/短视频素材（GIF 或任意视频）：视频先尝试 Media3 硬件预压，再交给服务端 ffmpeg 统一转为静音循环 faststart MP4。 */
    suspend fun uploadAppMotionMedia(
        context: Context,
        uri: Uri,
        fileName: String,
        mimeType: String,
        onProgress: (Int) -> Unit = {},
    ): Pair<String, String> = withContext(Dispatchers.IO) {
        val isGif = mimeType.equals("image/gif", ignoreCase = true) || fileName.endsWith(".gif", ignoreCase = true)
        val ext = when {
            isGif -> "gif"
            fileName.contains('.') -> fileName.substringAfterLast('.').lowercase().take(8)
            mimeType.contains("webm", ignoreCase = true) -> "webm"
            mimeType.contains("quicktime", ignoreCase = true) -> "mov"
            else -> "mp4"
        }
        val rawFile = File(context.cacheDir, "heika_app_motion_${System.currentTimeMillis()}.$ext")
        var precompressed: VideoPrecompressor.Output? = null
        try {
            context.contentResolver.openInputStream(uri)?.use { input ->
                rawFile.outputStream().use { output -> input.copyTo(output) }
            } ?: throw IOException(HeikaLocale.t("无法读取所选媒体文件"))
            val rawSize = rawFile.length()
            val maxRaw = if (isGif) 20L * 1024 * 1024 else 50L * 1024 * 1024
            require(rawSize in 1..maxRaw) {
                if (isGif) "GIF 动图原始文件不能超过 20 MB" else "展示短视频原始文件不能超过 50 MB"
            }

            val uploadFile: File
            val uploadMime: String
            val uploadName: String
            if (!isGif && rawSize > 6L * 1024 * 1024) {
                precompressed = runCatching {
                    VideoPrecompressor.precompressIfNeeded(context, rawFile) { p -> onProgress((p * 0.45f).toInt()) }
                }.getOrNull()
                if (precompressed != null && precompressed.file.exists() && precompressed.file.length() > 0L) {
                    uploadFile = precompressed.file
                    uploadMime = "video/mp4"
                    uploadName = "app_motion_${System.currentTimeMillis()}.mp4"
                } else {
                    uploadFile = rawFile
                    uploadMime = mimeType.ifBlank { "video/mp4" }
                    uploadName = fileName.ifBlank { "app_motion_${System.currentTimeMillis()}.$ext" }
                }
            } else {
                uploadFile = rawFile
                uploadMime = if (isGif) "image/gif" else mimeType.ifBlank { "video/mp4" }
                uploadName = fileName.ifBlank { "app_motion_${System.currentTimeMillis()}.$ext" }
            }

            val uploadId = UUID.randomUUID().toString()
            val body = MultipartBody.Builder().setType(MultipartBody.FORM)
                .addFormDataPart("file", uploadName, uploadFile.asRequestBody(uploadMime.toMediaType()))
                .addFormDataPart("upload_id", uploadId)
                .addFormDataPart("sort_order", "0")
                .addFormDataPart("staging", "1")
                .addFormDataPart("kind", "app_motion")
                .addFormDataPart("client_type", "android")
                .addFormDataPart("client_version", BuildConfig.VERSION_NAME)
                .build()
            val data = uploadMultipart("/api/v1/media", body) { p ->
                onProgress(if (!isGif && rawSize > 6L * 1024 * 1024) 45 + (p * 0.55f).toInt() else p)
            }
            val direct = data.optString("url").ifBlank { data.optString("publicUrl") }
            val objectPath = data.optString("path")
            val resolvedUrl = when {
                direct.isNotBlank() -> direct
                objectPath.isNotBlank() -> "/api/v1/media?path=" +
                    java.net.URLEncoder.encode(objectPath, "UTF-8") + "&redirect=1"
                else -> throw IOException(HeikaLocale.t("未返回转码后动图地址"))
            }
            val finalBytes = data.optLong("byte_size", uploadFile.length())
            val note = "${"%.1f".format(rawSize / (1024f * 1024f))}MB → 动图 MP4 ${"%.2f".format(finalBytes / (1024f * 1024f))}MB"
            resolvedUrl to note
        } finally {
            runCatching { rawFile.delete() }
            if (precompressed?.shouldDeleteAfterUpload == true) {
                runCatching { precompressed.file.delete() }
            }
        }
    }

    suspend fun uploadAppPackage(appId: String, versionId: String?, fileName: String, mimeType: String, bytes: ByteArray, onProgress: (Int) -> Unit = {}): JSONObject =
        withContext(Dispatchers.IO) {
            val builder = MultipartBody.Builder().setType(MultipartBody.FORM)
                .addFormDataPart("file", fileName, bytes.toRequestBody(mimeType.toMediaType()))
                .addFormDataPart("appId", appId)
            if (!versionId.isNullOrBlank()) builder.addFormDataPart("versionId", versionId)
            uploadMultipart("/api/v1/apps/upload", builder.build(), onProgress)
        }

    private suspend fun uploadMultipart(path: String, requestBody: RequestBody, onProgress: (Int) -> Unit): JSONObject {
        val progressBody = object : RequestBody() {
            override fun contentType() = requestBody.contentType()
            override fun contentLength() = requestBody.contentLength()
            override fun writeTo(sink: BufferedSink) {
                val total = contentLength()
                var written = 0L
                val counting = object : ForwardingSink(sink) {
                    override fun write(source: Buffer, byteCount: Long) {
                        super.write(source, byteCount)
                        written += byteCount
                        if (total > 0) onProgress(((written * 100L) / total).toInt().coerceIn(0, 100))
                    }
                }.buffer()
                requestBody.writeTo(counting)
                counting.flush()
            }
        }
        val token = auth.currentToken() ?: throw IOException(HeikaLocale.t("请先登录后继续"))
        val response = api.post("${BuildConfig.API_BASE_URL}$path", "Bearer $token", progressBody)
        val content = (if (response.isSuccessful) response.body() else response.errorBody())?.use { it.string() }.orEmpty()
        val root = if (content.isBlank()) JSONObject() else runCatching { JSONObject(content) }.getOrElse { JSONObject() }
        if (!response.isSuccessful || root.has("error")) {
            throw IOException(root.optString("error").ifBlank { "上传失败（HTTP ${response.code()}）" })
        }
        return (root.opt("data") as? JSONObject) ?: root
    }

    private suspend fun post(slug: String, body: JSONObject): JSONObject = withContext(Dispatchers.IO) {
        request("/api/v1/apps/${encode(slug)}", "POST", body) ?: JSONObject()
    }

    // ---------- 解析 ----------

    private fun category(row: JSONObject) = AppCategory(row.optString("id"), row.optString("slug"), row.optString("name"))

    private fun collectionItem(row: JSONObject) = AppCollectionItem(
        id = row.optString("id"),
        title = row.optString("title"),
        description = row.optString("description"),
        isPublic = row.optBoolean("isPublic", true),
        appSlugs = strings(row.optJSONArray("appSlugs")),
        updatedAt = row.optString("updatedAt"),
    )

    private fun resolveAppMediaUrl(raw: String?): String? {
        val v = raw?.trim().orEmpty()
        if (v.isBlank() || v == "null") return null
        if (v.startsWith("http://") || v.startsWith("https://")) return v
        val base = BuildConfig.API_BASE_URL.trimEnd('/')
        return if (v.startsWith("/")) "$base$v" else "$base/$v"
    }

    private fun strings(array: JSONArray?): List<String> =
        if (array == null) emptyList() else (0 until array.length()).mapNotNull { array.optString(it).takeIf { s -> s.isNotBlank() && s != "null" } }

    private fun app(row: JSONObject): HeikaAppItem = HeikaAppItem(
        id = row.optString("id"),
        slug = row.optString("slug"),
        name = row.optString("name"),
        tagline = row.optString("tagline"),
        description = row.optString("description"),
        iconUrl = resolveAppMediaUrl(row.optString("iconUrl")),
        coverUrl = resolveAppMediaUrl(row.optString("coverUrl")),
        screenshots = strings(row.optJSONArray("screenshots")).mapNotNull(::resolveAppMediaUrl),
        videoUrl = resolveAppMediaUrl(row.optString("videoUrl")),
        features = strings(row.optJSONArray("features")),
        privacySummary = row.optString("privacySummary"),
        permissions = strings(row.optJSONArray("permissionsSummary")),
        sourceType = row.optString("sourceType").ifBlank { row.optString("source_type", "original") },
        originalAuthor = row.optString("originalAuthor").ifBlank { row.optString("original_author") }.takeIf { it.isNotBlank() && it != "null" },
        originalUrl = row.optString("originalUrl").ifBlank { row.optString("original_url") }.takeIf { it.isNotBlank() && it != "null" },
        repostCommitmentAcceptedAt = row.optString("repostCommitmentAcceptedAt").ifBlank { row.optString("repost_commitment_accepted_at") }.takeIf { it.isNotBlank() && it != "null" },
        createdAt = row.optString("createdAt").ifBlank { row.optString("created_at") }.takeIf { it.isNotBlank() && it != "null" },
        license = row.optString("license").takeIf { it.isNotBlank() && it != "null" },
        pricingType = row.optString("pricingType", "free"),
        priceCoins = row.optInt("priceCoins"),
        openSource = row.optBoolean("isOpenSource"),
        featured = row.optBoolean("featured"),
        rating = row.optDouble("ratingAverage", 0.0),
        ratingCount = row.optInt("ratingCount"),
        viewCount = row.optInt("viewCount"),
        acquisitions = row.optInt("acquisitionCount"),
        favorites = row.optInt("favoriteCount"),
        category = row.optJSONObject("category")?.let(::category),
        developer = row.optJSONObject("developer")?.let {
            AppDeveloper(
                id = it.optString("id"),
                slug = it.optString("slug"),
                name = it.optString("displayName"),
                bio = it.optString("bio"),
                avatarUrl = it.optString("avatarUrl").takeIf { s -> s.isNotBlank() && s != "null" },
                websiteUrl = it.optString("websiteUrl").takeIf { s -> s.isNotBlank() && s != "null" },
                verified = it.optBoolean("verified"),
            )
        },
        channels = row.optJSONArray("channels").jsonObjects().map {
            AppChannel(
                id = it.optString("id"),
                type = it.optString("channelType"),
                label = it.optString("label"),
                url = it.optString("url").takeIf { s -> s.isNotBlank() && s != "null" },
                fileId = it.optString("fileId").takeIf { s -> s.isNotBlank() && s != "null" },
                platforms = strings(it.optJSONArray("targetPlatforms")),
                requiresEntitlementKey = it.optString("requiresEntitlementKey").takeIf { s -> s.isNotBlank() && s != "null" },
                available = it.optBoolean("isAvailable", true),
                fileName = it.optString("fileName").takeIf { s -> s.isNotBlank() && s != "null" },
                sizeBytes = it.optLong("fileSizeBytes"),
                sha256 = it.optString("fileSha256").takeIf { s -> s.isNotBlank() && s != "null" },
            )
        },
        versions = row.optJSONArray("versions").jsonObjects().map {
            AppVersion(
                id = it.optString("id"),
                name = it.optString("versionName"),
                code = it.optInt("versionCode"),
                changelog = it.optString("changelog"),
                minOs = it.optString("minOs"),
                architectures = strings(it.optJSONArray("architectures")),
                status = it.optString("status", "active"),
                latest = it.optBoolean("isLatest"),
                createdAt = it.optString("createdAt"),
            )
        },
        updatedAt = row.optString("updatedAt"),
        matchMeta = row.optJSONObject("matchMeta")?.let { m ->
            AppMatchMeta(
                field = m.optString("field"),
                snippet = m.optString("snippet").takeIf { it.isNotBlank() && it != "null" },
                highlightTerm = m.optString("highlightTerm").takeIf { it.isNotBlank() && it != "null" },
            )
        },
    )

    private fun jsonIntMap(obj: JSONObject?): Map<String, Int> {
        if (obj == null) return emptyMap()
        val out = LinkedHashMap<String, Int>()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            out[k] = obj.optInt(k, 0)
        }
        return out
    }

    private fun review(row: JSONObject): AppReview {
        var body = row.optString("body")
        var smoothness = row.optIntOrNull("smoothness")
        var design = row.optIntOrNull("design")
        var value = row.optIntOrNull("value")
        var version = row.optString("version_name")
        // 兼容旧数据：正文前缀 [v1.0.0 · 流畅5 / 颜值5 / 性价比5]
        val legacy = Regex("^\\[v([^\\]]*?)\\s*·\\s*流畅(\\d)\\s*/\\s*颜值(\\d)\\s*/\\s*性价比(\\d)\\]\\s*").find(body)
        if (legacy != null) {
            body = body.removeRange(legacy.range).trimStart()
            if (version.isBlank()) version = "v" + legacy.groupValues[1].trim().trimStart('v', 'V')
            if (smoothness == null) smoothness = legacy.groupValues[2].toIntOrNull()
            if (design == null) design = legacy.groupValues[3].toIntOrNull()
            if (value == null) value = legacy.groupValues[4].toIntOrNull()
        }
        return AppReview(
            id = row.optString("id"),
            userId = row.optString("user_id"),
            rating = row.optInt("rating"),
            body = body,
            version = version,
            nickname = row.optJSONObject("profiles")?.optString("nickname").orEmpty(),
            createdAt = row.optString("created_at"),
            smoothness = smoothness,
            design = design,
            value = value,
            updatedAt = row.optString("updated_at"),
            likeCount = row.optInt("like_count", row.optInt("likeCount", 0)),
            likedByMe = row.optBoolean("liked_by_me", row.optBoolean("likedByMe", false)),
        )
    }

    private fun JSONObject.optIntOrNull(key: String): Int? =
        if (isNull(key)) null else optInt(key).takeIf { it in 1..5 }

    private fun JSONObject.optDoubleOrNull(key: String): Double? =
        if (isNull(key)) null else optDouble(key).takeUnless { it.isNaN() }

    // ---------- 请求 ----------

    private suspend fun request(path: String, method: String = "GET", body: JSONObject? = null): JSONObject? {
        val upperMethod = method.uppercase()
        suspend fun execute(): JSONObject? {
            val url = BuildConfig.API_BASE_URL + path
            var token = auth.currentToken()
            var response = send(url, upperMethod, body, token)
            if (response.code() == 401 && token != null) {
                response.body()?.close(); response.errorBody()?.close()
                val refreshed = auth.retryAfterUnauthorized()
                if (refreshed != null) {
                    token = refreshed
                    response = send(url, upperMethod, body, token)
                }
            }
            val content = (if (response.isSuccessful) response.body() else response.errorBody())?.use { it.string() }.orEmpty()
            val root = if (content.isBlank()) JSONObject() else runCatching { JSONObject(content) }.getOrElse { JSONObject() }
            if (!response.isSuccessful) {
                val message = sequenceOf("error", "message", "details").map { root.optString(it) }.firstOrNull { it.isNotBlank() }
                throw IOException(message ?: HeikaLocale.t("应用中心暂时不可用（HTTP ${response.code()}）"))
            }
            if (upperMethod != "GET") {
                NativeSwrCache.invalidatePrefix("/api/v1/apps")
            }
            val data = if (root.has("data") && !root.isNull("data")) root.opt("data") else root
            return data as? JSONObject
        }
        if (upperMethod == "GET") {
            val userScope = auth.current()?.userId ?: "anon"
            return NativeSwrCache.dedupeInflight("apps:GET:$userScope:$path") { execute() }
        }
        return execute()
    }

    private suspend fun send(url: String, method: String, body: JSONObject?, token: String?): Response<ResponseBody> {
        val authorization = token?.let { "Bearer $it" }
        val payload = (body ?: JSONObject()).toString().toRequestBody("application/json; charset=utf-8".toMediaType())
        return when (method) {
            "POST" -> api.post(url, authorization, payload)
            "PUT" -> api.put(url, authorization, payload)
            "DELETE" -> api.delete(url, authorization, payload)
            else -> api.get(url, authorization)
        }
    }

    // ---------- GitHub 实时探索 & OAuth ----------

    private fun parseGithubConnection(obj: JSONObject?): GithubConnectionPublic? {
        if (obj == null) return null
        return GithubConnectionPublic(
            connected = obj.optBoolean("connected", false),
            tokenStatus = obj.optString("tokenStatus", "none"),
            githubLogin = obj.optString("githubLogin").takeIf { it.isNotBlank() && it != "null" },
            githubName = obj.optString("githubName").takeIf { it.isNotBlank() && it != "null" },
            githubAvatarUrl = obj.optString("githubAvatarUrl").takeIf { it.isNotBlank() && it != "null" },
            connectedAt = obj.optString("connectedAt").takeIf { it.isNotBlank() && it != "null" },
            oauthConfigured = obj.optBoolean("oauthConfigured", true),
        )
    }

    private fun parseGithubQuota(obj: JSONObject?): GithubSearchQuotaInfo? {
        if (obj == null) return null
        return GithubSearchQuotaInfo(
            tier = obj.optString("tier", "guest"),
            used = obj.optInt("used", 0),
            limit = if (obj.has("limit") && !obj.isNull("limit")) obj.optInt("limit") else null,
            remaining = if (obj.has("remaining") && !obj.isNull("remaining")) obj.optInt("remaining") else null,
            guestSearchUsed = obj.optInt("guestSearchUsed", 0),
            guestSearchLimit = obj.optInt("guestSearchLimit", 3),
            canLiveSearch = obj.optBoolean("canLiveSearch", true),
            requireLogin = obj.optBoolean("requireLogin", false),
            requireGithubAuth = obj.optBoolean("requireGithubAuth", false),
        )
    }

    suspend fun githubStatus(): Triple<GithubConnectionPublic?, GithubSearchQuotaInfo?, Boolean> = withContext(Dispatchers.IO) {
        val data = request("/api/v1/auth/github/status") ?: JSONObject()
        Triple(
            parseGithubConnection(data.optJSONObject("connection")),
            parseGithubQuota(data.optJSONObject("quota")),
            data.optBoolean("oauthConfigured", true),
        )
    }

    suspend fun githubStartAuth(returnTo: String = "/apps/discover"): String = withContext(Dispatchers.IO) {
        val data = request(
            "/api/v1/auth/github/start",
            "POST",
            JSONObject().put("returnTo", returnTo),
        ) ?: JSONObject()
        data.optString("authorizeUrl").takeIf { it.isNotBlank() }
            ?: throw IOException(HeikaLocale.t("无法发起 GitHub 授权"))
    }

    suspend fun githubUnbind() = withContext(Dispatchers.IO) {
        request("/api/v1/auth/github/status", "DELETE", JSONObject())
    }

    suspend fun searchGithubLive(query: String): GithubLiveSearchResult = withContext(Dispatchers.IO) {
        val clean = query.trim()
        if (clean.isEmpty()) return@withContext GithubLiveSearchResult()
        val url = BuildConfig.API_BASE_URL + "/api/v1/apps/github/search?q=${encode(clean)}"
        var token = auth.currentToken()
        var response = send(url, "GET", null, token)
        if (response.code() == 401 && token != null) {
            response.body()?.close(); response.errorBody()?.close()
            val refreshed = auth.retryAfterUnauthorized()
            if (refreshed != null) {
                token = refreshed
                response = send(url, "GET", null, token)
            }
        }
        val content = (if (response.isSuccessful) response.body() else response.errorBody())?.use { it.string() }.orEmpty()
        val root = if (content.isBlank()) JSONObject() else runCatching { JSONObject(content) }.getOrElse { JSONObject() }
        if (!response.isSuccessful) {
            val errMsg = root.optString("error").ifBlank { HeikaLocale.t("GitHub 实时搜索失败") }
            val errCode = root.optString("code").takeIf { it.isNotBlank() }
            val statusTriple = runCatching { githubStatus() }.getOrNull()
            return@withContext GithubLiveSearchResult(
                items = emptyList(),
                quota = statusTriple?.second,
                connection = statusTriple?.first,
                error = errMsg,
                errorCode = errCode,
            )
        }
        val data = root.optJSONObject("data") ?: root
        val items = data.optJSONArray("items").jsonObjects().map { row ->
            GithubLiveSearchItem(
                repoKey = row.optString("repoKey"),
                fullName = row.optString("fullName"),
                owner = row.optString("owner"),
                repoName = row.optString("repoName"),
                htmlUrl = row.optString("htmlUrl"),
                homepage = row.optString("homepage").takeIf { it.isNotBlank() && it != "null" },
                description = row.optString("description"),
                language = row.optString("language").takeIf { it.isNotBlank() && it != "null" },
                license = row.optString("license").takeIf { it.isNotBlank() && it != "null" },
                stars = row.optInt("stars", 0),
                forks = row.optInt("forks", 0),
                topics = row.optJSONArray("topics")?.let { arr ->
                    (0 until arr.length()).mapNotNull { idx -> arr.optString(idx).takeIf { it.isNotBlank() } }
                }.orEmpty(),
                pushedAt = row.optString("pushedAt").takeIf { it.isNotBlank() && it != "null" },
                aiTitle = row.optString("aiTitle").takeIf { it.isNotBlank() && it != "null" },
                aiTagline = row.optString("aiTagline").takeIf { it.isNotBlank() && it != "null" },
                aiCategory = row.optString("aiCategory").takeIf { it.isNotBlank() && it != "null" },
                hydrated = row.optBoolean("hydrated", false),
                promotedSlug = row.optString("promotedSlug").takeIf { it.isNotBlank() && it != "null" },
                status = row.optString("status", "remote"),
            )
        }
        GithubLiveSearchResult(
            items = items,
            quota = parseGithubQuota(data.optJSONObject("quota")),
            connection = parseGithubConnection(data.optJSONObject("connection")),
        )
    }

    suspend fun hydrateGithubRepo(
        owner: String,
        repoName: String,
        forceRefresh: Boolean = false,
    ): GithubHydratedRepo = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("owner", owner.trim())
            .put("repoName", repoName.trim())
            .put("forceRefresh", forceRefresh)
        val data = request("/api/v1/apps/github/hydrate", "POST", body)
            ?: throw IOException(HeikaLocale.t("暂时无法解析该 GitHub 仓库"))
        GithubHydratedRepo(
            repoKey = data.optString("repoKey").ifBlank { "${owner.trim()}/${repoName.trim()}".lowercase() },
            fullName = data.optString("fullName").ifBlank { "${owner.trim()}/${repoName.trim()}" },
            owner = data.optString("owner").ifBlank { owner.trim() },
            repoName = data.optString("repoName").ifBlank { repoName.trim() },
            ownerAvatarUrl = data.optString("ownerAvatarUrl").takeIf { it.isNotBlank() && it != "null" },
            htmlUrl = data.optString("htmlUrl").ifBlank { "https://github.com/${owner.trim()}/${repoName.trim()}" },
            homepage = data.optString("homepage").takeIf { it.isNotBlank() && it != "null" },
            language = data.optString("language").takeIf { it.isNotBlank() && it != "null" },
            license = data.optString("license").takeIf { it.isNotBlank() && it != "null" },
            stars = data.optInt("stars", 0),
            forks = data.optInt("forks", 0),
            openIssues = data.optInt("openIssues", 0),
            topics = data.optJSONArray("topics")?.let { arr ->
                (0 until arr.length()).mapNotNull { idx -> arr.optString(idx).takeIf { it.isNotBlank() } }
            }.orEmpty(),
            versionName = data.optString("versionName").ifBlank { "latest" },
            releaseNotes = data.optString("releaseNotes"),
            releaseAssets = data.optJSONArray("releaseAssets").jsonObjects().map { a ->
                GithubReleaseAsset(
                    name = a.optString("name"),
                    url = a.optString("url"),
                    sizeBytes = a.optLong("sizeBytes", 0L),
                )
            },
            recentReleases = data.optJSONArray("recentReleases").jsonObjects().map { r ->
                GithubReleaseEntry(
                    tagName = r.optString("tagName").ifBlank { r.optString("tag") },
                    versionName = r.optString("versionName").ifBlank { r.optString("tagName").ifBlank { r.optString("tag") } },
                    name = r.optString("name"),
                    publishedAt = r.optString("publishedAt").takeIf { it.isNotBlank() && it != "null" },
                    body = r.optString("body"),
                    htmlUrl = r.optString("htmlUrl"),
                )
            },
            readmeImages = data.optJSONArray("readmeImages")?.let { arr ->
                (0 until arr.length()).mapNotNull { idx -> arr.optString(idx).takeIf { it.isNotBlank() } }
            }.orEmpty(),
            aiTitle = data.optString("aiTitle").ifBlank { repoName.trim() },
            aiTagline = data.optString("aiTagline").ifBlank { data.optString("description") },
            aiDescription = data.optString("aiDescription").ifBlank { data.optString("description") },
            aiFeatures = data.optJSONArray("aiFeatures")?.let { arr ->
                (0 until arr.length()).mapNotNull { idx -> arr.optString(idx).takeIf { it.isNotBlank() } }
            }.orEmpty(),
            aiCategory = data.optString("aiCategory"),
            aiTranslated = data.optBoolean("aiTranslated", false),
            status = data.optString("status", "cached"),
            heatScore = data.optInt("heatScore", 0),
            uniqueViewers = data.optInt("uniqueViewers", 0),
            promotedSlug = data.optString("promotedSlug").takeIf { it.isNotBlank() && it != "null" },
        )
    }

    suspend fun storyDetail(key: String, category: String = ""): AppStoryDetail = withContext(Dispatchers.IO) {
        val qs = if (category.isNotBlank() && category != "all") "?category=${encode(category)}" else ""
        val data = request("/api/v1/apps/stories/${encode(key)}$qs") ?: JSONObject()
        AppStoryDetail(
            key = data.optString("key").ifBlank { key },
            kicker = data.optString("kicker").ifBlank { "专题推荐" },
            title = data.optString("title").ifBlank { "精选专题" },
            subtitle = data.optString("subtitle"),
            coverUrl = resolveAppMediaUrl(data.optString("coverUrl")),
            accent = data.optString("accent").ifBlank { "#8E96A4" },
            itemCount = data.optInt("itemCount", 0),
            items = data.optJSONArray("items").jsonObjects().map(::app),
        )
    }

    suspend fun trackStoryEvent(key: String, event: String, pushId: String? = null) {
        runCatching {
            val body = JSONObject().put("event", event)
            if (!pushId.isNullOrBlank()) body.put("pushId", pushId)
            request("/api/v1/apps/stories/${encode(key)}", method = "POST", body = body)
        }
    }

    suspend fun submitLinkReport(url: String, reason: String): Boolean = withContext(Dispatchers.IO) {
        val data = request(
            "/api/v1/link-report",
            method = "POST",
            body = JSONObject().put("url", url).put("reason", reason),
        )
        data?.optBoolean("submitted", true) ?: true
    }

    private fun encode(value: String): String = java.net.URLEncoder.encode(value, Charsets.UTF_8.name())
}
