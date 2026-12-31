package com.novelsee.app

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.pm.ProviderInfo
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import org.robolectric.shadows.ShadowContentResolver
import java.io.File

/** Exercises a document content URI whose path is unrelated to its display filename. */
class TestTxtProvider(private val file: File) : ContentProvider() {
    override fun onCreate() = true
    override fun getType(uri: Uri) = "text/plain"
    override fun query(uri: Uri, projection: Array<out String>?, selection: String?,
        selectionArgs: Array<out String>?, sortOrder: String?): Cursor {
        val columns = projection ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        return MatrixCursor(columns).apply {
            addRow(columns.map { if (it == OpenableColumns.DISPLAY_NAME) file.name else file.length() }.toTypedArray())
        }
    }
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor =
        ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    override fun insert(uri: Uri, values: ContentValues?): Uri? = error("Read only")
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?) = error("Read only")
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?) = error("Read only")

    companion object {
        fun register(context: Context, file: File): Uri {
            val provider = TestTxtProvider(file)
            provider.attachInfo(context, ProviderInfo().apply { authority = "novelsee.test.txt" })
            ShadowContentResolver.registerProviderInternal("novelsee.test.txt", provider)
            return Uri.parse("content://novelsee.test.txt/document/123")
        }
    }
}
