package com.novelsee.app

import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.novelsee.app.data.*
import kotlinx.coroutines.*
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.UUID

@OptIn(ExperimentalCoroutinesApi::class)
class NotesViewModel(private val repository: NotesRepository) : ViewModel() {
    private val preferences = repository.preferences
    private val initialList = preferences.listOptions()
    private val mutableUi = MutableStateFlow(UiState(sort = initialList.sort, compact = initialList.compact))
    val ui = mutableUi.asStateFlow()
    val notes = repository.notes.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val categories = repository.categories.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val theme = preferences.theme.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), ThemeMode.SYSTEM)
    val visibleNotes = ui.map { it.filter to it.sort }.distinctUntilChanged()
        .flatMapLatest { (category, sort) -> repository.listNotes(category, sort) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    private val mutableReaderOptions = MutableStateFlow(preferences.readerOptions())
    val readerOptions = mutableReaderOptions.asStateFlow()
    private val messageChannel = Channel<String>(Channel.BUFFERED)
    val messages = messageChannel.receiveAsFlow()
    private val saveMutex = Mutex()
    private var debounce: Job? = null

    fun navigate(page: Page) { mutableUi.update { it.copy(page = page) } }
    fun filter(id: String?) { mutableUi.update { it.copy(filter = id) } }
    fun openCategory(id: String) { mutableUi.update { it.copy(page = Page.NOTES, filter = id) } }
    fun setListOptions(options: ListOptions) {
        preferences.saveListOptions(options)
        mutableUi.update { it.copy(sort = options.sort, compact = options.compact) }
    }

    fun open(noteId: String? = null) {
        if (ui.value.busy || ui.value.document != DocumentState.Closed) return
        if (noteId != null) {
            action(exclusive = true) {
                val note = repository.note(noteId) ?: error("笔记已不存在")
                mutableUi.update { it.copy(document = reading(note)) }
            }
        } else {
            val now = System.currentTimeMillis()
            val categoryId = ui.value.filter?.takeIf { id -> categories.value.any { it.id == id } }
            val note = Note(UUID.randomUUID().toString(), categoryId = categoryId, createdAt = now, updatedAt = now)
            mutableUi.update { it.copy(document = DocumentState.Editing(EditorDraft(note))) }
        }
    }

    private fun reading(note: Note): DocumentState.Reading {
        val position = preferences.readerPosition(note.id)
        return DocumentState.Reading(ReaderState(note, position.block, position.offset))
    }

    fun editReader() {
        val reader = ui.value.reader ?: return
        mutableUi.update { it.copy(document = DocumentState.Editing(
            EditorDraft(reader.note, savedRevision = 0, persisted = true, returnToReader = true))) }
    }
    fun closeReader() { mutableUi.update { if (it.reader != null) it.copy(document = DocumentState.Closed) else it } }
    fun rememberReading(noteId: String, position: ReadingPosition) {
        preferences.saveReaderPosition(noteId, position)
        mutableUi.update { state ->
            state.reader?.takeIf { it.note.id == noteId }?.let {
                state.copy(document = DocumentState.Reading(it.copy(block = position.block, offset = position.offset)))
            } ?: state
        }
    }
    fun setReaderOptions(options: ReaderOptions) {
        val normalized = options.normalized()
        if (normalized == mutableReaderOptions.value) return
        mutableReaderOptions.value = preferences.saveReaderOptions(normalized)
    }

    fun edit(transform: (Note) -> Note) {
        val draft = ui.value.editor ?: return
        if (draft.closing) return
        val note = transform(draft.note)
        if (note.id != draft.note.id || note == draft.note) return
        updateEditor(draft.note.id) { it.copy(note = note.copy(updatedAt = System.currentTimeMillis()),
            revision = it.revision + 1, error = null) }
        debounce?.cancel()
        debounce = viewModelScope.launch {
            delay(500)
            // Cancelling the next debounce must not cancel a save that already started.
            launchSave()
        }
    }
    private fun launchSave() { viewModelScope.launch { saveEditor() } }
    fun flush() { debounce?.cancel(); launchSave() }

    private fun updateEditor(id: String, transform: (EditorDraft) -> EditorDraft) {
        mutableUi.update { state -> state.editor?.takeIf { it.note.id == id }?.let {
            state.copy(document = DocumentState.Editing(transform(it)))
        } ?: state }
    }

    // Read after acquiring the lock: waiting requests save the newest revision, never an old snapshot.
    private suspend fun saveEditor(): Boolean = saveMutex.withLock {
        val draft = ui.value.editor ?: return@withLock true
        if (!draft.shouldPersist || !draft.needsSave) return@withLock true
        try {
            repository.save(draft.note)
            updateEditor(draft.note.id) { current -> current.copy(persisted = true, savedRevision = draft.revision,
                error = if (current.revision == draft.revision) null else current.error) }
            true
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            updateEditor(draft.note.id) { it.copy(error = "保存失败，请重试") }
            false
        }
    }

    fun closeEditor() = finishEditor()
    fun readEditor() = finishEditor(returnToReader = true)
    fun trashEditor() = finishEditor(moveToTrash = true)
    private fun finishEditor(moveToTrash: Boolean = false, returnToReader: Boolean? = null) {
        val draft = ui.value.editor?.takeUnless { it.closing } ?: return
        debounce?.cancel()
        updateEditor(draft.note.id) { it.copy(closing = true, returnToReader = returnToReader ?: it.returnToReader) }
        viewModelScope.launch {
            val saved = saveEditor()
            val current = ui.value.editor?.takeIf { it.note.id == draft.note.id } ?: return@launch
            val finished = saved && (!moveToTrash || !current.shouldPersist || execute(
                "已移入回收站", "删除失败，请重试") { repository.trash(current.note.id) })
            if (finished) mutableUi.update { it.copy(document = if (current.returnToReader && !moveToTrash && current.shouldPersist)
                reading(current.note) else DocumentState.Closed) }
            else updateEditor(draft.note.id) { it.copy(closing = false) }
        }
    }

    private suspend fun execute(success: String? = null, failure: String? = null, operation: suspend () -> Unit): Boolean = try {
        operation()
        if (success != null) messageChannel.send(success)
        true
    } catch (e: Exception) {
        if (e is CancellationException) throw e
        messageChannel.send(failure ?: e.message ?: "操作失败，请重试")
        false
    }
    private fun action(success: String? = null, exclusive: Boolean = false, operation: suspend () -> Unit) {
        if (exclusive && ui.value.busy) return
        if (exclusive) mutableUi.update { it.copy(busy = true) }
        viewModelScope.launch {
            try { execute(success, operation = operation) }
            finally { if (exclusive) mutableUi.update { it.copy(busy = false) } }
        }
    }
    fun saveCategory(id: String?, name: String) = action("分类已保存") { repository.saveCategory(id, name) }
    fun deleteCategory(id: String) = action("分类已删除，笔记已移入未分类") {
        repository.deleteCategory(id)
        if (ui.value.filter == id) filter(null)
    }
    fun trash(id: String) = action("已移入回收站") { repository.trash(id) }
    fun restore(id: String) = action("笔记已恢复") { repository.restore(id) }
    fun deleteForever(id: String) = action("笔记已永久删除") { repository.deleteForever(id) }
    fun pin(id: String, pinned: Boolean) = action { repository.pin(id, pinned) }
    fun setTheme(mode: ThemeMode) = action { preferences.setTheme(mode) }
    fun export(uri: Uri) = action("备份已导出", exclusive = true) { repository.exportTo(uri) }
    fun importTxt(uri: Uri) {
        val categoryId = ui.value.filter?.takeUnless { it == UNCATEGORIZED_FILTER }
        action("TXT 已导入", exclusive = true) {
            repository.importTxt(uri, categoryId)
            navigate(Page.NOTES)
        }
    }
    fun readBackup(uri: Uri) = action(exclusive = true) {
        val backup = repository.readBackup(uri)
        mutableUi.update { it.copy(pendingBackup = backup) }
    }
    fun dismissBackup() { mutableUi.update { it.copy(pendingBackup = null) } }
    fun confirmRestore() {
        val backup = ui.value.pendingBackup ?: return
        action("备份已恢复", exclusive = true) {
            repository.replace(backup)
            mutableUi.update { it.copy(pendingBackup = null, filter = null) }
        }
    }
    companion object {
        fun factory(repository: NotesRepository) = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T = NotesViewModel(repository) as T
        }
    }
}
