package com.heika.nativeapp.feature.profile.creator

import androidx.compose.runtime.Immutable
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.roundToLong
import org.json.JSONArray
import org.json.JSONObject

enum class CreatorMainTab(val key: String, val label: String) {
    HOME("home", "首页"),
    ANALYTICS("analytics", "数据中心"),
    INSPIRATION("inspiration", "创作灵感"),
    CHECK("check", "账号检测"),
}

enum class CreatorAnalyticsSub(val key: String, val label: String) {
    OVERVIEW("overview", "总览"),
    WORKS("works", "作品分析"),
    FANS("fans", "粉丝分析"),
    REWARDS("rewards", "激励分析"),
}

enum class CreatorInspirationTab(val key: String, val label: String) {
    EVENTS("events", "官方活动"),
    TOPICS("topics", "热门话题"),
    TRENDING("trending", "大家在搜"),
    FANS("fans", "粉丝爱看"),
}

enum class CreatorRangeDays(val days: Int, val label: String) {
    D7(7, "7天"),
    D30(30, "30天"),
    D90(90, "90天"),
}

enum class CreatorTrendMetric(val key: String, val label: String, val isDelta: Boolean = false) {
    VIEWS("views", "阅读量"),
    INTERACTIONS("interactions", "互动量"),
    NET_FOLLOWERS("netFollowers", "净增粉丝", isDelta = true),
    GAINED("gained", "新增关注"),
    UNFOLLOWS("unfollows", "取关人数"),
    REVISITS("revisits", "回访读者"),
}

@Immutable
data class CreatorStage(
    val key: String,
    val title: String,
    val description: String,
    val progress: Int,
    val target: Int,
)

@Immutable
data class CreatorRedDots(
    val analytics: Boolean = false,
    val overview: Boolean = false,
    val works: Boolean = false,
    val fans: Boolean = false,
    val rewards: Boolean = false,
    val inspiration: Boolean = false,
    val check: Boolean = false,
)

@Immutable
data class CreatorCalendarDay(
    val key: String,
    val label: String,
    val date: String,
    val posted: Boolean,
    val count: Int,
    val isToday: Boolean,
)

@Immutable
data class CreatorProfile(
    val id: String,
    val nickname: String,
    val avatarUrl: String?,
    val bio: String,
    val accountStatus: String,
    val accountStatusLabel: String?,
    val statusReason: String?,
    val certificationLabel: String?,
    val mfaEnabled: Boolean,
    val stage: CreatorStage,
)

@Immutable
data class CreatorKpis(
    val periodViews: Int,
    val prevViews: Int,
    val viewsDeltaPct: Double?,
    val periodLikes: Int,
    val prevLikes: Int,
    val likesDeltaPct: Double?,
    val periodSaves: Int,
    val prevSaves: Int,
    val savesDeltaPct: Double?,
    val periodComments: Int,
    val prevComments: Int,
    val commentsDeltaPct: Double?,
    val periodNetFollowers: Int,
    val prevNetFollowers: Int,
    val followersDeltaPct: Double?,
    val totalFollowers: Int,
    val totalViews: Int,
    val completionRate: Double,
    val prevCompletionRate: Double,
    val avgImageDepth: Double?,
    val publishedCount: Int,
    val draftCount: Int,
    val pendingCount: Int,
    val rejectedCount: Int,
    val periodPostsCount: Int?,
    val engagementRate: Double?,
    val prevEngagementRate: Double?,
)

@Immutable
data class CreatorRadarItem(
    val key: String,
    val label: String,
    val mine: Double,
    val peerAvg: Double,
    val scoreMine: Int,
    val scorePeer: Int,
    val percentile: Int,
)

@Immutable
data class CreatorDailyPoint(
    val date: String,
    val views: Int,
    val likes: Int,
    val saves: Int,
    val comments: Int,
    val followsGained: Int,
    val unfollows: Int,
    val netFollowers: Int,
    val revisits: Int,
    val completions: Int,
)

@Immutable
data class CreatorIncentiveBreakdown(
    val basePoints: Int,
    val qualityBonus: Int,
    val topicBonus: Int,
    val specialtyBonus: Int = 0,
    val multiplier: Double,
    val totalPoints: Int,
    val reason: String,
    val isEstimated: Boolean,
)

@Immutable
data class CreatorWork(
    val id: String,
    val clientId: Int?,
    val title: String,
    val summary: String,
    val coverUrl: String?,
    val isVideo: Boolean,
    val isPrivate: Boolean,
    val visibility: String,
    val imageCount: Int?,
    val durationSec: Int?,
    val status: String,
    val topic: String?,
    val publishedAt: String?,
    val createdAt: String?,
    val views: Int,
    val likes: Int,
    val saves: Int,
    val comments: Int,
    val completionRate: Double?,
    val avgImageDepth: Double?,
    val isFeatured: Boolean,
    val href: String?,
    val incentivePoints: Int?,
    val incentiveBreakdown: CreatorIncentiveBreakdown?,
)

@Immutable
data class CreatorSourceItem(
    val key: String,
    val label: String,
    val count: Int,
    val pct: Double,
    val deltaPct: Double?,
)

@Immutable
data class CreatorInterestItem(
    val name: String,
    val count: Int,
    val pct: Double,
)

@Immutable
data class CreatorActiveHour(
    val hour: Int,
    val count: Int,
)

@Immutable
data class CreatorFans(
    val total: Int,
    val gained: Int,
    val unfollows: Int,
    val netGained: Int,
    val revisits: Int,
    val sources: List<CreatorSourceItem>,
    val interests: List<CreatorInterestItem>,
    val activeHours: List<CreatorActiveHour>,
)

@Immutable
data class CreatorWeeklyMission(
    val key: String,
    val title: String,
    val description: String,
    val progress: Int,
    val target: Int,
    val claimed: Boolean,
    val points: Int,
)

@Immutable
data class CreatorIncentiveRule(
    val key: String,
    val title: String,
    val description: String,
)

