package com.heika.nativeapp.feature.detail

import com.heika.nativeapp.feature.apps.AppsPublishState
import com.heika.nativeapp.ui.FloatingVideoItem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MediaViewerAndPublishTest {
    @Test
    fun formatMediaDuration_handlesMinutesAndHours() {
        assertEquals("00:00", formatMediaDuration(0L))
        assertEquals("00:09", formatMediaDuration(9_000L))
        assertEquals("02:05", formatMediaDuration(125_000L))
        assertEquals("1:01:05", formatMediaDuration(3_665_000L))
    }

    @Test
    fun formatMediaSize_formatsBytesKbAndMb() {
        assertEquals("512 B", formatMediaSize(512L))
        assertEquals("128 KB", formatMediaSize(128L * 1024L))
        assertEquals("2.50 MB", formatMediaSize((2.5 * 1024 * 1024).toLong()))
    }

    @Test
    fun mediaItem_andFloatingVideoItem_preserveMetadata() {
        val item = HeikaMediaItem(
            url = "https://moonclean.shop/media/demo.mp4",
            isVideo = true,
            title = "演示视频",
            posterUrl = "https://moonclean.shop/media/poster.webp",
            fileSizeBytes = 2_097_152L,
            savedPercent = 42,
            width = 1920,
            height = 1080,
            durationMs = 45_000L,
        )
        assertTrue(item.isVideo)
        assertEquals(42, item.savedPercent)
        assertEquals(1920, item.width)

        val floating = FloatingVideoItem(
            url = item.url,
            title = item.title,
            posterUrl = item.posterUrl,
            playlistUrls = listOf(item.url),
            playlistIsVideo = listOf(true),
            playlistIndex = 0,
        )
        assertEquals(item.url, floating.url)
        assertEquals(1, floating.playlistUrls.size)
    }

    @Test
    fun publishState_defaultsIncludeEmptyIconCandidates() {
        val state = AppsPublishState()
        assertTrue(state.iconCandidates.isEmpty())
        assertEquals(null, state.lastImageCompressInfo)
        val (score, items) = state.computePrecheck()
        assertTrue(score in 0..100)
        assertFalse(items.isEmpty())
    }
}
