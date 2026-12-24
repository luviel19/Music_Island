// Build the static pages and both README download blocks. Offline by default.
// After publishing, run node scripts/build-site.js --refresh to point at the new public assets.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ownerRepo = 'luviel19/Music_Island';
const SITE = 'https://luviel19.github.io/Music_Island/';
const REPO = 'https://github.com/' + ownerRepo;
const root = path.join(__dirname, '..');
const docs = path.join(root, 'docs');
const manifest = path.join(__dirname, 'site-release.json');
const names = v => [`Music-Island-Setup-${v}.exe`, `Music-Island-Android-${v}.apk`];

// A new package.json can reach main before its signed APK exists. Keep both
// buttons on the same published release until GitHub has the complete pair.
if (process.argv.includes('--refresh')) {
  const result = JSON.parse(execFileSync('gh', ['api', `repos/${ownerRepo}/releases/latest`], { encoding: 'utf8' }));
  const version = result.tag_name.slice(1);
  if (result.draft || result.prerelease || !/^v\d+\.\d+\.\d+$/.test(result.tag_name)) throw Error('Expected a stable release');
  const bytes = names(version).map(name => {
    const file = result.assets.find(a => a.name === name && a.state === 'uploaded');
    if (!file?.size) throw Error('Missing release file ' + name);
    return file.size;
  });
  fs.writeFileSync(manifest, JSON.stringify({ version, bytes }, null, 2) + '\n');
}
const { version: VERSION, bytes } = JSON.parse(fs.readFileSync(manifest, 'utf8'));
const release = REPO + '/releases/tag/v' + VERSION;
const files = names(VERSION).map(name => REPO + '/releases/download/v' + VERSION + '/' + name);
const T = {
  en: {
    lang: 'en', url: SITE, base: '', otherHref: 'ru/', label: 'RU', ogLocale: 'en_US',
    title: 'Music Island — floating music player for Windows and Android',
    desc: 'Control music from a floating island on Windows and Android. Link your PC and phone, follow karaoke lyrics, see shared stats and share music on Discord.',
    nav: ['Features', 'Services', 'Gallery', 'FAQ', 'Download'],
    lead: 'A floating music player for Windows and Android. Listen together in a room, control your PC from your phone and see your listening time across devices.',
    free: 'Free and open source', download: 'Download', notes: 'Release notes and SHA-256', guide: 'Installation guide',
    preview: 'The floating Windows player and the Android app playing Night Drive',
    galH: 'One song, two screens', galSub: 'Explore the Russian-language interface with sample tracks and listening data.',
    gallery: [
      ['Remote', 'Control either player', 'Pick your PC from your phone or your phone from your PC. Adjust the volume, skip a song or continue the current track on another device that has access to it.', 'The remote panel with four devices and playback controls'],
      ['Stats', '5 h + 2 h = 7 h', 'See listening time, plays and skips across your group. The summary includes listening from before you paired the devices. Your history and top artists stay on each device.', 'Seven hours in total, split between the PC and the phone'],
      ['Karaoke', 'Jump straight to the chorus', 'Follow the highlighted words, adjust the font size or tap a synced line to jump to it. When only line timings are available, the player estimates the timing of each word.', 'Full-screen Android lyrics with the current word highlighted'],
      ['Desktop', 'A player above your windows', 'Hover to expand the island. Click the waveform to seek, switch songs and check the queue. Drag the island to an edge or pin it in place.', 'Desktop demonstration with sample tracks'],
    ],
    connect: 'Pairing instructions', demo: 'Play the desktop demo',
    featH: 'While you listen',
    feats: [
      ['Connect', 'Link up to 12 PCs and phones over the internet. Groups and shared stats need updated apps and an updated Connect server. Local Wi-Fi supports one pair without a server.'],
      ['Discord Rich Presence', 'Show friends what’s playing. Pause a song and the timer stops at your position. Friends can download Music Island or open the track when it has a public link.'],
      ['Windows shortcuts', 'Assign A, Shift+A or a button on a compatible wheel or gamepad. Choose the command from a list that opens inside the island.'],
      ['Search', 'Search Yandex Music, SoundCloud and YouTube at once. Matching tracks share a row so you can choose the service.'],
      ['Sound and colour', 'The waveform and background pick up colours from the cover. Adjust the 10-band equalizer for Yandex Music and SoundCloud.'],
      ['Playback', 'Pause when headphones disconnect, customize double-clicks and see the next song eight seconds before it starts when a queue is available.'],
    ],
    svcH: 'Supported services', svcSub: 'This table covers Windows. Android uses system media controls for the Spotify app.',
    cols: ['Feature', 'Spotify', 'Yandex Music', 'YouTube', 'SoundCloud', 'System player'],
    rows: ['Play, pause, skip and seek', 'Artwork and progress', 'Queue', 'Volume', 'Like', 'Shuffle', '10-band equalizer', 'Search'],
    key: ['Available', 'Limited', 'Unavailable'],
    legend: 'Spotify search opens the web player. Yandex Music shuffle applies to Favorites. SoundCloud likes require sign-in.',
    dlH: 'Install Music Island', versions: 'All releases', help: 'Set up Connect',
    steps: [
      'Close Music Island if it’s running, open the installer and choose a folder. Use the tray icon for settings. Windows SmartScreen may warn because the installer is unsigned.',
      'Open the signed APK on your phone. Allow the island to appear over other apps. Notification access lets you control other players. The accessibility service enables taps near the camera.',
    ],
    trust: 'Compare your download’s SHA-256 with the value in the release notes.',
    faqH: 'Frequently asked questions',
    faq: [
      ['Is Music Island free?', 'Yes. Music Island is open source under the MIT license. Streaming services set their own account, subscription and advertising terms.'],
      ['How can I listen with friends?', 'Open “Комната” and share the six-digit code with up to 11 listeners. The host can offer the role to a listener using “Передать роль”. Each player needs access to the same track on Yandex Music, YouTube or SoundCloud. Use Music Island and Connect 0.3.7 or later.'],
      ['How do I pair more than two devices?', 'In the remote panel, choose the internet option. Show a code on one player and enter the eight digits on the other. Compare the four verification digits before confirming. Use “Добавить устройство” on a linked player to add the next device.'],
      ['Which data is shared for statistics?', 'Each device sends numeric summaries for up to 4,000 recent history entries. Simultaneous playback counts on each device. Turning shared stats off removes that device’s figures on the next sync. Remote control separately transmits current playback information.'],
      ['Do I need Spotify Premium?', 'Free and Premium both work in the official Spotify web player on Windows using Microsoft Edge WebView2. Ads play as usual on Free. The island has no Spotify like, shuffle or equalizer controls.'],
      ['How does Yandex Music work?', 'Sign in with an OAuth token to access My Wave, Favorites and the queue. On Windows the token is encrypted on your PC. The integration uses an unofficial API that may change.'],
      ['Can I share music in Discord from my phone?', 'Yes. In the player settings, enable music sharing and choose Discord on your phone or a paired PC. For forwarding through a PC, turn on sharing on both devices.'],
      ['What if SoundCloud or YouTube won’t open?', 'On Windows, check the VPN or proxy option in the tray menu. It applies to SoundCloud and YouTube only.'],
    ],
    foot: ['Made by', 'Source code', 'Report an issue', 'MIT License', 'Music Island is independent of Spotify, Yandex, YouTube and SoundCloud.'],
  },
  ru: {
    lang: 'ru', url: SITE + 'ru/', base: '../', otherHref: '../', label: 'EN', ogLocale: 'ru_RU',
    title: 'Music Island — плавающий музыкальный плеер для Windows и Android',
    desc: 'Управляйте музыкой на ПК с телефона и наоборот. Скачайте Music Island для Windows и Android с караоке, общей статистикой и статусом в Discord.',
    nav: ['Возможности', 'Сервисы', 'Галерея', 'Вопросы', 'Скачать'],
    lead: 'Плавающий плеер для Windows и Android. Слушайте музыку в комнате с друзьями, управляйте ПК с телефона и смотрите общее время прослушивания.',
    free: 'Бесплатно, с открытым кодом', download: 'Скачать', notes: 'Что нового и SHA-256', guide: 'Как установить',
    preview: 'Плеер на рабочем столе Windows и на телефоне с Android показывает трек Night Drive',
    galH: 'Один трек на двух экранах', galSub: 'Так выглядит приложение на ПК и телефоне. Для снимков мы использовали демонстрационные треки и статистику.',
    gallery: [
      ['Пульт', 'Управляйте музыкой с любого устройства', 'Выберите на телефоне свой ПК или на ПК свой телефон. Меняйте громкость, переключайте песни или продолжите слушать на другом устройстве, если на нём доступен трек.', 'Пульт с четырьмя устройствами и кнопками управления музыкой'],
      ['Итоги', '5 ч + 2 ч = 7 ч', 'Пять часов на телефоне и два на ПК попадут в общий итог. Плеер также учитывает прослушивания и пропуски из истории до привязки устройств. История и рейтинги исполнителей остаются на каждом устройстве.', 'Семь часов прослушивания с разбивкой по устройствам'],
      ['Караоке', 'Сразу к припеву', 'Следите за подсветкой слов, меняйте размер шрифта и нажимайте на строку, чтобы перейти к ней. Если в тексте есть только время начала строк, плеер рассчитывает подсветку слов приблизительно.', 'Караоке на весь экран телефона с подсветкой текущего слова'],
      ['Остров', 'Плеер поверх окон', 'Наведите курсор, чтобы раскрыть остров. Нажмите на волну для перемотки, смените трек или загляните в очередь. Перетащите остров к краю экрана и закрепите на месте.', 'Демонстрация острова на ПК с тестовыми треками'],
    ],
    connect: 'Как связать устройства', demo: 'Посмотреть демонстрацию',
    featH: 'Во время прослушивания',
    feats: [
      ['Connect', 'Свяжите до 12 компьютеров и телефонов через интернет. Для групп и общей статистики нужны обновлённые приложения и сервер Connect. По Wi-Fi можно связать одну пару без сервера.'],
      ['Статус в Discord', 'В профиле видно, что играет. На паузе таймер останавливается и появляется статус «На паузе». Друзья могут скачать Music Island и открыть трек, если у него есть публичная ссылка.'],
      ['Горячие клавиши Windows', 'Назначьте A, Shift+A или кнопку совместимого руля или геймпада. Список действий раскрывается внутри острова.'],
      ['Поиск', 'Ищите одновременно в Яндекс Музыке, SoundCloud и YouTube. Если песня есть в нескольких сервисах, выберите нужный прямо в строке трека.'],
      ['Звук и цвет', 'Цвета волны и фона подстраиваются под обложку. Для Яндекс Музыки и SoundCloud есть эквалайзер на 10 полос.'],
      ['Воспроизведение', 'Настройте паузу при отключении наушников и действие по двойному щелчку. Если есть очередь, за восемь секунд до конца плеер покажет следующий трек.'],
    ],
    svcH: 'Поддерживаемые сервисы', svcSub: 'В таблице показаны функции для Windows. На Android приложением Spotify можно управлять через системный плеер.',
    cols: ['Функция', 'Spotify', 'Яндекс Музыка', 'YouTube', 'SoundCloud', 'Системный плеер'],
    rows: ['Пауза, переключение и перемотка', 'Обложка и прогресс', 'Очередь', 'Громкость', 'Лайк', 'Перемешивание', 'Эквалайзер на 10 полос', 'Поиск'],
    key: ['Доступно', 'С ограничениями', 'Недоступно'],
    legend: 'Поиск Spotify открывает веб-плеер. В Яндекс Музыке перемешивание работает в «Избранном». Для лайков в SoundCloud нужен вход.',
    dlH: 'Установка Music Island', versions: 'Все версии', help: 'Настройка Connect',
    steps: [
      'Закройте Music Island, если плеер уже запущен. Откройте установщик и выберите папку. Настройки доступны в трее. У установщика нет цифровой подписи, поэтому SmartScreen может показать предупреждение.',
      'Откройте подписанный APK на телефоне. Разрешите показ поверх других окон. Доступ к уведомлениям нужен для управления сторонними плеерами, а служба специальных возможностей позволяет нажимать на остров рядом с камерой.',
    ],
    trust: 'Сверьте SHA-256 загруженного файла со значением в описании релиза.',
    faqH: 'Вопросы и ответы',
    faq: [
      ['Music Island бесплатный?', 'Да. Код Music Island открыт по лицензии MIT. У музыкальных сервисов свои условия подписки, входа и показа рекламы.'],
      ['Как слушать музыку вместе с друзьями?', 'Создайте комнату во вкладке «Комната» и поделитесь шестизначным кодом с друзьями. Войти могут до 11 слушателей. Чтобы сменить ведущего, нажмите «Передать роль» рядом с именем и дождитесь согласия. Каждому нужен доступ к треку в том же сервисе — Яндекс Музыке, YouTube или SoundCloud. Понадобятся приложения и Connect версии 0.3.7 или новее.'],
      ['Как подключить больше двух устройств?', 'В «Пульте» выберите «Через интернет». Покажите код на одном устройстве и введите восемь цифр на другом. Сравните четыре контрольные цифры и подтвердите привязку. Для следующего подключения нажмите «Добавить устройство» на уже связанном плеере.'],
      ['Какие данные передаются для статистики?', 'Каждый плеер отправляет числовые итоги по последним 4 000 записей истории. Если музыка играет одновременно на двух устройствах, учитывается время каждого. Отключите общие итоги, и при следующей синхронизации данные этого устройства удалятся с сервера. Для работы пульта отдельно передаются сведения о текущем воспроизведении.'],
      ['Нужен ли Spotify Premium?', 'На Windows работают Free и Premium через официальный веб-плеер Spotify в Microsoft Edge WebView2. В Free остаётся реклама. Для Spotify в острове недоступны лайки, перемешивание и эквалайзер.'],
      ['Как подключить Яндекс Музыку?', 'Войдите с помощью OAuth-токена, чтобы открыть «Мою волну», «Избранное» и очередь. На компьютере токен хранится в зашифрованном виде. Интеграция использует неофициальный API, который может измениться.'],
      ['Можно показывать музыку в Discord с телефона?', 'Да. В разделе «Плеер» включите показ музыки и выберите Discord на телефоне или на связанном ПК. Для передачи через компьютер включите показ на обоих устройствах.'],
      ['Что делать, если SoundCloud или YouTube не открываются?', 'На Windows проверьте настройки VPN или прокси в меню трея. Они действуют только для SoundCloud и YouTube.'],
    ],
    foot: ['Автор', 'Исходный код', 'Сообщить об ошибке', 'Лицензия MIT', 'Music Island — независимый проект. Все торговые марки принадлежат их владельцам.'],
  },
};

