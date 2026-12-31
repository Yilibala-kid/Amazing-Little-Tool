package com.novelsee.app

import com.novelsee.app.data.Backup
import com.novelsee.app.data.Note
import com.novelsee.app.data.NoteSort

internal const val UNCATEGORIZED_FILTER = "uncategorized"

enum class Page { NOTES, CATEGORIES, TRASH, SETTINGS }
data class ReaderState(val note: Note, val block: Int = 0, val offset: Int = 0)

sealed interface DocumentState {
    data object Closed : DocumentState
    data class Reading(val reader: ReaderState) : DocumentState
    data class Editing(val draft: EditorDraft) : DocumentState
}

data class EditorDraft(
    val note: Note,
    val revision: Long = 0,
    val savedRevision: Long = -1,
    val persisted: Boolean = false,
    val error: String? = null,
    val closing: Boolean = false,
    val returnToReader: Boolean = false,
) {
    val needsSave: Boolean get() = revision != savedRevision || error != null
    val shouldPersist: Boolean get() = persisted || note.title.isNotBlank() || note.body.isNotBlank()
}

data class UiState(
    val page: Page = Page.NOTES,
    val filter: String? = null,
    val document: DocumentState = DocumentState.Closed,
    val sort: NoteSort = NoteSort.UPDATED,
    val compact: Boolean = false,
    val busy: Boolean = false,
    val pendingBackup: Backup? = null,
) {
    val editor: EditorDraft? get() = (document as? DocumentState.Editing)?.draft
    val reader: ReaderState? get() = (document as? DocumentState.Reading)?.reader
}
