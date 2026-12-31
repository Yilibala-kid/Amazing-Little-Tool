package com.novelsee.app.data

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.*
import org.junit.Assert.*
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class NotesListTest {
    private lateinit var db: NotesDatabase
    @Before fun setup() {
        db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext<Context>(), NotesDatabase::class.java).allowMainThreadQueries().build()
    }
    @After fun close() { db.close() }
    @Test fun listsUseBoundedSummariesAndOpeningPreservesTheEntireBook() = runBlocking {
        val body = "小说正文🌙\n".repeat(100_000) + "独一无二的尾声"
        val note = Note("book", "故事", body, createdAt = 1, updatedAt = 2)
        db.dao().save(note)
        val summaries = listOf(db.dao().observeNotes().first().single(), db.dao().listNotes(null, "UPDATED").first().single())
        summaries.forEach { summary ->
            assertTrue(summary.preview.isNotEmpty())
            assertTrue(summary.preview.codePointCount(0, summary.preview.length) <= 500)
            assertTrue(body.startsWith(summary.preview))
            assertFalse(summary.preview.contains("独一无二的尾声"))
            assertEquals(body, db.dao().note(summary.id)?.body)
        }
    }
    @Test fun categoryTrashSortingAndPinningAreAppliedByDatabase() = runBlocking {
        db.dao().saveCategory(Category("work", "工作"))
        val notes = listOf(
            Note("a", "Alpha", "正文", "work", createdAt = 3, updatedAt = 1),
            Note("b", "Beta", "正文", createdAt = 1, updatedAt = 3),
            Note("p", "Pinned", pinned = true, createdAt = 2, updatedAt = 2),
            Note("trash", "Deleted", deletedAt = 9, createdAt = 4, updatedAt = 4))
        notes.forEach { db.dao().save(it) }
        assertEquals(listOf("p", "b", "a"), db.dao().listNotes(null, "UPDATED").first().map { it.id })
        assertEquals(listOf("p", "a", "b"), db.dao().listNotes(null, "CREATED").first().map { it.id })
        assertEquals(listOf("p", "a", "b"), db.dao().listNotes(null, "TITLE").first().map { it.id })
        assertEquals(listOf("a"), db.dao().listNotes("work", "UPDATED").first().map { it.id })
        assertEquals(listOf("p", "b"), db.dao().listNotes("uncategorized", "UPDATED").first().map { it.id })
        assertTrue(db.dao().listNotes("missing", "UPDATED").first().isEmpty())
    }
    @Test fun equalSortValuesHaveStableIdOrdering() = runBlocking {
        listOf("c", "a", "b").forEach { id ->
            db.dao().save(Note(id, "相同标题", "正文", createdAt = 1, updatedAt = 2))
        }
        listOf("UPDATED", "CREATED", "TITLE").forEach { sort ->
            assertEquals(listOf("a", "b", "c"), db.dao().listNotes(null, sort).first().map { it.id })
        }
    }
}
