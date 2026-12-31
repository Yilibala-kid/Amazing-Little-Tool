package com.novelsee.app.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AppPreferencesTest {
    private lateinit var context: Context

    @Before fun clearPreferences() {
        context = ApplicationProvider.getApplicationContext()
        clearLegacyPreferences()
    }

    @After fun cleanUp() = clearLegacyPreferences()

    private fun clearLegacyPreferences() {
        context.getSharedPreferences("reading", Context.MODE_PRIVATE).edit().clear().commit()
        context.getSharedPreferences("list", Context.MODE_PRIVATE).edit().clear().commit()
    }

    @Test fun existingReadingAndListSettingsSurviveTheRefactor() {
        context.getSharedPreferences("reading", Context.MODE_PRIVATE).edit()
            .putInt("book-block", 42).putInt("book-offset", 96)
            .putInt("font", 24).putInt("spacing", 16).commit()
        context.getSharedPreferences("list", Context.MODE_PRIVATE).edit()
            .putString("sort", "TITLE").putBoolean("compact", true).commit()

        val preferences = AppPreferences(context)
        assertEquals(ReadingPosition(42, 96), preferences.readerPosition("book"))
        assertEquals(ReaderOptions(24, 16), preferences.readerOptions())
        assertEquals(ListOptions(NoteSort.TITLE, true), preferences.listOptions())
    }

    @Test fun invalidSavedSettingsFallBackToUsableValues() {
        context.getSharedPreferences("reading", Context.MODE_PRIVATE).edit()
            .putInt("book-block", -3).putInt("book-offset", -10)
            .putInt("font", 99).putInt("spacing", -4)
            .putString("background", "removed-background").commit()
        context.getSharedPreferences("list", Context.MODE_PRIVATE).edit()
            .putString("sort", "removed-sort").commit()

        val preferences = AppPreferences(context)
        assertEquals(ReadingPosition(0, 0), preferences.readerPosition("book"))
        assertEquals(ReaderOptions(30, 4), preferences.readerOptions())
        assertEquals(ListOptions(NoteSort.UPDATED, false), preferences.listOptions())
    }

    @Test fun readingBackgroundPersistsAcrossNewPreferenceInstances() {
        val preferences = AppPreferences(context)
        preferences.saveReaderOptions(ReaderOptions(24, 16, ReaderBackground.PAPER))

        assertEquals(ReaderOptions(24, 16, ReaderBackground.PAPER), AppPreferences(context).readerOptions())
        assertEquals("PAPER", context.getSharedPreferences("reading", Context.MODE_PRIVATE).getString("background", null))
    }

    @Test fun savingReaderOptionsReturnsTheExactValuesThatWillBeRestored() {
        val preferences = AppPreferences(context)
        val inputs = listOf(
            ReaderOptions(Int.MIN_VALUE, Int.MAX_VALUE, ReaderBackground.GREEN),
            ReaderOptions(Int.MAX_VALUE, Int.MIN_VALUE, ReaderBackground.PAPER),
        )
        val expected = listOf(
            ReaderOptions(14, 20, ReaderBackground.GREEN),
            ReaderOptions(30, 4, ReaderBackground.PAPER),
        )
        inputs.zip(expected).forEach { (input, saved) ->
            assertEquals(saved, preferences.saveReaderOptions(input))
            assertEquals(saved, AppPreferences(context).readerOptions())
        }
    }

    @Test fun readingBackgroundTypographyAndGlobalThemeRemainIndependent() = runBlocking {
        val preferences = AppPreferences(context)
        val originalTheme = preferences.theme.first()
        try {
            preferences.setTheme(ThemeMode.DARK)
            preferences.saveReaderOptions(ReaderOptions(22, 14, ReaderBackground.GREEN))
            preferences.saveReaderOptions(preferences.readerOptions().copy(background = ReaderBackground.PAPER))

            assertEquals(ReaderOptions(22, 14, ReaderBackground.PAPER), AppPreferences(context).readerOptions())
            assertEquals(ThemeMode.DARK, preferences.theme.first())

            preferences.saveReaderOptions(preferences.readerOptions().copy(fontSize = 26, lineSpacing = 18))
            preferences.setTheme(ThemeMode.LIGHT)

            assertEquals(ReaderOptions(26, 18, ReaderBackground.PAPER), AppPreferences(context).readerOptions())
            assertEquals(ThemeMode.LIGHT, preferences.theme.first())
        } finally {
            preferences.setTheme(originalTheme)
        }
    }

    @Test fun typedSettingsAndThemePersistAcrossNewPreferenceInstances() = runBlocking {
        val preferences = AppPreferences(context)
        val originalTheme = preferences.theme.first()
        try {
            preferences.saveReaderPosition("book", ReadingPosition(7, 120))
            preferences.saveReaderOptions(ReaderOptions(22, 14))
            preferences.saveListOptions(ListOptions(NoteSort.CREATED, true))
            preferences.setTheme(ThemeMode.DARK)

            val reopened = AppPreferences(context)
            assertEquals(ReadingPosition(7, 120), reopened.readerPosition("book"))
            assertEquals(ReaderOptions(22, 14), reopened.readerOptions())
            assertEquals(ListOptions(NoteSort.CREATED, true), reopened.listOptions())
            assertEquals(ThemeMode.DARK, reopened.theme.first())
        } finally {
            preferences.setTheme(originalTheme)
        }
    }
}
