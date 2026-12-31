package com.novelsee.app

import android.graphics.Bitmap
import android.graphics.Canvas
import android.widget.Magnifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.text.TextLayoutResult
import com.novelsee.app.data.Backup
import com.novelsee.app.data.Note
import com.novelsee.app.data.ReaderBackground
import com.novelsee.app.data.ReaderOptions
import com.novelsee.app.data.ReadingPosition
import com.novelsee.app.data.ThemeMode
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w393dp-h851dp-xhdpi", application = TestNovelSeeApplication::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ReaderEnhancementTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()

    private val repository get() = (compose.activity.application as NovelSeeApplication).repository

    @Test fun quickJumpCanReturnToTheExactOriginalBlockAndOffsetAndExpiresSafely() {
        val note = longNote("return-position")
        val original = ReadingPosition(6, 137)
        openNote(note, position = original)
        compose.mainClock.autoAdvance = false
        try {
            settle(600)
            assertEquals(original, repository.preferences.readerPosition(note.id))
            compose.onNodeWithTag("readerReturn").assertDoesNotExist()

            // Touching the left rail only reveals it; it is not itself a jump.
            compose.onNodeWithTag("readerScrollbar").performTouchInput { click(center) }
            settle()
            compose.onNodeWithTag("readerReturn").assertDoesNotExist()
            assertEquals(original, repository.preferences.readerPosition(note.id))

            dragTo(0.73f)
            settle(600)
            val jumped = repository.preferences.readerPosition(note.id)
            assertNotEquals("快速定位必须实际移动正文", original, jumped)
            compose.onNodeWithTag("readerReturn").assertTextContains("返回刚才位置")
            screenshot("20-reader-return")

            compose.onNodeWithTag("readerReturn").performClick()
            settle(600)
            compose.onNodeWithTag("readerReturn").assertDoesNotExist()
            assertEquals("返回应恢复文本块和像素偏移，而不只接近原来的百分比", original,
                repository.preferences.readerPosition(note.id))

            dragTo(0.84f)
            settle(600)
            val afterSecondJump = repository.preferences.readerPosition(note.id)
            compose.onNodeWithTag("readerReturn").assertExists()
            settle(8_500)
            compose.onNodeWithTag("readerReturn").assertDoesNotExist()
            assertEquals("提示到期不应让正文自行跳回", afterSecondJump,
                repository.preferences.readerPosition(note.id))
            assertEquals("定位和返回不能改动笔记正文", note.body,
                runBlocking { repository.note(note.id)?.body })
        } finally {
            compose.mainClock.autoAdvance = true
        }
        compose.onNodeWithTag("backFromReader").performClick()
        waitForHome()
        val saved = repository.preferences.readerPosition(note.id)
        compose.onNodeWithText(note.title).performClick()
        waitForReader()
        assertEquals(saved, repository.preferences.readerPosition(note.id))
    }

    @Test
    @Config(shadows = [TestMagnifier::class])
    fun immersiveReadingKeepsProgressAndDoesNotTreatTextSelectionOrScrollingAsATap() {
        val note = longNote("immersive-reading")
        openNote(note)
        val density = compose.activity.resources.displayMetrics.density
        val normalTop = compose.onNodeWithTag("readerBody").fetchSemanticsNode().boundsInRoot.top
        compose.mainClock.autoAdvance = false
        try {
            compose.onNodeWithContentDescription("进入沉浸阅读").performClick()
            settle()
            compose.onNodeWithTag("readerToolbar").assertDoesNotExist()
            val immersiveTop = compose.onNodeWithTag("readerBody").fetchSemanticsNode().boundsInRoot.top
            assertEquals("沉浸模式回收顶栏空间并保留 3 dp 进度线", 61f * density,
                normalTop - immersiveTop, density)
            assertEquals(3f * density,
                compose.onNodeWithTag("readerProgress").fetchSemanticsNode().boundsInRoot.height, density / 2)
            screenshot("21-reader-immersive")

            val bodyText = hasText("清晨的雾", substring = true) and hasAnyAncestor(hasTestTag("readerBody"))
            compose.onAllNodes(bodyText).onFirst().performTouchInput {
                click(Offset(8f * density, 14f * density))
            }
            settle()
            compose.onNodeWithTag("readerToolbar").assertDoesNotExist()
            compose.onAllNodes(bodyText).onFirst().performTouchInput {
                longClick(Offset(8f * density, 14f * density), durationMillis = 800)
            }
            settle()
            compose.onNodeWithTag("readerToolbar").assertDoesNotExist()
            tapRightMargin()
            // Clearing a text selection uses the first blank tap without also changing modes.
            compose.onNodeWithTag("readerToolbar").assertDoesNotExist()
            tapRightMargin()
            compose.onNodeWithTag("readerToolbar").assertExists()
            tapRightMargin()
            compose.onNodeWithTag("readerToolbar").assertDoesNotExist()

            val beforeScroll = progress()
            compose.onNodeWithTag("readerBody").performTouchInput {
                swipe(Offset(centerX, height * 0.72f), Offset(centerX, height * 0.28f), durationMillis = 600)
            }
            settle(1_000)
            assertTrue("普通滑动仍应能向下阅读", progress() > beforeScroll)
            compose.onNodeWithTag("readerToolbar").assertDoesNotExist()

            tapRightMargin()
            compose.onNodeWithTag("readerToolbar").assertExists()
            assertEquals(normalTop, compose.onNodeWithTag("readerBody").fetchSemanticsNode().boundsInRoot.top, 1f)
            tapRightMargin()
            compose.onNodeWithTag("readerToolbar").assertDoesNotExist()
            compose.runOnUiThread { compose.activity.onBackPressedDispatcher.onBackPressed() }
            settle()
            compose.onNodeWithTag("readerToolbar").assertExists()
            compose.onNodeWithTag("readerBody").assertExists()
            assertEquals(note.body, runBlocking { repository.note(note.id)?.body })
        } finally {
            compose.mainClock.autoAdvance = true
        }
        compose.onNodeWithTag("backFromReader").performClick()
        waitForHome()
        compose.onNodeWithText(note.title).performClick()
        waitForReader()
        compose.onNodeWithTag("readerToolbar").assertExists()
    }

    @Test fun readingBackgroundChangesImmediatelyAndTypographyPreservesItWithoutChangingAppTheme() {
        openNote(longNote("reading-paper"), theme = ThemeMode.DARK)
        compose.mainClock.autoAdvance = false
        try {
            compose.onNodeWithContentDescription("阅读样式").performClick()
            settle()
            for (background in listOf(ReaderBackground.GRAY, ReaderBackground.GREEN, ReaderBackground.NIGHT,
                ReaderBackground.APP, ReaderBackground.PAPER)) {
                compose.onNodeWithTag("readerBackground-${background.name}").performClick()
                settle()
                assertEquals("点击底色后立即保存，不依赖关闭面板", background,
                    repository.preferences.readerOptions().background)
                assertEquals("阅读底色与全局主题各自保存", ThemeMode.DARK,
                    runBlocking { repository.preferences.theme.first() })
            }
            compose.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsActions.SetProgress) and hasAnyAncestor(isDialog())).onFirst()
                .performSemanticsAction(SemanticsActions.SetProgress) { it(24f) }
            settle()
            compose.onNodeWithText("完成").performClick()
            settle()
            compose.onNodeWithText("阅读底色").assertDoesNotExist()
            assertEquals(24, repository.preferences.readerOptions().fontSize)
            assertEquals(ReaderBackground.PAPER, repository.preferences.readerOptions().background)
            screenshot("22-reader-paper")
        } finally {
            compose.mainClock.autoAdvance = true
        }
        compose.onNodeWithTag("backFromReader").performClick()
        waitForHome()
        assertEquals(ThemeMode.DARK, runBlocking { repository.preferences.theme.first() })
    }

    @Test fun readingBackgroundSurvivesRecreationAndRemainsIndependentFromTheAppTheme() {
        val note = longNote("reading-green")
        openNote(note, theme = ThemeMode.LIGHT)
        compose.mainClock.autoAdvance = false
        try {
            compose.onNodeWithContentDescription("阅读样式").performClick()
            settle()
            compose.onNodeWithTag("readerBackground-GREEN").performClick()
            settle()
            compose.onNodeWithText("完成").performClick()
            settle()
            assertEquals(ReaderBackground.GREEN, repository.preferences.readerOptions().background)
            screenshot("23-reader-green")
        } finally {
            compose.mainClock.autoAdvance = true
        }
        compose.onNodeWithTag("backFromReader").performClick()
        waitForHome()
        assertEquals(ThemeMode.LIGHT, runBlocking { repository.preferences.theme.first() })
        compose.activityRule.scenario.recreate()
        compose.waitUntil(30_000) { compose.onAllNodesWithText(note.title).fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText(note.title).performClick()
        waitForReader()
        assertEquals(ReaderBackground.GREEN, repository.preferences.readerOptions().background)
        compose.onNodeWithContentDescription("阅读样式").performClick()
        compose.onNodeWithTag("readerBackground-GREEN").assertIsSelected()
        assertEquals(ThemeMode.LIGHT, runBlocking { repository.preferences.theme.first() })
        assertEquals(note.body, runBlocking { repository.note(note.id)?.body })
    }

    @Test fun aDragThatFirstStaysAtTheTopStillRemembersItsOriginWhenItMovesAway() {
        val note = longNote("return-from-boundary")
        openNote(note)
        compose.mainClock.autoAdvance = false
        try {
            settle(600)
            assertEquals(ReadingPosition(0, 0), repository.preferences.readerPosition(note.id))
            val thumbHeight = 44f * compose.activity.resources.displayMetrics.density
            compose.onNodeWithTag("readerScrollbar").performTouchInput {
                val thumb = thumbHeight.coerceAtMost(height.toFloat())
                val destination = (height - thumb) * 0.4f + thumb / 2f
                down(Offset(centerX, thumb / 2f))
                // Cross touch slop upward first: seek(0) cannot move an already topmost page.
                moveTo(Offset(centerX, 0f), delayMillis = 32)
                for (step in 1..8) {
                    moveTo(Offset(centerX, destination * step / 8f), delayMillis = 24)
                }
                up()
            }
            settle(600)
            assertTrue("同一次拖动离开边界后必须实际定位正文", progress() > 0.2f)
            compose.onNodeWithTag("readerReturn").assertExists().performClick()
            settle(600)
            assertEquals("边界处无位移不能提前丢失本次手势的返回起点", ReadingPosition(0, 0),
                repository.preferences.readerPosition(note.id))
            assertEquals(0f, progress(), 0.001f)
            compose.onNodeWithTag("readerReturn").assertDoesNotExist()
        } finally {
            compose.mainClock.autoAdvance = true
        }
    }

    @Test fun theLastQuickNavigationRequestWinsBeforeTheNextLayout() {
        val note = longNote("pending-navigation")
        openNote(note)
        compose.mainClock.autoAdvance = false
        try {
            settle(600)
            assertEquals(0f, progress(), 0.001f)
            compose.onNodeWithTag("readerScrollbar").performSemanticsAction(SemanticsActions.SetProgress) { seek ->
                // Both requests run in one UI callback, so the first cannot reach layout yet.
                seek(0.7f)
                seek(0f)
            }
            settle(600)
            assertEquals("最后一次定位应覆盖尚未布局的请求", 0f, progress(), 0.001f)
            assertEquals("恢复顶部后不应保存前一次请求的中段位置", ReadingPosition(0, 0),
                repository.preferences.readerPosition(note.id))
        } finally {
            compose.mainClock.autoAdvance = true
        }
    }

    @Test fun nonSelectableLongPressAndMultiplePointersDoNotInterfereWithBlankTapsOnRtlText() {
        val original = longNote("blank-tap-boundaries")
        val firstLine = "نص عربي قصير"
        val note = original.copy(title = "بين البحر والجبال", body = "$firstLine\n\n   \n\n${original.body}")
        openNote(note)
        compose.mainClock.autoAdvance = false
        try {
            compose.onNodeWithText(note.title).performTouchInput { longClick(center, durationMillis = 800) }
            settle()
            compose.onNodeWithTag("readerToolbar").assertExists()
            tapRightMargin()
            compose.onNodeWithTag("readerToolbar").assertDoesNotExist()

            val metadata = hasText(" · ${note.body.length} 字", substring = true) and
                hasAnyAncestor(hasTestTag("readerBody"))
            compose.onNode(metadata).performTouchInput { longClick(center, durationMillis = 800) }
            settle()
            tapRightMargin()
            compose.onNodeWithTag("readerToolbar").assertExists()

            compose.onNodeWithTag("readerBody").performTouchInput {
                val position = Offset(width - 4f, height * 0.45f)
                down(0, position)
                down(1, Offset(position.x, position.y + 32f))
                advanceEventTime(64)
                up(1)
                up(0)
            }
            settle()
            compose.onNodeWithTag("readerToolbar").assertExists()

            val text = compose.onAllNodes(hasText(firstLine, substring = true) and
                hasAnyAncestor(hasTestTag("readerBody"))).onFirst()
            val layouts = mutableListOf<TextLayoutResult>()
            text.performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(layouts) }
            val layout = layouts.single()
            val left = minOf(layout.getLineLeft(0), layout.getLineRight(0))
            val right = maxOf(layout.getLineLeft(0), layout.getLineRight(0))
            fun lineY(line: Int) = (layout.getLineTop(line) + layout.getLineBottom(line)) / 2f

            text.performTouchInput { click(Offset((left + right) / 2f, lineY(0))) }
            settle()
            compose.onNodeWithTag("readerToolbar").assertExists()
            // A short RTL line has blank space beside its ink bounds even inside the Text node.
            val blankX = if (left > layout.size.width - right) left / 2f else (right + layout.size.width) / 2f
            text.performTouchInput { click(Offset(blankX, lineY(0))) }
            settle()
            compose.onNodeWithTag("readerToolbar").assertDoesNotExist()
            text.performTouchInput { click(Offset(layout.size.width / 2f, lineY(1))) }
            settle()
            compose.onNodeWithTag("readerToolbar").assertExists()
            text.performTouchInput { click(Offset(layout.size.width / 2f, lineY(2))) }
            settle()
            compose.onNodeWithTag("readerToolbar").assertDoesNotExist()
            assertEquals(note.body, runBlocking { repository.note(note.id)?.body })
        } finally {
            compose.mainClock.autoAdvance = true
        }
    }

    private fun openNote(note: Note, theme: ThemeMode = ThemeMode.LIGHT, position: ReadingPosition = ReadingPosition()) {
        runBlocking {
            repository.replace(Backup(listOf(note), emptyList()))
            repository.preferences.setTheme(theme)
            repository.preferences.saveReaderOptions(ReaderOptions())
            repository.preferences.saveReaderPosition(note.id, position)
        }
        compose.waitUntil(30_000) { compose.onAllNodesWithText(note.title).fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText(note.title).performClick()
        waitForReader()
    }

    private fun waitForReader() {
        compose.waitUntil(30_000) { compose.onAllNodesWithTag("readerBody").fetchSemanticsNodes().isNotEmpty() }
        compose.waitForIdle()
    }

    private fun waitForHome() {
        compose.waitUntil(30_000) { compose.onAllNodesWithTag("newNote").fetchSemanticsNodes().isNotEmpty() }
    }

    private fun settle(milliseconds: Long = 240) {
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(milliseconds)
        compose.waitForIdle()
    }

    private fun tapRightMargin() {
        compose.onNodeWithTag("readerBody").performTouchInput { click(Offset(width - 4f, height * 0.45f)) }
        settle()
    }

    private fun progress(): Float = compose.onNodeWithTag("readerProgress").fetchSemanticsNode()
        .config[SemanticsProperties.ProgressBarRangeInfo].current

    private fun dragTo(fraction: Float) {
        val from = progress()
        val thumbHeight = 44f * compose.activity.resources.displayMetrics.density
        compose.onNodeWithTag("readerScrollbar").performTouchInput {
            val thumb = thumbHeight.coerceAtMost(height.toFloat())
            val travel = height - thumb
            val start = Offset(centerX, from * travel + thumb / 2)
            val end = Offset(centerX, fraction * travel + thumb / 2)
            down(start)
            for (step in 1..8) {
                moveTo(Offset(centerX, start.y + (end.y - start.y) * step / 8f), delayMillis = 24)
            }
            up()
        }
        settle()
    }

    private fun screenshot(name: String) {
        settle()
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
            append("第${chapter + 1}章  ${scenes[chapter % scenes.size]}\n\n")
            paragraphs.forEach { append(it).append("\n\n") }
        }
    }, createdAt = 1_792_486_800_000, updatedAt = 1_792_486_800_000)

    // Robolectric has no window Surface for Android's floating magnifier. Only its
    // rendering is replaced; Compose still receives the real long-press and selection events.
    @Implements(value = Magnifier::class, minSdk = 28)
    @Suppress("UNUSED_PARAMETER")
    class TestMagnifier {
        @Implementation fun show(sourceCenterX: Float, sourceCenterY: Float) = Unit
        @Implementation fun show(sourceCenterX: Float, sourceCenterY: Float, magnifierCenterX: Float, magnifierCenterY: Float) = Unit
        @Implementation fun update() = Unit
        @Implementation fun dismiss() = Unit
    }
}