@Immutable
data class CreatorStreak(
    val currentDays: Int = 0,
    val bestDays: Int = 0,
    val bonusMultiplier: Double = 0.0,
    val badgeLabel: String? = null,
    val nextTargetDays: Int? = 3,
    val nextBonusMultiplier: Double? = 0.05,
    val protectionAvailable: Boolean = false,
    val protectionUsedThisMonth: Int = 0,
    val canProtectToday: Boolean = false,
    val protectedDate: String? = null,
)

@Immutable
data class CreatorSpecialtySummary(
    val livePhotoCount: Int = 0,
    val livePhotoBonus: Int = 0,
    val appAcquisitionCount: Int = 0,
    val appAcquisitionBonus: Int = 0,
    val featuredCount: Int = 0,
    val featuredBonus: Int = 0,
    val totalSpecialtyBonus: Int = 0,
)

@Immutable
data class CreatorPerk(
    val key: String,
    val title: String,
    val description: String,
    val thresholdPoints: Int,
    val rewardExp: Int,
    val rewardType: String = "exp",
    val unlocked: Boolean = false,
    val claimed: Boolean = false,
    val claimedAt: String? = null,
)

@Immutable
data class CreatorPeerRank(
    val level: Int = 1,
    val levelTitle: String = "",
    val percentile: Int = 0,
    val peerCount: Int = 0,
    val sampleSufficient: Boolean = false,
    val label: String = "",
)

@Immutable
data class CreatorIncentiveLedgerItem(
    val postId: String,
    val clientId: Int?,
    val title: String,
    val coverUrl: String?,
    val basePoints: Int,
    val qualityBonus: Int,
    val topicBonus: Int,
    val specialtyBonus: Int = 0,
    val multiplier: Double,
    val totalPoints: Int,
    val reason: String,
    val createdAt: String?,
)

@Immutable
data class CreatorIncentiveSummary(
    val totalPool: Int,
    val periodPoints: Int,
    val multiplier: Double,
    val activityMultiplier: Double = 1.0,
    val dailyCapUsed: Int = 0,
    val dailyCapMax: Int = 5,
    val tierLabel: String,
    val nextTierTarget: Int?,
    val nextTierMultiplier: Double?,
    val remainingToNext: Int,
    val periodPublishedCount: Int,
    val rules: List<CreatorIncentiveRule>,
    val ledger: List<CreatorIncentiveLedgerItem>,
    val streak: CreatorStreak? = null,
    val specialtySummary: CreatorSpecialtySummary? = null,
    val perks: List<CreatorPerk> = emptyList(),
    val peerRank: CreatorPeerRank? = null,
    val isEstimated: Boolean,
)

@Immutable
data class CreatorRewards(
    val expTotal: Int,
    val level: Int,
    val levelTitle: String,
    val seriesCount: Int,
    val totalUrges: Int,
    val periodUrges: Int,
    val appCount: Int,
    val appAcquisitions: Int,
    val featuredCount: Int,
    val weekStart: String?,
    val weeklyMissions: List<CreatorWeeklyMission>,
)

@Immutable
data class CreatorAnalyticsData(
    val days: Int,
    val generatedAt: String,
    val profile: CreatorProfile,
    val kpis: CreatorKpis,
    val radar: List<CreatorRadarItem>,
    val daily: List<CreatorDailyPoint>,
    val latestWork: CreatorWork?,
    val topWork: CreatorWork?,
    val works: List<CreatorWork>,
    val fans: CreatorFans,
    val rewards: CreatorRewards,
    val redDots: CreatorRedDots,
    val diagnosticTips: List<String>,
    val weeklyCalendar: List<CreatorCalendarDay>,
    val incentives: CreatorIncentiveSummary?,
)

@Immutable
data class CreatorInspirationItem(
    val id: String,
    val title: String,
    val description: String,
    val badge: String?,
    val topicName: String?,
    val metricLabel: String?,
    val startsAt: String?,
    val endsAt: String?,
    val coverUrl: String?,
    val href: String?,
    val clientId: Int?,
    val participantCount: Int?,
    val postCount: Int?,
    val views: Int?,
    val likes: Int?,
    val saves: Int?,
    val pct: Double?,
    val preferredFormat: String?,
)

@Immutable
data class CreatorInspirationData(
    val tab: CreatorInspirationTab,
    val items: List<CreatorInspirationItem>,
    val message: String?,
)

@Immutable
data class CreatorCheckItem(
    val id: String,
    val category: String,
    val title: String,
    val status: String,
    val detail: String,
    val actionLabel: String?,
    val actionHref: String?,
)

@Immutable
data class CreatorAccountCheckData(
    val score: Int,
    val status: String,
    val summary: String,
    val checks: List<CreatorCheckItem>,
)

@Immutable
data class CreatorPrecheckData(
    val score: Int,
    val level: String,
    val checks: List<CreatorCheckItem>,
)

@Immutable
data class DeltaDisplay(val text: String, val tone: String)

@Immutable
data class StatusDisplay(val label: String, val tone: String)

/* ==================== JSON Helpers ==================== */

private fun JSONObject.optCleanString(key: String): String? {
    if (!has(key) || isNull(key)) return null
    val raw = optString(key, "").trim()
    return if (raw.isEmpty() || raw.equals("null", ignoreCase = true)) null else raw
}

private fun JSONObject.optNullableDouble(key: String): Double? {
    if (!has(key) || isNull(key)) return null
    val value = optDouble(key, Double.NaN)
    return if (value.isFinite()) value else null
}

private fun JSONObject.optNullableInt(key: String): Int? {
    if (!has(key) || isNull(key)) return null
    val value = optDouble(key, Double.NaN)
    return if (value.isFinite()) value.roundToInt() else null
}

private fun JSONArray?.toObjects(): List<JSONObject> {
    if (this == null) return emptyList()
    return buildList(length()) {
        for (i in 0 until length()) {
            optJSONObject(i)?.let(::add)
        }
    }
}

/* ==================== Defensive Parsers ==================== */

