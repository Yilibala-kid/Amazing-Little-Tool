@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.novelsee.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.novelsee.app.ReaderState
import com.novelsee.app.data.ReaderOptions
import com.novelsee.app.data.ReadingPosition
import com.novelsee.app.ui.components.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
internal fun ReaderScreen(
    reader: ReaderState,
    options: ReaderOptions,
    onPositionChange: (ReadingPosition) -> Unit,
    onTypographyChange: (ReaderOptions) -> Unit,
    onClose: () -> Unit,
    onEdit: () -> Unit,
) {
    val note = reader.note
    val blocks by produceState<List<ReadingBlock>?>(null, note.id, note.body) {
        value = withContext(Dispatchers.Default) { readingBlocks(note.body) }
    }
    val content = blocks
    if (content == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        return
    }
    var typography by rememberSaveable(note.id) { mutableStateOf(false) }
    var immersive by rememberSaveable(note.id) { mutableStateOf(false) }
    var draft by rememberSaveable(note.id, options, stateSaver = ReaderOptionsSaver) { mutableStateOf(options) }
    val navigation = rememberReaderNavigation(reader, content, draft, onPositionChange)
    val tapRegions = remember(note.id) { ReaderTapRegions() }
    val textStyle = LocalTextStyle.current.copy(fontSize = draft.fontSize.sp, lineHeight = (draft.fontSize + draft.lineSpacing).sp)
    BackHandler(enabled = immersive) { immersive = false }

    Scaffold(contentWindowInsets = WindowInsets.systemBars.union(WindowInsets.displayCutout), topBar = {
        Box {
            if (!immersive) {
                TopAppBar(title = { Text("阅读", style = MaterialTheme.typography.titleMedium) },
                    modifier = Modifier.testTag("readerToolbar"),
                    navigationIcon = { IconButton(onClick = onClose, modifier = Modifier.testTag("backFromReader")) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "返回笔记列表") } },
                    actions = {
                        IconButton(onClick = { immersive = true }, modifier = Modifier.testTag("enterImmersive")) { Icon(Icons.Outlined.Fullscreen, "进入沉浸阅读") }
                        IconButton(onClick = { typography = true }) { Icon(Icons.Outlined.TextFields, "阅读样式") }
                        TextButton(onClick = onEdit) { Icon(Icons.Outlined.Edit, null); Text("编辑") }
                    }, windowInsets = WindowInsets(0, 0, 0, 0))
            }
            ReaderProgress(navigation.progress, Modifier.align(Alignment.BottomCenter))
        }
    }) { padding ->
        Box(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding).onSizeChanged { navigation.resize(it.width) }) {
            LazyColumn(state = navigation.list, modifier = Modifier.fillMaxSize().testTag("readerBody")
                .semantics {
                    customActions = listOf(CustomAccessibilityAction(if (immersive) "显示阅读工具栏" else "进入沉浸阅读") {
                        immersive = !immersive
                        true
                    })
                }.readerBlankTap(tapRegions) { immersive = !immersive },
                contentPadding = PaddingValues(horizontal = 24.dp, vertical = 20.dp)) {
                item(key = "heading") {
                    ReaderText(note.title.ifBlank { "无标题笔记" }, tapRegions,
                        style = LocalTextStyle.current.copy(fontSize = 28.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold))
                    ReaderText("${formatTime(note.updatedAt)} · ${note.body.length} 字", tapRegions, Modifier.padding(top = 12.dp, bottom = 24.dp),
                        style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (content.isEmpty()) ReaderText("暂无正文", tapRegions, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                itemsIndexed(content, key = { _, block -> block.start }) { _, block ->
                    SelectionContainer { ReaderText(block.text, tapRegions, style = textStyle, modifier = Modifier.fillMaxWidth(), selectable = true) }
                }
            }
            ReaderScrollbar(navigation.progress, navigation.scrollable, navigation.barVisible,
                navigation::reveal, navigation::press, navigation::seek, Modifier.align(Alignment.CenterStart))
            if (navigation.canReturn) FilledTonalButton(onClick = navigation::returnToPrevious,
                modifier = Modifier.align(Alignment.BottomCenter).padding(horizontal = 32.dp, vertical = 16.dp).testTag("readerReturn")) {
                Icon(Icons.AutoMirrored.Outlined.Undo, null, Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("返回刚才位置")
            }
        }
    }
    if (typography) ReaderStyleDialog(draft,
        onChange = { transform -> draft = transform(draft) },
        onCommit = { onTypographyChange(draft) },
        onDismiss = { onTypographyChange(draft); typography = false })
}
