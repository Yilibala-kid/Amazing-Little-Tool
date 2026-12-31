package com.novelsee.app.data

import android.content.Context
import android.net.Uri
import androidx.room.withTransaction
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.UUID

class NotesRepository(
    private val db: NotesDatabase,
    context: Context,
) {
    private val dao = db.dao()
    private val documents = DocumentStorage(context.contentResolver)
    val preferences = AppPreferences(context)
    val notes = dao.observeNotes()
    val categories = dao.observeCategories()
    fun listNotes(category: String?, sort: NoteSort) = dao.listNotes(category, sort.name)
    suspend fun note(id: String): Note? = withContext(Dispatchers.IO) { dao.note(id) }
    suspend fun save(note: Note) = mutate {
        val validCategory = note.categoryId?.takeIf { dao.category(it) != null }
        dao.save(note.copy(categoryId = validCategory))
    }
    suspend fun saveCategory(id: String?, name: String) = mutate {
        val cleaned = name.trim()
        require(cleaned.isNotEmpty() && cleaned.length <= 40) { "分类名称需为 1～40 个字符" }
        require(dao.allCategories().none { it.id != id && it.name.equals(cleaned, ignoreCase = true) }) { "已有同名分类" }
        dao.saveCategory(Category(id ?: UUID.randomUUID().toString(), cleaned))
    }
    suspend fun deleteCategory(id: String) = mutate { dao.deleteCategory(id) }
    suspend fun trash(id: String) = mutate { dao.setDeleted(id, System.currentTimeMillis()) }
    suspend fun restore(id: String) = mutate { dao.setDeleted(id, null) }
    suspend fun deleteForever(id: String) = mutate { dao.deleteForever(id) }
    suspend fun pin(id: String, pinned: Boolean) = mutate { dao.setPinned(id, pinned) }
    suspend fun importTxt(uri: Uri, categoryId: String? = null) = withContext(Dispatchers.IO) {
        val (title, body) = documents.readTxt(uri)
        val now = System.currentTimeMillis()
        save(Note(UUID.randomUUID().toString(), title, body, categoryId, createdAt = now, updatedAt = now))
    }
    suspend fun snapshot(): Backup = withContext(Dispatchers.IO) {
        db.withTransaction { Backup(dao.allNotes(), dao.allCategories()) }
    }
    suspend fun replace(backup: Backup) = mutate {
        dao.clearNotes()
        dao.clearCategories()
        dao.insertCategories(backup.categories)
        dao.insertNotes(backup.notes)
    }
    suspend fun exportTo(uri: Uri) = withContext(Dispatchers.IO) {
        documents.writeBackup(uri, snapshot())
    }
    suspend fun readBackup(uri: Uri): Backup = withContext(Dispatchers.IO) {
        documents.readBackup(uri)
    }

    private suspend fun mutate(operation: suspend () -> Unit) = withContext(Dispatchers.IO) {
        db.withTransaction { operation() }
    }
}
