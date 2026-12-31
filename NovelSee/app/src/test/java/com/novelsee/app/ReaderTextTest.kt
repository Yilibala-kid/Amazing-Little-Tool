package com.novelsee.app

import com.novelsee.app.ui.screens.readingBlocks
import org.junit.Assert.*
import org.junit.Test

class ReaderTextTest {
    @Test fun chunkingPreservesEveryCharacterAndNeverSplitsSurrogates() {
        val text = "a".repeat(1799) + "🌙" + "\r\n章节\n".repeat(3000) + "尾声"
        val blocks = readingBlocks(text)
        assertEquals(text, blocks.joinToString("") { it.text })
        blocks.forEach { block ->
            assertTrue(block.text.length <= 1800)
            assertFalse(Character.isLowSurrogate(block.text.first()))
            assertFalse(Character.isHighSurrogate(block.text.last()))
            assertEquals(block.text, text.substring(block.start, block.start + block.text.length))
        }
        assertTrue(readingBlocks("").isEmpty())
    }
}
