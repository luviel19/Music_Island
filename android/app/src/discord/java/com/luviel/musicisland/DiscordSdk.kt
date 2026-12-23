package com.luviel.musicisland

import android.app.Activity

internal object DiscordSdk {
    fun attach(activity: Activity) { com.discord.socialsdk.DiscordSocialSdkInit.setEngineActivity(activity) }
}
