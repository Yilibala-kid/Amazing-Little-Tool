package com.novelsee.app

import android.content.Context
import androidx.room.Room
import androidx.room.withTransaction
import androidx.test.core.app.ApplicationProvider
import com.novelsee.app.data.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.*
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeout
import org.junit.*
import org.junit.Assert.*
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class NotesViewModelTest {
    private lateinit var db: NotesDatabase
    private lateinit var repo: NotesRepository
    @Before fun setup() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext<Context>(), NotesDatabase::class.java).allowMainThreadQueries().build()
        repo = NotesRepository(db, ApplicationProvider.getApplicationContext())
    }
    @After fun close() { db.close(); Dispatchers.resetMain() }
    @Test fun readerOptionsRemainValidInMemoryAndAfterReopening() {
        val original = repo.preferences.readerOptions()
        val vm = NotesViewModel(repo)
        try {
            vm.setReaderOptions(ReaderOptions(Int.MAX_VALUE, Int.MIN_VALUE, ReaderBackground.GREEN))
            assertEquals(ReaderOptions(30, 4, ReaderBackground.GREEN), vm.readerOptions.value)
            assertEquals(vm.readerOptions.value, repo.preferences.readerOptions())

            vm.setReaderOptions(vm.readerOptions.value.copy(fontSize = 22, lineSpacing = 14))
            assertEquals(ReaderOptions(22, 14, ReaderBackground.GREEN), repo.preferences.readerOptions())

            val reopened = NotesViewModel(repo)
            try { assertEquals(vm.readerOptions.value, reopened.readerOptions.value) }
            finally { reopened.viewModelScopeForTestCleanup() }
        } finally {
            repo.preferences.saveReaderOptions(original)
            vm.viewModelScopeForTestCleanup()
        }
    }
    @Test fun fastEditsThenBackKeepNewestContent() = runBlocking {
        val vm = NotesViewModel(repo)
        val transactionStarted = CompletableDeferred<Unit>()
        val releaseTransaction = CompletableDeferred<Unit>()
        // Hold a real transaction so edits and close happen while an earlier save is waiting for disk.
        val blockedWrite = async(Dispatchers.IO) {
            db.withTransaction {
                transactionStarted.complete(Unit)
                releaseTransaction.await()
            }
        }
        try {
            transactionStarted.await()
            vm.open()
            vm.edit { it.copy(body = "旧内容") }
            vm.flush()
            repeat(20) { revision ->
                vm.edit { it.copy(body = "修改 $revision") }
                vm.flush()
            }
            vm.edit { it.copy(body = "最新中文内容") }
            vm.closeEditor()
            vm.closeEditor()
            releaseTransaction.complete(Unit)
            blockedWrite.await()
            withTimeout(5000) { vm.ui.first { it.editor == null } }
            assertNull(vm.ui.value.editor)
            assertEquals("最新中文内容", repo.snapshot().notes.single().body)
        } finally {
            releaseTransaction.complete(Unit)
            blockedWrite.join()
            vm.viewModelScopeForTestCleanup()
        }
    }
    @Test fun blankNewNoteIsNotPersisted() = runTest {
        val vm = NotesViewModel(repo)
        vm.open(); vm.closeEditor()
        advanceUntilIdle()
        assertTrue(repo.snapshot().notes.isEmpty())
        assertNull(vm.ui.value.editor)
        vm.viewModelScopeForTestCleanup()
    }
    @Test fun trashEditorSavesLatestDraftBeforeMovingToTrash() = runTest {
        val vm = NotesViewModel(repo)
        try {
            vm.open()
            vm.edit { it.copy(title = "故事", body = "第一版") }
            vm.flush()
            vm.edit { it.copy(body = "最终正文 🌙") }
            vm.trashEditor()
            vm.closeEditor() // Closing twice must not enqueue another completion.
            kotlinx.coroutines.withContext(Dispatchers.IO) {
                val deadline = System.currentTimeMillis() + 5000
                while (vm.ui.value.editor != null && System.currentTimeMillis() < deadline) Thread.sleep(10)
            }
            assertNull(vm.ui.value.editor)
            val saved = repo.snapshot().notes.single()
            assertEquals("最终正文 🌙", saved.body)
            assertNotNull(saved.deletedAt)
        } finally { vm.viewModelScopeForTestCleanup() }
    }
    @Test fun openingSummaryLoadsFullReadOnlyBookAndEditingPreservesItsTail() = kotlinx.coroutines.runBlocking {
        val body = "长篇正文".repeat(50_000) + "最后一行🌙"
        assertTrue(body.count { it in '\u4e00'..'\u9fff' } >= 200_000)
        repo.save(Note("book", "故事", body, createdAt = 1, updatedAt = 2))
        repo.preferences.saveReaderPosition("book", ReadingPosition(4, 80))
        val vm = NotesViewModel(repo)
        try {
            vm.open(repo.notes.first().single().id)
            withTimeout(5000) { vm.ui.first { it.reader != null } }
            assertNull(vm.ui.value.editor)
            assertEquals(body, vm.ui.value.reader?.note?.body)
            assertEquals(4, vm.ui.value.reader?.block)
            vm.editReader()
            assertEquals(body, vm.ui.value.editor?.note?.body)
            vm.edit { it.copy(body = it.body + "\n补充") }
            vm.closeEditor()
            withTimeout(5000) { vm.ui.first { it.editor == null } }
            assertEquals(body + "\n补充", vm.ui.value.reader?.note?.body)
            assertEquals(body + "\n补充", repo.note("book")?.body)
            Unit
        } finally { vm.viewModelScopeForTestCleanup() }
    }

    @Test fun readerAndEditorModesStayExclusiveAndDoNotLeakIntoNewNotes() = runBlocking {
        repo.save(Note("book", "原笔记", "完整正文", createdAt = 1, updatedAt = 2))
        val vm = NotesViewModel(repo)
        try {
            vm.open("book")
            withTimeout(5000) { vm.ui.first { it.reader != null && !it.busy } }
            assertTrue(vm.ui.value.document is DocumentState.Reading)
            assertNull(vm.ui.value.editor)
            vm.open() // A second open cannot replace an active document.
            assertEquals("book", vm.ui.value.reader?.note?.id)
            vm.editReader()
            assertTrue(vm.ui.value.document is DocumentState.Editing)
            assertNull(vm.ui.value.reader)
            assertTrue(vm.ui.value.editor?.returnToReader == true)
            vm.edit { it.copy(body = "更新的完整正文") }
            vm.closeEditor()
            withTimeout(5000) { vm.ui.first { it.reader != null } }
            assertEquals("更新的完整正文", vm.ui.value.reader?.note?.body)
            assertNull(vm.ui.value.editor)
            vm.closeReader()
            assertEquals(DocumentState.Closed, vm.ui.value.document)

            vm.open()
            assertFalse(vm.ui.value.editor?.returnToReader ?: true)
            vm.edit { it.copy(title = "新笔记", body = "新的正文") }
            vm.closeEditor()
            withTimeout(5000) { vm.ui.first { it.editor == null } }
            assertEquals(DocumentState.Closed, vm.ui.value.document)
            assertNull(vm.ui.value.reader)
            assertEquals(2, repo.snapshot().notes.size)
        } finally { vm.viewModelScopeForTestCleanup() }
    }
}

private fun NotesViewModel.viewModelScopeForTestCleanup() {
    androidx.lifecycle.ViewModelStore().apply { put("test", this@viewModelScopeForTestCleanup); clear() }
}
