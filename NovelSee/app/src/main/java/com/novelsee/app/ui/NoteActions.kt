package com.novelsee.app.ui

import android.net.Uri
import com.novelsee.app.Page
import com.novelsee.app.data.ListOptions
import com.novelsee.app.data.ThemeMode

internal data class NoteActions(
    val onOpen: (String?) -> Unit,
    val onPin: (String, Boolean) -> Unit,
    val onTrash: (String) -> Unit,
)

internal data class CategoryActions(
    val onSave: (String?, String) -> Unit,
    val onDelete: (String) -> Unit,
    val onOpen: (String) -> Unit,
)

internal data class TrashActions(
    val onRestore: (String) -> Unit,
    val onDelete: (String) -> Unit,
)

internal data class SettingsActions(
    val onTheme: (ThemeMode) -> Unit,
    val onExport: (Uri) -> Unit,
    val onImport: (Uri) -> Unit,
    val onConfirmRestore: () -> Unit,
    val onDismissRestore: () -> Unit,
)

internal data class MainActions(
    val onNavigate: (Page) -> Unit,
    val onFilter: (String?) -> Unit,
    val onListOptions: (ListOptions) -> Unit,
    val notes: NoteActions,
    val categories: CategoryActions,
    val trash: TrashActions,
    val settings: SettingsActions,
)
