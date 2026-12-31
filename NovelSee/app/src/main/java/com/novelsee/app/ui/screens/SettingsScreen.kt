@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.novelsee.app.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.novelsee.app.*
import com.novelsee.app.data.*
import com.novelsee.app.ui.components.*
import com.novelsee.app.ui.SettingsActions
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.result.contract.ActivityResultContract

private class RestoreNotesDocument : ActivityResultContract<Unit, Uri?>() {
    override fun createIntent(context: Context, input: Unit) = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = "*/*"
        putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "text/plain", "application/octet-stream"))
    }
    override fun parseResult(resultCode: Int, intent: Intent?): Uri? = intent?.data?.takeIf { resultCode == android.app.Activity.RESULT_OK }
}

@Composable
internal fun SettingsScreen(busy: Boolean, pendingBackup: Backup?, theme: ThemeMode, actions: SettingsActions) {
    val exportLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri -> uri?.let(actions.onExport) }
    val importLauncher = rememberLauncherForActivityResult(RestoreNotesDocument()) { uri -> uri?.let(actions.onImport) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
        Text("外观", fontWeight = FontWeight.SemiBold)
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)) {
            ThemeMode.entries.forEach { mode -> Row(Modifier.fillMaxWidth().clickable(enabled = !busy) { actions.onTheme(mode) }.padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                RadioButton(selected = theme == mode, enabled = !busy, onClick = { actions.onTheme(mode) }); Text(mode.label)
            } }
        }
        Text("手动备份与恢复", fontWeight = FontWeight.SemiBold)
        Text("笔记自动保存在本机。需要备份时，点击下方按钮选择文件位置；应用不会自动导出备份。",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)) {
            SettingAction(Icons.Outlined.FileUpload, "导出备份", !busy) {
                exportLauncher.launch("NovelSee-${SimpleDateFormat("yyyyMMdd-HHmmss", Locale.ROOT).format(Date())}.json")
            }
            HorizontalDivider(Modifier.padding(horizontal = 16.dp))
            SettingAction(Icons.Outlined.FileDownload, "恢复笔记内容", !busy) { importLauncher.launch(Unit) }
        }
        if (busy) Row(verticalAlignment = Alignment.CenterVertically) { CircularProgressIndicator(Modifier.size(20.dp)); Spacer(Modifier.width(12.dp)); Text("处理中…") }
        Text("导出文件包含全部笔记、分类和回收站。恢复时请选择之前手动导出的 JSON 文件。",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text("NovelSee ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    pendingBackup?.let { backup ->
        val activeCount = remember(backup) { backup.notes.count { it.deletedAt == null } }
        AlertDialog(onDismissRequest = { if (!busy) actions.onDismissRestore() }, title = { Text("恢复此备份？") },
            text = { Text("$activeCount 篇笔记 · ${backup.categories.size} 个分类 · ${backup.notes.size - activeCount} 篇回收站笔记\n\n将替换当前内容。") },
            confirmButton = { TextButton(enabled = !busy, onClick = actions.onConfirmRestore) { Text("替换并恢复") } },
            dismissButton = { TextButton(enabled = !busy, onClick = actions.onDismissRestore) { Text("取消") } })
    }
}

@Composable
private fun SettingAction(icon: ImageVector, title: String, enabled: Boolean, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().clickable(enabled = enabled, onClick = onClick).padding(18.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, tint = MaterialTheme.colorScheme.primary)
        Text(title, Modifier.weight(1f).padding(start = 14.dp), fontWeight = FontWeight.Medium)
        Icon(Icons.Outlined.ChevronRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
