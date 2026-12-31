package com.novelsee.app.data

import androidx.room.Database
import androidx.room.RoomDatabase

@Database(entities = [Note::class, Category::class], version = 1, exportSchema = true)
abstract class NotesDatabase : RoomDatabase() { abstract fun dao(): NotesDao }