object CreatorParsers {
    fun parseAnalytics(root: JSONObject): CreatorAnalyticsData {
        val days = when (root.optInt("days", 7)) {
            30 -> 30
            90 -> 90
            else -> 7
        }
        val profileObj = root.optJSONObject("profile") ?: JSONObject()
        val stageObj = profileObj.optJSONObject("stage") ?: JSONObject()
        val profile = CreatorProfile(
            id = profileObj.optCleanString("id").orEmpty(),
            nickname = profileObj.optCleanString("nickname") ?: "创作者",
            avatarUrl = profileObj.optCleanString("avatarUrl") ?: profileObj.optCleanString("avatar_url"),
            bio = profileObj.optCleanString("bio").orEmpty(),
            accountStatus = profileObj.optCleanString("accountStatus") ?: "normal",
            accountStatusLabel = profileObj.optCleanString("accountStatusLabel"),
            statusReason = profileObj.optCleanString("statusReason"),
            certificationLabel = profileObj.optCleanString("certificationLabel"),
            mfaEnabled = profileObj.optBoolean("mfaEnabled", false),
            stage = CreatorStage(
                key = stageObj.optCleanString("key") ?: "starter",
                title = stageObj.optCleanString("title") ?: "萌新创作者",
                description = stageObj.optCleanString("description") ?: "持续创作，解锁更多成长权益",
                progress = stageObj.optInt("progress", 0).coerceAtLeast(0),
                target = stageObj.optInt("target", 1).coerceAtLeast(1),
            ),
        )

        val kpisObj = root.optJSONObject("kpis") ?: JSONObject()
        val kpis = CreatorKpis(
            periodViews = kpisObj.optInt("periodViews", 0),
            prevViews = kpisObj.optInt("prevViews", 0),
            viewsDeltaPct = kpisObj.optNullableDouble("viewsDeltaPct"),
            periodLikes = kpisObj.optInt("periodLikes", 0),
            prevLikes = kpisObj.optInt("prevLikes", 0),
            likesDeltaPct = kpisObj.optNullableDouble("likesDeltaPct"),
            periodSaves = kpisObj.optInt("periodSaves", 0),
            prevSaves = kpisObj.optInt("prevSaves", 0),
            savesDeltaPct = kpisObj.optNullableDouble("savesDeltaPct"),
            periodComments = kpisObj.optInt("periodComments", 0),
            prevComments = kpisObj.optInt("prevComments", 0),
            commentsDeltaPct = kpisObj.optNullableDouble("commentsDeltaPct"),
            periodNetFollowers = kpisObj.optInt("periodNetFollowers", 0),
            prevNetFollowers = kpisObj.optInt("prevNetFollowers", 0),
            followersDeltaPct = kpisObj.optNullableDouble("followersDeltaPct"),
            totalFollowers = kpisObj.optInt("totalFollowers", 0),
            totalViews = kpisObj.optInt("totalViews", 0),
            completionRate = kpisObj.optNullableDouble("completionRate") ?: 0.0,
            prevCompletionRate = kpisObj.optNullableDouble("prevCompletionRate") ?: 0.0,
            avgImageDepth = kpisObj.optNullableDouble("avgImageDepth"),
            publishedCount = kpisObj.optInt("publishedCount", 0),
            draftCount = kpisObj.optInt("draftCount", 0),
            pendingCount = kpisObj.optInt("pendingCount", 0),
            rejectedCount = kpisObj.optInt("rejectedCount", 0),
            periodPostsCount = kpisObj.optNullableInt("periodPostsCount"),
            engagementRate = kpisObj.optNullableDouble("engagementRate")
                ?: kpisObj.optNullableDouble("engagementIndex"),
            prevEngagementRate = kpisObj.optNullableDouble("prevEngagementRate"),
        )

        val radar = root.optJSONArray("radar").toObjects().map { obj ->
            CreatorRadarItem(
                key = obj.optCleanString("key").orEmpty(),
                label = obj.optCleanString("label").orEmpty(),
                mine = obj.optNullableDouble("mine") ?: 0.0,
                peerAvg = obj.optNullableDouble("peerAvg") ?: 0.0,
                scoreMine = obj.optInt("scoreMine", 0).coerceIn(0, 100),
                scorePeer = obj.optInt("scorePeer", 0).coerceIn(0, 100),
                percentile = obj.optInt("percentile", 50).coerceIn(0, 100),
            )
        }

        val daily = root.optJSONArray("daily").toObjects().map { obj ->
            CreatorDailyPoint(
                date = obj.optCleanString("date").orEmpty(),
                views = obj.optInt("views", 0),
                likes = obj.optInt("likes", 0),
                saves = obj.optInt("saves", 0),
                comments = obj.optInt("comments", 0),
                followsGained = obj.optInt("followsGained", 0),
                unfollows = obj.optInt("unfollows", 0),
                netFollowers = obj.optInt("netFollowers", 0),
                revisits = obj.optInt("revisits", 0),
                completions = obj.optInt("completions", 0),
            )
        }

        val works = root.optJSONArray("works").toObjects().map(::parseWork)
        val latestWork = root.optJSONObject("latestWork")?.let(::parseWork)
        val topWork = root.optJSONObject("topWork")?.let(::parseWork)

        val fansObj = root.optJSONObject("fans") ?: JSONObject()
        val sources = fansObj.optJSONArray("sources").toObjects().map { obj ->
            CreatorSourceItem(
                key = obj.optCleanString("key").orEmpty(),
                label = obj.optCleanString("label") ?: "其他",
                count = obj.optInt("count", 0),
                pct = obj.optNullableDouble("pct") ?: 0.0,
                deltaPct = obj.optNullableDouble("deltaPct"),
            )
        }
        val interests = fansObj.optJSONArray("interests").toObjects().map { obj ->
            CreatorInterestItem(
                name = obj.optCleanString("name").orEmpty(),
                count = obj.optInt("count", 0),
                pct = obj.optNullableDouble("pct") ?: 0.0,
            )
        }.filter { it.name.isNotBlank() }
        val activeHours = fansObj.optJSONArray("activeHours").toObjects().map { obj ->
            CreatorActiveHour(
                hour = obj.optInt("hour", 0).coerceIn(0, 23),
                count = obj.optInt("count", 0).coerceAtLeast(0),
            )
        }
        val fans = CreatorFans(
            total = fansObj.optInt("total", kpis.totalFollowers),
            gained = fansObj.optInt("gained", 0),
            unfollows = fansObj.optInt("unfollows", 0),
            netGained = fansObj.optInt("netGained", 0),
            revisits = fansObj.optInt("revisits", 0),
            sources = sources,
            interests = interests,
            activeHours = activeHours,
        )

        val rewardsObj = root.optJSONObject("rewards") ?: JSONObject()
        val missions = rewardsObj.optJSONArray("weeklyMissions").toObjects().map { obj ->
            CreatorWeeklyMission(
                key = obj.optCleanString("key").orEmpty(),
                title = obj.optCleanString("title") ?: "创作者任务",
                description = obj.optCleanString("description").orEmpty(),
                progress = obj.optInt("progress", 0).coerceAtLeast(0),
                target = obj.optInt("target", 1).coerceAtLeast(1),
                claimed = obj.optBoolean("claimed", false),
                points = obj.optInt("points", 0).coerceAtLeast(0),
            )
        }
        val rewards = CreatorRewards(
            expTotal = rewardsObj.optInt("expTotal", 0),
            level = rewardsObj.optInt("level", 1).coerceAtLeast(1),
            levelTitle = rewardsObj.optCleanString("levelTitle") ?: "初遇创作者",
            seriesCount = rewardsObj.optInt("seriesCount", 0),
            totalUrges = rewardsObj.optInt("totalUrges", 0),
            periodUrges = rewardsObj.optInt("periodUrges", 0),
            appCount = rewardsObj.optInt("appCount", 0),
            appAcquisitions = rewardsObj.optInt("appAcquisitions", 0),
            featuredCount = rewardsObj.optInt("featuredCount", 0),
            weekStart = rewardsObj.optCleanString("weekStart"),
            weeklyMissions = missions,
        )

        val redObj = root.optJSONObject("redDots") ?: JSONObject()
        val redDots = CreatorRedDots(
            analytics = redObj.optBoolean("analytics", false),
            overview = redObj.optBoolean("overview", false),
            works = redObj.optBoolean("works", false),
            fans = redObj.optBoolean("fans", false),
            rewards = redObj.optBoolean("rewards", false) || redObj.optBoolean("incentives", false),
            inspiration = redObj.optBoolean("inspiration", false),
            check = redObj.optBoolean("check", false),
        )

        val tips = mutableListOf<String>()
        root.optJSONArray("diagnosticTips")?.let { arr ->
            for (i in 0 until arr.length()) {
                val t = arr.optString(i, "").trim()
                if (t.isNotBlank() && t != "null") tips += t
            }
        }

        val todayKey = shanghaiTodayKey()
        val rawCalArr = root.optJSONArray("weeklyPostingDays") ?: root.optJSONArray("weeklyCalendar")
        val calendar = rawCalArr.toObjects().mapIndexed { idx, obj ->
            val date = obj.optCleanString("date").orEmpty()
            val label = obj.optCleanString("label") ?: WEEKDAY_LABELS.getOrElse(idx) { "" }
            val count = obj.optInt("count", if (obj.optBoolean("posted", false)) 1 else 0)
            CreatorCalendarDay(
                key = obj.optCleanString("key") ?: date.ifBlank { "d-$idx" },
                label = label,
                date = date,
                posted = obj.optBoolean("posted", count > 0),
                count = count,
                isToday = if (obj.has("isToday")) obj.optBoolean("isToday", false) else (date == todayKey),
            )
        }

        val incentives = root.optJSONObject("incentives")?.let(::parseIncentives)

        return CreatorAnalyticsData(
            days = days,
            generatedAt = root.optCleanString("generatedAt").orEmpty(),
            profile = profile,
            kpis = kpis,
            radar = radar,
            daily = daily,
            latestWork = latestWork,
            topWork = topWork,
            works = works,
            fans = fans,
            rewards = rewards,
            redDots = redDots,
            diagnosticTips = tips,
            weeklyCalendar = calendar,
            incentives = incentives,
        )
    }

