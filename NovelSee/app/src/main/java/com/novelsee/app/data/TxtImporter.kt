package com.novelsee.app.data

import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset
import java.nio.charset.CodingErrorAction

object TxtImporter {
    const val MAX_BYTES = 10 * 1024 * 1024

    fun read(input: InputStream, filename: String): Pair<String, String> {
        require(filename.endsWith(".txt", ignoreCase = true)) { "请选择 TXT 文件" }
        val text = decode(input.readLimitedBytes(MAX_BYTES, "TXT 文件超过 10 MB"))
        require(text.isNotBlank()) { "TXT 文件为空" }
        require(text.none { it.isISOControl() && it !in "\t\r\n" }) { "文件不是可读取的纯文本" }
        val title = filename.dropLast(4).trim().take(200).ifBlank { "导入的文本" }
        return title to text
    }

    private fun decode(bytes: ByteArray): String {
        fun starts(vararg prefix: Int) = bytes.size >= prefix.size &&
            prefix.indices.all { (bytes[it].toInt() and 0xff) == prefix[it] }
        fun decodeAs(charset: Charset, offset: Int = 0): String = charset.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT)
            .decode(ByteBuffer.wrap(bytes, offset, bytes.size - offset)).toString()
        try {
            require(!starts(0xff, 0xfe, 0, 0) && !starts(0, 0, 0xfe, 0xff)) {
                "请将 TXT 转换为 UTF-8 编码后导入"
            }
            return when {
                starts(0xef, 0xbb, 0xbf) -> decodeAs(Charsets.UTF_8, 3)
                starts(0xff, 0xfe) -> decodeAs(Charsets.UTF_16LE, 2)
                starts(0xfe, 0xff) -> decodeAs(Charsets.UTF_16BE, 2)
                else -> try { decodeAs(Charsets.UTF_8) }
                    catch (_: CharacterCodingException) { decodeAs(Charset.forName("GB18030")) }
            }
        } catch (e: CharacterCodingException) {
            throw IllegalArgumentException("无法识别文本编码，请转换为 UTF-8 后导入", e)
        }
    }

}
