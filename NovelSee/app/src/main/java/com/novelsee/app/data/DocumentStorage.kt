package com.novelsee.app.data

import android.content.ContentResolver
import android.net.Uri
import android.provider.OpenableColumns
import java.io.IOException

internal class DocumentStorage(private val resolver: ContentResolver) {
    fun readTxt(uri: Uri): Pair<String, String> = try {
        val filename = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) cursor.getString(0) else null
        } ?: uri.lastPathSegment ?: error("无法获取文件名")
        val stream = resolver.openInputStream(uri) ?: error("无法读取 TXT 文件")
        stream.use { TxtImporter.read(it, filename) }
    } catch (e: SecurityException) {
        throw IllegalArgumentException("无法访问 TXT 文件，请重新选择", e)
    } catch (e: IOException) {
        throw IllegalArgumentException("无法读取 TXT 文件，请重新选择", e)
    }

    fun readBackup(uri: Uri): Backup = try {
        val stream = resolver.openInputStream(uri) ?: error("无法读取备份文件")
        val bytes = stream.use { it.readLimitedBytes(BackupCodec.MAX_BYTES, BackupCodec.SIZE_ERROR) }
        BackupCodec.decode(bytes.toString(Charsets.UTF_8))
    } catch (e: SecurityException) {
        throw IllegalArgumentException("无法访问备份文件，请重新选择", e)
    } catch (e: IOException) {
        throw IllegalArgumentException("无法读取备份文件，请重新选择", e)
    }

    fun writeBackup(uri: Uri, backup: Backup) {
        val bytes = BackupCodec.encodeBytes(backup)
        val stream = resolver.openOutputStream(uri, "wt") ?: error("无法打开备份位置")
        stream.use { it.write(bytes); it.flush() }
    }
}
