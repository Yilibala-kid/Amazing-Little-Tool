package com.novelsee.app.ui.components

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.novelsee.app.data.ReaderBackground
import com.novelsee.app.data.ReaderOptions

internal val ReaderOptionsSaver = listSaver<ReaderOptions, Any>(
    save = { listOf(it.fontSize, it.lineSpacing, it.background.name) },
    restore = { values ->
        ReaderOptions(values[0] as Int, values[1] as Int,
            ReaderBackground.entries.firstOrNull { it.name == values[2] } ?: ReaderBackground.APP).normalized()
    },
)

@Composable
internal fun ReaderStyleDialog(
    options: ReaderOptions,
    onChange: ((ReaderOptions) -> ReaderOptions) -> Unit,
    onCommit: () -> Unit,
    onDismiss: () -> Unit,
) {
    AlertDialog(onDismissRequest = onDismiss, title = { Text("阅读样式") }, text = {
        Column(Modifier.verticalScroll(rememberScrollState())) {
            Text("字号 ${options.fontSize} sp")
            Slider(options.fontSize.toFloat(), onValueChange = { value -> onChange { it.copy(fontSize = value.toInt()) } },
                valueRange = 14f..30f, steps = 15, onValueChangeFinished = onCommit)
            Text("行距 ${options.fontSize + options.lineSpacing} sp")
            Slider(options.lineSpacing.toFloat(), onValueChange = { value -> onChange { it.copy(lineSpacing = value.toInt()) } },
                valueRange = 4f..20f, steps = 15, onValueChangeFinished = onCommit)
            Spacer(Modifier.height(12.dp))
            Text("阅读底色", style = MaterialTheme.typography.titleSmall)
            Spacer(Modifier.height(8.dp))
            ReaderBackgroundPicker(options.background) { background ->
                onChange { it.copy(background = background) }
                onCommit()
            }
        }
    }, confirmButton = { TextButton(onClick = onDismiss) { Text("完成") } })
}
