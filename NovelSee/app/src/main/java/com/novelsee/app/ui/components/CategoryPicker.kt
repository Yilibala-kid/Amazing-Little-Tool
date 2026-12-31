package com.novelsee.app.ui.components

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.FolderOpen
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.novelsee.app.UNCATEGORIZED_FILTER
import com.novelsee.app.data.Category

internal fun List<Category>.nameFor(id: String?): String = firstOrNull { it.id == id }?.name ?: "未分类"

@Composable
internal fun CategoryPicker(
    categories: List<Category>,
    selectedId: String?,
    filterMode: Boolean = false,
    enabled: Boolean = true,
    showFolder: Boolean = false,
    onSelect: (String?) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    fun select(id: String?) {
        onSelect(id)
        expanded = false
    }
    Box {
        TextButton(enabled = enabled, onClick = { expanded = true }) {
            if (showFolder) {
                Icon(Icons.Outlined.FolderOpen, null, Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
            }
            Text(if (filterMode && selectedId == null) "全部" else categories.nameFor(selectedId))
            Icon(Icons.Outlined.ExpandMore, null, Modifier.size(18.dp))
        }
        DropdownMenu(expanded, onDismissRequest = { expanded = false }) {
            if (filterMode) DropdownMenuItem(text = { Text("全部") }, onClick = { select(null) })
            DropdownMenuItem(text = { Text("未分类") }, onClick = { select(if (filterMode) UNCATEGORIZED_FILTER else null) })
            categories.forEach { category ->
                DropdownMenuItem(text = { Text(category.name) }, onClick = { select(category.id) })
            }
        }
    }
}