    private fun parseWork(obj: JSONObject): CreatorWork {
        val visibility = obj.optCleanString("visibility") ?: "public"
        val isPrivate = obj.optBoolean("isPrivate", visibility == "private" || visibility == "self")
        val bdObj = obj.optJSONObject("incentiveBreakdown")
        val breakdown = bdObj?.let { b ->
            val base = b.optInt("basePoints", 0)
            val quality = b.optNullableInt("qualityBonus") ?: b.optInt("engagementBonus", 0)
            val topic = b.optNullableInt("topicBonus") ?: b.optInt("eventBonus", 0)
            val specialty = b.optInt("specialtyBonus", 0).coerceAtLeast(0)
            val mult = b.optNullableDouble("multiplier") ?: 1.0
            val total = b.optNullableInt("totalPoints")
                ?: ((base + quality + topic + specialty) * mult).roundToInt()
            CreatorIncentiveBreakdown(
                basePoints = base,
                qualityBonus = quality,
                topicBonus = topic,
                specialtyBonus = specialty,
                multiplier = mult,
                totalPoints = total,
                reason = b.optCleanString("reason").orEmpty(),
                isEstimated = b.optBoolean("isEstimated", false),
            )
        }
        return CreatorWork(
            id = obj.optCleanString("id").orEmpty(),
            clientId = obj.optNullableInt("clientId"),
            title = obj.optCleanString("title") ?: "未命名作品",
            summary = obj.optCleanString("summary").orEmpty(),
            coverUrl = obj.optCleanString("coverUrl"),
            isVideo = obj.optBoolean("isVideo", false),
            isPrivate = isPrivate,
            visibility = visibility,
            imageCount = obj.optNullableInt("imageCount"),
            durationSec = obj.optNullableInt("durationSec") ?: obj.optNullableInt("videoDuration"),
            status = obj.optCleanString("status") ?: "published",
            topic = obj.optCleanString("topic"),
            publishedAt = obj.optCleanString("publishedAt"),
            createdAt = obj.optCleanString("createdAt"),
            views = obj.optInt("views", 0),
            likes = obj.optInt("likes", 0),
            saves = obj.optInt("saves", 0),
            comments = obj.optInt("comments", 0),
            completionRate = obj.optNullableDouble("completionRate"),
            avgImageDepth = obj.optNullableDouble("avgImageDepth"),
            isFeatured = obj.optBoolean("isFeatured", false),
            href = obj.optCleanString("href"),
            incentivePoints = obj.optNullableInt("incentivePoints"),
            incentiveBreakdown = breakdown,
        )
    }

