package com.novelsee.app.ui

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import com.novelsee.app.data.ReaderBackground

private val PaperColors = readingLightColors(
    background = Color(0xFFF5EEDD),
    text = Color(0xFF342E26), muted = Color(0xFF6E6251),
    accent = Color(0xFF7B5328), accentContainer = Color(0xFFE8D9BC),
)
private val GrayColors = readingLightColors(
    background = Color(0xFFF0F1F2),
    text = Color(0xFF272B30), muted = Color(0xFF5C636C),
    accent = Color(0xFF3F5F83), accentContainer = Color(0xFFD8E2ED),
)
private val GreenColors = readingLightColors(
    background = Color(0xFFE6EEE5),
    text = Color(0xFF273B2D), muted = Color(0xFF556B5B),
    accent = Color(0xFF326946), accentContainer = Color(0xFFCCDFCC),
)
private val NightColors = darkColorScheme(
    primary = Color(0xFFA8C7A7), onPrimary = Color(0xFF17351D),
    primaryContainer = Color(0xFF304B34), onPrimaryContainer = Color(0xFFD7EBD5),
    secondary = Color(0xFFB5C5B4), onSecondary = Color(0xFF243526),
    secondaryContainer = Color(0xFF364839), onSecondaryContainer = Color(0xFFD7E7D5),
    tertiary = Color(0xFFC6C2A1), onTertiary = Color(0xFF34321C),
    tertiaryContainer = Color(0xFF4A4830), onTertiaryContainer = Color(0xFFE3DFBF),
    background = Color(0xFF191C20), onBackground = Color(0xFFD7DBDE),
    surface = Color(0xFF191C20), onSurface = Color(0xFFD7DBDE),
    surfaceVariant = Color(0xFF343A3D), onSurfaceVariant = Color(0xFFADB5BD),
    surfaceDim = Color(0xFF191C20), surfaceBright = Color(0xFF373C40),
    surfaceContainerLowest = Color(0xFF14171A), surfaceContainerLow = Color(0xFF202428),
    surfaceContainer = Color(0xFF252A2E), surfaceContainerHigh = Color(0xFF2C3135),
    surfaceContainerHighest = Color(0xFF343A3D),
    outline = Color(0xFF848E96), outlineVariant = Color(0xFF454E55),
    inverseSurface = Color(0xFFD7DBDE), inverseOnSurface = Color(0xFF272C31),
    inversePrimary = Color(0xFF326946), surfaceTint = Color(0xFFA8C7A7),
)

internal fun readerColorScheme(background: ReaderBackground, fallback: ColorScheme): ColorScheme = when (background) {
    ReaderBackground.APP -> fallback
    ReaderBackground.PAPER -> PaperColors
    ReaderBackground.GRAY -> GrayColors
    ReaderBackground.GREEN -> GreenColors
    ReaderBackground.NIGHT -> NightColors
}

private fun readingLightColors(
    background: Color,
    text: Color,
    muted: Color,
    accent: Color,
    accentContainer: Color,
): ColorScheme {
    fun shaded(alpha: Float) = text.copy(alpha = alpha).compositeOver(background)
    return lightColorScheme(
        primary = accent, onPrimary = Color.White,
        primaryContainer = accentContainer, onPrimaryContainer = text,
        secondary = accent, onSecondary = Color.White,
        secondaryContainer = accentContainer, onSecondaryContainer = text,
        tertiary = accent, onTertiary = Color.White,
        tertiaryContainer = accentContainer, onTertiaryContainer = text,
        background = background, onBackground = text,
        surface = background, onSurface = text,
        surfaceVariant = shaded(0.08f), onSurfaceVariant = muted,
        surfaceDim = shaded(0.08f), surfaceBright = background,
        surfaceContainerLowest = Color.White.copy(alpha = 0.3f).compositeOver(background),
        surfaceContainerLow = shaded(0.025f), surfaceContainer = shaded(0.045f),
        surfaceContainerHigh = shaded(0.065f), surfaceContainerHighest = shaded(0.09f),
        outline = muted, outlineVariant = shaded(0.22f),
        inverseSurface = text, inverseOnSurface = background,
        inversePrimary = accentContainer, surfaceTint = accent,
    )
}
