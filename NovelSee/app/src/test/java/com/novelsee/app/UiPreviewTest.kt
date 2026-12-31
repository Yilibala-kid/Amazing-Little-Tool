package com.novelsee.app

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.net.Uri
import android.view.View
import android.view.ViewGroup
import androidx.core.graphics.Insets
import androidx.core.view.DisplayCutoutCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.semantics.SemanticsProperties
import com.novelsee.app.data.Backup
import com.novelsee.app.data.BackupCodec
import com.novelsee.app.data.Category
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.flow.first
import org.junit.Rule
import org.junit.Test
import org.junit.Assert.assertTrue
import org.junit.Assert.assertEquals
import org.junit.Assert.assertArrayEquals
import org.robolectric.Shadows.shadowOf
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import kotlin.math.roundToInt

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w393dp-h851dp-xhdpi", application = TestNovelSeeApplication::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class UiPreviewTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()
    private fun screenshot(name: String) {
        compose.waitForIdle()
        val directory = File(requireNotNull(System.getProperty("novelsee.screenshotDir")))
        directory.mkdirs()
        compose.runOnUiThread {
            val view = compose.activity.window.decorView
            val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            view.draw(Canvas(bitmap))
            File(directory, "$name.png").outputStream().use { stream ->
                bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream)
            }
            bitmap.recycle()
        }
    }
    @Test fun renderAndExerciseCoreScreens() {
        runBlocking {
            val repository = (compose.activity.application as NovelSeeApplication).repository
            repository.replace(Backup(emptyList(), listOf(Category("inspiration", "灵感"))))
            repository.preferences.setTheme(com.novelsee.app.data.ThemeMode.LIGHT)
        }
        screenshot("01-empty-home")
        compose.onNodeWithText("分类").performClick()
        compose.waitUntil(30_000) { compose.onAllNodesWithText("灵感").fetchSemanticsNodes().isNotEmpty() }
        screenshot("02-categories")
        compose.onNodeWithText("灵感").performClick()
        compose.onNodeWithTag("newNote").performClick()
        compose.onNodeWithTag("noteTitle").performTextInput("把想法写下来")
        compose.onNodeWithTag("noteBody").performTextInput("今天的灵感\n\n慢下来，记录生活里的小事。\n一段文字，一个想法，都值得被留下。")
        compose.onNodeWithContentDescription("置顶").performClick()
        screenshot("03-editor")
        compose.onNodeWithTag("backFromEditor").performClick()
        compose.waitUntil(30_000) { compose.onAllNodesWithText("把想法写下来").fetchSemanticsNodes().isNotEmpty() }
        screenshot("04-notes")
        compose.activityRule.scenario.recreate()
        compose.waitUntil(30_000) { compose.onAllNodesWithText("把想法写下来").fetchSemanticsNodes().isNotEmpty() }
        runBlocking {
            val repository = (compose.activity.application as NovelSeeApplication).repository
            repository.trash(repository.snapshot().notes.single().id)
        }
        compose.waitUntil(30_000) { compose.onAllNodesWithText("暂无笔记").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("回收站").performClick()
        screenshot("05-trash")
        compose.onNodeWithText("恢复").performClick()
        compose.waitUntil(30_000) { compose.onAllNodesWithText("回收站为空").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("设置").performClick()
        screenshot("06-settings-light")
        compose.onNodeWithText("深色").performClick()
        compose.waitUntil(30_000) { runBlocking { (compose.activity.application as NovelSeeApplication).repository.preferences.theme.first() } == com.novelsee.app.data.ThemeMode.DARK }
        screenshot("07-settings-dark")
        compose.onNodeWithText("笔记").performClick()
        screenshot("08-notes-dark")
        val cutoutBottom = applyTopCutout(96)
        assertTrue("首页标题必须在屏幕缺口下方", compose.onNodeWithText("NovelSee").fetchSemanticsNode().boundsInRoot.top >= cutoutBottom)
        screenshot("09-top-cutout")
        compose.onNodeWithText("把想法写下来").performClick()
        compose.waitUntil(30_000) { compose.onAllNodesWithTag("backFromReader").fetchSemanticsNodes().isNotEmpty() }
        screenshot("14-reader")
        compose.onNodeWithText("编辑", substring = false).performClick()
        // The mock window reports its default insets again after navigation.
        applyTopCutout(96)
        screenshot("10-editor-cutout")
        val buttonTop = compose.onNodeWithTag("backFromEditor").fetchSemanticsNode().boundsInRoot.top
        assertTrue("编辑器返回按钮顶部 $buttonTop 必须位于缺口底部 $cutoutBottom 下方", buttonTop >= cutoutBottom)
    }

    @Test fun txtPickerCancellationAndImportSaveOriginalText() {
        val repository = (compose.activity.application as NovelSeeApplication).repository
        runBlocking {
            repository.replace(Backup(emptyList(), emptyList()))
            repository.preferences.setTheme(com.novelsee.app.data.ThemeMode.LIGHT)
        }
        compose.onNodeWithContentDescription("导入 TXT").performClick()
        compose.runOnUiThread {
            val shadow = shadowOf(compose.activity)
            val intent = shadow.nextStartedActivityForResult.intent
            assertEquals(Intent.ACTION_OPEN_DOCUMENT, intent.action)
            assertArrayEquals(arrayOf("text/plain", "application/octet-stream"), intent.getStringArrayExtra(Intent.EXTRA_MIME_TYPES))
            shadow.receiveResult(intent, Activity.RESULT_CANCELED, null)
        }
        compose.waitForIdle()
        assertTrue(runBlocking { repository.snapshot().notes.isEmpty() })
        val body = "第一章\r\n\r\n山间传来钟声。🌙\n第二章\n故事继续。  \n" + "小说正文。🌙\r\n".repeat(4000)
        val file = File(compose.activity.cacheDir, "山间故事.txt").apply { writeText(body) }
        val uri = TestTxtProvider.register(compose.activity, file)
        compose.onNodeWithContentDescription("导入 TXT").performClick()
        compose.runOnUiThread {
            val shadow = shadowOf(compose.activity)
            shadow.receiveResult(shadow.nextStartedActivityForResult.intent,
                Activity.RESULT_OK, Intent().setData(uri))
        }
        compose.waitUntil(30_000) { compose.onAllNodesWithText("山间故事").fetchSemanticsNodes().isNotEmpty() }
        assertEquals(body, runBlocking { repository.snapshot().notes.single().body })
        assertEquals(body, file.readText())
        screenshot("11-txt-import")
        compose.activityRule.scenario.recreate()
        compose.waitUntil(30_000) { compose.onAllNodesWithText("山间故事").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("山间故事").performClick()
        compose.waitUntil(30_000) { compose.onAllNodesWithTag("readerBody").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("编辑", substring = false).performClick()
        compose.onNodeWithTag("noteBody").assertTextContains(body)
        assertTrue(compose.onNodeWithTag("noteBody").fetchSemanticsNode().boundsInRoot.height <=
            650 * compose.activity.resources.displayMetrics.density)
    }

    @Test fun manualBackupPickerAndRestorePreserveNotesUntilConfirmed() {
        val repository = (compose.activity.application as NovelSeeApplication).repository
        val original = com.novelsee.app.data.Note("saved", "保留的故事", "完整正文 🌙", createdAt = 1, updatedAt = 2)
        runBlocking { repository.replace(Backup(listOf(original), emptyList())) }
        compose.onNodeWithText("设置").performClick()
        val exported = File(compose.activity.cacheDir, "manual-ui-backup.json").apply { delete() }
        compose.onNodeWithText("导出备份").performScrollTo().performClick()
        compose.runOnUiThread {
            val shadow = shadowOf(compose.activity)
            val intent = shadow.nextStartedActivityForResult.intent
            assertEquals(Intent.ACTION_CREATE_DOCUMENT, intent.action)
            assertEquals("application/json", intent.type)
            shadow.receiveResult(intent, Activity.RESULT_OK, Intent().setData(Uri.fromFile(exported)))
        }
        compose.waitUntil(30_000) {
            exported.exists() && runCatching { BackupCodec.decode(exported.readText()).notes == listOf(original) }.getOrDefault(false)
        }
        // The file can be ready before the export coroutine has released the busy state.
        compose.waitUntil(30_000) {
            compose.onAllNodes(hasText("恢复笔记内容") and isEnabled()).fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("恢复笔记内容").performScrollTo().performClick()
        compose.runOnUiThread {
            val shadow = shadowOf(compose.activity)
            val intent = shadow.nextStartedActivityForResult.intent
            assertEquals(Intent.ACTION_OPEN_DOCUMENT, intent.action)
            assertTrue(intent.hasCategory(Intent.CATEGORY_OPENABLE))
            shadow.receiveResult(intent, Activity.RESULT_CANCELED, null)
        }
        compose.waitForIdle()
        assertEquals(listOf(original), runBlocking { repository.snapshot().notes })
        runBlocking { repository.save(original.copy(body = "导出后的新正文")) }
        assertEquals(listOf(original), BackupCodec.decode(exported.readText()).notes)
        compose.onNodeWithText("恢复笔记内容").performClick()
        compose.runOnUiThread {
            val shadow = shadowOf(compose.activity)
            shadow.receiveResult(shadow.nextStartedActivityForResult.intent,
                Activity.RESULT_OK, Intent().setData(Uri.fromFile(exported)))
        }
        compose.waitUntil(30_000) { compose.onAllNodes(hasText("替换并恢复") and isEnabled()).fetchSemanticsNodes().isNotEmpty() }
        assertEquals("导出后的新正文", runBlocking { repository.note(original.id)?.body })
        compose.onNodeWithText("替换并恢复").performClick()
        compose.waitUntil(30_000) { runBlocking { repository.note(original.id) } == original }
        screenshot("12-restore-settings")
    }

    @Test fun readerRemembersPositionAndCompactListRemainsReadable() {
        val repository = (compose.activity.application as NovelSeeApplication).repository
        val body = "山间故事。🌙\n".repeat(2500) + "末尾目标在这里。"
        val note = com.novelsee.app.data.Note("reader-book", "阅读体验", body, createdAt = 1, updatedAt = 2)
        runBlocking { repository.replace(Backup(listOf(note), emptyList())) }
        compose.waitUntil(30_000) { compose.onAllNodesWithText("阅读体验").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithTag("listDensity").performClick()
        screenshot("16-notes-density")
        compose.onNodeWithText("1 篇").assertExists()
        compose.onNodeWithText("阅读体验").performClick()
        compose.waitUntil(30_000) { compose.onAllNodesWithTag("readerBody").fetchSemanticsNodes().isNotEmpty() }
        val lastBlock = com.novelsee.app.ui.screens.readingBlocks(body).lastIndex
        compose.onNodeWithTag("readerBody").performScrollToIndex(lastBlock + 1)
        compose.onNode(hasText("末尾目标", substring = true) and hasAnyAncestor(hasTestTag("readerBody"))).assertExists()
        screenshot("15-reader-position")
        compose.onNodeWithTag("backFromReader").performClick()
        compose.waitUntil(30_000) { compose.onAllNodesWithTag("newNote").fetchSemanticsNodes().isNotEmpty() }
        val saved = repository.preferences.readerPosition(note.id)
        assertTrue("阅读位置应保存到末尾的文本块，实际为 $saved", saved.block > 1)
        compose.onNodeWithText("阅读体验").performClick()
        compose.waitUntil(30_000) { compose.onAllNodesWithTag("readerBody").fetchSemanticsNodes().isNotEmpty() }
        compose.onNode(hasText("末尾目标", substring = true) and hasAnyAncestor(hasTestTag("readerBody"))).assertExists()
        assertEquals(body, runBlocking { repository.note(note.id)?.body })
        compose.onNodeWithText("编辑").performClick()
        compose.onNodeWithTag("noteBody").assertTextContains(body)
    }

    @Test fun twoHundredThousandChineseCharactersCanBeEditedSavedAndReopened() {
        val repository = (compose.activity.application as NovelSeeApplication).repository
        runBlocking { repository.replace(Backup(emptyList(), emptyList())) }
        val body = "山间故事".repeat(50_000)
        assertEquals(200_000, body.count { it in '\u4e00'..'\u9fff' })
        compose.onNodeWithTag("newNote").performClick()
        compose.onNodeWithTag("noteTitle").performTextInput("二十万字正文")
        compose.onNodeWithTag("noteBody").performTextReplacement(body)
        compose.onNodeWithTag("backFromEditor").performClick()
        compose.waitUntil(30_000) { compose.onAllNodesWithText("二十万字正文").fetchSemanticsNodes().isNotEmpty() }
        val saved = runBlocking { repository.snapshot().notes.single() }
        assertEquals(body, saved.body)
        compose.activityRule.scenario.recreate()
        compose.waitUntil(30_000) { compose.onAllNodesWithText("二十万字正文").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("二十万字正文").performClick()
        compose.waitUntil(30_000) { compose.onAllNodesWithTag("readerBody").fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("编辑", substring = false).performClick()
        assertEquals(body, compose.onNodeWithTag("noteBody").fetchSemanticsNode().config[SemanticsProperties.EditableText].text)
        val edited = body + "\n最后追加：故事仍然完整。🌙"
        compose.onNodeWithTag("noteBody").performTextReplacement(edited)
        compose.onNodeWithTag("backFromEditor").performClick()
        compose.waitUntil(30_000) { compose.onAllNodesWithTag("backFromReader").fetchSemanticsNodes().isNotEmpty() }
        assertEquals(edited, runBlocking { repository.note(saved.id)?.body })
        screenshot("13-long-note-saved")
    }

    private fun applyTopCutout(heightDp: Int): Float {
        val density = compose.activity.resources.displayMetrics.density
        val height = (heightDp * density).roundToInt()
        compose.runOnUiThread {
            fun findComposeView(view: View): View? {
                if (view.javaClass.name == "androidx.compose.ui.platform.AndroidComposeView") return view
                if (view is ViewGroup) for (index in 0 until view.childCount) {
                    findComposeView(view.getChildAt(index))?.let { return it }
                }
                return null
            }
            val owner = requireNotNull(findComposeView(compose.activity.window.decorView))
            val insets = WindowInsetsCompat.Builder()
                .setInsets(WindowInsetsCompat.Type.statusBars(), Insets.of(0, (24 * density).roundToInt(), 0, 0))
                .setInsets(WindowInsetsCompat.Type.displayCutout(), Insets.of(0, height, 0, 0))
                .setDisplayCutout(DisplayCutoutCompat(Insets.of(0, height, 0, 0), null,
                    Rect(owner.width / 2 - 60, 0, owner.width / 2 + 60, height), null, null, Insets.NONE))
                .build()
            ViewCompat.dispatchApplyWindowInsets(owner, insets)
        }
        compose.waitForIdle()
        return height.toFloat()
    }
}