    private fun parseIncentives(obj: JSONObject): CreatorIncentiveSummary {
        val mult = obj.optNullableDouble("multiplier") ?: 1.0
        val count = obj.optInt("periodPublishedCount", 0)
        val activityMult = obj.optNullableDouble("activityMultiplier") ?: when {
            count >= 5 -> 1.5
            count >= 3 -> 1.2
            else -> 1.0
        }
        val dailyCapUsed = obj.optInt("dailyCapUsed", 0).coerceAtLeast(0)
        val dailyCapMax = obj.optInt("dailyCapMax", 5).coerceAtLeast(1)
        val nextObj = obj.optJSONObject("nextTier")
        val nextTarget = nextObj?.optNullableInt("nextCount") ?: obj.optNullableInt("nextTierTarget")
        val nextMult = nextObj?.optNullableDouble("nextMultiplier") ?: obj.optNullableDouble("nextTierMultiplier")
        val remaining = nextObj?.optNullableInt("remaining")
            ?: if (nextTarget != null) (nextTarget - count).coerceAtLeast(0) else 0
        val tierLabel = obj.optCleanString("tierLabel") ?: when {
            activityMult >= 1.5 -> "高产创作者 ×1.5"
            activityMult >= 1.2 -> "稳定更新 ×1.2"
            else -> "基础激励 ×1.0"
        }
        val rules = obj.optJSONArray("rules").toObjects().map { r ->
            CreatorIncentiveRule(
                key = r.optCleanString("key").orEmpty(),
                title = r.optCleanString("title").orEmpty(),
                description = r.optCleanString("description").orEmpty(),
            )
        }.filter { it.title.isNotBlank() }
        val ledger = obj.optJSONArray("ledger").toObjects().map { l ->
            CreatorIncentiveLedgerItem(
                postId = l.optCleanString("postId") ?: l.optCleanString("id").orEmpty(),
                clientId = l.optNullableInt("clientId"),
                title = l.optCleanString("title") ?: "未命名作品",
                coverUrl = l.optCleanString("coverUrl"),
                basePoints = l.optInt("basePoints", 0),
                qualityBonus = l.optNullableInt("qualityBonus") ?: l.optInt("engagementBonus", 0),
                topicBonus = l.optNullableInt("topicBonus") ?: l.optInt("eventBonus", 0),
                specialtyBonus = l.optInt("specialtyBonus", 0).coerceAtLeast(0),
                multiplier = l.optNullableDouble("multiplier") ?: mult,
                totalPoints = l.optInt("totalPoints", 0),
                reason = l.optCleanString("reason").orEmpty(),
                createdAt = l.optCleanString("createdAt"),
            )
        }
        val streak = obj.optJSONObject("streak")?.let { s ->
            CreatorStreak(
                currentDays = s.optInt("currentDays", 0).coerceAtLeast(0),
                bestDays = s.optInt("bestDays", 0).coerceAtLeast(0),
                bonusMultiplier = (s.optNullableDouble("bonusMultiplier") ?: 0.0).coerceAtLeast(0.0),
                badgeLabel = s.optCleanString("badgeLabel"),
                nextTargetDays = s.optNullableInt("nextTargetDays"),
                nextBonusMultiplier = s.optNullableDouble("nextBonusMultiplier"),
                protectionAvailable = s.optBoolean("protectionAvailable", false),
                protectionUsedThisMonth = s.optInt("protectionUsedThisMonth", 0).coerceAtLeast(0),
                canProtectToday = s.optBoolean("canProtectToday", false),
                protectedDate = s.optCleanString("protectedDate"),
            )
        }
        val specialtySummary = obj.optJSONObject("specialtySummary")?.let { sp ->
            CreatorSpecialtySummary(
                livePhotoCount = sp.optInt("livePhotoCount", 0).coerceAtLeast(0),
                livePhotoBonus = sp.optInt("livePhotoBonus", 0).coerceAtLeast(0),
                appAcquisitionCount = sp.optInt("appAcquisitionCount", 0).coerceAtLeast(0),
                appAcquisitionBonus = sp.optInt("appAcquisitionBonus", 0).coerceAtLeast(0),
                featuredCount = sp.optInt("featuredCount", 0).coerceAtLeast(0),
                featuredBonus = sp.optInt("featuredBonus", 0).coerceAtLeast(0),
                totalSpecialtyBonus = sp.optInt("totalSpecialtyBonus", 0).coerceAtLeast(0),
            )
        }
        val perks = obj.optJSONArray("perks").toObjects().map { p ->
            CreatorPerk(
                key = p.optCleanString("key").orEmpty(),
                title = p.optCleanString("title") ?: "里程碑权益",
                description = p.optCleanString("description").orEmpty(),
                thresholdPoints = p.optInt("thresholdPoints", 0).coerceAtLeast(0),
                rewardExp = p.optInt("rewardExp", 0).coerceAtLeast(0),
                rewardType = p.optCleanString("rewardType") ?: "exp",
                unlocked = p.optBoolean("unlocked", false),
                claimed = p.optBoolean("claimed", false),
                claimedAt = p.optCleanString("claimedAt"),
            )
        }.filter { it.key.isNotBlank() }
        val peerRank = obj.optJSONObject("peerRank")?.let { pr ->
            CreatorPeerRank(
                level = pr.optInt("level", 1).coerceAtLeast(1),
                levelTitle = pr.optCleanString("levelTitle").orEmpty(),
                percentile = pr.optInt("percentile", 0).coerceIn(0, 100),
                peerCount = pr.optInt("peerCount", 0).coerceAtLeast(0),
                sampleSufficient = pr.optBoolean("sampleSufficient", false),
                label = pr.optCleanString("label").orEmpty(),
            )
        }
        return CreatorIncentiveSummary(
            totalPool = obj.optInt("totalPool", 0),
            periodPoints = obj.optInt("periodPoints", 0),
            multiplier = mult,
            activityMultiplier = activityMult,
            dailyCapUsed = dailyCapUsed,
            dailyCapMax = dailyCapMax,
            tierLabel = tierLabel,
            nextTierTarget = nextTarget,
            nextTierMultiplier = nextMult,
            remainingToNext = remaining,
            periodPublishedCount = count,
            rules = rules,
            ledger = ledger,
            streak = streak,
            specialtySummary = specialtySummary,
            perks = perks,
            peerRank = peerRank,
            isEstimated = obj.optBoolean("isEstimated", false),
        )
    }

