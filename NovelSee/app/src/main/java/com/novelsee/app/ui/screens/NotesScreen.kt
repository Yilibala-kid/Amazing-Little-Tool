@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.novelsee.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.NoteAdd
import androidx.compose.material.icons.automirrored.outlined.Sort
import androidx.compose.material.icons.automirrored.outlined.ViewList
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.novelsee.app.data.*
import com.novelsee.app.ui.NoteActions
import com.novelsee.app.ui.components.*

@Composable
internal fun NotesScreen(
    filter: String?,
    options: ListOptions,
    activeCount: Int,
    visible: List<NoteSummary>,
    categories: List<Category>,
    onFilter: (String?) -> Unit,
    onListOptions: (ListOptions) -> Unit,
    actions: NoteActions,
) {
    val categoryNames = remember(categories) { categories.associate { it.id to it.name } }
    var sortMenu by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(if (filter != null) "${visible.size} 篇 / 共 $activeCount 篇" else "$activeCount 篇",
                style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.weight(1f))
            CategoryPicker(categories, filter, filterMode = true, onSelect = onFilter)
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Box {
                TextButton(onClick = { sortMenu = true }) { Icon(Icons.AutoMirrored.Outlined.Sort, null, Modifier.size(18.dp)); Text(options.sort.label) }
                DropdownMenu(sortMenu, onDismissRequest = { sortMenu = false }) {
                    NoteSort.entries.forEach { sort -> DropdownMenuItem(text = { Text(sort.label) },
                        leadingIcon = { if (sort == options.sort) Icon(Icons.Outlined.Check, null) },
                        onClick = { onListOptions(options.copy(sort = sort)); sortMenu = false }) }
                }
            }
            Spacer(Modifier.weight(1f))
            TextButton(onClick = { onListOptions(options.copy(compact = !options.compact)) }, modifier = Modifier.testTag("listDensity")) {
                Icon(if (options.compact) Icons.Outlined.ViewAgenda else Icons.AutoMirrored.Outlined.ViewList, null, Modifier.size(18.dp))
                Text(if (options.compact) "紧凑" else "舒适")
            }
        }
        if (visible.isEmpty()) EmptyState(Icons.AutoMirrored.Outlined.NoteAdd,
            if (activeCount == 0) "暂无笔记" else "该分类暂无笔记")
        else LazyColumn(contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 100.dp),
            verticalArrangement = Arrangement.spacedBy(if (options.compact) 6.dp else 12.dp)) {
            items(visible, key = { it.id }) { note ->
                NoteCard(note, categoryNames[note.categoryId] ?: "未分类", options.compact,
                    onClick = { actions.onOpen(note.id) },
                    onPin = { actions.onPin(note.id, !note.pinned) },
                    onDelete = { actions.onTrash(note.id) })
            }
        }
    }
}

@Composable
private fun NoteCard(note: NoteSummary, categoryName: String, compact: Boolean, onClick: () -> Unit, onPin: () -> Unit, onDelete: () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    Card(onClick = onClick, shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)) {
        Column(Modifier.fillMaxWidth().padding(if (compact) 12.dp else 18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(note.title.ifBlank { "无标题笔记" }, modifier = Modifier.weight(1f), maxLines = 1,
                    overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                if (note.pinned) Icon(Icons.Outlined.PushPin, "已置顶", Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                Box {
                    IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreHoriz, "笔记操作") }
                    DropdownMenu(menu, onDismissRequest = { menu = false }) {
                        DropdownMenuItem(text = { Text(if (note.pinned) "取消置顶" else "置顶") }, onClick = { menu = false; onPin() })
                        DropdownMenuItem(text = { Text("移入回收站") }, onClick = { menu = false; onDelete() })
                    }
                }
            }
            if (note.preview.isNotBlank()) Text(note.preview, Modifier.padding(top = if (compact) 2.dp else 8.dp), maxLines = if (compact) 1 else 3,
                overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(Modifier.fillMaxWidth().padding(top = if (compact) 8.dp else 16.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(categoryName,
                    Modifier.background(MaterialTheme.colorScheme.primaryContainer, RoundedCornerShape(6.dp)).padding(horizontal = 8.dp, vertical = 4.dp),
                    style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onPrimaryContainer, maxLines = 1)
                Spacer(Modifier.weight(1f))
                Text(formatTime(note.updatedAt), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
