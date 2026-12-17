package com.heika.nativeapp.auth

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray
import org.json.JSONObject

/**
 * 注册用滑动拼图人机验证（原生端）。
 *
 * 服务端只下发渲染参数（底色、卡片、光斑、缺口位置），这里用 Canvas 自绘，
 * 与网页端共用同一套参数与判定口径（落点容差 + 轨迹真实性）。
 */

data class CaptchaScene(
    val id: String,
    val answerX: Double,
    val pieceY: Double,
    val pieceSize: Double,
    val width: Int,
    val height: Int,
    val base: String,
    val cards: List<CaptchaCard>,
    val glows: List<CaptchaGlow>,
    val word: String,
)

data class CaptchaCard(val x: Double, val y: Double, val w: Double, val h: Double, val r: Double, val rot: Double, val tone: Double)
data class CaptchaGlow(val x: Double, val y: Double, val r: Double, val tone: Double)

fun parseCaptchaScene(json: JSONObject): CaptchaScene {
    val cards = mutableListOf<CaptchaCard>()
    val cardArray = json.optJSONArray("cards")
    if (cardArray != null) {
        for (index in 0 until cardArray.length()) {
            val item = cardArray.optJSONObject(index) ?: continue
            cards.add(
                CaptchaCard(
                    x = item.optDouble("x", 0.1),
                    y = item.optDouble("y", 0.1),
                    w = item.optDouble("w", 0.3),
                    h = item.optDouble("h", 0.3),
                    r = item.optDouble("r", 0.04),
                    rot = item.optDouble("rot", 0.0),
                    tone = item.optDouble("tone", 0.08),
                )
            )
        }
    }
    val glows = mutableListOf<CaptchaGlow>()
    val glowArray = json.optJSONArray("glows")
    if (glowArray != null) {
        for (index in 0 until glowArray.length()) {
            val item = glowArray.optJSONObject(index) ?: continue
            glows.add(
                CaptchaGlow(
                    x = item.optDouble("x", 0.5),
                    y = item.optDouble("y", 0.5),
                    r = item.optDouble("r", 0.4),
                    tone = item.optDouble("tone", 0.5),
                )
            )
        }
    }
    return CaptchaScene(
        id = json.optString("id"),
        answerX = json.optDouble("answerX", 0.6),
        pieceY = json.optDouble("pieceY", 0.4),
        pieceSize = json.optDouble("pieceSize", 0.14),
        width = json.optInt("width", 320),
        height = json.optInt("height", 160),
        base = json.optString("base", "#0b0b0c"),
        cards = cards,
        glows = glows,
        word = json.optString("word", "HEIKA"),
    )
}

private fun parseHexColor(value: String, fallback: Color): Color {
    return try {
        Color(android.graphics.Color.parseColor(value))
    } catch (error: Exception) {
        fallback
    }
}

