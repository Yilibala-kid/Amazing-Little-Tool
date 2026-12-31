package com.novelsee.app.data

import org.junit.Assert.*
import org.junit.Test
import java.nio.charset.Charset

class TxtImporterTest {
    private fun read(bytes: ByteArray, name: String = "故事.txt") = TxtImporter.read(bytes.inputStream(), name)

    @Test fun utf8KeepsWhitespaceNewlinesAndEmoji() {
        val text = "  第一章\r\n\r\n故事开始 🌙\n尾声  \n"
        assertEquals("故事" to text, read(text.toByteArray()))
        assertEquals("小说", read("内容".toByteArray(), " 小说.TXT").first)
    }

    @Test fun unicodeBomIsRemovedAndUtf16IsSupported() {
        val text = "第一章\n中文与 🌿"
        val encodings = listOf(
            byteArrayOf(0xef.toByte(), 0xbb.toByte(), 0xbf.toByte()) to Charsets.UTF_8,
            byteArrayOf(0xff.toByte(), 0xfe.toByte()) to Charsets.UTF_16LE,
            byteArrayOf(0xfe.toByte(), 0xff.toByte()) to Charsets.UTF_16BE,
        )
        encodings.forEach { (bom, charset) -> assertEquals(text, read(bom + text.toByteArray(charset)).second) }
    }

    @Test fun gbkAndGb18030ChineseAreDecodedWithoutReplacement() {
        listOf("GBK" to "第一章\r\n很久以前，山中住着一位少年。", "GB18030" to "第一章\n星光 🌙").forEach { (charset, text) ->
            assertEquals(text, read(text.toByteArray(Charset.forName(charset))).second)
        }
    }

    @Test fun largeTextRemainsOneCompleteNote() {
        val text = ("第一章 故事 🌙\r\n".repeat(60_000)) + "结局"
        val (title, body) = read(text.toByteArray())
        assertEquals("故事", title)
        assertEquals(text, body)
    }

    @Test fun emptyBinaryInvalidEncodingAndNonTxtAreRejected() {
        val cases = listOf(
            byteArrayOf() to "empty.txt", " \r\n\t".toByteArray() to "blank.txt",
            byteArrayOf(0, 1, 2, 3) to "binary.txt", byteArrayOf(0x81.toByte()) to "bad.txt",
            byteArrayOf(0xef.toByte(), 0xbb.toByte(), 0xbf.toByte(), 0xff.toByte()) to "bad-utf8.txt",
            "{}".toByteArray() to "backup.json",
        )
        cases.forEach { (bytes, name) ->
            assertThrows(IllegalArgumentException::class.java) { read(bytes, name) }
        }
    }

    @Test fun oversizedFileIsRejectedBeforeDecoding() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            read(ByteArray(TxtImporter.MAX_BYTES + 1) { 'a'.code.toByte() })
        }
        assertEquals("TXT 文件超过 10 MB", error.message)
    }
}
