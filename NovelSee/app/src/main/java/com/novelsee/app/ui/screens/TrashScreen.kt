@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.novelsee.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.novelsee.app.data.*
import com.novelsee.app.ui.TrashActions
import com.novelsee.app.ui.components.*

@Composable
internal fun TrashScreen(notes: List<NoteSummary>, categories: List<Category>, actions: TrashActions) {
    var delete by remember { mutableStateOf<NoteSummary?>(null) }
    val categoryNames = remember(categories) { categories.associate { it.id to it.name } }
    if (notes.isEmpty()) EmptyState(Icons.Outlined.DeleteOutline, "回收站为空")
    else LazyColumn(contentPadding = PaddingValues(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        items(notes, key = { it.id }) { note ->
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)) {
                Column(Modifier.fillMaxWidth().padding(16.dp)) {
                    Text(note.title.ifBlank { "无标题笔记" }, fontWeight = FontWeight.SemiBold)
                    if (note.preview.isNotBlank()) Text(note.preview, Modifier.padding(top = 8.dp), maxLines = 3, overflow = TextOverflow.Ellipsis, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text("${categoryNames[note.categoryId] ?: "未分类"} · 删除于 ${formatTime(note.deletedAt ?: note.updatedAt)}", Modifier.padding(top = 12.dp), style = MaterialTheme.typography.labelSmall)
                    Row(Modifier.align(Alignment.End)) {
                        TextButton(onClick = { delete = note }) { Text("永久删除", color = MaterialTheme.colorScheme.error) }
                        TextButton(onClick = { actions.onRestore(note.id) }) { Text("恢复") }
                    }
                }
            }
        }
    }
    delete?.let { note -> ConfirmDialog("永久删除笔记？", "“${note.title.ifBlank { "无标题笔记" }}”将被永久删除，此操作无法撤销。", "永久删除",
        onDismiss = { delete = null }, onConfirm = { actions.onDelete(note.id); delete = null }) }
}