    fun parseInspiration(root: JSONObject, fallbackTab: CreatorInspirationTab): CreatorInspirationData {
        val tabKey = root.optCleanString("tab")
        val tab = CreatorInspirationTab.entries.firstOrNull { it.key == tabKey } ?: fallbackTab
        val items = root.optJSONArray("items").toObjects().mapIndexed { idx, obj ->
            val rawName = obj.optCleanString("name")
            val rawTopic = obj.optCleanString("topicName") ?: obj.optCleanString("tagName") ?: rawName
            CreatorInspirationItem(
                id = obj.optCleanString("id") ?: "insp-${tab.key}-$idx",
                title = obj.optCleanString("title") ?: rawName ?: "热门选题",
                description = obj.optCleanString("description").orEmpty(),
                badge = obj.optCleanString("badge"),
                topicName = rawTopic?.takeIf { it != "未分类" },
                metricLabel = obj.optCleanString("metricLabel"),
                startsAt = obj.optCleanString("startsAt"),
                endsAt = obj.optCleanString("endsAt"),
                coverUrl = obj.optCleanString("coverUrl"),
                href = obj.optCleanString("href"),
                clientId = obj.optNullableInt("clientId"),
                participantCount = obj.optNullableInt("participantCount"),
                postCount = obj.optNullableInt("postCount"),
                views = obj.optNullableInt("views") ?: obj.optNullableInt("totalViews"),
                likes = obj.optNullableInt("likes"),
                saves = obj.optNullableInt("saves"),
                pct = obj.optNullableDouble("pct"),
                preferredFormat = obj.optCleanString("preferredFormat"),
            )
        }
        return CreatorInspirationData(
            tab = tab,
            items = items,
            message = root.optCleanString("message"),
        )
    }

    fun parseAccountCheck(root: JSONObject): CreatorAccountCheckData {
        val checks = root.optJSONArray("checks").toObjects().map(::parseCheckItem)
        return CreatorAccountCheckData(
            score = root.optInt("score", 0).coerceIn(0, 100),
            status = root.optCleanString("status") ?: "pass",
            summary = root.optCleanString("summary").orEmpty(),
            checks = checks,
        )
    }

    fun parsePrecheck(root: JSONObject): CreatorPrecheckData {
        val checks = root.optJSONArray("checks").toObjects().map(::parseCheckItem)
        return CreatorPrecheckData(
            score = root.optInt("score", 0).coerceIn(0, 100),
            level = root.optCleanString("level") ?: "pass",
            checks = checks,
        )
    }

    private fun parseCheckItem(obj: JSONObject): CreatorCheckItem = CreatorCheckItem(
        id = obj.optCleanString("id").orEmpty(),
        category = obj.optCleanString("category").orEmpty(),
        title = obj.optCleanString("title").orEmpty(),
        status = obj.optCleanString("status") ?: "info",
        detail = obj.optCleanString("detail").orEmpty(),
        actionLabel = obj.optCleanString("actionLabel"),
        actionHref = obj.optCleanString("actionHref"),
    )
}

/* ==================== Formatters & Domain Resolvers ==================== */

private val SHANGHAI_ZONE: ZoneId = ZoneId.of("Asia/Shanghai")
private val DATE_TIME_FMT: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm", Locale.CHINA)
private val SHORT_DATE_FMT: DateTimeFormatter = DateTimeFormatter.ofPattern("M/d", Locale.CHINA)
private val WEEKDAY_LABELS = listOf("一", "二", "三", "四", "五", "六", "日")

private fun shanghaiTodayKey(): String = LocalDate.now(SHANGHAI_ZONE).toString()

private fun parseInstant(raw: String?): Instant? {
    if (raw.isNullOrBlank()) return null
    return runCatching { Instant.parse(raw) }
        .recoverCatching { OffsetDateTime.parse(raw).toInstant() }
        .getOrNull()
}

fun formatCompactNumber(value: Number?): String {
    val n = value?.toDouble() ?: 0.0
    if (!n.isFinite()) return "0"
    val absVal = abs(n)
    return when {
        absVal >= 100_000_000.0 -> {
            val scaled = n / 100_000_000.0
            if (absVal >= 1_000_000_000.0) String.format(Locale.CHINA, "%.0f亿", scaled)
            else String.format(Locale.CHINA, "%.1f亿", scaled).replace(".0亿", "亿")
        }
        absVal >= 10_000.0 -> {
            val scaled = n / 10_000.0
            if (absVal >= 100_000.0) String.format(Locale.CHINA, "%.0fw", scaled)
            else String.format(Locale.CHINA, "%.1fw", scaled).replace(".0w", "w")
        }
        absVal >= 1_000.0 -> String.format(Locale.CHINA, "%.1fk", n / 1_000.0).replace(".0k", "k")
        else -> String.format(Locale.CHINA, "%,d", n.roundToLong())
    }
}

fun formatPct(value: Double?, digits: Int = 1): String {
    val n = value ?: 0.0
    if (!n.isFinite()) return "0%"
    val normalized = if (abs(n) <= 1.0 && n != 0.0 && n % 1.0 != 0.0) n * 100.0 else n
    val formatted = String.format(Locale.US, "%.${digits}f", normalized).replace(Regex("\\.0+$"), "")
    return "$formatted%"
}

