package com.heika.nativeapp.ui

import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned

/**
 * 原生实景导览锚点注册表：
 * 各业务页面通过 Modifier.tourTarget(key) 实时上报自身在根坐标系中的 Rect，
 * 顶层 WelcomeTourOverlay 据此绘制镂空聚光灯与自动避让悬浮说明卡。
 */
@Stable
class TourTargetRegistry {
    val rects = mutableStateMapOf<String, Rect>()

    /** 导览步骤切换发现页内部子频道（"community" / "ai" / "series"）时的轻量信号。 */
    val requestedDiscoveryChannel = mutableStateOf<String?>(null)

    fun update(key: String, rect: Rect) {
        if (rect.width > 1f && rect.height > 1f) {
            rects[key] = rect
        }
    }

    fun remove(key: String) {
        rects.remove(key)
    }

    operator fun get(key: String): Rect? = rects[key]
}

val LocalTourTargetRegistry = staticCompositionLocalOf<TourTargetRegistry?> { null }

/** 为任意 Compose 组件标记实景导览聚光灯锚点。 */
fun Modifier.tourTarget(key: String): Modifier = composed {
    val registry = LocalTourTargetRegistry.current
    if (registry == null) {
        this
    } else {
        DisposableEffect(registry, key) {
            onDispose { registry.remove(key) }
        }
        this.onGloballyPositioned { coords ->
            if (coords.isAttached) {
                registry.update(key, coords.boundsInRoot())
            }
        }
    }
}
