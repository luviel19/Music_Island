package com.luviel.musicisland

import android.graphics.drawable.Icon
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/** Плитка в быстрых настройках: показать или спрятать остров. */
class IslandTile : TileService() {
    override fun onStartListening() = sync()

    override fun onClick() {
        Prefs.of(this).edit().putBoolean(Prefs.ENABLED, !Prefs.enabled(this)).apply()
        sync()
    }

    private fun sync() {
        val t = qsTile ?: return
        t.state = if (Prefs.enabled(this)) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        t.label = "Остров"
        t.icon = Icon.createWithResource(this, R.drawable.ic_tile)
        t.updateTile()
    }
}