const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const systems = ['Windows', 'Android'];
const minimum = ['10/11 x64', '8.0+'];
const formats = ['EXE', 'APK'];
const platforms = {
  "windows": "<path fill=\"currentColor\" d=\"M1 1h10v10H1zm12 0h10v10H13zM1 13h10v10H1zm12 0h10v10H13z\"/>",
  "android": "<path stroke=\"currentColor\" stroke-width=\"1.25\" stroke-linecap=\"round\" d=\"M7.5 9 5 4.5M16.5 9 19 4.5\"/><path fill=\"currentColor\" fill-rule=\"evenodd\" d=\"M.6 18.5a11.4 11.4 0 0 1 22.8 0zm6.2-3.4a1.05 1.05 0 1 0 0-2.1 1.05 1.05 0 0 0 0 2.1zm10.4 0a1.05 1.05 0 1 0 0-2.1 1.05 1.05 0 0 0 0 2.1z\"/>"
};
const arrow = '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>';

function writeDownloads(t) {
  const file = path.join(root, t.lang === 'ru' ? 'README.ru.md' : 'README.md');
  const before = fs.readFileSync(file, 'utf8');
  const block = /<!-- downloads:start -->[\s\S]*?<!-- downloads:end -->/;
  if (!block.test(before)) throw Error('Missing download block in ' + file);
  const buttons = files.map((url, i) =>
    `<a href="${url}"><img src="assets/${systems[i].toLowerCase()}.svg" width="216" alt="${t.download} · ${systems[i]} ${minimum[i]} (${formats[i]})"></a>`);
  const after = before.replace(block, `<!-- downloads:start -->

**${t.download} Music Island ${VERSION}** · [${t.notes}](${release})

${buttons.join('\n&nbsp;\n')}

<!-- downloads:end -->`.replace(/\n/g, before.includes('\r\n') ? '\r\n' : '\n'));
  if (after !== before) fs.writeFileSync(file, after);
}

