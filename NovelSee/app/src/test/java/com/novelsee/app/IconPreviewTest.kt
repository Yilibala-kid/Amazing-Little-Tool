package com.novelsee.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.drawable.AdaptiveIconDrawable
import androidx.test.core.app.ApplicationProvider
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** Produces a review sheet from the actual Android vector resources. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class IconPreviewTest {
    @Test fun renderLauncherIcon() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val bitmap = Bitmap.createBitmap(1200, 740, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.rgb(242, 243, 248))
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.rgb(28, 35, 55)
            textSize = 36f
        }
        canvas.drawText("NovelSee", 72f, 76f, paint)
        paint.textSize = 23f
        canvas.drawText("Launcher icon · adaptive masks and themed icon", 72f, 115f, paint)

        drawIcon(context, canvas, 110f, 164f, 224f, round = true)
        drawIcon(context, canvas, 488f, 164f, 224f, round = false)
        drawIcon(context, canvas, 866f, 164f, 224f, round = false, monochrome = true)
        paint.textSize = 24f
        canvas.drawText("Circle", 188f, 434f, paint)
        canvas.drawText("Rounded square", 512f, 434f, paint)
        canvas.drawText("Themed", 932f, 434f, paint)

        paint.textSize = 22f
        canvas.drawText("Small sizes", 72f, 525f, paint)
        for ((index, size) in listOf(96f, 72f, 48f, 32f).withIndex()) {
            val left = 88f + index * 178f
            drawIcon(context, canvas, left, 562f, size, round = false)
            canvas.drawText("${size.toInt()} px", left, 694f, paint)
        }
        val directory = File(requireNotNull(System.getProperty("novelsee.screenshotDir")))
        directory.mkdirs()
        File(directory, "00-launcher-icon.png").outputStream().use {
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)
        }
        bitmap.recycle()
    }

    private fun drawIcon(
        context: Context,
        canvas: Canvas,
        left: Float,
        top: Float,
        size: Float,
        round: Boolean,
        monochrome: Boolean = false,
    ) {
        val icon = context.getDrawable(R.mipmap.ic_launcher) as AdaptiveIconDrawable
        canvas.save()
        canvas.translate(left, top)
        val mask = Path().apply {
            if (round) addCircle(size / 2, size / 2, size / 2, Path.Direction.CW)
            else addRoundRect(RectF(0f, 0f, size, size), size * .23f, size * .23f, Path.Direction.CW)
        }
        canvas.clipPath(mask)
        // Adaptive layers extend 25% beyond each side of the masked icon.
        val inset = (size * .25f).toInt()
        val edge = size.toInt() + inset
        if (monochrome) {
            canvas.drawColor(Color.rgb(221, 229, 245))
            requireNotNull(icon.monochrome).mutate().apply {
                setTint(Color.rgb(43, 58, 85))
                setBounds(-inset, -inset, edge, edge)
                draw(canvas)
            }
        } else {
            listOf(icon.background, icon.foreground).forEach {
                it.setBounds(-inset, -inset, edge, edge)
                it.draw(canvas)
            }
        }
        canvas.restore()
    }
}
