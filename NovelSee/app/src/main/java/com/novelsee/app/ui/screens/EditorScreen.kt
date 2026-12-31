@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.novelsee.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.novelsee.app.*
import com.novelsee.app.data.*
import com.novelsee.app.ui.components.*

@Composable
internal fun EditorScreen(
    draft: EditorDraft,
    categories: List<Category>,
    snackbar: SnackbarHostState,
    onEdit: ((Note) -> Note) -> Unit,
    onClose: () -> Unit,
    onRead: () -> Unit,
    onDelete: () -> Unit,
    onRetry: () -> Unit,
) {
    var deleteDialog by remember { mutableStateOf(false) }
    Scaffold(modifier = Modifier.imePadding(), contentWindowInsets = WindowInsets.systemBars.union(WindowInsets.displayCutout), snackbarHost = { SnackbarHost(snackbar) }, topBar = {
        TopAppBar(title = {
            Text(when { draft.closing -> "保存中…"; draft.error != null -> "保存失败";
                !draft.persisted && draft.note.title.isBlank() && draft.note.body.isBlank() -> "新笔记";
                draft.revision != draft.savedRevision -> "保存中…";
                else -> "本机已保存" },
                style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }, navigationIcon = { IconButton(onClick = onClose, enabled = !draft.closing, modifier = Modifier.testTag("backFromEditor")) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "返回并保存") } },
            actions = {
                TextButton(onClick = onRead, enabled = !draft.closing && draft.shouldPersist) { Text("阅读") }
                IconButton(onClick = { onEdit { it.copy(pinned = !it.pinned) } }, enabled = !draft.closing) {
                    Icon(Icons.Outlined.PushPin, if (draft.note.pinned) "取消置顶" else "置顶", tint = if (draft.note.pinned) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
                }
                IconButton(onClick = { deleteDialog = true }, enabled = !draft.closing) { Icon(Icons.Outlined.DeleteOutline, "删除笔记") }
            }, windowInsets = WindowInsets(0, 0, 0, 0))
    }) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding).padding(horizontal = 24.dp)) {
            if (draft.error != null) Row(verticalAlignment = Alignment.CenterVertically) {
                Text("保存失败，内容已保留", Modifier.weight(1f), color = MaterialTheme.colorScheme.error)
                TextButton(onClick = onRetry) { Text("重试") }
            }
            CategoryPicker(categories, draft.note.categoryId, enabled = !draft.closing, showFolder = true) { id ->
                onEdit { it.copy(categoryId = id) }
            }
            BasicTextField(value = draft.note.title, onValueChange = { value -> onEdit { it.copy(title = value) } },
                maxLines = 3,
                enabled = !draft.closing, modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp).testTag("noteTitle"),
                textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 28.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold),
                cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                decorationBox = { inner -> Box { if (draft.note.title.isEmpty()) Text("标题", fontSize = 28.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f)); inner() } })
            Text(formatTime(draft.note.updatedAt) + "  ·  ${draft.note.body.length} 字", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            HorizontalDivider(Modifier.padding(vertical = 20.dp), color = MaterialTheme.colorScheme.outlineVariant)
            BasicTextField(value = draft.note.body, onValueChange = { value -> onEdit { it.copy(body = value) } },
                enabled = !draft.closing,
                modifier = Modifier.fillMaxWidth().weight(1f).padding(bottom = 16.dp).testTag("noteBody"),
                textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 17.sp, lineHeight = 29.sp),
                cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                decorationBox = { inner -> Box { if (draft.note.body.isEmpty()) Text("正文", fontSize = 17.sp, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f)); inner() } })
        }
    }
    if (deleteDialog) ConfirmDialog("移入回收站？", "你可以在回收站恢复这篇笔记。", "移入回收站",
        onDismiss = { deleteDialog = false }, onConfirm = { deleteDialog = false; onDelete() })
}
