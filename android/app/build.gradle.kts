import java.util.zip.ZipFile

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Интерфейс острова общий с десктопной версией: берём папку src/ оттуда при каждой сборке.
// Другой путь можно задать так: gradlew assembleDebug -PdesktopSrc=путь\к\src
val desktopSrc: File = (findProperty("desktopSrc") as String?)?.let { File(it) }
    ?: File(rootDir, "../src")

val syncWeb by tasks.registering(Sync::class) {
    from(desktopSrc)
    exclude("**/*.md")
    into(layout.buildDirectory.dir("generated/web"))
    doFirst { require(desktopSrc.isDirectory) { "Не найдена папка интерфейса: $desktopSrc" } }
    // Правки интерфейса только для Android (файлы читаем и пишем в UTF-8)
    doLast {
        val dir = layout.buildDirectory.dir("generated/web").get().asFile
        // плеер YouTube отдаёт само приложение (тот же origin), сегменты SoundCloud качает интерфейс; Spotify пока не показываем
        val index = File(dir, "index.html")
        index.writeText(
            index.readText(Charsets.UTF_8).lines().filter { !it.contains("providers/sp.js") }.joinToString("\n")
                .replace("frame-src http://localhost:*;", "frame-src 'self';")
                .replace("connect-src 'self' https://music.ltunblock.online;", "connect-src 'self' https://music.ltunblock.online https://*.sndcdn.com https://*.soundcloud.cloud https://*.soundcloud.com https://api.music.yandex.net;"),
            Charsets.UTF_8,
        )
        // очередь Яндекс Музыки для предзагрузки следующих треков (только в Android-сборке)
        val ym = File(dir, "providers/ym.js")
        ym.writeText(ym.readText(Charsets.UTF_8).replace("  function pushQueue() {", "  window.__ymUpcoming = (n) => Q.queue.slice(Q.idx + 1, Q.idx + 1 + n).map((t) => t.id);\n  function pushQueue() {"), Charsets.UTF_8)
        // на телефоне системный плеер ловит приложение Spotify и любые другие плееры
        val media = File(dir, "providers/media.js")
        media.writeText(media.readText(Charsets.UTF_8).replace("Spotify в браузере, любой плеер", "Приложение Spotify и любой плеер"), Charsets.UTF_8)
    }
}

// Electron, сайт и Android используют один номер релиза.
val packageJson = groovy.json.JsonSlurper().parse(rootDir.resolve("../package.json")) as Map<*, *>
val islandVersion = packageJson["version"] as String
require(islandVersion.matches(Regex("""[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?"""))) {
    "Некорректная версия в package.json"
}

// The proprietary desktop/mobile SDK stays on the developer's machine. Pick the
// mobile release artifact by its exact suffix, without unpacking the full archive.
val sdkZip = rootDir.parentFile.resolve("DiscordSocialSdk-1.11.25943.zip")
val localAar = rootDir.parentFile.resolve("discord_partner_sdk.aar")
val discordAar: File? = when {
    sdkZip.isFile -> ZipFile(sdkZip).use { zip ->
        val entry = zip.entries().asSequence().singleOrNull {
            !it.isDirectory && (it.name == "lib/release/discord_partner_sdk.aar" ||
                it.name.endsWith("/lib/release/discord_partner_sdk.aar")) && !it.name.startsWith("__MACOSX/")
        } ?: error("Discord Social SDK: в архиве не найден lib/release/discord_partner_sdk.aar")
        val dir = rootDir.resolve(".gradle/music-island/${entry.crc}")
        val target = dir.resolve("discord_partner_sdk.aar")
        if (!target.isFile || target.length() != entry.size) {
            dir.mkdirs()
            val temp = File.createTempFile("discord-", ".tmp", dir)
            try {
                zip.getInputStream(entry).use { input -> temp.outputStream().use { input.copyTo(it) } }
                check(temp.length() == entry.size) { "Не удалось извлечь Discord Social SDK" }
                temp.copyTo(target, overwrite = true)
            } finally { temp.delete() }
        }
        target
    }
    localAar.isFile -> localAar
    else -> null
}
val withDiscord = discordAar != null
if (providers.gradleProperty("requireDiscordSdk").orNull == "true" && !withDiscord)
    error("Положите DiscordSocialSdk-1.11.25943.zip в корень проекта рядом с package.json")
val discordAbis = discordAar?.let { aar ->
    ZipFile(aar).use { zip ->
        val names = zip.entries().asSequence().map { it.name }.toList()
        check(names.contains("prefab/prefab.json")) { "Discord AAR: нет Prefab, проверьте версию SDK" }
        val libs = Regex("""(?:^|/)(?:jni/|libs/android\.)(arm64-v8a|armeabi-v7a|x86_64|x86)/libdiscord_partner_sdk\.so$""")
        names.mapNotNull { libs.find(it)?.groupValues?.get(1) }.distinct().also {
            check("arm64-v8a" in it) { "Discord AAR: нет библиотеки для arm64-v8a" }
        }
    }
}.orEmpty()
logger.lifecycle("Discord Rich Presence: " + if (withDiscord) "Android SDK, $discordAbis" else "Connect only")

android {
    buildFeatures {
        buildConfig = true
        prefab = withDiscord
    }
    if (withDiscord) {
        // Compressed native libraries avoid the 4 KiB APK alignment of pre-8.5 AGP.
        packaging { jniLibs.useLegacyPackaging = true }
        ndkVersion = "27.2.12479018"
        externalNativeBuild {
            cmake {
                path = file("src/discord/CMakeLists.txt")
                version = "3.22.1"
            }
        }
    }
    namespace = "com.luviel.musicisland"
    compileSdk = 34
    defaultConfig {
        applicationId = "com.luviel.musicisland"
        minSdk = 26
        targetSdk = 34
        versionCode = 18
        versionName = islandVersion
        buildConfigField("boolean", "DISCORD_SDK", withDiscord.toString())
        val discordId = packageJson["discordApplicationId"] as String
        require(discordId.matches(Regex("[0-9]{15,19}")))
        buildConfigField("long", "DISCORD_ID", "${discordId}L")
        if (withDiscord) {
            ndk { abiFilters.addAll(discordAbis) }
            externalNativeBuild {
                cmake { arguments += listOf("-DANDROID_STL=c++_shared", "-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON") }
            }
        }
    }
    // При изолированной сборке используем имеющуюся локальную подпись для обновления.
    providers.gradleProperty("localDebugKey").orNull?.let { key ->
        signingConfigs.getByName("debug").storeFile = file(key)
    }
    buildTypes {
        debug {
            // Локальная подпись отличается от релизной. Тестовую версию ставим рядом с основной.
            applicationIdSuffix = ".preview"
        }
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    sourceSets["main"].java.srcDir(if (withDiscord) "src/discord/java" else "src/noDiscord/java")
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/web"))
}

tasks.matching { it.name.matches(Regex("merge.*Assets")) || it.name.contains("lint", ignoreCase = true) }
    .configureEach { dependsOn(syncWeb) }

dependencies {
    if (discordAar != null) implementation(files(discordAar))
    implementation("androidx.webkit:webkit:1.10.0")
    implementation("com.journeyapps:zxing-android-embedded:4.3.0@aar")
    implementation("com.google.zxing:core:3.5.3")
}