@Composable
fun CaptchaSlider(
    scene: CaptchaScene?,
    loading: Boolean,
    error: String?,
    onRetry: () -> Unit,
    onVerified: (x: Double, trace: JSONArray) -> Unit,
    onCancel: (() -> Unit)? = null,
) {
    val density = LocalDensity.current
    var offset by remember(scene?.id) { mutableFloatStateOf(0f) }
    var canvasWidth by remember(scene?.id) { mutableFloatStateOf(1f) }
    val trace = remember(scene?.id) { ArrayList<JSONObject>() }

    val pieceRatio = scene?.pieceSize ?: 0.14
    val sceneWidth = (scene?.width ?: 320).coerceAtLeast(1)
    val sceneHeight = (scene?.height ?: 160).coerceAtLeast(1)
    val piecePx = canvasWidth * pieceRatio.toFloat()
    val maxOffset = (canvasWidth - piecePx).coerceAtLeast(1f)
    val aspect = sceneHeight.toFloat() / sceneWidth.toFloat()

    Column(
        Modifier
            .clip(RoundedCornerShape(20.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = .45f), RoundedCornerShape(20.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("安全验证", color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            TextButton(onClick = onRetry, modifier = Modifier.padding(start = 8.dp)) { Text("换一个", fontSize = 12.sp) }
        }

        Box(
            Modifier
                .fillMaxWidth()
                .height(with(density) { (canvasWidth * aspect).toDp() })
                .clip(RoundedCornerShape(14.dp))
                .background(Color(0xFF0B0B0C))
                .onSizeChanged { canvasWidth = it.width.toFloat().coerceAtLeast(1f) },
        ) {
            if (scene != null) {
                Canvas(Modifier.fillMaxWidth().height(with(density) { (canvasWidth * aspect).toDp() })) {
                    val w = size.width
                    val h = size.height
                    drawRect(color = parseHexColor(scene.base, Color(0xFF0B0B0C)))
                    scene.glows.forEach { glow ->
                        val radius = (glow.r * w).toFloat()
                        val cx = (glow.x * w).toFloat()
                        val cy = (glow.y * h).toFloat()
                        drawCircle(
                            brush = Brush.radialGradient(
                                colors = listOf(Color(0xFFE8B464).copy(alpha = (0.26f * glow.tone + 0.08f).toFloat()), Color.Transparent),
                                center = Offset(cx, cy),
                                radius = radius,
                            ),
                            radius = radius,
                            center = Offset(cx, cy),
                        )
                    }
                    scene.cards.forEach { card ->
                        val cx = ((card.x + card.w / 2) * w).toFloat()
                        val cy = ((card.y + card.h / 2) * h).toFloat()
                        rotate(degrees = card.rot.toFloat(), pivot = Offset(cx, cy)) {
                            drawRoundRect(
                                color = Color.White.copy(alpha = card.tone.toFloat()),
                                topLeft = Offset((card.x * w).toFloat(), (card.y * h).toFloat()),
                                size = Size((card.w * w).toFloat(), (card.h * h).toFloat()),
                                cornerRadius = CornerRadius((card.r * w).toFloat(), (card.r * w).toFloat()),
                            )
                        }
                    }
                    // 缺口
                    val holeLeft = (scene.answerX * w).toFloat()
                    val holeTop = (scene.pieceY * h).toFloat()
                    drawRoundRect(
                        color = Color.Black.copy(alpha = .42f),
                        topLeft = Offset(holeLeft, holeTop),
                        size = Size(piecePx, piecePx),
                        cornerRadius = CornerRadius(6.dp.toPx(), 6.dp.toPx()),
                    )
                    drawRoundRect(
                        color = Color(0xFFE8B464).copy(alpha = .55f),
                        topLeft = Offset(holeLeft, holeTop),
                        size = Size(piecePx, piecePx),
                        cornerRadius = CornerRadius(6.dp.toPx(), 6.dp.toPx()),
                        style = Stroke(width = 1.4.dp.toPx()),
                    )
                    // 拼图块（跟随拖动）
                    val pieceTop = (scene.pieceY * h).toFloat()
                    drawRoundRect(
                        color = Color(0xFFE8B464).copy(alpha = .92f),
                        topLeft = Offset(offset, pieceTop),
                        size = Size(piecePx, piecePx),
                        cornerRadius = CornerRadius(6.dp.toPx(), 6.dp.toPx()),
                    )
                    val mark = Path().apply {
                        moveTo(offset + piecePx * .30f, pieceTop + piecePx * .68f)
                        lineTo(offset + piecePx * .62f, pieceTop + piecePx * .34f)
                        lineTo(offset + piecePx * .74f, pieceTop + piecePx * .46f)
                        lineTo(offset + piecePx * .42f, pieceTop + piecePx * .80f)
                        close()
                    }
                    drawPath(mark, color = Color(0xFF0B0B0C).copy(alpha = .72f))
                }
            } else if (loading) {
                Box(
                    Modifier.fillMaxWidth().height(with(density) { (160 * density.density).toDp() }),
                    contentAlignment = Alignment.Center,
                ) { CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(22.dp)) }
            }
        }

        // 拖动条
        Box(
            Modifier
                .fillMaxWidth()
                .height(38.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .55f))
                .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = .4f), RoundedCornerShape(999.dp)),
        ) {
            Text(
                "按住滑块，拖动到缺口位置",
                Modifier.align(Alignment.Center),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 11.5.sp,
            )
            Box(
                Modifier
                    .offset(x = with(density) { offset.toDp() })
                    .padding(start = 3.dp)
                    .size(32.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.primary)
                    .pointerInput(scene?.id) {
                        detectDragGestures(
                            onDragStart = {
                                trace.clear()
                                trace.add(tracePoint(offset))
                            },
                            onDrag = { change, dragAmount ->
                                change.consume()
                                offset = (offset + dragAmount.x).coerceIn(0f, maxOffset)
                                trace.add(tracePoint(offset))
                            },
                            onDragEnd = {
                                if (trace.size >= 3) {
                                    // 拖得太快时采样点可能不够，按实际耗时插值补点，避免真人被误判
                                    val points = if (trace.size >= 8) trace else interpolateTrace(trace)
                                    onVerified((offset / canvasWidth).toDouble(), JSONArray(points))
                                }
                            },
                        )
                    },
                contentAlignment = Alignment.Center,
            ) {
                Box(Modifier.size(12.dp).border(2.dp, Color.White, RoundedCornerShape(3.dp)))
            }
        }

        if (!error.isNullOrBlank()) {
            Text(error, color = MaterialTheme.colorScheme.error, fontSize = 11.5.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (onCancel != null) {
            TextButton(onClick = onCancel, modifier = Modifier.align(Alignment.CenterHorizontally)) { Text("取消", fontSize = 12.sp) }
        }
    }
}

/** 采样点不足时按实际耗时线性插值到 9 个点。 */
private fun interpolateTrace(trace: List<JSONObject>): List<JSONObject> {
    if (trace.isEmpty()) return trace
    val start = trace.first()
    val end = trace.last()
    val duration = maxOf(300L, end.optLong("t") - start.optLong("t"))
    val steps = 8
    val startX = start.optDouble("x", 0.0)
    val endX = end.optDouble("x", 0.0)
    val startT = start.optLong("t")
    return (0..steps).map { index ->
        JSONObject()
            .put("t", startT + duration * index / steps)
            .put("x", startX + (endX - startX) * index / steps)
    }
}

private fun tracePoint(offset: Float): JSONObject {
    val point = JSONObject()
    point.put("t", System.currentTimeMillis())
    point.put("x", offset.toDouble())
    return point
}
