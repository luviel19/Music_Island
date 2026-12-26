# Contributing / Участие

Thanks for your interest! / Спасибо за интерес к проекту!

- **Bugs and ideas:** open an [Issue](https://github.com/luviel19/Music_Island/issues). For Spotify problems attach the diagnostics from the tray menu (it has no cookies or tokens). Never post tokens, cookies or VPN links.
- **Pull requests:** keep them focused. Run `npm test` and `node scripts/check-site.js` before sending. If you change `scripts/build-site.js`, run `node scripts/build-site.js` and commit the regenerated `docs/`.
- **Honesty rule:** the island shows only functions that really work (`caps` in a provider). Do not add imitated buttons or claims in the docs that the code does not back up.
- **Not accepted:** private or unofficial Spotify endpoints, cookie/token extraction from other browsers, ad blocking, DRM/TLS bypass.
- **Setup:** Windows 10/11, Node.js 20+, `npm install`, `npm run build:spotify`, `npm start`.

Commits: short imperative messages in English or Russian. / Сообщения коммитов: короткие, по делу, на английском или русском.

## Signed Android test builds

In the original repository, run **Actions → Music Island Release → Run workflow** on `main`. Enter the version from `package.json` and choose `signed-test`. The workflow runs tests, builds the full Android app and checks the package ID, version, alignment and signing certificate. Download the `android-signed-test` artifact within one day. The workflow skips the Windows and Connect archives and leaves releases and tags unchanged.

The APK uses the production package ID and signing key. It updates the main installation and shares its data. Increment `versionCode` for the next update. Use `:app:assembleDebug` for a separate installation. The public repository's Actions artifacts can be downloaded by other readers.

## Website and downloads

Run `node scripts/build-site.js` to regenerate the site and download blocks in both READMEs offline. After publishing a stable release, run `node scripts/build-site.js --refresh` with GitHub CLI installed. This reads the latest public release and updates `scripts/site-release.json` only when both the installer and the APK are available. Run `node scripts/check-site.js` and commit the manifest, README files and generated pages together.
