package com.novelsee.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import com.novelsee.app.data.Backup
import com.novelsee.app.data.Note
import com.novelsee.app.data.ThemeMode
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w393dp-h851dp-xhdpi", application = TestNovelSeeApplication::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ReaderNavigationTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()

    private val repository get() = (compose.activity.application as NovelSeeApplication).repository

    @Test fun draggingQuickNavigationUpdatesProgressWithoutChangingTheToolbarOrViewport() {
        openNote(longNote("navigation"))
        val density = compose.activity.resources.displayMetrics.density
        val toolbar = compose.onNodeWithTag("readerToolbar").fetchSemanticsNode().boundsInRoot
        val progressBounds = compose.onNodeWithTag("readerProgress").fetchSemanticsNode().boundsInRoot
        val bodyTop = compose.onNodeWithTag("readerBody").fetchSemanticsNode().boundsInRoot.top
        val scrollbar = compose.onNodeWithTag("readerScrollbar").fetchSemanticsNode()

        assertEquals("顶栏保持原有的 64 dp 高度", 64f * density, toolbar.height, density)
        assertEquals("进度线只有 3 dp 厚", 3f * density, progressBounds.height, density / 2)
        assertTrue("进度线应覆盖在顶栏内部", progressBounds.top >= toolbar.top && progressBounds.bottom <= toolbar.bottom + 1f)
        assertTrue("左侧保留足够的拖动触摸区域", scrollbar.boundsInRoot.width >= 20f * density)
        assertTrue("快速定位条位于正文左侧", scrollbar.boundsInRoot.right <= 32f * density)
        assertTrue(scrollbar.config.contains(SemanticsActions.SetProgress))
        assertNoProgressText("readerProgress")
        assertNoProgressText("readerScrollbar")
        assertEquals(0f, progress(), 0.001f)
        assertEquals("已隐藏", visibility())

        compose.mainClock.autoAdvance = false
        try {
            dragTo(0.38f)
            val first = progress()
            assertTrue("向下拖动应向后阅读，实际进度 $first", first in 0.25f..0.52f)
            assertEquals("可见", visibility())
            dragTo(0.72f)
            assertTrue("继续向下拖动时阅读进度应增加", progress() > first + 0.15f)
            dragTo(0.24f)
            assertTrue("向上拖动应回到前文", progress() < first)
            dragTo(1f)
            assertEquals("拖到最下方能够到达全文末尾", 1f, progress(), 0.001f)
            dragTo(0f)
            assertEquals("拖到最上方能够回到全文开头", 0f, progress(), 0.001f)
            assertEquals("拖动不会改变正文可见区域的起点", bodyTop,
                compose.onNodeWithTag("readerBody").fetchSemanticsNode().boundsInRoot.top, 0.5f)

            compose.mainClock.advanceTimeBy(2_000)
            compose.waitForIdle()
            assertEquals("停止操作后自动隐藏快速定位条", "已隐藏", visibility())

            compose.onNodeWithTag("readerScrollbar").performTouchInput { click(center) }
            compose.waitForIdle()
            compose.mainClock.advanceTimeBy(240)
            compose.waitForIdle()
            assertEquals("左侧触摸可再次显示快速定位条", "可见", visibility())
        } finally {
            compose.mainClock.autoAdvance = true
        }
    }

    @Test fun readingPositionSurvivesLeavingReaderAndRecreatingActivity() {
        val note = longNote("remember-navigation")
        openNote(note)
        compose.mainClock.autoAdvance = false
        val before = try {
            dragTo(0.43f)
            progress()
        } finally {
            compose.mainClock.autoAdvance = true
        }
        assertTrue(before in 0.30f..0.56f)
        compose.onNodeWithTag("backFromReader").performClick()
        compose.waitUntil(30_000) { compose.onAllNodesWithTag("newNote").fetchSemanticsNodes().isNotEmpty() }
        val saved = repository.preferences.readerPosition(note.id)
        assertTrue("离开阅读页应保存拖动后的阅读位置", saved.block > 0 || saved.offset > 0)

        compose.activityRule.scenario.recreate()
        compose.waitUntil(30_000) { compose.onAllNodesWithText(note.title).fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText(note.title).performClick()
        waitForReader()
        assertEquals("重建后打开笔记应回到原阅读位置", before, progress(), 0.025f)
        assertEquals("阅读导航不能修改正文", note.body, runBlocking { repository.note(note.id)?.body })
    }

    @Test fun emptyNoteHasNoInvalidProgressOrUsableQuickNavigation() {
        openNote(Note("empty-reader", "空白笔记", "", createdAt = 1, updatedAt = 2))
        compose.onNodeWithText("暂无正文").assertExists()
        val initialProgress = progress()
        assertTrue("短文进度必须是有限值", initialProgress.isFinite())
        assertTrue(initialProgress in 0f..1f)
        val scrollbarNodes = compose.onAllNodesWithTag("readerScrollbar").fetchSemanticsNodes()
        if (scrollbarNodes.isNotEmpty()) {
            assertEquals("短文不应显示可拖动的定位条", "已隐藏", visibility())
            compose.onNodeWithTag("readerScrollbar").performTouchInput {
                down(Offset(centerX, 1f))
                moveTo(Offset(centerX, height - 1f), delayMillis = 200)
                up()
            }
            compose.waitForIdle()
            assertEquals("不可滚动正文拖动后进度保持不变", initialProgress, progress(), 0.001f)
            assertEquals("已隐藏", visibility())
        }
    }

    @Test fun renderReadingProgressInLightAndDarkThemes() {
        val note = longNote("preview-navigation")
        openNote(note)
        compose.mainClock.autoAdvance = false
        try {
            assertEquals("已隐藏", visibility())
            screenshot("19-reader-progress-hidden")
            dragTo(0.40f)
            assertTrue("效果图应展示阅读中段", progress() in 0.28f..0.53f)
            assertEquals("可见", visibility())
            screenshot("17-reader-progress-light")

            compose.mainClock.advanceTimeBy(2_000)
            compose.waitForIdle()
            assertEquals("已隐藏", visibility())

            compose.onNodeWithTag("readerScrollbar").performTouchInput { click(center) }
            compose.waitForIdle()
            compose.mainClock.advanceTimeBy(240)
            compose.waitForIdle()
            assertEquals("可见", visibility())

            runBlocking { repository.preferences.setTheme(ThemeMode.DARK) }
            compose.waitUntil(30_000) {
                runBlocking { repository.preferences.theme.first() } == ThemeMode.DARK
            }
            compose.waitForIdle()
            compose.mainClock.advanceTimeBy(400)
            compose.waitForIdle()
            screenshot("18-reader-progress-dark")
        } finally {
            compose.mainClock.autoAdvance = true
        }
    }

    private fun openNote(note: Note) {
        runBlocking {
            repository.replace(Backup(listOf(note), emptyList()))
            repository.preferences.setTheme(ThemeMode.LIGHT)
        }
        compose.waitUntil(30_000) { compose.onAllNodesWithText(note.title).fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText(note.title).performClick()
        waitForReader()
    }

    private fun waitForReader() {
        compose.waitUntil(30_000) { compose.onAllNodesWithTag("readerBody").fetchSemanticsNodes().isNotEmpty() }
        compose.waitForIdle()
    }

    private fun progress(): Float = compose.onNodeWithTag("readerProgress").fetchSemanticsNode()
        .config[SemanticsProperties.ProgressBarRangeInfo].current

    private fun visibility(): String = compose.onNodeWithTag("readerScrollbar").fetchSemanticsNode()
        .config[SemanticsProperties.StateDescription]

    private fun assertNoProgressText(tag: String) {
        val config = compose.onNodeWithTag(tag).fetchSemanticsNode().config
        assertTrue("阅读进度只显示图形，不显示百分比文字", !config.contains(SemanticsProperties.Text))
    }

    private fun dragTo(fraction: Float) {
        val from = progress()
        val thumbHeight = 44f * compose.activity.resources.displayMetrics.density
        compose.onNodeWithTag("readerScrollbar").performTouchInput {
            val thumb = thumbHeight.coerceAtMost(height.toFloat())
            val travel = height - thumb
            val start = Offset(centerX, from * travel + thumb / 2)
            val end = Offset(centerX, fraction * travel + thumb / 2)
            down(start)
            // Several motion events exercise actual drag handling and cancellation of stale seeks.
            for (step in 1..8) {
                val amount = step / 8f
                moveTo(Offset(centerX, start.y + (end.y - start.y) * amount), delayMillis = 24)
            }
            up()
        }
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(240)
        compose.waitForIdle()
        assertEquals("水平进度与快速定位条应显示相同阅读位置", progress(),
            compose.onNodeWithTag("readerScrollbar").fetchSemanticsNode()
                .config[SemanticsProperties.ProgressBarRangeInfo].current, 0.001f)
    }

    private fun screenshot(name: String) {
        compose.waitForIdle()
        val directory = File(requireNotNull(System.getProperty("novelsee.screenshotDir"))).apply { mkdirs() }
        compose.runOnUiThread {
            val view = compose.activity.window.decorView
            val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            view.draw(Canvas(bitmap))
            File(directory, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            bitmap.recycle()
        }
    }

    private fun longNote(id: String) = Note(id, "山海之间", buildString {
        val scenes = listOf("山路初晴", "风过竹林", "溪桥听雨", "灯火人家", "渡口归舟", "月照长亭")
        val paragraphs = listOf(
            "清晨的雾沿着山脊缓缓散开，远处的屋檐渐渐显出轮廓。林间有鸟鸣，一声近，一声远，像有人在安静地回应。她收起地图，沿着石阶向前走去，鞋底还留着昨夜雨水的凉意。",
            "路旁的竹叶被风吹得轻轻相碰，落下细碎的水珠。山谷里没有催促的声音，只有溪水绕过石头，流向看不见的地方。她想起出发时留下的那张纸条，忽然觉得，有些答案或许就在路上。",
            "桥边坐着一位修伞的老人，手中的线穿过伞骨，动作缓慢而熟练。他抬头指了指对岸，说那里的茶铺还开着，掌柜会给早来的客人留一壶热茶。她道了谢，继续走过微微摇晃的木桥。",
            "茶铺的窗户朝向山谷，窗台上摆着一盆新抽芽的薄荷。阳光落在杯沿，茶汤泛着温润的颜色。她翻开随身的笔记，把沿途遇见的景色一一记下，字迹比平日舒展了许多。",
            "午后云影掠过田野，远山时明时暗。有人牵着牛从小径经过，有人把晒好的衣服收进竹篮。那些寻常的声音交织在一起，让这座陌生的小镇有了一种可以停留的亲切。",
            "等到灯火亮起，河面也映出一条柔软的光。她在岸边站了一会儿，看最后一只渡船慢慢靠岸。今天没有发生惊天动地的故事，但每一个平凡的片刻，都在心里留下了清晰的回声。",
        )
        repeat(48) { chapter ->
            append("第${chineseNumber(chapter + 1)}章  ${scenes[chapter % scenes.size]}\n\n")
            paragraphs.forEach { append(it).append("\n\n") }
        }
    }, createdAt = 1_792_486_800_000, updatedAt = 1_792_486_800_000)

    private fun chineseNumber(value: Int): String {
        val digits = "零一二三四五六七八九"
        if (value < 10) return digits[value].toString()
        return (if (value / 10 == 1) "" else digits[value / 10].toString()) + "十" +
            (if (value % 10 == 0) "" else digits[value % 10].toString())
    }
}
