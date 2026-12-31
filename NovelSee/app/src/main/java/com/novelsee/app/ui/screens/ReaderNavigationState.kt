@file:OptIn(kotlinx.coroutines.FlowPreview::class)

package com.novelsee.app.ui.screens

import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.novelsee.app.ReaderState
import com.novelsee.app.data.ReaderOptions
import com.novelsee.app.data.ReadingPosition
import com.novelsee.app.ui.components.ReaderScrollGeometry
import com.novelsee.app.ui.components.ReaderScrollMetrics
import com.novelsee.app.ui.components.estimateReadingHeight
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged

@Stable
internal class ReaderNavigationState(
    val list: LazyListState,
    private val metrics: State<ReaderScrollMetrics>,
    private val width: MutableIntState,
) {
    private data class Drag(val origin: ReadingPosition, val jumped: Boolean = false)
    private var drag by mutableStateOf<Drag?>(null)
    internal var returnPosition by mutableStateOf<ReadingPosition?>(null)
        private set
    internal var requestedProgress by mutableStateOf<Float?>(null)
        private set
    internal var interaction by mutableIntStateOf(0)
        private set
    internal var jumpRevision by mutableIntStateOf(0)
        private set
    var barVisible by mutableStateOf(false)
        private set

    val pressed get() = drag != null
    val canReturn get() = returnPosition != null && !pressed
    val progress get() = requestedProgress ?: metrics.value.progress
    val scrollable get() = metrics.value.scrollable

    fun resize(viewportWidth: Int) { width.intValue = viewportWidth }
    fun reveal() { barVisible = true; interaction++ }
    fun press(active: Boolean) { drag = if (active) Drag(list.position()) else null }
    fun hide() { barVisible = false }
    fun clearReturn() { returnPosition = null }
    fun releaseProgress() { requestedProgress = null }

    fun seek(value: Float) {
        if (!scrollable) return
        reveal()
        val fraction = value.coerceIn(0f, 1f)
        val (index, offset) = metrics.value.target(fraction)
        val target = ReadingPosition(index, offset)
        val atBoundary = (fraction == 0f && !list.canScrollBackward) || (fraction == 1f && !list.canScrollForward)
        val stationary = atBoundary || target == list.position()
        // Even a stationary target must replace an earlier request awaiting layout.
        if (stationary && requestedProgress == null) return

        val currentDrag = drag
        if (!stationary && currentDrag?.jumped != true) {
            returnPosition = currentDrag?.origin ?: list.position()
            // A clamped movement is not a jump: wait for the first actual seek.
            if (currentDrag != null) drag = currentDrag.copy(jumped = true)
        }
        jumpRevision++
        requestedProgress = fraction
        list.requestScrollToItem(index, offset)
    }

    fun returnToPrevious() {
        val position = returnPosition ?: return
        clearReturn()
        releaseProgress()
        list.requestScrollToItem(position.block, position.offset)
        reveal()
    }
}

private fun LazyListState.position() = ReadingPosition(firstVisibleItemIndex, firstVisibleItemScrollOffset)

@Composable
internal fun rememberReaderNavigation(
    reader: ReaderState,
    blocks: List<ReadingBlock>,
    options: ReaderOptions,
    onPositionChange: (ReadingPosition) -> Unit,
): ReaderNavigationState {
    val note = reader.note
    val initial = ReadingPosition(reader.block, reader.offset)
    val list = key(note.id) { rememberLazyListState(initial.block.coerceIn(0, blocks.size), initial.offset.coerceAtLeast(0)) }
    val width = remember(list) { mutableIntStateOf(0) }
    val density = LocalDensity.current
    val geometry = remember(note.id, note.title, blocks, width.intValue, options.fontSize, options.lineSpacing, density.density, density.fontScale) {
        with(density) {
            val heights = if (width.intValue == 0) IntArray(blocks.size + 1) { 1 } else {
                val bodyWidth = (width.intValue - 48.dp.toPx()).coerceAtLeast(1f)
                IntArray(blocks.size + 1) { index ->
                    if (index == 0) estimateReadingHeight(note.title.ifBlank { "无标题笔记" }, bodyWidth, 28.sp.toPx(), 36.sp.toPx()) + 54.dp.roundToPx()
                    else estimateReadingHeight(blocks[index - 1].text, bodyWidth, options.fontSize.sp.toPx(), (options.fontSize + options.lineSpacing).sp.toPx())
                }
            }
            ReaderScrollGeometry(heights)
        }
    }
    val metrics by remember(list, geometry) { derivedStateOf {
        geometry.measure(list.layoutInfo, list.firstVisibleItemIndex, list.firstVisibleItemScrollOffset, list.canScrollBackward, list.canScrollForward)
    } }
    val currentMetrics = rememberUpdatedState(metrics)
    val navigation = remember(list) { ReaderNavigationState(list, currentMetrics, width) }

    LaunchedEffect(navigation, geometry) { navigation.clearReturn() }
    LaunchedEffect(navigation, list.isScrollInProgress) { if (list.isScrollInProgress) navigation.reveal() }
    LaunchedEffect(navigation, navigation.interaction, list.isScrollInProgress, navigation.pressed) {
        if (navigation.barVisible && !list.isScrollInProgress && !navigation.pressed) {
            delay(1500)
            navigation.hide()
        }
    }
    LaunchedEffect(navigation, navigation.returnPosition, navigation.jumpRevision, navigation.pressed) {
        if (navigation.returnPosition != null && !navigation.pressed) {
            delay(8000)
            navigation.clearReturn()
        }
    }
    LaunchedEffect(navigation, navigation.requestedProgress, navigation.pressed) {
        if (navigation.requestedProgress != null && !navigation.pressed) {
            // A seek must reach layout before the indicators follow measured scrolling again.
            repeat(2) { withFrameNanos { } }
            navigation.releaseProgress()
        }
    }
    val currentOnPositionChange by rememberUpdatedState(onPositionChange)
    val writer = remember(list) { ReaderPositionWriter(initial) }
    LaunchedEffect(list) {
        snapshotFlow { list.position() }.distinctUntilChanged().debounce(350)
            .collect { writer.save(it, currentOnPositionChange) }
    }
    DisposableEffect(list) {
        onDispose { writer.save(list.position(), currentOnPositionChange) }
    }
    return navigation
}

private class ReaderPositionWriter(private var saved: ReadingPosition) {
    fun save(position: ReadingPosition, onSave: (ReadingPosition) -> Unit) {
        if (position == saved) return
        onSave(position)
        saved = position
    }
}
