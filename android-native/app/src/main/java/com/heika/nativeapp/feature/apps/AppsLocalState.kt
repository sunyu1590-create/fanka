package com.heika.nativeapp.feature.apps

import android.content.Context
import androidx.core.content.edit
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton
import org.json.JSONArray
import org.json.JSONObject

data class ContinuityAppRecord(
    val slug: String,
    val name: String,
    val tagline: String,
    val iconUrl: String?,
    val categoryName: String,
    val isLater: Boolean = false,
)

@Singleton
class AppsLocalState @Inject constructor(
    @ApplicationContext context: Context,
) {
    private val prefs = context.getSharedPreferences("heika_apps_local_v1", Context.MODE_PRIVATE)

    fun exploreBannerSeen(): Boolean = prefs.getBoolean("explore_seen", false)
    fun markExploreBannerSeen() = prefs.edit { putBoolean("explore_seen", true) }

    fun recentSearches(): List<String> {
        val raw = prefs.getString("recent_searches", null) ?: return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { arr.optString(it).takeIf(String::isNotBlank) }.take(6)
        }.getOrDefault(emptyList())
    }

    fun addRecentSearch(query: String) {
        val clean = query.trim()
        if (clean.isBlank()) return
        val next = listOf(clean) + recentSearches().filterNot { it == clean }
        prefs.edit { putString("recent_searches", JSONArray(next.take(6)).toString()) }
    }

    fun clearRecentSearches() = prefs.edit { remove("recent_searches") }

    fun acquiredSlugs(): Set<String> = prefs.getStringSet("acquired_slugs", emptySet()) ?: emptySet()

    fun markAcquired(slug: String) {
        if (slug.isBlank()) return
        val next = acquiredSlugs() + slug
        prefs.edit { putStringSet("acquired_slugs", next) }
    }

    fun installLaterSlugs(): Set<String> = prefs.getStringSet("install_later_slugs", emptySet()) ?: emptySet()

    fun toggleInstallLater(slug: String, name: String, tagline: String, iconUrl: String?): Boolean {
        val current = installLaterSlugs()
        val adding = slug !in current
        val next = if (adding) current + slug else current - slug
        prefs.edit { putStringSet("install_later_slugs", next) }
        recordViewed(slug, name, tagline, iconUrl, if (adding) "稍后安装" else "最近查看")
        return adding
    }

    fun recordViewed(slug: String, name: String, tagline: String, iconUrl: String?, categoryName: String) {
        if (slug.isBlank()) return
        val existing = continuityApps().filterNot { it.slug == slug }
        val arr = JSONArray()
        arr.put(
            JSONObject()
                .put("slug", slug)
                .put("name", name)
                .put("tagline", tagline)
                .put("iconUrl", iconUrl ?: "")
                .put("categoryName", categoryName),
        )
        existing.take(9).forEach {
            arr.put(
                JSONObject()
                    .put("slug", it.slug)
                    .put("name", it.name)
                    .put("tagline", it.tagline)
                    .put("iconUrl", it.iconUrl ?: "")
                    .put("categoryName", it.categoryName),
            )
        }
        prefs.edit { putString("recent_viewed", arr.toString()) }
    }

    fun continuityApps(): List<ContinuityAppRecord> {
        val later = installLaterSlugs()
        val raw = prefs.getString("recent_viewed", null)
        val viewed = runCatching {
            val arr = JSONArray(raw ?: "[]")
            (0 until arr.length()).mapNotNull { idx ->
                val obj = arr.optJSONObject(idx) ?: return@mapNotNull null
                val slug = obj.optString("slug")
                if (slug.isBlank()) return@mapNotNull null
                ContinuityAppRecord(
                    slug = slug,
                    name = obj.optString("name").ifBlank { slug },
                    tagline = obj.optString("tagline"),
                    iconUrl = obj.optString("iconUrl").takeIf { it.isNotBlank() },
                    categoryName = if (slug in later) "稍后安装" else obj.optString("categoryName").ifBlank { "最近查看" },
                    isLater = slug in later,
                )
            }
        }.getOrDefault(emptyList())
        return viewed.sortedByDescending { it.isLater }
    }
}
