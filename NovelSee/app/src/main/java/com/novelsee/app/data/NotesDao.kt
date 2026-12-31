package com.novelsee.app.data

import androidx.room.*
import kotlinx.coroutines.flow.Flow

private const val NOTE_SUMMARIES = "SELECT id, title, substr(body, 1, 500) AS preview, categoryId, pinned, createdAt, updatedAt, deletedAt FROM notes"

@Dao
interface NotesDao {
    @Query("$NOTE_SUMMARIES ORDER BY pinned DESC, updatedAt DESC, id ASC")
    fun observeNotes(): Flow<List<NoteSummary>>

    @Query("""$NOTE_SUMMARIES
        WHERE deletedAt IS NULL AND (:category IS NULL OR categoryId = :category OR (:category = 'uncategorized' AND categoryId IS NULL))
        ORDER BY pinned DESC,
        CASE WHEN :sort = 'UPDATED' THEN updatedAt END DESC,
        CASE WHEN :sort = 'CREATED' THEN createdAt END DESC,
        CASE WHEN :sort = 'TITLE' THEN title END COLLATE NOCASE ASC, id ASC""")
    fun listNotes(category: String?, sort: String): Flow<List<NoteSummary>>
    @Query("SELECT * FROM categories ORDER BY name COLLATE NOCASE")
    fun observeCategories(): Flow<List<Category>>
    @Query("$NOTE_SUMMARIES ORDER BY pinned DESC, updatedAt DESC, id ASC")
    suspend fun allNoteSummaries(): List<NoteSummary>
    @Transaction suspend fun allNotes(): List<Note> = allNoteSummaries().map { withBody(it) }
    @Query("SELECT * FROM categories") suspend fun allCategories(): List<Category>
    @Query("$NOTE_SUMMARIES WHERE id = :id") suspend fun noteSummary(id: String): NoteSummary?
    @Query("SELECT COALESCE(substr(CAST(body AS BLOB), :start, :count), X'') FROM notes WHERE id = :id")
    suspend fun bodyChunk(id: String, start: Int, count: Int): ByteArray?
    @Transaction suspend fun note(id: String): Note? = noteSummary(id)?.let { withBody(it) }
    @Query("SELECT * FROM categories WHERE id = :id") suspend fun category(id: String): Category?
    @Upsert suspend fun save(note: Note)
    @Insert suspend fun insertCategories(categories: List<Category>)
    @Insert suspend fun insertNotes(notes: List<Note>)
    @Upsert suspend fun saveCategory(category: Category)
    @Query("DELETE FROM categories WHERE id = :id") suspend fun deleteCategory(id: String)
    @Query("UPDATE notes SET deletedAt = :time WHERE id = :id") suspend fun setDeleted(id: String, time: Long?)
    @Query("UPDATE notes SET pinned = :pinned WHERE id = :id") suspend fun setPinned(id: String, pinned: Boolean)
    @Query("DELETE FROM notes WHERE id = :id AND deletedAt IS NOT NULL") suspend fun deleteForever(id: String)
    @Query("DELETE FROM notes") suspend fun clearNotes()
    @Query("DELETE FROM categories") suspend fun clearCategories()

    // A novel is one database record. Read its body through small cursor values
    // so Android's cursor window never needs to hold the complete text at once.
    private suspend fun withBody(note: NoteSummary): Note {
        val bytes = java.io.ByteArrayOutputStream()
        val chunkSize = 256 * 1024
        var start = 1
        while (true) {
            val chunk = checkNotNull(bodyChunk(note.id, start, chunkSize))
            bytes.write(chunk)
            if (chunk.size < chunkSize) break
            start += chunk.size
        }
        // Decode after joining bytes, preserving characters spanning a read boundary.
        return Note(
            id = note.id,
            title = note.title,
            body = bytes.toString(Charsets.UTF_8.name()),
            categoryId = note.categoryId,
            pinned = note.pinned,
            createdAt = note.createdAt,
            updatedAt = note.updatedAt,
            deletedAt = note.deletedAt,
        )
    }
}
