package com.novelsee.app

import androidx.compose.foundation.lazy.LazyListItemInfo
import androidx.compose.foundation.lazy.LazyListLayoutInfo
import androidx.compose.ui.unit.IntSize
import com.novelsee.app.ui.components.ReaderScrollGeometry
import com.novelsee.app.ui.components.estimateReadingHeight
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ReaderScrollGeometryTest {
    @Test fun scrollingThroughAlreadyMeasuredItemsReusesTheGeometrySnapshot() {
        val geometry = ReaderScrollGeometry(intArrayOf(100, 200, 300))
        val layout = layout(3, 100, visible = listOf(item(0, 100), item(1, 200)))
        val before = geometry.measure(layout, 1, 50, canBack = true, canForward = true)
        val after = geometry.measure(layout, 1, 100, canBack = true, canForward = true)

        assertEquals(0.3f, before.progress, 0.0001f)
        assertEquals(0.4f, after.progress, 0.0001f)
        // Data-class equality also compares the backing array identity: no new prefix per scroll.
        assertEquals(before.copy(progress = after.progress), after)
    }

    @Test fun newlyMeasuredHeightsUpdateFutureSeeksWithoutChangingEarlierSnapshots() {
        val geometry = ReaderScrollGeometry(intArrayOf(100, 200, 300))
        val before = geometry.measure(layout(3, 100), 1, 50, canBack = true, canForward = true)
        assertEquals(2 to 0, before.target(0.6f))

        val after = geometry.measure(layout(3, 100, visible = listOf(item(0, 300))),
            1, 50, canBack = true, canForward = true)

        assertEquals(0.5f, after.progress, 0.0001f)
        assertEquals(1 to 120, after.target(0.6f))
        assertEquals("The original prefix and extent must stay paired", 2 to 0, before.target(0.6f))
        assertEquals(0.3f, before.progress, 0.0001f)
        val unchanged = geometry.measure(layout(3, 100, visible = listOf(item(0, 300))),
            1, 50, canBack = true, canForward = true)
        assertEquals(after, unchanged)
    }

    @Test fun exactEndsAndOneTallBlockUseTheAvailableScrollRangeIncludingPadding() {
        val geometry = ReaderScrollGeometry(intArrayOf(1_000))
        val layout = layout(1, 200, before = 20, after = 20)
        assertEquals(0f, geometry.measure(layout, 0, 0, canBack = false, canForward = true).progress, 0f)
        val middle = geometry.measure(layout, 0, 420, canBack = true, canForward = true)
        assertEquals(0.5f, middle.progress, 0f)
        assertEquals(0 to 420, middle.target(0.5f))
        val end = geometry.measure(layout, 0, 840, canBack = true, canForward = false)
        assertEquals(1f, end.progress, 0f)
        assertEquals(0 to 0, end.target(0f))
        assertTrue("End seeking must let the list clamp to its actual bottom", end.target(1f).second > 1_000)
    }

    @Test fun anEmptyOrShortDocumentCannotProduceAnInvalidSeek() {
        val empty = ReaderScrollGeometry(intArrayOf()).measure(layout(0, 200), 0, 0,
            canBack = false, canForward = false)
        assertEquals(0f, empty.progress, 0f)
        assertEquals(0 to 0, empty.target(0.5f))
        assertEquals(0 to 0, empty.target(1f))
        val short = ReaderScrollGeometry(intArrayOf(80)).measure(layout(1, 200), 0, 0,
            canBack = false, canForward = false)
        assertEquals(0f, short.progress, 0f)
        assertEquals(0 to 0, short.target(1f))
    }

    @Test fun estimatesCountUnicodeCharactersAndLineBreaksWithoutSplittingSurrogatePairs() {
        assertEquals(20, estimateReadingHeight("山海", 20f, 10f, 20f))
        assertEquals(40, estimateReadingHeight("山海风", 20f, 10f, 20f))
        assertEquals(20, estimateReadingHeight("😀😀", 20f, 10f, 20f))
        assertEquals(40, estimateReadingHeight("山\r\n海", 20f, 10f, 20f))
        assertTrue(estimateReadingHeight("", 0f, 0f, 0f) > 0)
    }

    private fun item(index: Int, height: Int) = object : LazyListItemInfo {
        override val index = index
        override val key: Any = index
        override val size = height
        override val offset = 0
    }

    private fun layout(count: Int, height: Int, before: Int = 0, after: Int = 0,
        visible: List<LazyListItemInfo> = emptyList()) = object : LazyListLayoutInfo {
        override val visibleItemsInfo = visible
        override val viewportStartOffset = -before
        override val viewportEndOffset = height - before
        override val totalItemsCount = count
        override val viewportSize = IntSize(100, height)
        override val beforeContentPadding = before
        override val afterContentPadding = after
    }
}
