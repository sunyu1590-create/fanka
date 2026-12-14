package com.heika.lite

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.TextView
import kotlin.math.abs

/**
 * 零外部依赖的轻量下拉刷新容器。
 * 仅在 WebView 处于顶部 (scrollY == 0) 且明确向下拉动时触发，避免干扰内部横向滚动或正常浏览。
 */
internal class LitePullRefreshLayout(
    context: Context,
    private val onRefresh: () -> Unit
) : FrameLayout(context) {

    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
    private val triggerDistancePx = (72f * resources.displayMetrics.density)
    private val maxPullPx = (116f * resources.displayMetrics.density)

    private var targetWebView: WebView? = null
    private var startX = 0f
    private var startY = 0f
    private var pulling = false
    private var refreshing = false
    private var currentPull = 0f

    private val indicator: TextView = TextView(context).apply {
        text = "下拉刷新"
        textSize = 12f
        setPadding(36, 14, 36, 14)
        gravity = Gravity.CENTER
        visibility = GONE
        elevation = 8f * resources.displayMetrics.density
    }

    init {
        addView(
            indicator,
            LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT).apply {
                gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
                topMargin = (12f * resources.displayMetrics.density).toInt()
            }
        )
        applyTheme(LiteRuntimeState.darkActive)
    }

    fun attachWebView(view: WebView) {
        targetWebView = view
    }

    fun applyTheme(dark: Boolean) {
        val bg = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = 999f
            setColor(if (dark) Color.parseColor("#CC1C1E22") else Color.parseColor("#E6FFFFFF"))
            setStroke(
                (1f * resources.displayMetrics.density).toInt().coerceAtLeast(1),
                if (dark) Color.parseColor("#33FFFFFF") else Color.parseColor("#1A000000")
            )
        }
        indicator.background = bg
        indicator.setTextColor(if (dark) Color.parseColor("#F2F2F7") else Color.parseColor("#1C1C1E"))
    }

    fun finishRefreshing() {
        refreshing = false
        pulling = false
        currentPull = 0f
        indicator.animate().alpha(0f).translationY(0f).setDuration(160).withEndAction {
            indicator.visibility = GONE
            indicator.alpha = 1f
        }.start()
    }

    override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
        val web = targetWebView ?: return false
        if (refreshing) return false

        when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                startX = ev.x
                startY = ev.y
                pulling = false
                currentPull = 0f
            }
            MotionEvent.ACTION_MOVE -> {
                val dx = ev.x - startX
                val dy = ev.y - startY
                if (web.scrollY == 0 && dy > touchSlop * 1.5f && abs(dy) > abs(dx) * 1.6f) {
                    pulling = true
                    return true
                }
            }
        }
        return false
    }

    override fun onTouchEvent(ev: MotionEvent): Boolean {
        if (!pulling || refreshing) return super.onTouchEvent(ev)
        when (ev.actionMasked) {
            MotionEvent.ACTION_MOVE -> {
                val dy = ((ev.y - startY) * 0.45f).coerceIn(0f, maxPullPx)
                currentPull = dy
                indicator.visibility = VISIBLE
                indicator.alpha = (dy / triggerDistancePx).coerceIn(0.25f, 1f)
                indicator.translationY = dy * 0.4f
                indicator.text = if (dy >= triggerDistancePx) "松手刷新" else "下拉刷新"
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                if (currentPull >= triggerDistancePx) {
                    refreshing = true
                    indicator.text = "正在刷新..."
                    onRefresh()
                } else {
                    finishRefreshing()
                }
                pulling = false
                return true
            }
        }
        return super.onTouchEvent(ev)
    }
}
