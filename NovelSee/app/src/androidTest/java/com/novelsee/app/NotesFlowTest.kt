package com.novelsee.app

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.novelsee.app.data.Backup
import kotlinx.coroutines.runBlocking
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NotesFlowTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()
    @Before fun clearTestDatabase() {
        runBlocking { (compose.activity.application as NovelSeeApplication).repository.replace(Backup(emptyList(), emptyList())) }
    }
    private fun waitForText(text: String) = compose.waitUntil(30_000) {
        compose.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty()
    }
    @Test fun createRecreateTrashRestoreAndDelete() {
        compose.onNodeWithText("分类").performClick()
        compose.onNodeWithText("新建分类").performClick()
        compose.onNodeWithText("分类名称").performTextInput("工作")
        compose.onNodeWithText("保存").performClick()
        waitForText("工作")
        compose.onNodeWithText("笔记").performClick()
        compose.onNodeWithTag("newNote").performClick()
        compose.onNodeWithTag("noteTitle").performTextInput("今日灵感")
        compose.onNodeWithTag("noteBody").performTextInput("中文笔记自动保存\n第二行内容 🌿")
        compose.onNodeWithText("未分类").performClick()
        compose.onNodeWithText("工作").performClick()
        compose.onNodeWithContentDescription("置顶").performClick()
        compose.onNodeWithTag("backFromEditor").performClick()
        waitForText("今日灵感")
        compose.onNodeWithContentDescription("已置顶").assertExists()
        compose.activityRule.scenario.recreate()
        waitForText("今日灵感")
        compose.onNodeWithText("今日灵感").performClick()
        waitForText("阅读")
        compose.onNodeWithText("编辑").performClick()
        compose.onNodeWithTag("noteBody").assertTextContains("中文笔记自动保存\n第二行内容 🌿")
        compose.onNodeWithContentDescription("删除笔记").performClick()
        compose.onNodeWithText("移入回收站", useUnmergedTree = true).performClick()
        waitForText("暂无笔记")
        compose.onNodeWithText("回收站").performClick()
        waitForText("今日灵感")
        compose.onNodeWithText("恢复").performClick()
        waitForText("回收站为空")
        compose.onNodeWithText("笔记").performClick()
        waitForText("今日灵感")
        compose.onNodeWithText("分类").performClick()
        compose.onNodeWithContentDescription("删除分类 工作").performClick()
        compose.onNodeWithText("删除分类", useUnmergedTree = true).performClick()
        compose.onNodeWithText("笔记").performClick()
        waitForText("今日灵感")
        compose.onNodeWithText("未分类").assertExists()
        compose.onNodeWithContentDescription("笔记操作").performClick()
        compose.onNodeWithText("移入回收站").performClick()
        waitForText("暂无笔记")
        compose.onNodeWithText("回收站").performClick()
        waitForText("今日灵感")
        compose.onNodeWithText("永久删除").performClick()
        compose.onNode(hasText("永久删除") and hasAnyAncestor(isDialog()), useUnmergedTree = true).performClick()
        waitForText("回收站为空")
    }
    @Test fun themesAndBackupEntriesAreAccessible() {
        compose.onNodeWithText("设置").performClick()
        compose.onNodeWithText("深色").performClick()
        compose.onNodeWithText("浅色").performClick()
        compose.onNodeWithText("跟随系统").performClick()
        compose.onNodeWithText("导出备份").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("恢复笔记内容").performScrollTo().assertIsDisplayed()
    }
}
