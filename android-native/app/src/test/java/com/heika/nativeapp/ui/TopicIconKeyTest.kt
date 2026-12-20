package com.heika.nativeapp.ui

import org.junit.Assert.assertEquals
import org.junit.Test

class TopicIconKeyTest {
    @Test
    fun resolveTopicIconKey_respectsExplicitKey() {
        assertEquals("ai", resolveTopicIconKey(name = "任意名称", iconKey = "ai"))
        assertEquals("camera", resolveTopicIconKey(name = "任意名称", iconKey = "CAMERA"))
        assertEquals("brand", resolveTopicIconKey(name = "自定义冷门话题", iconKey = "brand"))
    }

    @Test
    fun resolveTopicIconKey_fallsBackToSemanticName() {
        assertEquals("ai", resolveTopicIconKey(name = "AI 提示词工程"))
        assertEquals("camera", resolveTopicIconKey(name = "街拍与摄影"))
        assertEquals("design", resolveTopicIconKey(name = "UI 设计"))
        assertEquals("code", resolveTopicIconKey(name = "开源开发"))
        assertEquals("brand", resolveTopicIconKey(name = "黑卡共创"))
    }
}
