package com.novelsee.app.ui

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import com.novelsee.app.data.ThemeMode
import com.novelsee.app.data.ReaderBackground

private val LightColors = lightColorScheme(
    primary = Color(0xFF356AE6), onPrimary = Color.White,
    primaryContainer = Color(0xFFE9EFFF), onPrimaryContainer = Color(0xFF204999),
    background = Color(0xFFF6F8FC), surface = Color(0xFFF6F8FC),
    surfaceContainerLow = Color.White, surfaceContainer = Color(0xFFEDF1F8),
    onSurface = Color(0xFF19243A), onSurfaceVariant = Color(0xFF667188),
)
private val DarkColors = darkColorScheme(
    primary = Color(0xFFAAC2FF), primaryContainer = Color(0xFF253C71),
    background = Color(0xFF101722), surface = Color(0xFF101722),
    surfaceContainerLow = Color(0xFF1B2534), surfaceContainer = Color(0xFF222E40),
    onSurface = Color(0xFFE9EDF6), onSurfaceVariant = Color(0xFFABB7CD),
)

@Composable
internal fun NovelSeeTheme(
    mode: ThemeMode,
    readerBackground: ReaderBackground = ReaderBackground.APP,
    content: @Composable () -> Unit,
) {
    val dark = when (mode) { ThemeMode.SYSTEM -> isSystemInDarkTheme(); ThemeMode.DARK -> true; ThemeMode.LIGHT -> false }
    val colors = readerColorScheme(readerBackground, if (dark) DarkColors else LightColors)
    val lightBackground = colors.background.luminance() > 0.5f
    val view = LocalView.current
    SideEffect {
        (view.context as? Activity)?.window?.let { window ->
            WindowCompat.getInsetsController(window, view).apply {
                isAppearanceLightStatusBars = lightBackground
                isAppearanceLightNavigationBars = lightBackground
            }
        }
    }
    MaterialTheme(colorScheme = colors) {
        SafeScreenArea(content)
    }
}

@Composable
private fun SafeScreenArea(content: @Composable () -> Unit) {
    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Box(Modifier.fillMaxSize().windowInsetsPadding(topSafeInsets())) { content() }
    }
}

@Composable
private fun topSafeInsets(): WindowInsets = WindowInsets.statusBars
    .union(WindowInsets.displayCutout)
    .union(WindowInsets(top = 24.dp))
    .only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)
    .add(WindowInsets(top = 8.dp))
