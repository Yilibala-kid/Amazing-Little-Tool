package com.novelsee.app

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.*
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.novelsee.app.ui.*
import com.novelsee.app.ui.screens.EditorScreen
import com.novelsee.app.ui.screens.ReaderScreen
import com.novelsee.app.data.ReaderBackground

@Composable
fun NovelSeeApp(vm: NotesViewModel) {
    val ui by vm.ui.collectAsStateWithLifecycle()
    val theme by vm.theme.collectAsStateWithLifecycle()
    val readerOptions by vm.readerOptions.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    val txtLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) vm.importTxt(uri)
    }
    LaunchedEffect(vm) { vm.messages.collect { snackbar.showSnackbar(it) } }

    NovelSeeTheme(theme, readerBackground = if (ui.document is DocumentState.Reading) readerOptions.background else ReaderBackground.APP) {
        when (val document = ui.document) {
            is DocumentState.Editing -> {
                val categories by vm.categories.collectAsStateWithLifecycle()
                BackHandler { vm.closeEditor() }
                EditorScreen(document.draft, categories, snackbar, onEdit = vm::edit,
                    onClose = vm::closeEditor, onRead = vm::readEditor, onDelete = vm::trashEditor, onRetry = vm::flush)
            }
            is DocumentState.Reading -> {
                BackHandler { vm.closeReader() }
                ReaderScreen(document.reader, readerOptions,
                    onPositionChange = { vm.rememberReading(document.reader.note.id, it) },
                    onTypographyChange = vm::setReaderOptions, onClose = vm::closeReader, onEdit = vm::editReader)
            }
            DocumentState.Closed -> {
                // List subscriptions stop while reading/editing; large saves need no hidden list refresh.
                val notes by vm.notes.collectAsStateWithLifecycle()
                val visibleNotes by vm.visibleNotes.collectAsStateWithLifecycle()
                val categories by vm.categories.collectAsStateWithLifecycle()
                val actions = remember(vm) { MainActions(
                    onNavigate = vm::navigate, onFilter = vm::filter, onListOptions = vm::setListOptions,
                    notes = NoteActions(vm::open, vm::pin, vm::trash),
                    categories = CategoryActions(vm::saveCategory, vm::deleteCategory, vm::openCategory),
                    trash = TrashActions(vm::restore, vm::deleteForever),
                    settings = SettingsActions(vm::setTheme, vm::export, vm::readBackup, vm::confirmRestore, vm::dismissBackup)) }
                BackHandler(enabled = ui.page != Page.NOTES) { vm.navigate(Page.NOTES) }
                MainScreen(ui, notes, visibleNotes, categories, theme, snackbar, actions) {
                    txtLauncher.launch(arrayOf("text/plain", "application/octet-stream"))
                }
            }
        }
    }
}
