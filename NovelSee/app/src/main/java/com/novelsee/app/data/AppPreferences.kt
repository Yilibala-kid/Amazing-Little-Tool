package com.novelsee.app.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.map

private val Context.settingsDataStore by preferencesDataStore("settings")

class AppPreferences(context: Context) {
    private val settings = context.applicationContext.settingsDataStore
    private val reading = context.getSharedPreferences("reading", Context.MODE_PRIVATE)
    private val list = context.getSharedPreferences("list", Context.MODE_PRIVATE)
    private val themeKey = stringPreferencesKey("theme")

    val theme = settings.data.map { prefs ->
        ThemeMode.entries.firstOrNull { it.name == prefs[themeKey] } ?: ThemeMode.SYSTEM
    }

    suspend fun setTheme(mode: ThemeMode) {
        settings.edit { it[themeKey] = mode.name }
    }

    fun readerPosition(id: String) = ReadingPosition(
        block = reading.getInt("$id-block", 0).coerceAtLeast(0),
        offset = reading.getInt("$id-offset", 0).coerceAtLeast(0),
    )

    fun saveReaderPosition(id: String, position: ReadingPosition) {
        reading.edit()
            .putInt("$id-block", position.block.coerceAtLeast(0))
            .putInt("$id-offset", position.offset.coerceAtLeast(0))
            .apply()
    }

    fun readerOptions() = ReaderOptions(
        fontSize = reading.getInt("font", 18),
        lineSpacing = reading.getInt("spacing", 10),
        background = ReaderBackground.entries.firstOrNull { it.name == reading.getString("background", null) }
            ?: ReaderBackground.APP,
    ).normalized()

    fun saveReaderOptions(options: ReaderOptions): ReaderOptions {
        val normalized = options.normalized()
        reading.edit()
            .putInt("font", normalized.fontSize)
            .putInt("spacing", normalized.lineSpacing)
            .putString("background", normalized.background.name)
            .apply()
        return normalized
    }

    fun listOptions() = ListOptions(
        sort = NoteSort.entries.firstOrNull { it.name == list.getString("sort", null) } ?: NoteSort.UPDATED,
        compact = list.getBoolean("compact", false),
    )

    fun saveListOptions(options: ListOptions) {
        list.edit().putString("sort", options.sort.name).putBoolean("compact", options.compact).apply()
    }
}
