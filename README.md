<div align="center">

**English** · [Русский](README.ru.md)

<a href="https://luviel19.github.io/Music_Island/"><img src="assets/music-island.webp" width="100%" alt="Music Island — the floating Windows player and the Android app"></a>

**Music Island is a free, open-source floating music player for Windows and Android.**<br>
Control your PC from your phone, sing along with synced lyrics and see how much you listened across all your devices.

<!-- downloads:start -->

**Download Music Island 0.3.10** · [Release notes and SHA-256](https://github.com/luviel19/Music_Island/releases/tag/v0.3.10)

<a href="https://github.com/luviel19/Music_Island/releases/download/v0.3.10/Music-Island-Setup-0.3.10.exe"><img src="assets/windows.svg" width="216" alt="Download · Windows 10/11 x64 (EXE)"></a>
&nbsp;
<a href="https://github.com/luviel19/Music_Island/releases/download/v0.3.10/Music-Island-Android-0.3.10.apk"><img src="assets/android.svg" width="216" alt="Download · Android 8.0+ (APK)"></a>

<!-- downloads:end -->

[Website](https://luviel19.github.io/Music_Island/) · [Installation](#install) · [Services](#services) · [Connect server](server/README.ru.md) · [All releases](https://github.com/luviel19/Music_Island/releases)

</div>

## Listen together

**One host and up to 11 listeners** can share a room. Everyone follows the host’s track selection, pauses and seeks. Use “Пауза у меня” to pause just your player.

1. Open “Комната прослушивания” in the Windows tray menu or under “Плеер” on Android.
2. Enter your name, select “Создать комнату” and share the six-digit code. Friends enter the code in “Комната” and select “Войти”.
3. Select “Передать роль” next to a listener. Once they accept with “Принять”, they take over and you stay as a listener.

Everyone needs access to the track on the same service — Yandex Music, YouTube or SoundCloud. Rooms require Music Island and [Connect](server/README.ru.md) 0.3.7 or later. No device pairing is required.

## Remote control and listening stats

Start a song on your PC, then choose that PC in the remote panel on your phone. Adjust the volume, pause or skip a track. You can also control your phone from your PC.

<p align="center">
  <img src="docs/remote.webp" width="45%" alt="Remote showing four devices with the phone selected">
  &nbsp;
  <img src="docs/stats.webp" width="45%" alt="Listening totals showing two hours on this PC and five on the phone">
</p>

**5 hours on your phone plus 2 on your PC gives you 7 hours in the summary.** Connect links up to 12 devices over the internet. Local Wi-Fi supports one pair without a server. Groups and shared stats require updated apps and an updated [Connect server](server/README.ru.md).

## ✨ Features

- **Floating island.** Hover over the desktop widget for artwork, controls and the queue. Click the waveform to seek. On Android, place the island beside or below the camera cutout.
- **Battery saver on Android.** The island slows animations and turns off lighting effects when Android reports heat or enters power saving mode. To keep this mode on, go to «Плеер» → «Воспроизведение» → «Экономия заряда».
- **Yandex Music, SoundCloud and YouTube.** Search all three services in one query. Use the 10-band equalizer for Yandex Music and SoundCloud, or tune My Wave by mood and activity.
- **Spotify and system media.** Music Island on Windows includes an embedded Spotify web player. On Android, use the system player to control the Spotify app.
- **Karaoke.** Follow a single line in the island or open full-screen lyrics. Tap a synced line to jump to it. Word timing is estimated when LRCLIB supplies line timestamps only.
- **Discord Rich Presence.** Share the song, artist and playback status. A service badge appears over the cover or takes its place when public artwork is unavailable. Friends can download Music Island from your activity and open songs that have a public link.
- **Windows shortcuts.** Assign single keys, key combinations or buttons on a wheel or gamepad. Choose the action from a list inside the island.
- **Appearance and controls.** Colours follow the album art. Customize edge snapping, double-click actions and pausing on headphone disconnect. When a queue is available, preview the next song eight seconds before the switch.

<details>
<summary><b>Watch the desktop island expand and preview karaoke on Android</b></summary>

<p align="center">
  <img src="assets/promo.gif" width="58%" alt="Desktop island expanding to show the waveform, track switch and queue">
  &nbsp;
  <img src="docs/lyrics.webp" width="22%" alt="Full-screen Android karaoke highlighting the current word">
</p>

The screenshots and demo use the app interface with sample data. The interface is in Russian.

</details>

<a name="install" id="install"></a>

## 📥 Installation

**Windows 10 or 11, x64.** Download the EXE above. Quit Music Island if it is running, launch the installer and choose a folder. Open settings from the tray icon.

**Android 8.0 or later.** Download and open the APK on your phone. You can install it over 0.3.5 without uninstalling the old app. Open the overlay setting in Music Island to display the island above other apps. Notification access enables controls for other players. The accessibility service enables taps near the camera cutout.

> [!NOTE]
> The APK is signed with the project key. The Windows installer is unsigned, so SmartScreen may show a warning. Compare the SHA-256 of your download with the matching [release notes](https://github.com/luviel19/Music_Island/releases).

### Sign-in on Windows

| Service | How to connect |
|---|---|
| **Yandex Music** | Choose “Sign in with Yandex”. Pasting a token is also supported |
| **SoundCloud** | Choose “Sign in with SoundCloud” for likes. Trends and links work without signing in |
| **Spotify** | Choose “Spotify”, press “Connect account” and sign in on the Spotify page |
| **YouTube, system player** | No sign-in |

### Preview features in source builds

On first launch, choose a theme, select a music service and optionally pair devices. Show the QR code on the PC, scan it on your phone and compare the digits on both screens before confirming. Reopen setup under Appearance or from the Windows tray.

- Apple Music and Deezer use separate WebView2 profiles on Windows. Sign in on the service’s website and choose a track. If sign-in cannot be confirmed, choose “Continue with the web player”. Playback depends on your region, subscription and WebView2 support. On Android use the system player to control the installed apps.
- Internet radio offers ten live stations. Choose one from the queue and use the heart button to pin favourites at the top. Live streams cannot be scrubbed.
- The optional Android Face ID animation plays on device unlock regardless of method. The island does not identify the unlock method. Disable the effect under Appearance.

### Windows shortcuts

In Player settings, choose an action from the list, click the shortcut field and press a key, a combination such as Shift+A or a controller button. Select “Задать” to save it. WinMM supports up to 32 buttons and the POV hat on compatible wheels and gamepads. Single-key shortcuts also apply while typing in other apps. Windows may reserve some combinations.

### Device groups and statistics

[Update Connect](server/README.ru.md) and both clients to use internet groups of up to 12 PCs and phones. Show a code, enter it on another device and confirm the matching digits. Use Add device to expand the group. Only link trusted devices. Select a device to control, or open connection settings to rename this player or remove a device. Local Wi-Fi still connects one pair.

The summary combines listening time, play counts, skips and hourly activity from the linked players. Each device contributes numeric totals from up to 4,000 recent history entries, including plays before pairing. History and artist and song rankings stay local. Turn off shared statistics in Player settings to remove this device’s summary on the next sync.

### Discord Rich Presence

Turn on music sharing under **Player → Discord**. The activity shows “Играет” while playing and “На паузе” when paused. Music Island sends the title and artist to Discord, plus timing, a public track link and artwork URL when available. Pausing keeps the song and its paused position visible without a running timer. The download button links to the latest GitHub release. Public tracks also have an open-track button.

On Android, use the local Discord app or a paired PC. Turn sharing off to change the destination. For a paired PC, opt in on both devices. Local PC playback takes priority. Update both apps for Wi-Fi and the Connect server for internet forwarding.

### VPN or proxy for SoundCloud and YouTube

If a service is blocked in your country, open **VPN/proxy** in the tray menu and paste a link from the clipboard: a VPN subscription link (hysteria2 servers are tried in turn), a `hysteria2://…` link, or `socks5://host:port` / `http://host:port`. Only **SoundCloud and YouTube** (with their sign-in and captchas) go through it; other services connect directly. The link is stored encrypted and VPN is toggled with one checkbox in the tray.

<a name="services" id="services"></a>

## 🎵 Supported services

This table covers Windows. Android uses system media controls for Spotify.

| Feature | Spotify | Yandex Music | YouTube | SoundCloud | System player |
|---|:-:|:-:|:-:|:-:|:-:|
| Play / pause / next / previous / seek | ✅ | ✅ | ✅ | ✅ | ✅ |
| Track, cover and progress in the island | ✅ | ✅ | ✅ | ✅ | ✅ |
| Queue inside the island | ✅ | ✅ | ✅ | ✅ | — |
| Volume control | ✅ | ✅ | ✅ | ✅ | — |
| Like | — | ✅ | — | ◐ needs sign-in | — |
| Shuffle | — | ◐ Favorites only | — | — | — |
| 10-band equalizer | — | ✅ | — | ✅ | — |
| Search from the island | ◐ opens the official page in a panel | ✅ | ✅ | ✅ | — |
| Sign-in | Your Spotify account | OAuth token | Not needed | Optional (likes) | Not needed |

<details>
<summary><b>How Spotify works on Windows</b></summary>

Spotify is connected **through the official web player** `open.spotify.com` embedded in Microsoft Edge WebView2 (a helper process `SpotifyHost.exe`, source in [`native/spotify-host`](https://github.com/luviel19/Music_Island/tree/main/native/spotify-host)).

- You sign in on the real Spotify page. The password stays with Spotify, the session is stored on your PC.
- The island shows title, cover and progress and controls playback through Windows media controls. Volume is the Windows audio session of the player.
- **My music** starts your Liked Songs without showing the window. The queue is read from the page and shown inside the island.
- Library, playlists and search open the official page in a panel under the island.
- Not used: Spotify Web API, Client ID, developer keys, Premium requirement, private APIs, cookie extraction, ad blocking, DRM or TLS bypass. Ads in the Free plan play as in a normal browser.
- Spotify Desktop and a separate Edge window are not needed. The WebView2 Runtime ships with current Windows 10/11.

> [!NOTE]
> The embedded web player does not expose like or shuffle state, so Spotify has no like, shuffle or equalizer in the island.

</details>

## ❓ FAQ

<details>
<summary><b>Is Music Island free?</b></summary>

Yes. It is free and open source under the MIT license. The app has no ads and no paid features.
</details>

<details>
<summary><b>Do I need Spotify Premium?</b></summary>

No. The Windows app opens the regular Spotify web player. Both Free with ads and Premium work.
</details>

<details>
<summary><b>Why does Spotify have no like or equalizer?</b></summary>

Audio plays inside the embedded Spotify page, which does not expose like or shuffle state. You can use the equalizer with Yandex Music and SoundCloud.
</details>

<details>
<summary><b>SoundCloud or YouTube do not open</b></summary>

Enable VPN or proxy in the tray menu. It does not affect other services.
</details>

<details>
<summary><b>The island blocks clicks on windows under it</b></summary>

It should not: transparent areas are click-through. When collapsed it occupies only its small pill.
</details>

<details>
<summary><b>Is it affiliated with Spotify, Yandex, YouTube or SoundCloud?</b></summary>

No. It is an independent project and all trademarks belong to their owners.
</details>

## 🔒 Security and verifying the download

- The installer is **not code-signed**. SmartScreen may warn about unknown publishers. Download only from the [official releases](https://github.com/luviel19/Music_Island/releases) and compare the SHA-256 hash with the release notes. In PowerShell, use the command for your download.

  ```powershell
  Get-FileHash .\Music-Island-Setup-*.exe -Algorithm SHA256
  Get-FileHash .\Music-Island-Android-*.apk -Algorithm SHA256
  ```

- Sign-in tokens (Yandex Music, SoundCloud, VPN link) are stored encrypted with Windows (Electron `safeStorage`). The Spotify session lives in the WebView2 profile in `%APPDATA%\Music Island\spotify-profile`.
- The island window runs with `contextIsolation`, no Node integration and a sandbox, and refuses navigation to other pages. The update check only reads the latest release tag from GitHub and opens the release page in your browser.
- Full details and how to report a vulnerability: [SECURITY.md](SECURITY.md).

## ⚠️ Limitations

- Windows 10/11 x64 and Android 8.0+ are supported. There are no builds for iOS, macOS or Linux.
- Yandex Music and SoundCloud use unofficial APIs, which may change without notice.
- On Windows, Spotify works through the embedded web player. The queue and “My music” are read from the Spotify page and may break if Spotify changes its layout. Ads in the Free plan play as in a normal web player; the island does not block them.
- Zvuk and VK are not supported: the first has bot protection, the second has a closed API.

## 🛠 Build from source

### Windows

Requires Windows 10/11 and [Node.js](https://nodejs.org) 20+.

```bash
git clone https://github.com/luviel19/Music_Island.git
cd Music_Island
npm install
npm run build:spotify   # builds the Spotify web player helper (needs only .NET Framework 4.8 from Windows)
npm start
```

Installer: `npm run dist` produces `dist/Music-Island-Setup-*.exe`. For the VPN mode put `hysteria.exe` into `bin/` (it is not part of the repository). Tests: `npm test`. Website checks: `node scripts/check-site.js`.

### Android

With JDK 17 and Android SDK 34, run `gradlew.bat :app:assembleDebug` on Windows or `./gradlew :app:assembleDebug` on Linux from the `android` directory. The debug build installs as Music Island Preview (`com.luviel.musicisland.preview`) alongside the official app. It has separate settings, permissions and device pairings. To avoid two overlays, turn off the island in the app you aren't using.

For direct Android builds, put your own `DiscordSocialSdk-1.11.25943.zip` beside `package.json` and run `gradlew.bat -PrequireDiscordSdk=true :app:assembleRelease` from `android` with NDK 27.2.12479018 and CMake 3.22.1. Builds without the archive and flag support forwarding via PC. Keep the SDK and the extracted AAR out of Git.

<details>
<summary><b>Architecture</b></summary>

Each service is a **provider** made of two parts:

```
providers/<id>.js        main process: network, tokens, system access
src/providers/<id>.js    interface: playback, queue, controls
```

The contract is described in `src/providers/registry.js`. A provider lists its abilities in `caps`; a disabled function simply isn't shown and nothing is imitated. To join the cross-service search add `search(host, query)`, and `open(host, track, list)` to play a result.

```
.
├── main.js                  window, tray, settings, VPN, dragging, screen limits
├── tunnel.js                hysteria2 launcher for VPN mode
├── updater.js               new-release check on GitHub
├── preload.js               bridge between window and main process
├── providers/               main-process providers (+ SMTC bridge in PowerShell)
├── native/spotify-host/     Spotify web player on WebView2 (C#, .NET Framework 4.8)
├── src/                     island interface (app.js, search.js, audio-fx.js, providers/)
├── android/                 Android app sharing the interface in src/
├── server/                  Connect server for device groups
├── docs/                    GitHub Pages site (built by scripts/build-site.js)
├── promo/                   demo recording tools and publication drafts
├── scripts/                 site build and checks
└── tests/                   logic tests (npm test)
```

</details>

## 🤝 Contributing

Bug reports and ideas are welcome in **[Issues](https://github.com/luviel19/Music_Island/issues)**. Pull requests are welcome too: read [CONTRIBUTING.md](CONTRIBUTING.md) first (run `npm test`, keep changes focused, don't add features that can't be verified).

**[luviel19](https://github.com/luviel19)** · [MIT License](LICENSE) · [CI](https://github.com/luviel19/Music_Island/actions/workflows/ci.yml)

## 📜 Disclaimer

Independent project, not affiliated with or endorsed by Spotify, Yandex, YouTube, SoundCloud or other mentioned services. All trademarks belong to their owners. Use the app with your own accounts and for personal purposes.
