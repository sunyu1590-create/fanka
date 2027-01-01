package com.heika.nativeapp.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeUiOptionsTest {
    @Test
    fun allPageTransitionOptionsArePersistableAndInvalidValuesFallBack() {
        assertEquals(setOf("lift", "crossfade", "shared"), HeikaPageTransitions.choices)
        HeikaPageTransitions.choices.forEach { assertEquals(it, HeikaPageTransitions.normalize(it)) }
        assertEquals("shared", HeikaPageTransitions.normalize("unknown"))
    }

    @Test
    fun builtInAndOnDemandFontsAreSelectableAndInvalidValuesFallBack() {
        val expectedRemote = setOf(
            "lxgw_wenkai",
            "zhuque_fangsong",
            "zhi_mang_xing",
            "ma_shan_zheng",
            "smiley_sans",
            "yozai",
        )
        assertEquals(setOf("system", "oppo_sans"), HeikaFontCatalog.builtInChoices)
        assertEquals(expectedRemote, HeikaFontCatalog.remoteChoices)
        assertEquals(expectedRemote, HeikaFontDownloader.RESERVED_FONTS.map { it.id }.toSet())
        assertEquals(setOf("system", "oppo_sans") + expectedRemote, HeikaFontCatalog.availableChoices)
        HeikaFontCatalog.availableChoices.forEach { assertEquals(it, HeikaFontCatalog.normalize(it)) }
        assertEquals("oppo_sans", HeikaFontCatalog.normalize("unknown-font"))
        assertEquals("all", HeikaFontCatalog.normalizeScope("all"))
        assertEquals("all", HeikaFontCatalog.normalizeScope("title"))
        assertEquals("all", HeikaFontCatalog.normalizeScope("unknown-scope"))
        assertEquals(
            "https://heika.cloud/api/v1/fonts/file/lxgw_wenkai",
            HeikaFontDownloader.resolveSafeFontUrl("/api/v1/fonts/file/lxgw_wenkai"),
        )
        assertEquals(
            "https://heika.cloud/fonts/lxgw_wenkai.ttf",
            HeikaFontDownloader.resolveSafeFontUrl("https://heika.cloud/fonts/lxgw_wenkai.ttf"),
        )
        assertNull(HeikaFontDownloader.resolveSafeFontUrl("http://heika.cloud/fonts/lxgw_wenkai.ttf"))
        assertNull(HeikaFontDownloader.resolveSafeFontUrl("https://evil.example/font.ttf"))
        assertNull(HeikaFontDownloader.resolveSafeFontUrl("//evil.example/font.ttf"))
        assertNull(HeikaFontDownloader.resolveSafeFontUrl("https://heika.cloud/../secret"))
    }

    @Test
    fun readingSizeChoicesAreStableAndGrowOnlyContentTypography() {
        assertEquals("standard", HeikaReadingSizes.normalize("unknown"))
        assertEquals(1f, HeikaReadingSizes.bodyScale("standard"))
        assertTrue(HeikaReadingSizes.bodyScale("slightly-large") > HeikaReadingSizes.bodyScale("standard"))
        assertTrue(HeikaReadingSizes.bodyScale("large") > HeikaReadingSizes.bodyScale("slightly-large"))
        assertTrue(HeikaReadingSizes.titleScale("large") > HeikaReadingSizes.titleScale("standard"))
    }
}
