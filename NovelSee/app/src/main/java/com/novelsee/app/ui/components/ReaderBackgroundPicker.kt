package com.novelsee.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.BrightnessAuto
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.novelsee.app.data.ReaderBackground
import com.novelsee.app.ui.readerColorScheme

@Composable
internal fun ReaderBackgroundPicker(selected: ReaderBackground, onSelect: (ReaderBackground) -> Unit) {
    val colors = MaterialTheme.colorScheme
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        ReaderBackground.entries.chunked(3).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { background ->
                    val preview = readerColorScheme(background, colors)
                    val active = selected == background
                    Surface(onClick = { onSelect(background) }, shape = RoundedCornerShape(12.dp),
                        color = if (background == ReaderBackground.APP) colors.surfaceContainerLow else preview.background,
                        contentColor = if (background == ReaderBackground.APP) colors.onSurface else preview.onBackground,
                        border = BorderStroke(if (active) 2.dp else 1.dp, if (active) colors.primary else colors.outlineVariant),
                        modifier = Modifier.weight(1f).testTag("readerBackground-${background.name}").semantics { this.selected = active }) {
                        Column(Modifier.padding(vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Box(Modifier.size(20.dp), contentAlignment = Alignment.Center) {
                                if (active) Icon(Icons.Outlined.Check, null, Modifier.size(18.dp))
                                else if (background == ReaderBackground.APP) Icon(Icons.Outlined.BrightnessAuto, null, Modifier.size(18.dp))
                            }
                            Text(background.label, style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
                repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}
