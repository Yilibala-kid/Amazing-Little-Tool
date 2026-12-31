@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.novelsee.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import com.novelsee.app.*
import com.novelsee.app.data.*
import com.novelsee.app.ui.screens.*

private val destinations = listOf(
    Triple(Page.NOTES, "笔记", Icons.Outlined.Description),
    Triple(Page.CATEGORIES, "分类", Icons.Outlined.FolderOpen),
    Triple(Page.TRASH, "回收站", Icons.Outlined.DeleteOutline),
    Triple(Page.SETTINGS, "设置", Icons.Outlined.Tune),
)

@Composable
internal fun MainScreen(
    ui: UiState,
    notes: List<NoteSummary>,
    visibleNotes: List<NoteSummary>,
    categories: List<Category>,
    theme: ThemeMode,
    snackbar: SnackbarHostState,
    actions: MainActions,
    onImportTxt: () -> Unit,
) {
    val overview = remember(notes) {
        val (active, deleted) = notes.partition { it.deletedAt == null }
        NoteOverview(active.size, active.groupingBy { it.categoryId }.eachCount(), deleted.sortedByDescending { it.deletedAt })
    }
    val listOptions = ListOptions(ui.sort, ui.compact)
    Scaffold(
        contentWindowInsets = WindowInsets.systemBars.union(WindowInsets.displayCutout),
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            TopAppBar(title = {
                Text(when (ui.page) { Page.NOTES -> "NovelSee"; Page.CATEGORIES -> "分类"; Page.TRASH -> "回收站"; Page.SETTINGS -> "设置" }, fontWeight = FontWeight.Bold)
            }, actions = {
                if (ui.page == Page.NOTES) {
                    TextButton(enabled = !ui.busy, onClick = onImportTxt, modifier = Modifier.testTag("importTxt")) {
                        Icon(Icons.Outlined.FileOpen, "导入 TXT"); Text("导入 TXT")
                    }
                }
            }, windowInsets = WindowInsets(0, 0, 0, 0))
        },
        bottomBar = {
            NavigationBar(windowInsets = WindowInsets.systemBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom)) {
                destinations.forEach { (page, label, icon) ->
                    NavigationBarItem(selected = ui.page == page, enabled = !ui.busy,
                        onClick = { actions.onNavigate(page) }, icon = { Icon(icon, label) }, label = { Text(label) })
                }
            }
        },
        floatingActionButton = {
            if (ui.page == Page.NOTES) FloatingActionButton(
                onClick = { actions.notes.onOpen(null) }, modifier = Modifier.testTag("newNote")) {
                Icon(Icons.Outlined.Add, "新建笔记")
            }
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding)) {
            when (ui.page) {
                Page.NOTES -> NotesScreen(ui.filter, listOptions, overview.activeCount, visibleNotes, categories,
                    actions.onFilter, actions.onListOptions, actions.notes)
                Page.CATEGORIES -> CategoriesScreen(categories, overview.categoryCounts, actions.categories)
                Page.TRASH -> TrashScreen(overview.deleted, categories, actions.trash)
                Page.SETTINGS -> SettingsScreen(ui.busy, ui.pendingBackup, theme, actions.settings)
            }
            if (ui.busy && ui.page == Page.NOTES) LinearProgressIndicator(Modifier.fillMaxWidth().align(Alignment.TopCenter))
        }
    }
}

private data class NoteOverview(
    val activeCount: Int,
    val categoryCounts: Map<String?, Int>,
    val deleted: List<NoteSummary>,
)