fun formatDelta(value: Double?): DeltaDisplay {
    val n = value ?: 0.0
    if (!n.isFinite() || abs(n) < 0.05) return DeltaDisplay("0%", "flat")
    val rounded = String.format(Locale.US, "%.1f", abs(n)).replace(".0", "")
    return if (n > 0) DeltaDisplay("+$rounded%", "up") else DeltaDisplay("-$rounded%", "down")
}

fun formatShortDate(raw: String?): String {
    if (raw.isNullOrBlank()) return ""
    val instant = parseInstant(raw)
    if (instant != null) return SHORT_DATE_FMT.format(instant.atZone(SHANGHAI_ZONE))
    val date = runCatching { LocalDate.parse(raw.take(10)) }.getOrNull()
    if (date != null) return SHORT_DATE_FMT.format(date)
    return raw.drop(5).take(5)
}

fun formatDateTime(raw: String?): String {
    if (raw.isNullOrBlank()) return ""
    val instant = parseInstant(raw)
    if (instant != null) return DATE_TIME_FMT.format(instant.atZone(SHANGHAI_ZONE))
    return raw.replace('T', ' ').take(16)
}

fun formatDuration(seconds: Int?): String {
    val s = max(0, seconds ?: 0)
    val safe = if (s <= 0) 15 else s
    val m = safe / 60
    val rem = safe % 60
    return String.format(Locale.US, "%02d:%02d", m, rem)
}

fun formatMetricValue(key: String, value: Double): String =
    if (key.contains("rate", ignoreCase = true) || key.contains("completion", ignoreCase = true)) {
        formatPct(value)
    } else {
        formatCompactNumber(value)
    }

fun mapAccountStatus(raw: String?, explicitLabel: String? = null): StatusDisplay {
    val s = raw.orEmpty().trim().lowercase(Locale.ROOT)
    val tone = when {
        s.isEmpty() || s == "normal" || s == "active" || s == "good" || s == "ok" || s.contains("正常") -> "pass"
        s == "warning" || s == "warn" || s.contains("关注") || s.contains("警告") -> "warn"
        s == "restricted" || s == "banned" || s == "fail" || s.contains("受限") || s.contains("限制") -> "fail"
        else -> "pass"
    }
    val label = explicitLabel?.takeIf { it.isNotBlank() } ?: when (tone) {
        "warn" -> "状态待关注"
        "fail" -> "账号受限"
        else -> "账号正常"
    }
    return StatusDisplay(label, tone)
}

fun mapWorkStatus(raw: String?): StatusDisplay = when (raw.orEmpty().lowercase(Locale.ROOT)) {
    "published", "" -> StatusDisplay("已发布", "green")
    "pending_review", "pending" -> StatusDisplay("审核中", "amber")
    "draft" -> StatusDisplay("草稿", "muted")
    "hidden" -> StatusDisplay("仅自己", "muted")
    "rejected" -> StatusDisplay("需修改", "rose")
    else -> StatusDisplay(raw ?: "已发布", "muted")
}

fun computeTierMultiplier(periodPublishedCount: Int): Triple<Double, String, Int?> {
    val count = max(0, periodPublishedCount)
    return when {
        count >= 5 -> Triple(1.5, "高产创作者 ×1.5", null)
        count >= 3 -> Triple(1.2, "稳定更新 ×1.2", 5)
        else -> Triple(1.0, "基础激励 ×1.0", 3)
    }
}

fun computeWorkIncentive(work: CreatorWork, defaultMultiplier: Double = 1.0): CreatorIncentiveBreakdown {
    work.incentiveBreakdown?.let { return it }
    val isPublished = work.status.isBlank() || work.status == "published"
    if (!isPublished && (work.incentivePoints ?: 0) <= 0) {
        return CreatorIncentiveBreakdown(
            basePoints = 0,
            qualityBonus = 0,
            topicBonus = 0,
            specialtyBonus = 0,
            multiplier = defaultMultiplier,
            totalPoints = 0,
            reason = "",
            isEstimated = true,
        )
    }
    val isRich = work.isVideo || (work.imageCount ?: 0) >= 2
    val base = if (isRich) 150 else 100
    val quality = min(800, work.likes * 4 + work.saves * 6 + work.comments * 5)
    val topic = if (work.isFeatured) 40 else 0
    val mult = if (defaultMultiplier > 0.0) defaultMultiplier else 1.0
    val computedTotal = ((base + quality + topic) * mult).roundToInt()
    val total = work.incentivePoints?.takeIf { it > 0 } ?: computedTotal
    return CreatorIncentiveBreakdown(
        basePoints = base,
        qualityBonus = quality,
        topicBonus = topic,
        specialtyBonus = 0,
        multiplier = mult,
        totalPoints = total,
        reason = "",
        isEstimated = work.incentivePoints == null,
    )
}

fun defaultCreatorPerks(totalPool: Int): List<CreatorPerk> = listOf(
    CreatorPerk("perk_1k_badge", "创作者新星徽章", "解锁主页创作者新星挂件与专属身份标识", 1_000, 50, "badge", unlocked = totalPool >= 1_000),
    CreatorPerk("perk_5k_poster", "限定黑金战报模板", "解锁探索中心黑金限定战报海报样式", 5_000, 120, "poster_template", unlocked = totalPool >= 5_000),
    CreatorPerk("perk_10k_boost", "推荐加速券 ×1", "单篇作品获得社区推荐池加权曝光权益", 10_000, 250, "boost_ticket", unlocked = totalPool >= 10_000),
    CreatorPerk("perk_50k_master", "常青大师套装", "常青大师徽章 + 推荐加速券 ×2 尊享权益", 50_000, 600, "bundle", unlocked = totalPool >= 50_000),
)

