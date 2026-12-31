package com.novelsee.app.data

import android.content.Context
import android.net.Uri
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.novelsee.app.TestTxtProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.flow.first
import org.json.JSONObject
import org.junit.*
import org.junit.Assert.*
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class NotesRepositoryTest {
    private lateinit var db: NotesDatabase
    private lateinit var repo: NotesRepository
    private val category = Category("work", "工作")
    private val note = Note("note-1", "中文标题", "第一行\n生活灵感与 emoji 🌿", "work", true, 100, 200)
    @Before fun setup() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        db = Room.inMemoryDatabaseBuilder(context, NotesDatabase::class.java).allowMainThreadQueries().build()
        repo = NotesRepository(db, context)
    }
    @After fun close() { db.close() }
    @Test fun backupRoundTripIncludesTrashAndUnicode() = runBlocking {
        val original = Backup(listOf(note, note.copy(id = "trash", deletedAt = 300)), listOf(category))
        val restored = BackupCodec.decode(BackupCodec.encode(original))
        assertEquals(original, restored)
        repo.replace(restored)
        assertEquals(original.notes.toSet(), repo.snapshot().notes.toSet())
    }
    @Test fun deletingCategoryKeepsActiveAndTrashedNotes() = runBlocking {
        repo.replace(Backup(listOf(note, note.copy(id = "trash", deletedAt = 300)), listOf(category)))
        repo.deleteCategory(category.id)
        val snapshot = repo.snapshot()
        assertTrue(snapshot.categories.isEmpty())
        assertEquals(2, snapshot.notes.size)
        assertTrue(snapshot.notes.all { it.categoryId == null })
        assertEquals(300L, snapshot.notes.first { it.id == "trash" }.deletedAt)
    }
    @Test fun deletedNoteCanBeRestoredAndOnlyTrashCanBeDeletedForever() = runBlocking {
        repo.replace(Backup(listOf(note), listOf(category)))
        repo.deleteForever(note.id)
        assertNotNull(db.dao().note(note.id))
        repo.trash(note.id)
        assertNotNull(db.dao().note(note.id)?.deletedAt)
        repo.restore(note.id)
        assertNull(db.dao().note(note.id)?.deletedAt)
        repo.trash(note.id); repo.deleteForever(note.id)
        assertNull(db.dao().note(note.id))
    }
    @Test fun failedRestoreRollsBackExistingData() = runBlocking {
        repo.replace(Backup(listOf(note), listOf(category)))
        try {
            repo.replace(Backup(listOf(note.copy(categoryId = "missing")), emptyList()))
            fail("Expected foreign-key validation")
        } catch (_: android.database.sqlite.SQLiteConstraintException) { }
        assertEquals(listOf(note), repo.snapshot().notes)
        assertEquals(listOf(category), repo.snapshot().categories)
    }
    @Test fun corruptUnknownVersionAndDuplicateIdsAreRejected() {
        val valid = BackupCodec.encode(Backup(listOf(note), listOf(category)))
        val invalid = listOf("not json", JSONObject(valid).put("version", 2).toString(),
            JSONObject(valid).put("notes", org.json.JSONArray().put(JSONObject(JSONObject(valid).getJSONArray("notes").getJSONObject(0).toString())).put(JSONObject(JSONObject(valid).getJSONArray("notes").getJSONObject(0).toString()))).toString(),
            JSONObject(valid).apply { getJSONArray("notes").getJSONObject(0).put("categoryId", "missing") }.toString(),
            JSONObject(valid).apply { getJSONArray("notes").getJSONObject(0).put("pinned", "true") }.toString())
        invalid.forEach { text ->
            try { BackupCodec.decode(text); fail("Invalid backup should be rejected") }
            catch (_: IllegalArgumentException) { }
        }
    }
    @Test fun categoryNamesAreTrimmedAndDuplicateNamesRejected() = runBlocking {
        repo.saveCategory(null, "  工作  ")
        assertEquals("工作", repo.snapshot().categories.single().name)
        try { repo.saveCategory(null, "工作"); fail("Duplicate should fail") }
        catch (_: IllegalArgumentException) { }
    }
    @Test fun exportedFileCanBeReadAndRestored() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val file = java.io.File(context.cacheDir, "backup-round-trip.json")
        val original = Backup(listOf(note, note.copy(id = "trash", deletedAt = 300)), listOf(category))
        repo.replace(original)
        repo.exportTo(Uri.fromFile(file))
        val decoded = repo.readBackup(Uri.fromFile(file))
        repo.replace(Backup(emptyList(), emptyList()))
        repo.replace(decoded)
        assertEquals(original.notes.toSet(), repo.snapshot().notes.toSet())
        assertEquals(original.categories, repo.snapshot().categories)
        assertTrue(file.readText(Charsets.UTF_8).contains("生活灵感"))
    }
    @Test fun manualBackupLargerThanTwentyMegabytesPreservesTheWholeLibrary() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val file = java.io.File(context.cacheDir, "large-manual-backup.json")
        val original = Backup(listOf(note.copy(body = "故事".repeat(4_000_000))), listOf(category))
        val documents = DocumentStorage(context.contentResolver)
        documents.writeBackup(Uri.fromFile(file), original)
        assertTrue(file.length() > 20 * 1024 * 1024)
        assertEquals(original, documents.readBackup(Uri.fromFile(file)))
        file.delete()
    }
    @Test fun txtImportAddsNoteKeepsExistingDataAndSourceFile() = runBlocking {
        repo.replace(Backup(listOf(note), listOf(category)))
        val context = ApplicationProvider.getApplicationContext<Context>()
        val file = java.io.File(context.cacheDir, "我的小说.txt")
        val body = "第一章\r\n\r\n中文内容 🌿  \n"
        file.writeText(body)
        repo.importTxt(TestTxtProvider.register(context, file), category.id)
        val imported = repo.snapshot().notes.single { it.id != note.id }
        assertEquals("我的小说", imported.title)
        assertEquals(body, imported.body)
        assertEquals(body, repo.note(imported.id)?.body)
        assertEquals(category.id, imported.categoryId)
        assertEquals(note, repo.snapshot().notes.single { it.id == note.id })
        assertEquals(body, file.readText())
        assertEquals(repo.snapshot().notes.toSet(), BackupCodec.decode(BackupCodec.encode(repo.snapshot())).notes.toSet())
    }
    @Test fun largeTxtIsOneReadableNoteAndCanBeBackedUp() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        db.close()
        context.deleteDatabase("txt-persistence-test.db")
        db = Room.databaseBuilder(context, NotesDatabase::class.java, "txt-persistence-test.db").allowMainThreadQueries().build()
        repo = NotesRepository(db, context)
        val file = java.io.File(context.cacheDir, "长篇小说.txt")
        val body = "中文故事🌙\r\n".repeat(180_000)
        file.writeText(body)
        repo.importTxt(TestTxtProvider.register(context, file), "missing-category")
        db.close()
        db = Room.databaseBuilder(context, NotesDatabase::class.java, "txt-persistence-test.db").allowMainThreadQueries().build()
        repo = NotesRepository(db, context)
        val imported = repo.notes.first().single()
        assertEquals("长篇小说", imported.title)
        assertTrue(imported.preview.codePointCount(0, imported.preview.length) <= 500)
        assertEquals(body, repo.note(imported.id)?.body)
        assertNull(imported.categoryId)
        assertEquals(body, db.dao().note(imported.id)?.body)
        assertEquals(body, BackupCodec.decode(BackupCodec.encode(repo.snapshot())).notes.single().body)
    }
    @Test fun threeHundredThousandChineseCharactersSurviveReopenAppendAndManualRestore() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val databaseName = "long.db"
        val restoredDatabaseName = "restored.db"
        val backupFile = java.io.File(context.cacheDir, "long-note-manual-backup.json")
        db.close()
        context.deleteDatabase(databaseName)
        context.deleteDatabase(restoredDatabaseName)
        db = Room.databaseBuilder(context, NotesDatabase::class.java, databaseName).allowMainThreadQueries().build()
        repo = NotesRepository(db, context)
        // Distinct chapters and a unique tail catch truncation and ordering errors, not only length changes.
        val body = (1..6000).joinToString("\r\n") { index ->
            "第${index}章：" + "山间钟声随着晚风传来，故事从这里继续。".repeat(3)
        } + "\n最后一章：所有文字都要完整保留。🌙"
        assertTrue(body.count { it in '\u4e00'..'\u9fff' } >= 300_000)
        val original = note.copy(body = body)
        repo.replace(Backup(listOf(original, original.copy(id = "trashed", deletedAt = 300)), listOf(category)))
        db.close()
        db = Room.databaseBuilder(context, NotesDatabase::class.java, databaseName).allowMainThreadQueries().build()
        repo = NotesRepository(db, context)
        assertEquals(original, repo.note(original.id))
        val summary = repo.listNotes(null, NoteSort.UPDATED).first().single()
        assertTrue(summary.preview.codePointCount(0, summary.preview.length) <= 500)
        val edited = original.copy(body = body + "\r\n重开后追加的尾文：中文和 emoji 🌿 完整保存。", updatedAt = 400)
        repo.save(edited)
        assertEquals(edited, repo.note(edited.id))
        repo.exportTo(Uri.fromFile(backupFile))
        db.close()
        db = Room.databaseBuilder(context, NotesDatabase::class.java, restoredDatabaseName).allowMainThreadQueries().build()
        repo = NotesRepository(db, context)
        assertTrue(repo.snapshot().notes.isEmpty())
        repo.replace(repo.readBackup(Uri.fromFile(backupFile)))
        assertEquals(edited, repo.note(edited.id))
        assertEquals(body, repo.note("trashed")?.body)
        assertEquals(300L, repo.note("trashed")?.deletedAt)
        assertEquals(listOf(category), repo.snapshot().categories)
        db.close()
        context.deleteDatabase(databaseName)
        context.deleteDatabase(restoredDatabaseName)
        backupFile.delete()
        Unit
    }
    @Test fun localEditsDoNotChangeAnExportUntilAnotherManualExport() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val file = java.io.File(context.cacheDir, "manual-only-backup.json")
        repo.replace(Backup(listOf(note), listOf(category)))
        repo.exportTo(Uri.fromFile(file))
        val exportedBytes = file.readBytes()
        repo.save(note.copy(body = "只在本机保存的新正文"))
        repo.pin(note.id, false)
        repo.trash(note.id)
        assertArrayEquals(exportedBytes, file.readBytes())
        assertEquals(note, repo.readBackup(Uri.fromFile(file)).notes.single())
        repo.exportTo(Uri.fromFile(file))
        assertEquals(repo.snapshot(), repo.readBackup(Uri.fromFile(file)))
    }
    @Test fun concurrentLocalSavesPreserveEveryCompleteNote() = runBlocking {
        kotlinx.coroutines.coroutineScope {
            (1..8).map { index ->
                async(Dispatchers.IO) {
                    repo.save(note.copy(id = "note-$index", body = "并发笔记 $index\n".repeat(1000), categoryId = null))
                }
            }.forEach { it.await() }
        }
        val saved = repo.snapshot().notes.associateBy { it.id }
        assertEquals(8, saved.size)
        (1..8).forEach { index -> assertEquals("并发笔记 $index\n".repeat(1000), saved.getValue("note-$index").body) }
    }
    @Test fun bodyReadsPreserveByteBoundariesAndExistingControlCharacters() = runBlocking {
        listOf("a".repeat(256 * 1024 - 1) + "🌙\u0000中文\r\n尾声", "", "a".repeat(256 * 1024)).forEach { body ->
            repo.save(note.copy(body = body, categoryId = null))
            assertEquals(body, db.dao().note(note.id)?.body)
            assertEquals(body, repo.snapshot().notes.single().body)
            val summary = repo.notes.first().single()
            assertTrue(summary.preview.codePointCount(0, summary.preview.length) <= 500)
        }
    }
    @Test fun failedTxtImportLeavesAllExistingDataUntouched() = runBlocking {
        repo.replace(Backup(listOf(note), listOf(category)))
        val before = repo.snapshot()
        val context = ApplicationProvider.getApplicationContext<Context>()
        val files = listOf("empty.txt" to byteArrayOf(), "binary.txt" to byteArrayOf(0, 1, 2),
            "wrong.json" to "{}".toByteArray())
        files.forEach { (name, bytes) ->
            val file = java.io.File(context.cacheDir, name).apply { writeBytes(bytes) }
            try { repo.importTxt(Uri.fromFile(file)); fail("Invalid file must not import") }
            catch (_: IllegalArgumentException) { }
            assertEquals(before, repo.snapshot())
        }
        try { repo.importTxt(Uri.fromFile(java.io.File(context.cacheDir, "missing.txt"))); fail("Missing file must fail") }
        catch (_: IllegalArgumentException) { }
        assertEquals(before, repo.snapshot())
    }
}
