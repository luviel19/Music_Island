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

android {
    namespace = "com.luviel.musicisland"
    compileSdk = 34
    defaultConfig {
        applicationId = "com.luviel.musicisland"
        minSdk = 26
        targetSdk = 34
        versionCode = 10
        versionName = islandVersion
    }
    // При изолированной сборке используем имеющуюся локальную подпись для обновления.
    providers.gradleProperty("localDebugKey").orNull?.let { key ->
        signingConfigs.getByName("debug").storeFile = file(key)
    }
    buildTypes {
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
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/web"))
}

tasks.matching { it.name.matches(Regex("merge.*Assets")) || it.name.contains("lint", ignoreCase = true) }
    .configureEach { dependsOn(syncWeb) }

dependencies {
    implementation("androidx.webkit:webkit:1.10.0")
    implementation("com.journeyapps:zxing-android-embedded:4.3.0@aar")
    implementation("com.google.zxing:core:3.5.3")
}
