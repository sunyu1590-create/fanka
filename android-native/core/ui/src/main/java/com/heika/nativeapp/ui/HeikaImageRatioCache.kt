package com.heika.nativeapp.ui

import android.util.LruCache

/**
 * 作品首图的宽高比缓存（LRU 限容 400 条，防止长时浏览无限增长）。
 *
 * 详情页头图必须在第一帧就确定容器高度：如果先按兜底比例排版、
 * 等原图解码后再换成真实比例，下方标题与正文会整体上移再落回，观感上就是"页面抖了一下"。
 * 列表卡片的缩略图解码完成时把比例写进这里，点进详情即可零延迟拿到。
 */
object HeikaImageRatioCache {
    private val ratios = LruCache<String, Float>(400)
    /**
     * 瀑布流单次会话锁定的卡片宽高比：
     * 同一张卡片在列表内首次排版后即锁定高度，避免图片解码回填真实比例后，
     * 用户上滑回滚导致卡片高度突变、整列瀑布流重排并产生反弹跳动。
     */
    private val lockedFeedRatios = LruCache<String, Float>(600)

    fun get(postId: String): Float? = if (postId.isBlank()) null else ratios.get(postId)

    /** 获取或锁定信息流卡片的首帧宽高比（已锁定则永久返回锁定时比例，杜绝回滚反弹）。 */
    fun getOrLockFeedRatio(postId: String, serverRatio: Float?, fallback: Float = 0.82f): Float {
        if (postId.isBlank()) return (serverRatio ?: fallback).coerceIn(0.56f, 1.85f)
        lockedFeedRatios.get(postId)?.let { return it }
        val resolved = (ratios.get(postId) ?: serverRatio ?: fallback).coerceIn(0.56f, 1.85f)
        lockedFeedRatios.put(postId, resolved)
        return resolved
    }

    fun remember(postId: String, width: Float, height: Float) {
        if (postId.isBlank() || width <= 0f || height <= 0f) return
        val ratio = width / height
        if (!ratio.isFinite() || ratio <= 0.05f) return
        ratios.put(postId, ratio)
    }

    /** 详情页读到任意比例后回填，供下次直接命中。 */
    fun put(postId: String, ratio: Float) {
        if (postId.isBlank() || !ratio.isFinite() || ratio <= 0.05f) return
        ratios.put(postId, ratio)
    }
}
