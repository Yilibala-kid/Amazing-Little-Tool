package com.novelsee.app.data

import java.io.ByteArrayOutputStream
import java.io.InputStream

internal fun InputStream.readLimitedBytes(maxBytes: Int, errorMessage: String): ByteArray {
    val buffer = ByteArrayOutputStream()
    val chunk = ByteArray(8192)
    while (true) {
        val count = read(chunk)
        if (count < 0) break
        require(count <= maxBytes - buffer.size()) { errorMessage }
        buffer.write(chunk, 0, count)
    }
    return buffer.toByteArray()
}
