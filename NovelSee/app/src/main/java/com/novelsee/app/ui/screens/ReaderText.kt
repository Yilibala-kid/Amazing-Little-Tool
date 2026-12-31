package com.novelsee.app.ui.screens

internal data class ReadingBlock(val start: Int, val text: String)

// Bound each layout even when an imported book contains no paragraph breaks.
internal fun readingBlocks(text: String): List<ReadingBlock> {
    val result = mutableListOf<ReadingBlock>()
    var start = 0
    while (start < text.length) {
        var end = start + minOf(1800, text.length - start)
        if (end < text.length) {
            // Only inspect this block so books without newlines remain linear to split.
            for (index in end - 1 downTo start + 901) {
                if (text[index] == '\n') {
                    end = index + 1
                    break
                }
            }
            if (Character.isHighSurrogate(text[end - 1]) && Character.isLowSurrogate(text[end])) end--
        }
        result += ReadingBlock(start, text.substring(start, end))
        start = end
    }
    return result
}
