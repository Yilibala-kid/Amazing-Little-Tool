package com.novelsee.app

import android.app.Application
import androidx.room.Room
import com.novelsee.app.data.NotesDatabase
import com.novelsee.app.data.NotesRepository

open class NovelSeeApplication : Application() {
    val repository by lazy {
        NotesRepository(Room.databaseBuilder(this, NotesDatabase::class.java, "novelsee.db").build(), this)
    }
}
