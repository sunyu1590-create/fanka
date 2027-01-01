package com.heika.nativeapp.feature.profile.creator

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

private fun CreatorDailyPoint.valueFor(metric: CreatorTrendMetric): Int = when (metric) {
    CreatorTrendMetric.VIEWS -> views
    CreatorTrendMetric.INTERACTIONS -> likes + saves + comments
    CreatorTrendMetric.NET_FOLLOWERS -> netFollowers
    CreatorTrendMetric.GAINED -> followsGained
    CreatorTrendMetric.UNFOLLOWS -> unfollows
    CreatorTrendMetric.REVISITS -> revisits
}

/**
 * Douyin Fig 1 trend chart:
 * - Rectangular flat grid
 * - Right-aligned Y ticks
 * - Bottom X date ticks
 * - Single crisp pure-blue smooth line (ZERO gradient fill)
 * - Tap / drag crosshair vertical line + active dot + floating solid pill tooltip
 */
@Composable
fun CreatorTrendChart(
    daily: List<CreatorDailyPoint>,
    title: String,
    palette: CreatorPalette,
    modifier: Modifier = Modifier,
    metric: CreatorTrendMetric = CreatorTrendMetric.VIEWS,
    showMetricTabs: Boolean = true,
    allowedMetrics: List<CreatorTrendMetric> = listOf(
        CreatorTrendMetric.VIEWS,
        CreatorTrendMetric.INTERACTIONS,
        CreatorTrendMetric.NET_FOLLOWERS,
        CreatorTrendMetric.REVISITS,
    ),
    onMetricChange: ((CreatorTrendMetric) -> Unit)? = null,
) {
    var internalMetric by remember { mutableStateOf(metric) }
    val activeMetric = if (showMetricTabs && onMetricChange == null) internalMetric else metric
    var activeIndex by remember(daily, activeMetric) { mutableIntStateOf(-1) }
    val textMeasurer = rememberTextMeasurer()
    val chartFontFamily = com.heika.nativeapp.ui.LocalHeikaFontFamily.current

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = title,
                color = palette.textPrimary,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
            )
            if (activeIndex in daily.indices) {
                val pt = daily[activeIndex]
                val v = pt.valueFor(activeMetric)
                val vText = if (activeMetric.isDelta && v > 0) "+${formatCompactNumber(v)}" else formatCompactNumber(v)
                Text(
                    text = "${formatShortDate(pt.date)} · $vText",
                    color = palette.blue,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            } else if (daily.isNotEmpty()) {
                val total = daily.sumOf { it.valueFor(activeMetric) }
                val tText = if (activeMetric.isDelta && total > 0) "+${formatCompactNumber(total)}" else formatCompactNumber(total)
                Text(
                    text = HeikaLocale.t("累计 $tText"),
                    color = palette.textSecondary,
                    fontSize = 12.sp,
                )
            }
        }

        if (showMetricTabs && allowedMetrics.isNotEmpty()) {
            Spacer(Modifier.height(10.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                allowedMetrics.forEach { m ->
                    val selected = m == activeMetric
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (selected) palette.blueTint else palette.inset)
                            .then(
                                if (selected) {
                                    Modifier.border(1.dp, palette.blueBorder, RoundedCornerShape(8.dp))
                                } else {
                                    Modifier
                                },
                            )
                            .clickable {
                                if (onMetricChange != null) onMetricChange(m) else internalMetric = m
                            }
                            .padding(horizontal = 10.dp, vertical = 5.dp),
                    ) {
                        Text(
                            text = m.label,
                            color = if (selected) palette.blue else palette.textSecondary,
                            fontSize = 12.sp,
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                            maxLines = 1,
                        )
                    }
                }
            }
        }

        Spacer(Modifier.height(14.dp))

        if (daily.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(160.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.inset),
                contentAlignment = Alignment.Center,
            ) {
                Text(HeikaLocale.t("暂无趋势数据"), color = palette.textMuted, fontSize = 12.sp)
            }
            return@Column
        }

        val values = remember(daily, activeMetric) { daily.map { it.valueFor(activeMetric).toFloat() } }
        val minVal = remember(values) { min(0f, values.minOrNull() ?: 0f) }
        val maxVal = remember(values, minVal) {
            val rawMax = values.maxOrNull() ?: 0f
            if (rawMax <= minVal) minVal + 4f else rawMax * 1.15f
        }
        val span = (maxVal - minVal).coerceAtLeast(1f)

        Box(modifier = Modifier.fillMaxWidth()) {
            Canvas(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(188.dp)
                    .pointerInput(daily, activeMetric) {
                        detectTapGestures { offset ->
                            val rightPad = 40.dp.toPx()
                            val plotW = (size.width - rightPad).coerceAtLeast(1f)
                            val idx = if (daily.size <= 1) 0 else {
                                ((offset.x / plotW) * (daily.size - 1)).roundToInt().coerceIn(0, daily.lastIndex)
                            }
                            activeIndex = if (activeIndex == idx) -1 else idx
                        }
                    }
                    .pointerInput(daily, activeMetric) {
                        detectHorizontalDragGestures(
                            onDragEnd = { },
                            onHorizontalDrag = { change, _ ->
                                change.consume()
                                val rightPad = 40.dp.toPx()
                                val plotW = (size.width - rightPad).coerceAtLeast(1f)
                                val idx = if (daily.size <= 1) 0 else {
                                    ((change.position.x / plotW) * (daily.size - 1)).roundToInt().coerceIn(0, daily.lastIndex)
                                }
                                activeIndex = idx
                            },
                        )
                    },
            ) {
                val leftPad = 6.dp.toPx()
                val rightPad = 42.dp.toPx()
                val topPad = 14.dp.toPx()
                val bottomPad = 24.dp.toPx()
                val plotW = (size.width - leftPad - rightPad).coerceAtLeast(1f)
                val plotH = (size.height - topPad - bottomPad).coerceAtLeast(1f)

                val gridColor = palette.hairline
                val tickStyle = TextStyle(color = palette.textMuted, fontSize = 10.sp, fontFamily = chartFontFamily)

                // Horizontal rectangular grid + right-aligned Y labels (4 ticks)
                val yTicks = 3
                for (i in 0..yTicks) {
                    val ratio = i.toFloat() / yTicks
                    val y = topPad + plotH * (1f - ratio)
                    drawLine(
                        color = gridColor,
                        start = Offset(leftPad, y),
                        end = Offset(leftPad + plotW, y),
                        strokeWidth = 1f,
                    )
                    val tickValue = minVal + span * ratio
                    val label = if (abs(tickValue) >= 1000f) formatCompactNumber(tickValue) else tickValue.roundToInt().toString()
                    val measured = textMeasurer.measure(label, tickStyle)
                    drawText(
                        textLayoutResult = measured,
                        topLeft = Offset(
                            x = leftPad + plotW + 6.dp.toPx(),
                            y = y - measured.size.height / 2f,
                        ),
                    )
                }

                // Vertical faint borders forming a clean rectangular grid
                drawLine(gridColor, Offset(leftPad, topPad), Offset(leftPad, topPad + plotH), 1f)
                drawLine(gridColor, Offset(leftPad + plotW, topPad), Offset(leftPad + plotW, topPad + plotH), 1f)

                // Compute smooth points
                val pts = values.mapIndexed { idx, v ->
                    val x = if (values.size <= 1) leftPad + plotW / 2f else leftPad + plotW * idx / (values.size - 1)
                    val y = topPad + plotH * (1f - ((v - minVal) / span))
                    Offset(x, y)
                }

                // X-axis date labels (start, mid, end + optional intermediate)
                val tickIndices = when {
                    daily.size <= 2 -> daily.indices.toList()
                    daily.size <= 8 -> listOf(0, daily.size / 2, daily.lastIndex).distinct()
                    else -> listOf(0, daily.size / 3, (daily.size * 2) / 3, daily.lastIndex).distinct()
                }
                tickIndices.forEach { idx ->
                    val label = formatShortDate(daily[idx].date)
                    val measured = textMeasurer.measure(label, tickStyle)
                    val rawX = pts[idx].x - measured.size.width / 2f
                    val clampedX = rawX.coerceIn(leftPad, (leftPad + plotW - measured.size.width).coerceAtLeast(leftPad))
                    drawText(
                        textLayoutResult = measured,
                        topLeft = Offset(clampedX, topPad + plotH + 7.dp.toPx()),
                    )
                }

                // Build smooth cubic Bezier curve
                val linePath = Path()
                if (pts.isNotEmpty()) {
                    linePath.moveTo(pts.first().x, pts.first().y)
                    for (i in 0 until pts.lastIndex) {
                        val p0 = pts[i]
                        val p1 = pts[i + 1]
                        val ctrlX = (p0.x + p1.x) / 2f
                        linePath.cubicTo(ctrlX, p0.y, ctrlX, p1.y, p1.x, p1.y)
                    }
                }

                // Subtle flat solid tint beneath line (ZERO gradient!)
                if (pts.size >= 2) {
                    val fillPath = Path().apply {
                        addPath(linePath)
                        lineTo(pts.last().x, topPad + plotH)
                        lineTo(pts.first().x, topPad + plotH)
                        close()
                    }
                    drawPath(path = fillPath, color = palette.blue.copy(alpha = 0.055f), style = Fill)
                }

                // Pure solid blue stroke
                drawPath(
                    path = linePath,
                    color = palette.blue,
                    style = Stroke(width = 2.2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round),
                )

                // Small solid dots for short 7-day series
                if (pts.size <= 10) {
                    pts.forEachIndexed { idx, pt ->
                        if (idx != activeIndex) {
                            drawCircle(color = palette.card, radius = 3.2.dp.toPx(), center = pt)
                            drawCircle(color = palette.blue, radius = 2.3.dp.toPx(), center = pt)
                        }
                    }
                }

                // Crosshair + active dot + floating solid tooltip pill
                if (activeIndex in pts.indices) {
                    val p = pts[activeIndex]
                    drawLine(
                        color = palette.blue.copy(alpha = 0.65f),
                        start = Offset(p.x, topPad),
                        end = Offset(p.x, topPad + plotH),
                        strokeWidth = 1.dp.toPx(),
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 5f)),
                    )
                    drawCircle(color = palette.card, radius = 5.5.dp.toPx(), center = p)
                    drawCircle(color = palette.blue, radius = 3.8.dp.toPx(), center = p)

                    val rawVal = daily[activeIndex].valueFor(activeMetric)
                    val valLabel = if (activeMetric.isDelta && rawVal > 0) "+${formatCompactNumber(rawVal)}" else formatCompactNumber(rawVal)
                    val tipText = "${formatShortDate(daily[activeIndex].date)}  $valLabel"
                    val tipStyle = TextStyle(color = palette.tooltipText, fontSize = 11.sp, fontWeight = FontWeight.Medium, fontFamily = chartFontFamily)
                    val tipMeasured = textMeasurer.measure(tipText, tipStyle)
                    val padH = 8.dp.toPx()
                    val padV = 4.dp.toPx()
                    val pillW = tipMeasured.size.width + padH * 2
                    val pillH = tipMeasured.size.height + padV * 2
                    val pillX = (p.x - pillW / 2f).coerceIn(leftPad, (leftPad + plotW - pillW).coerceAtLeast(leftPad))
                    val pillY = (p.y - pillH - 10.dp.toPx()).let { if (it < topPad) p.y + 10.dp.toPx() else it }
                    drawRoundRect(
                        color = palette.tooltipBg,
                        topLeft = Offset(pillX, pillY),
                        size = Size(pillW, pillH),
                        cornerRadius = CornerRadius(6.dp.toPx(), 6.dp.toPx()),
                    )
                    drawText(
                        textLayoutResult = tipMeasured,
                        topLeft = Offset(pillX + padH, pillY + padV),
                    )
                }
            }
        }
    }
}

