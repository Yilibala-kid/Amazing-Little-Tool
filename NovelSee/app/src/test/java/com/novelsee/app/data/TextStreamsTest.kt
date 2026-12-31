package com.novelsee.app.data

import org.junit.Assert.*
import org.junit.Test
import java.io.InputStream

class TextStreamsTest {
    @Test fun readsUnknownLengthStreamAcrossShortReadsAndAcceptsExactLimit() {
        val bytes = "中文小说🌙\r\n".repeat(3000).toByteArray()
        val stream = object : InputStream() {
            var position = 0
            override fun read(): Int = if (position == bytes.size) -1 else bytes[position++].toInt() and 255
            override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
                if (position == bytes.size) return -1
                val count = minOf(7, length, bytes.size - position)
                bytes.copyInto(buffer, offset, position, position + count)
                position += count
                return count
            }
        }
        assertArrayEquals(bytes, stream.readLimitedBytes(bytes.size, "超限"))
        assertArrayEquals(byteArrayOf(), byteArrayOf().inputStream().readLimitedBytes(0, "超限"))
    }

    @Test fun refusesOneByteOverLimitWithoutTruncatingSilently() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            byteArrayOf(1, 2, 3).inputStream().readLimitedBytes(2, "文件过大")
        }
        assertEquals("文件过大", error.message)
    }
}
