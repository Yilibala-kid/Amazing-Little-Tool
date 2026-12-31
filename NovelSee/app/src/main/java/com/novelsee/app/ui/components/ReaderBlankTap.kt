package com.novelsee.app.ui.components

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import kotlin.math.max
import kotlin.math.min

// Layout references only: scroll and text layout do not cause extra recompositions.
internal class ReaderTapRegions {
    private class Entry(val selectable: Boolean, val contains: (Offset) -> Boolean)

    private val entries = mutableMapOf<Any, Entry>()
    // SelectionContainer does not expose its selection state and does not consume the tap
    // that clears it. Reserve that first tap after selecting text for clearing selection.
    internal var selectionMayBeActive = false

    internal fun register(key: Any, selectable: Boolean, containsText: (Offset) -> Boolean) {
        entries[key] = Entry(selectable, containsText)
    }

    internal fun unregister(key: Any) {
        entries.remove(key)
    }

    internal fun hitTest(rootPosition: Offset): ReaderTapTarget {
        for (entry in entries.values) {
            if (entry.contains(rootPosition)) {
                return if (entry.selectable) ReaderTapTarget.SELECTABLE else ReaderTapTarget.TEXT
            }
        }
        return ReaderTapTarget.BLANK
    }
}

internal enum class ReaderTapTarget { BLANK, TEXT, SELECTABLE }

private class ReaderTextRegion {
    var coordinates: LayoutCoordinates? = null
    var layout: TextLayoutResult? = null

    fun contains(rootPosition: Offset): Boolean {
        val coordinates = coordinates?.takeIf { it.isAttached } ?: return false
        val layout = layout ?: return false
        if (layout.lineCount == 0) return false
        val position = coordinates.localPositionOf(coordinates.findRootCoordinates(), rootPosition)
        val line = layout.getLineForVerticalPosition(position.y)
        if (position.y < layout.getLineTop(line) || position.y > layout.getLineBottom(line) ||
            position.x < min(layout.getLineLeft(line), layout.getLineRight(line)) ||
            position.x > max(layout.getLineLeft(line), layout.getLineRight(line))
        ) return false

        // Check only the touched line. Empty and whitespace-only lines remain blank targets.
        val text = layout.layoutInput.text.text
        return (layout.getLineStart(line) until layout.getLineEnd(line, visibleEnd = true))
            .any { index -> !text[index].isWhitespace() }
    }
}

@Composable
internal fun ReaderText(
    text: String,
    regions: ReaderTapRegions,
    modifier: Modifier = Modifier,
    style: TextStyle = LocalTextStyle.current,
    color: Color = Color.Unspecified,
    selectable: Boolean = false,
) {
    val region = remember(regions) { ReaderTextRegion() }
    DisposableEffect(regions, region, selectable) {
        regions.register(region, selectable) { rootPosition -> region.contains(rootPosition) }
        onDispose {
            regions.unregister(region)
        }
    }
    Text(
        text = text,
        modifier = modifier.onGloballyPositioned { region.coordinates = it },
        style = style,
        color = color,
        onTextLayout = { region.layout = it },
    )
}

private class ReaderTapLocation {
    var coordinates: LayoutCoordinates? = null
}

private enum class ReaderGesture { TAP, SELECTION, IGNORE }

@Composable
internal fun Modifier.readerBlankTap(
    regions: ReaderTapRegions,
    onBlankTap: () -> Unit,
): Modifier {
    val location = remember { ReaderTapLocation() }
    val currentOnBlankTap by rememberUpdatedState(onBlankTap)
    val focusManager by rememberUpdatedState(LocalFocusManager.current)
    return this
        .onGloballyPositioned { location.coordinates = it }
        .pointerInput(regions) {
            awaitEachGesture {
                // Observe after scrolling and selection have handled the event; never consume it.
                val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Final)
                val coordinates = location.coordinates?.takeIf { it.isAttached }
                val downRoot = coordinates?.localToRoot(down.position)
                val downInside = down.position.x >= 0f && down.position.x < size.width &&
                    down.position.y >= 0f && down.position.y < size.height
                val target = downRoot?.let(regions::hitTest) ?: ReaderTapTarget.BLANK
                var gesture = if (!down.isConsumed && downInside && downRoot != null &&
                    currentEvent.changes.count { it.pressed } == 1
                ) ReaderGesture.TAP else ReaderGesture.IGNORE
                val touchSlop = viewConfiguration.touchSlop
                val longPressTimeout = viewConfiguration.longPressTimeoutMillis
                while (true) {
                    val event = awaitPointerEvent(PointerEventPass.Final)
                    val change = event.changes.firstOrNull { it.id == down.id } ?: break
                    val elapsed = change.uptimeMillis - down.uptimeMillis
                    val moved = (change.position - down.position).getDistance() > touchSlop
                    // Movement after the long-press threshold can be selection-handle dragging.
                    // Movement or consumption before it instead belongs to scrolling/another gesture.
                    gesture = when {
                        event.changes.any { it.id != down.id && (it.pressed || it.previousPressed) } -> ReaderGesture.IGNORE
                        gesture != ReaderGesture.TAP -> gesture
                        elapsed >= longPressTimeout && target == ReaderTapTarget.SELECTABLE -> ReaderGesture.SELECTION
                        change.isConsumed || moved || elapsed >= longPressTimeout -> ReaderGesture.IGNORE
                        else -> ReaderGesture.TAP
                    }
                    if (!change.pressed) {
                        val currentCoordinates = location.coordinates?.takeIf { it.isAttached }
                        val upRoot = currentCoordinates?.localToRoot(change.position)
                        val inside = change.position.x >= 0f && change.position.x < size.width &&
                            change.position.y >= 0f && change.position.y < size.height
                        if (gesture == ReaderGesture.SELECTION) regions.selectionMayBeActive = true
                        if (gesture == ReaderGesture.TAP && inside && upRoot != null) {
                            if (regions.selectionMayBeActive) {
                                // A margin tap can miss the SelectionContainer's pointer bounds.
                                // Releasing its focus also clears the actual selection and handles.
                                focusManager.clearFocus()
                                regions.selectionMayBeActive = false
                            }
                            else if (target == ReaderTapTarget.BLANK &&
                                regions.hitTest(upRoot) == ReaderTapTarget.BLANK
                            ) currentOnBlankTap()
                        }
                        break
                    }
                }
            }
        }
}