function button(t, i) {
  const size = (bytes[i] / 1048576).toFixed(1).replace(/\.0$/, '').replace('.', t.lang === 'ru' ? ',' : '.');
  return `<a class="get platform-${i}" href="${files[i]}" data-platform="${i}">
    <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24">${platforms[systems[i].toLowerCase()]}</svg>
    <span><span class="sr">${t.download} </span>${systems[i]}<small>${minimum[i]} · ${formats[i]} · <span class="size">${size} MiB</span></small></span>${arrow}
  </a>`;
}
const screens = ['remote', 'stats', 'lyrics', 'desktop'];
const services = ['yyyyy', 'yyyyy', 'yyyyn', 'yyyyn', 'nynpn', 'npnnn', 'nynyn', 'pyyyn'];
const icons = [
  'M14 15H3V4h15v3M5 19h8m-4-4v4M16 10h6v11h-6z',
  'M9 17H6l-4 4V4h20v13H9M8 9v3m4-5v7m4-5v3',
  'M2 5h20v14H2zM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M7 15h10',
  'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6',
  'M3 9v6m4-9v12m5-15v18m5-14v10m4-8v6',
  'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zm-11-3 5 3-5 3z',
];
function page(l) {
  const t = T[l], b = t.base;
  const server = REPO + '/blob/main/server/README.ru.md';
  const mark = c => {
    const i = 'ypn'.indexOf(c);
    return `<span class="${c}" aria-hidden="true">${'✓◐—'[i]}</span><span class="sr">${t.key[i]}</span>`;
  };
  const ld = [{
    '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Music Island',
    description: t.desc, applicationCategory: 'MultimediaApplication',
    operatingSystem: ['Windows 10 x64', 'Windows 11 x64', 'Android 8.0+'],
    softwareVersion: VERSION, license: 'https://opensource.org/licenses/MIT', isAccessibleForFree: true,
    url: t.url, downloadUrl: files, image: SITE + 'og-image.png',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    author: { '@type': 'Person', name: 'luviel19', url: 'https://github.com/luviel19' },
    codeRepository: REPO, inLanguage: 'ru',
  }, {
    '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: l,
    mainEntity: t.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  }];
  return `<!doctype html>
<html lang="${t.lang}">
<head>
<meta charset="utf-8">
${l === 'en' ? '<meta name="yandex-verification" content="675cafb80569a0b0" />\n' : ''}<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(t.title)}</title>
<meta name="description" content="${esc(t.desc)}">
<link rel="canonical" href="${t.url}">
<link rel="alternate" hreflang="en" href="${SITE}">
<link rel="alternate" hreflang="ru" href="${SITE}ru/">
<link rel="alternate" hreflang="x-default" href="${SITE}">
<meta name="theme-color" content="#0b0914">
<meta name="author" content="luviel19">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Music Island">
<meta property="og:title" content="${esc(t.title)}">
<meta property="og:description" content="${esc(t.desc)}">
<meta property="og:url" content="${t.url}">
<meta property="og:locale" content="${t.ogLocale}">
<meta property="og:image" content="${SITE}og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(t.preview)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(t.title)}">
<meta name="twitter:description" content="${esc(t.desc)}">
<meta name="twitter:image" content="${SITE}og-image.png">
<link rel="icon" href="${b}favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="48x48" href="${b}favicon-48.png">
<link rel="apple-touch-icon" href="${b}apple-touch-icon.png">
<link rel="stylesheet" href="${b}style.css">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
</head>
<body>
<a class="skip" href="#main">${l === 'ru' ? 'К содержимому' : 'Skip to content'}</a>
<header><div class="wrap top">
  <a class="brand" href="./"><img src="${b}apple-touch-icon.png" width="38" height="38" alt=""> Music Island</a>
  <nav aria-label="${l === 'ru' ? 'Разделы' : 'Sections'}">
    <a href="#gallery">${t.nav[2]}</a><a href="#features">${t.nav[0]}</a><a href="#services">${t.nav[1]}</a><a href="#faq">${t.nav[3]}</a><a href="#download">${t.nav[4]}</a>
  </nav>
  <div class="links"><a href="${REPO}">GitHub ↗</a>
    <a class="lang" href="${t.otherHref}" hreflang="${t.label.toLowerCase()}" lang="${t.label.toLowerCase()}">${t.label}</a>
  </div>
</div></header>
<main id="main">
<section class="hero wrap" aria-labelledby="h1">
  <div class="intro">
    <p class="eyebrow"><a class="release" href="${release}">v<span class="ver">${VERSION}</span></a> ${t.free}</p>
    <h1 id="h1">Music <span>Island</span></h1>
    <p class="lead">${t.lead}</p>
    <div class="buttons">${button(t, 0)}${button(t, 1)}</div>
    <div class="minor"><a class="release" href="${release}">${t.notes} ↗</a><a href="#download">${t.guide} ↓</a></div>
  </div>
  <div class="art" role="img" aria-label="${esc(t.preview)}">
    <div class="phone"><img src="${b}phone.webp" alt="" width="720" height="1600"></div>
    <img class="player" src="${b}player.webp" alt="" width="920" height="396">
  </div>
</section>
<div class="wrap">
<section id="gallery" aria-labelledby="gal-h">
  <h2 id="gal-h">${t.galH}</h2><p class="sub">${t.galSub}</p>
  <div class="showcase" role="group" aria-labelledby="gal-h">
    ${screens.map((s, i) => `<input class="sr" type="radio" name="screen" id="view-${s}"${i === 0 ? ' checked' : ''}><label for="view-${s}">${t.gallery[i][0]}</label>`).join('\n    ')}
    ${t.gallery.map(([, title, body, alt], i) => `<figure class="${screens[i]}">
      <div class="screen">${i === 3 ? `<video controls playsinline muted preload="none" poster="${b}shot-expanded.png" aria-label="${esc(alt)}" src="${b}promo.mp4"></video>` :
        `<img loading="lazy" src="${b}${screens[i]}.webp" width="${i === 2 ? 720 : 920}" height="${i === 2 ? 1600 : 968}" alt="${esc(alt)}">`}</div>
      <figcaption><h3>${title}</h3><p>${body}</p>
        ${i < 2 ? `<a href="${server}">${t.connect} ↗</a>` : `<a href="${b}${i === 2 ? 'lyrics.webp' : 'promo.gif'}">${i === 2 ? (l === 'ru' ? 'Открыть снимок' : 'View screenshot') : t.demo} ↗</a>`}
      </figcaption>
    </figure>`).join('\n    ')}
  </div>
</section>

<section id="features" aria-labelledby="feat-h">
  <h2 id="feat-h">${t.featH}</h2>
  <div class="grid">${t.feats.map(([title, body], i) => `<article>
    <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[i]}"/></svg>
    <h3>${title}</h3><p>${body}</p></article>`).join('\n  ')}</div>
</section>

<section id="services" aria-labelledby="svc-h">
  <h2 id="svc-h">${t.svcH}</h2><p class="sub">${t.svcSub}</p>
  <div class="tablewrap" tabindex="0" role="region" aria-labelledby="svc-h">
    <table><thead><tr>${t.cols.map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead>
    <tbody>${services.map((row, i) => `<tr><th scope="row">${t.rows[i]}</th>${[...row].map(c => `<td>${mark(c)}</td>`).join('')}</tr>`).join('\n    ')}</tbody></table>
  </div>
  <p class="key">${t.key.map((label, i) => `<span><b class="${'ypn'[i]}" aria-hidden="true">${'✓◐—'[i]}</b> ${label}</span>`).join('')}</p>
  <p class="caption">${t.legend}</p>
</section>

<section id="download" aria-labelledby="dl-h">
  <h2 id="dl-h">${t.dlH} <span class="ver">${VERSION}</span></h2>
  <div class="steps">${t.steps.map((text, i) => `<div>${button(t, i)}<p>${text}</p></div>`).join('')}</div>
  <p class="caption">${t.trust}</p>
  <div class="minor"><a class="release" href="${release}">${t.notes} ↗</a><a href="${REPO}/releases">${t.versions} ↗</a><a href="${server}">${t.help} ↗</a></div>
</section>
<section id="faq" aria-labelledby="faq-h">
  <h2 id="faq-h">${t.faqH}</h2>
  ${t.faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('\n  ')}
</section>
</div>
</main>
<footer><div class="wrap">
  <div class="minor"><span>${t.foot[0]} <a href="https://github.com/luviel19">luviel19</a></span><a href="${REPO}">${t.foot[1]}</a><a href="${REPO}/issues">${t.foot[2]}</a><a href="${REPO}/blob/main/LICENSE">${t.foot[3]}</a></div>
  <p>${t.foot[4]}</p>
</div></footer>
<script src="${b}site.js" defer></script>
</body>
</html>
`;
}

for (const t of Object.values(T)) writeDownloads(t);
fs.mkdirSync(path.join(docs, 'ru'), { recursive: true });
fs.writeFileSync(path.join(docs, 'index.html'), page('en'));
fs.writeFileSync(path.join(docs, 'ru', 'index.html'), page('ru'));
fs.writeFileSync(path.join(docs, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url><loc>${SITE}</loc><xhtml:link rel="alternate" hreflang="en" href="${SITE}"/><xhtml:link rel="alternate" hreflang="ru" href="${SITE}ru/"/></url>
  <url><loc>${SITE}ru/</loc><xhtml:link rel="alternate" hreflang="en" href="${SITE}"/><xhtml:link rel="alternate" hreflang="ru" href="${SITE}ru/"/></url>
</urlset>
`);
fs.writeFileSync(path.join(docs, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);
fs.writeFileSync(path.join(docs, '.nojekyll'), '');
fs.rmSync(path.join(docs, 'icon.png'), { force: true });
console.log('site built');
