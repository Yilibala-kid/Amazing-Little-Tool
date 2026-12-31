package com.novelsee.app.data

import androidx.room.*

@Entity(tableName = "categories", indices = [Index(value = ["name"], unique = true)])
data class Category(@PrimaryKey val id: String, val name: String)

@Entity(tableName = "notes", foreignKeys = [ForeignKey(entity = Category::class,
    parentColumns = ["id"], childColumns = ["categoryId"], onDelete = ForeignKey.SET_NULL)],
    indices = [Index("categoryId")])
data class Note(
    @PrimaryKey val id: String,
    val title: String = "",
    val body: String = "",
    val categoryId: String? = null,
    val pinned: Boolean = false,
    val createdAt: Long,
    val updatedAt: Long,
    val deletedAt: Long? = null,
)

// Lists carry only a bounded preview. They cannot accidentally overwrite a full note.
data class NoteSummary(
    val id: String,
    val title: String,
    val preview: String,
    val categoryId: String?,
    val pinned: Boolean,
    val createdAt: Long,
    val updatedAt: Long,
    val deletedAt: Long?,
)