/**
 * 5-axis creator diagnosis radar chart:
 * - Concentric pentagon grid + radial spokes
 * - Peer slate polygon (flat translucent fill + solid stroke)
 * - Creator pure-blue polygon (flat translucent fill + solid stroke)
 * - Clickable dimension pills below chart + readout card
 */
@Composable
fun CreatorRadarChart(
    items: List<CreatorRadarItem>,
    days: Int,
    periodViews: Int,
    palette: CreatorPalette,
    modifier: Modifier = Modifier,
) {
    if (items.isEmpty()) {
        Box(
            modifier = modifier
                .fillMaxWidth()
                .height(180.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(palette.inset),
            contentAlignment = Alignment.Center,
        ) {
            Text(HeikaLocale.t("暂无诊断数据"), color = palette.textMuted, fontSize = 12.sp)
        }
        return
    }

    var selectedIdx by remember(items) { mutableIntStateOf(0) }
    val safeIdx = selectedIdx.coerceIn(0, items.lastIndex)
    val selected = items[safeIdx]
    val textMeasurer = rememberTextMeasurer()
    val chartFontFamily = com.heika.nativeapp.ui.LocalHeikaFontFamily.current

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Box(Modifier.size(8.dp).clip(CircleShape).background(palette.blue))
                Text(HeikaLocale.t("你的账号"), color = palette.textSecondary, fontSize = 12.sp)
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Box(Modifier.size(8.dp).clip(CircleShape).background(palette.peerSlate))
                Text(HeikaLocale.t("同类作者"), color = palette.textSecondary, fontSize = 12.sp)
            }
            Spacer(Modifier.weight(1f))
            Text(HeikaLocale.t("近 ${days} 天 · ${formatCompactNumber(periodViews)} 阅读"), color = palette.textMuted, fontSize = 11.sp)
        }

        Spacer(Modifier.height(8.dp))

        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(228.dp)
                .pointerInput(items) {
                    detectTapGestures { tap ->
                        val cx = size.width / 2f
                        val cy = size.height / 2f
                        val radius = min(size.width, size.height) * 0.34f
                        val count = items.size
                        var best = safeIdx
                        var bestDist = Float.MAX_VALUE
                        for (i in 0 until count) {
                            val angle = -PI / 2.0 + (2.0 * PI * i) / count
                            val vx = cx + cos(angle).toFloat() * (radius + 20.dp.toPx())
                            val vy = cy + sin(angle).toFloat() * (radius + 20.dp.toPx())
                            val d = (tap.x - vx) * (tap.x - vx) + (tap.y - vy) * (tap.y - vy)
                            if (d < bestDist) {
                                bestDist = d
                                best = i
                            }
                        }
                        selectedIdx = best
                    }
                },
        ) {
            val cx = size.width / 2f
            val cy = size.height / 2f + 2.dp.toPx()
            val maxR = min(size.width, size.height) * 0.33f
            val count = items.size

            fun pointAt(index: Int, ratio: Float): Offset {
                val angle = -PI / 2.0 + (2.0 * PI * index) / count
                return Offset(
                    x = cx + cos(angle).toFloat() * maxR * ratio,
                    y = cy + sin(angle).toFloat() * maxR * ratio,
                )
            }

            // Concentric polygon levels
            listOf(0.33f, 0.66f, 1f).forEach { lvl ->
                val ring = Path().apply {
                    for (i in 0 until count) {
                        val pt = pointAt(i, lvl)
                        if (i == 0) moveTo(pt.x, pt.y) else lineTo(pt.x, pt.y)
                    }
                    close()
                }
                drawPath(ring, color = palette.hairline, style = Stroke(width = 1f))
            }

            // Spokes
            for (i in 0 until count) {
                drawLine(palette.hairline, Offset(cx, cy), pointAt(i, 1f), strokeWidth = 1f)
            }

            // Peer polygon (neutral slate)
            val peerPath = Path().apply {
                items.forEachIndexed { i, item ->
                    val pt = pointAt(i, (item.scorePeer / 100f).coerceIn(0.08f, 1f))
                    if (i == 0) moveTo(pt.x, pt.y) else lineTo(pt.x, pt.y)
                }
                close()
            }
            drawPath(peerPath, color = palette.peerSlate.copy(alpha = 0.16f), style = Fill)
            drawPath(peerPath, color = palette.peerSlate, style = Stroke(width = 1.5.dp.toPx(), join = StrokeJoin.Round))

            // Creator polygon (pure blue)
            val minePath = Path().apply {
                items.forEachIndexed { i, item ->
                    val pt = pointAt(i, (item.scoreMine / 100f).coerceIn(0.08f, 1f))
                    if (i == 0) moveTo(pt.x, pt.y) else lineTo(pt.x, pt.y)
                }
                close()
            }
            drawPath(minePath, color = palette.blue.copy(alpha = 0.18f), style = Fill)
            drawPath(minePath, color = palette.blue, style = Stroke(width = 2.dp.toPx(), join = StrokeJoin.Round))

            // Vertices + labels
            items.forEachIndexed { i, item ->
                val minePt = pointAt(i, (item.scoreMine / 100f).coerceIn(0.08f, 1f))
                val isSelected = i == safeIdx
                drawCircle(
                    color = if (isSelected) palette.blue else palette.card,
                    radius = if (isSelected) 4.6.dp.toPx() else 3.2.dp.toPx(),
                    center = minePt,
                )
                drawCircle(
                    color = palette.blue,
                    radius = if (isSelected) 2.2.dp.toPx() else 2.2.dp.toPx(),
                    center = minePt,
                    style = Stroke(width = 1.5.dp.toPx()),
                )

                val angle = -PI / 2.0 + (2.0 * PI * i) / count
                val labelPos = Offset(
                    x = cx + cos(angle).toFloat() * (maxR + 22.dp.toPx()),
                    y = cy + sin(angle).toFloat() * (maxR + 20.dp.toPx()),
                )
                val style = TextStyle(
                    color = if (isSelected) palette.blue else palette.textSecondary,
                    fontSize = 11.sp,
                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal,
                    fontFamily = chartFontFamily,
                )
                val measured = textMeasurer.measure(item.label, style)
                drawText(
                    textLayoutResult = measured,
                    topLeft = Offset(
                        x = labelPos.x - measured.size.width / 2f,
                        y = labelPos.y - measured.size.height / 2f,
                    ),
                )
            }
        }

        // Dimension pills
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            items.forEachIndexed { idx, item ->
                val isActive = idx == safeIdx
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(if (isActive) palette.blueTint else palette.inset)
                        .then(
                            if (isActive) {
                                Modifier.border(1.dp, palette.blueBorder, RoundedCornerShape(8.dp))
                            } else {
                                Modifier
                            },
                        )
                        .clickable { selectedIdx = idx }
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                ) {
                    Text(
                        text = item.label,
                        color = if (isActive) palette.blue else palette.textSecondary,
                        fontSize = 12.sp,
                        fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1,
                    )
                }
            }
        }

        Spacer(Modifier.height(10.dp))

        // Active dimension readout strip
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .background(palette.inset)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(selected.label, color = palette.textSecondary, fontSize = 11.sp)
                Text(
                    text = formatMetricValue(selected.key, selected.mine),
                    color = palette.textPrimary,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(HeikaLocale.t("同类均值"), color = palette.textMuted, fontSize = 11.sp)
                Text(
                    text = formatMetricValue(selected.key, selected.peerAvg),
                    color = palette.textSecondary,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                )
            }
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(if (selected.percentile >= 50) palette.emeraldBg else palette.insetPressed)
                    .padding(horizontal = 8.dp, vertical = 4.dp),
            ) {
                Text(
                    text = HeikaLocale.t("超过 ${selected.percentile}% 同类"),
                    color = if (selected.percentile >= 50) palette.emeraldText else palette.textSecondary,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/**
 * 24-hour active reader vertical bar chart:
 * - Peak bar highlighted in pure blue
 * - Remaining bars in flat muted slate
 * - X ticks: 0 / 6 / 12 / 18 / 23
 */
@Composable
fun CreatorHourlyBars(
    activeHours: List<CreatorActiveHour>,
    palette: CreatorPalette,
    modifier: Modifier = Modifier,
) {
    val buckets = remember(activeHours) {
        val map = activeHours.associateBy { it.hour }
        (0..23).map { h -> map[h]?.count ?: 0 }
    }
    val maxCount = max(1, buckets.maxOrNull() ?: 0)
    val peakHour = remember(buckets) {
        val idx = buckets.indices.maxByOrNull { buckets[it] } ?: 0
        if (buckets[idx] > 0) idx else -1
    }
    var selectedHour by remember(buckets) { mutableIntStateOf(peakHour) }

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = HeikaLocale.t("24 小时活跃分布"),
                color = palette.textPrimary,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
            )
            val label = when {
                selectedHour in 0..23 && buckets[selectedHour] > 0 ->
                    "${selectedHour}:00 · ${formatCompactNumber(buckets[selectedHour])}"
                peakHour >= 0 -> HeikaLocale.t("高峰 ${peakHour}:00")
                else -> HeikaLocale.t("暂无活跃记录")
            }
            Text(
                text = label,
                color = if (selectedHour == peakHour && peakHour >= 0) palette.blue else palette.textMuted,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
            )
        }

        Spacer(Modifier.height(14.dp))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(92.dp),
            horizontalArrangement = Arrangement.spacedBy(3.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            buckets.forEachIndexed { hour, count ->
                val fraction = if (count <= 0) 0.05f else (count.toFloat() / maxCount).coerceIn(0.12f, 1f)
                val isPeak = hour == peakHour && count > 0
                val isSelected = hour == selectedHour && count > 0
                val barColor = when {
                    isPeak || isSelected -> palette.blue
                    count > 0 -> palette.peerSlate.copy(alpha = 0.55f)
                    else -> palette.inset
                }
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(92.dp)
                        .clickable { selectedHour = hour },
                    contentAlignment = Alignment.BottomCenter,
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height((92f * fraction).dp)
                            .clip(RoundedCornerShape(topStart = 3.dp, topEnd = 3.dp))
                            .background(barColor),
                    )
                }
            }
        }

        Spacer(Modifier.height(6.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            listOf("0", "6", "12", "18", "23").forEach { tick ->
                Text(
                    text = tick,
                    color = palette.textMuted,
                    fontSize = 10.sp,
                )
            }
        }
    }
}
