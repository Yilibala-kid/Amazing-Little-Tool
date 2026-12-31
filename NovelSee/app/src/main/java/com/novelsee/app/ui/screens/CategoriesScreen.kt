@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.novelsee.app.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.novelsee.app.UNCATEGORIZED_FILTER
import com.novelsee.app.data.*
import com.novelsee.app.ui.CategoryActions
import com.novelsee.app.ui.components.*

@Composable
internal fun CategoriesScreen(categories: List<Category>, counts: Map<String?, Int>, actions: CategoryActions) {
    var dialogOpen by rememberSaveable { mutableStateOf(false) }
    var editId by rememberSaveable { mutableStateOf<String?>(null) }
    var name by rememberSaveable { mutableStateOf("") }
    var delete by remember { mutableStateOf<Category?>(null) }
    Column(Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Spacer(Modifier.weight(1f))
            TextButton(onClick = { editId = null; name = ""; dialogOpen = true }) { Icon(Icons.Outlined.Add, null); Text("新建分类") }
        }
        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
            item { CategoryRow("未分类", counts[null] ?: 0, onClick = { actions.onOpen(UNCATEGORIZED_FILTER) }) }
            items(categories, key = { it.id }) { category ->
                CategoryRow(category.name, counts[category.id] ?: 0,
                    onClick = { actions.onOpen(category.id) },
                    onEdit = { editId = category.id; name = category.name; dialogOpen = true }, onDelete = { delete = category })
            }
        }
    }
    if (dialogOpen) AlertDialog(onDismissRequest = { dialogOpen = false }, title = { Text(if (editId == null) "新建分类" else "重命名分类") },
        text = { OutlinedTextField(name, onValueChange = { if (it.length <= 40) name = it }, label = { Text("分类名称") }, singleLine = true, supportingText = { Text("${name.length}/40") }) },
        confirmButton = { TextButton(enabled = name.trim().isNotEmpty(), onClick = { actions.onSave(editId, name); dialogOpen = false }) { Text("保存") } },
        dismissButton = { TextButton(onClick = { dialogOpen = false }) { Text("取消") } })
    delete?.let { category -> ConfirmDialog("删除“${category.name}”？", "其中的笔记将移入未分类，笔记内容会保留。", "删除分类",
        onDismiss = { delete = null }, onConfirm = { actions.onDelete(category.id); delete = null }) }
}

@Composable
private fun CategoryRow(name: String, count: Int, onClick: () -> Unit, onEdit: (() -> Unit)? = null, onDelete: (() -> Unit)? = null) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow), shape = RoundedCornerShape(18.dp)) {
        Row(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.FolderOpen, null, tint = MaterialTheme.colorScheme.primary)
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) { Text(name, fontWeight = FontWeight.Medium); Text("$count 篇", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            if (onEdit != null) IconButton(onClick = onEdit) { Icon(Icons.Outlined.Edit, "重命名 $name") }
            if (onDelete != null) IconButton(onClick = onDelete) { Icon(Icons.Outlined.DeleteOutline, "删除分类 $name") }
        }
    }
}