fun resolveIncentiveSummary(data: CreatorAnalyticsData): CreatorIncentiveSummary {
    data.incentives?.let { existing ->
        return if (existing.perks.isEmpty()) existing.copy(perks = defaultCreatorPerks(existing.totalPool))
        else existing
    }
    val periodPublished = data.kpis.periodPostsCount ?: data.works.count { it.status == "published" }
    val (mult, tierLabel, nextTarget) = computeTierMultiplier(periodPublished)
    val totalPool = data.works
        .filter { it.status == "published" }
        .sumOf { computeWorkIncentive(it, mult).totalPoints }
    val appBonus = min(200, data.rewards.appAcquisitions * 20)
    val featuredBonus = data.rewards.featuredCount * 100
    return CreatorIncentiveSummary(
        totalPool = totalPool,
        periodPoints = totalPool,
        multiplier = mult,
        activityMultiplier = mult,
        dailyCapUsed = 0,
        dailyCapMax = 5,
        tierLabel = tierLabel,
        nextTierTarget = nextTarget,
        nextTierMultiplier = when (nextTarget) {
            3 -> 1.2
            5 -> 1.5
            else -> null
        },
        remainingToNext = nextTarget?.let { (it - periodPublished).coerceAtLeast(0) } ?: 0,
        periodPublishedCount = periodPublished,
        rules = DEFAULT_INCENTIVE_RULES,
        ledger = emptyList(),
        streak = null,
        specialtySummary = CreatorSpecialtySummary(
            livePhotoCount = 0,
            livePhotoBonus = 0,
            appAcquisitionCount = data.rewards.appAcquisitions,
            appAcquisitionBonus = appBonus,
            featuredCount = data.rewards.featuredCount,
            featuredBonus = featuredBonus,
            totalSpecialtyBonus = appBonus + featuredBonus,
        ),
        perks = defaultCreatorPerks(totalPool),
        peerRank = null,
        isEstimated = true,
    )
}

val DEFAULT_INCENTIVE_RULES = listOf(
    CreatorIncentiveRule("base", "基础发布分", "视频或多图（≥2张）+150，普通图文 +100；单日最多前 5 篇计入基础分。"),
    CreatorIncentiveRule("quality", "互动质量分", "点赞 ×4（上限200）+ 收藏 ×6（上限200）+ 评论 ×5（上限100）+ 完播 ×3（上限300）。"),
    CreatorIncentiveRule("specialty", "专项内容加成", "实况首发 +60、关联应用每次获取 +20（上限200）、官方精选 +100；参与话题或活动单篇额外 +40。"),
    CreatorIncentiveRule("multiplier", "活跃与连更倍率", "3篇×1.2 / 5篇×1.5，连更3/7/14天再叠+0.05/+0.10/+0.15，封顶×1.65"),
)

fun resolveWeeklyCalendar(data: CreatorAnalyticsData): List<CreatorCalendarDay> {
    if (data.weeklyCalendar.size == 7) return data.weeklyCalendar
    val today = LocalDate.now(SHANGHAI_ZONE)
    val monday = today.with(DayOfWeek.MONDAY)
    val countsByDate = mutableMapOf<String, Int>()
    for (w in data.works) {
        if (w.status == "draft") continue
        val instant = parseInstant(w.publishedAt ?: w.createdAt) ?: continue
        val key = instant.atZone(SHANGHAI_ZONE).toLocalDate().toString()
        countsByDate[key] = (countsByDate[key] ?: 0) + 1
    }
    return WEEKDAY_LABELS.mapIndexed { idx, label ->
        val d = monday.plusDays(idx.toLong())
        val key = d.toString()
        val count = countsByDate[key] ?: 0
        CreatorCalendarDay(
            key = key,
            label = label,
            date = key,
            posted = count > 0,
            count = count,
            isToday = d == today,
        )
    }
}

fun resolveDiagnosticTips(data: CreatorAnalyticsData): List<String> {
    if (data.diagnosticTips.isNotEmpty()) return data.diagnosticTips
    val tips = mutableListOf<String>()
    val bestHour = data.fans.activeHours.maxByOrNull { it.count }
    if (bestHour != null && bestHour.count > 0) {
        tips += "读者在 ${bestHour.hour}:00 左右最为活跃，提前 30 分钟发布更容易承接初期流量。"
    }
    if (data.fans.total > 0) {
        val ratio = ((data.fans.revisits.toDouble() / data.fans.total) * 100).roundToInt()
        if (ratio >= 20) {
            tips += "老粉回访占比约 $ratio%，连载合集与固定更新时间能继续放大复访率。"
        }
    }
    val comp = data.radar.firstOrNull { it.key == "completionRate" }
    if (comp != null && comp.mine < comp.peerAvg) {
        tips += "完读率略低于同类作者均值，优化封面与首图信息密度可提升划完率。"
    }
    if (tips.isEmpty()) {
        tips += "保持稳定更新节奏并搭配热门话题标签，有助于系统更精准地推荐给目标读者。"
    }
    return tips
}

fun resolveRedDots(data: CreatorAnalyticsData?): CreatorRedDots {
    val api = data?.redDots
    val hasClaimableMission = data?.rewards?.weeklyMissions?.any { !it.claimed && it.progress >= it.target } == true
    val hasClaimablePerk = data?.incentives?.perks?.any { it.unlocked && !it.claimed } == true
    val hasPendingOrRejected = (data?.kpis?.rejectedCount ?: 0) > 0 || (data?.kpis?.pendingCount ?: 0) > 0
    val statusTone = mapAccountStatus(data?.profile?.accountStatus, data?.profile?.accountStatusLabel).tone
    val hasCheckIssue = statusTone != "pass"
    val rewardsDot = (api?.rewards == true) || hasClaimableMission || hasClaimablePerk
    val worksDot = (api?.works == true) || hasPendingOrRejected
    val checkDot = (api?.check == true) || hasCheckIssue
    return CreatorRedDots(
        analytics = (api?.analytics == true) || rewardsDot || worksDot,
        overview = (api?.overview == true) || hasClaimableMission,
        works = worksDot,
        fans = api?.fans == true,
        rewards = rewardsDot,
        inspiration = api?.inspiration == true,
        check = checkDot,
    )
}
