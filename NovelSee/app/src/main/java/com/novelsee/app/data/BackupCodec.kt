package com.novelsee.app.data

import org.json.JSONArray
import org.json.JSONObject

data class Backup(val notes: List<Note>, val categories: List<Category>)

object BackupCodec {
    const val MAX_BYTES = 100 * 1024 * 1024
    const val SIZE_ERROR = "备份文件超过 100 MB"
    fun encodeBytes(backup: Backup): ByteArray = encode(backup).toByteArray(Charsets.UTF_8).also {
        require(it.size <= MAX_BYTES) { SIZE_ERROR }
    }
    fun encode(backup: Backup): String = JSONObject().apply {
        put("format", "NovelSee")
        put("version", 1)
        put("exportedAt", System.currentTimeMillis())
        put("categories", JSONArray().apply { backup.categories.forEach { category ->
            put(JSONObject().put("id", category.id).put("name", category.name))
        } })
        put("notes", JSONArray().apply { backup.notes.forEach { note ->
            put(JSONObject().apply {
                put("id", note.id); put("title", note.title); put("body", note.body)
                put("categoryId", note.categoryId ?: JSONObject.NULL); put("pinned", note.pinned)
                put("createdAt", note.createdAt); put("updatedAt", note.updatedAt)
                put("deletedAt", note.deletedAt ?: JSONObject.NULL)
            })
        } })
    }.toString(2)

    fun decode(text: String): Backup {
        try {
            require(text.toByteArray(Charsets.UTF_8).size <= MAX_BYTES) { SIZE_ERROR }
            val root = JSONObject(text)
            require(root.get("format") == "NovelSee") { "不是 NovelSee 备份文件" }
            require(root.get("version") == 1) { "不支持此备份版本" }
            val categoryArray = root.getJSONArray("categories")
            val noteArray = root.getJSONArray("notes")
            val categories = (0 until categoryArray.length()).map { index ->
                val obj = categoryArray.getJSONObject(index)
                Category(obj.strictString("id").also { require(it.isNotBlank()) },
                    obj.strictString("name").also { require(it.isNotBlank() && it.length <= 40 && it == it.trim()) })
            }
            require(categories.map { it.id }.distinct().size == categories.size)
            require(categories.map { it.name.lowercase(java.util.Locale.ROOT) }.distinct().size == categories.size)
            val ids = categories.map { it.id }.toSet()
            val notes = (0 until noteArray.length()).map { index ->
                val obj = noteArray.getJSONObject(index)
                Note(
                    id = obj.strictString("id").also { require(it.isNotBlank()) },
                    title = obj.strictString("title"), body = obj.strictString("body"),
                    categoryId = obj.nullableString("categoryId").also { require(it == null || it in ids) },
                    pinned = (obj.get("pinned") as? Boolean) ?: error("invalid pinned"),
                    createdAt = obj.time("createdAt"), updatedAt = obj.time("updatedAt"),
                    deletedAt = if (obj.has("deletedAt") && obj.isNull("deletedAt")) null else obj.time("deletedAt"),
                )
            }
            require(notes.map { it.id }.distinct().size == notes.size)
            return Backup(notes, categories)
        } catch (e: Exception) {
            throw IllegalArgumentException(e.message?.takeIf { it.contains("备份") } ?: "备份内容不完整或格式损坏", e)
        }
    }
    private fun JSONObject.strictString(key: String): String = get(key) as? String ?: error("invalid $key")
    private fun JSONObject.nullableString(key: String): String? = if (has(key) && isNull(key)) null else strictString(key)
    private fun JSONObject.time(key: String): Long {
        val value = get(key)
        require(value is Long || value is Int)
        return (value as Number).toLong().also { require(it >= 0) }
    }
}
