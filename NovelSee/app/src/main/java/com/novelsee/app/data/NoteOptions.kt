package com.novelsee.app.data

enum class ThemeMode(val label: String) { SYSTEM("跟随系统"), LIGHT("浅色"), DARK("深色") }
enum class NoteSort(val label: String) { UPDATED("修改时间"), CREATED("创建时间"), TITLE("标题") }
enum class ReaderBackground(val label: String) {
    APP("跟随应用"), PAPER("暖纸"), GRAY("浅灰"), GREEN("柔绿"), NIGHT("夜色"),
}

data class ReadingPosition(val block: Int = 0, val offset: Int = 0)
data class ReaderOptions(
    val fontSize: Int = 18,
    val lineSpacing: Int = 10,
    val background: ReaderBackground = ReaderBackground.APP,
) {
    fun normalized() = copy(fontSize = fontSize.coerceIn(14, 30), lineSpacing = lineSpacing.coerceIn(4, 20))
}
data class ListOptions(val sort: NoteSort = NoteSort.UPDATED, val compact: Boolean = false)
