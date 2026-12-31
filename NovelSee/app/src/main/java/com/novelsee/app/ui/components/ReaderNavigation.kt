package com.novelsee.app.ui.components

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitVerticalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.verticalDrag
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyListLayoutInfo
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp

@Composable
internal fun ReaderProgress(progress: Float, modifier: Modifier = Modifier) {
    val color = MaterialTheme.colorScheme.primary
    Canvas(modifier.fillMaxWidth().height(3.dp).testTag("readerProgress").semantics {
        progressBarRangeInfo = ProgressBarRangeInfo(progress, 0f..1f)
    }) {
        drawRect(color.copy(alpha = 0.12f))
        drawRect(color, size = Size(size.width * progress, size.height))
    }
}

@Composable
internal fun ReaderScrollbar(
    progress: Float,
    enabled: Boolean,
    visible: Boolean,
    onReveal: () -> Unit,
    onPressed: (Boolean) -> Unit,
    onSeek: (Float) -> Unit,
    modifier: Modifier = Modifier,
) {
    val color = MaterialTheme.colorScheme.primary
    val alpha by animateFloatAsState(if (visible && enabled) 1f else 0f, tween(160), label = "reader scrollbar")
    var height by remember { mutableIntStateOf(0) }
    val thumbHeight = with(LocalDensity.current) { 44.dp.toPx() }.coerceAtMost(height.toFloat())
    val currentProgress by rememberUpdatedState(progress)
    val seek by rememberUpdatedState(onSeek)
    val reveal by rememberUpdatedState(onReveal)
    val pressed by rememberUpdatedState(onPressed)
    Canvas(modifier.width(24.dp).fillMaxHeight().padding(vertical = 16.dp)
        .onSizeChanged { height = it.height }.testTag("readerScrollbar")
        .semantics {
            contentDescription = "快速定位"
            stateDescription = if (visible && enabled) "可见" else "已隐藏"
            progressBarRangeInfo = ProgressBarRangeInfo(progress, 0f..1f)
            if (!enabled) disabled()
            setProgress { target ->
                if (enabled) { seek(target.coerceIn(0f, 1f)); true } else false
            }
        }
        .pointerInput(enabled, height, thumbHeight) {
            if (!enabled || height <= thumbHeight) return@pointerInput
            awaitEachGesture {
                val down = awaitFirstDown(requireUnconsumed = false)
                reveal()
                pressed(true)
                val travel = height - thumbHeight
                val top = currentProgress * travel
                val grabOffset = if (down.position.y in top..(top + thumbHeight)) down.position.y - top else thumbHeight / 2
                fun seekAt(y: Float) = seek(((y - grabOffset) / travel).coerceIn(0f, 1f))
                try {
                    val drag = awaitVerticalTouchSlopOrCancellation(down.id) { change, _ ->
                        change.consume()
                        seekAt(change.position.y)
                    }
                    if (drag != null) verticalDrag(drag.id) { change ->
                        change.consume()
                        seekAt(change.position.y)
                    }
                } finally { pressed(false) }
            }
        }) {
        if (alpha > 0f && size.height > 0) {
            val railWidth = 2.dp.toPx()
            val thumbWidth = 5.dp.toPx()
            drawRoundRect(color.copy(alpha = 0.14f * alpha), Offset((size.width - railWidth) / 2, 0f),
                Size(railWidth, size.height), CornerRadius(railWidth))
            drawRoundRect(color.copy(alpha = 0.9f * alpha), Offset((size.width - thumbWidth) / 2, progress * (size.height - thumbHeight)),
                Size(thumbWidth, thumbHeight), CornerRadius(thumbWidth))
        }
    }
}

// Cache only heights, never lay out offscreen text. Estimates become exact as blocks are visited.
internal class ReaderScrollGeometry(estimatedHeights: IntArray) {
    private val heights = IntArray(estimatedHeights.size) { estimatedHeights[it].coerceAtLeast(1) }
    private var prefix = LongArray(heights.size + 1).also { updatePrefix(it, 0) }

    fun measure(layout: LazyListLayoutInfo, firstIndex: Int, firstOffset: Int, canBack: Boolean, canForward: Boolean): ReaderScrollMetrics {
        var firstChanged = heights.size
        layout.visibleItemsInfo.forEach { item ->
            if (item.index in heights.indices && item.size > 0 && heights[item.index] != item.size) {
                heights[item.index] = item.size
                firstChanged = minOf(firstChanged, item.index)
            }
        }
        if (firstChanged < heights.size) {
            // Published metrics keep their own snapshot; changing heights cannot alter an earlier seek.
            prefix = prefix.copyOf().also { updatePrefix(it, firstChanged) }
        }
        val extent = (prefix.last() + layout.beforeContentPadding + layout.afterContentPadding - layout.viewportSize.height).coerceAtLeast(0)
        val progress = when {
            heights.isEmpty() || layout.totalItemsCount == 0 || !canBack -> 0f
            !canForward -> 1f
            extent == 0L -> 0f
            else -> ((prefix[firstIndex.coerceIn(0, heights.lastIndex)] + firstOffset).toDouble() / extent).toFloat().coerceIn(0f, 1f)
        }
        return ReaderScrollMetrics(progress, canBack || canForward, prefix, extent)
    }

    private fun updatePrefix(target: LongArray, from: Int) {
        for (index in from until heights.size) target[index + 1] = target[index] + heights[index]
    }
}

internal data class ReaderScrollMetrics(val progress: Float, val scrollable: Boolean, private val prefix: LongArray, private val extent: Long) {
    fun target(progress: Float): Pair<Int, Int> {
        if (!scrollable || prefix.size < 2 || progress <= 0f) return 0 to 0
        // Every text block is bounded; this offset safely lets LazyColumn clamp to its real end.
        if (progress >= 1f) return (prefix.size - 2).coerceAtLeast(0) to 1_000_000
        val offset = (extent * progress.toDouble()).toLong()
        var low = 0
        var high = prefix.size - 1
        while (low + 1 < high) {
            val middle = (low + high) / 2
            if (prefix[middle] <= offset) low = middle else high = middle
        }
        return low to (offset - prefix[low]).coerceIn(0, Int.MAX_VALUE.toLong()).toInt()
    }
}

internal fun estimateReadingHeight(text: String, widthPx: Float, fontPx: Float, linePx: Float): Int {
    val columns = (widthPx / fontPx.coerceAtLeast(1f)).coerceAtLeast(1f)
    var lines = 1
    var used = 0f
    var index = 0
    while (index < text.length) {
        val code = text.codePointAt(index)
        index += Character.charCount(code)
        if (code == '\n'.code) { lines++; used = 0f }
        else if (code != '\r'.code) {
            val width = if (code < 128) 0.55f else 1f
            if (used + width > columns) { lines++; used = 0f }
            used += width
        }
    }
    return (lines * linePx).toInt().coerceAtLeast(1)
}
