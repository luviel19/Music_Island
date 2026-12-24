// Проверка сайта (docs/): локальные ссылки и картинки существуют, есть обязательные мета-теги, JSON-LD корректен.
// Запуск: node scripts/check-site.js (код выхода 1 при ошибках)
const fs = require('fs');
const path = require('path');

const docs = path.join(__dirname, '..', 'docs');
const SITE = 'https://luviel19.github.io/Music_Island/';
const pages = ['index.html', 'ru/index.html'];
const errors = [];
const err = (m) => errors.push(m);
const {version, bytes} = require('./site-release.json');
const releases = 'https://github.com/luviel19/Music_Island/releases/';
const downloads = ['Setup-' + version + '.exe', 'Android-' + version + '.apk']
  .map(name => releases + 'download/v' + version + '/Music-Island-' + name);
if (!/^\d+\.\d+\.\d+$/.test(version) || bytes.length !== 2 || bytes.some(n => !Number.isSafeInteger(n) || n <= 0))
  err('Некорректная версия релиза или размеры файлов');

function checkDownloads(file, content, count) {
  const links = Array.from(content.matchAll(/href="([^"]+\.(?:apk|exe))"/g), m => m[1]);
  if (links.length !== count * downloads.length || downloads.some(u => links.filter(v => v === u).length !== count))
    err(`${file}: проверьте ссылки на EXE и APK версии ${version}`);
  if (!content.includes(releases + 'tag/v' + version)) err(`${file}: нет ссылки на описание релиза`);
}

for (const name of ['README.md', 'README.ru.md']) {
  const text = fs.readFileSync(path.join(docs, '..', name), 'utf8');
  checkDownloads(name, text, 1);
  for (const [, src] of text.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g))
    if (!/^https?:/.test(src) && !fs.existsSync(path.join(docs, '..', src))) err(`${name}: нет ${src}`);
}

for (const p of pages) {
  const file = path.join(docs, p);
  if (!fs.existsSync(file)) { err(`${p}: нет файла`); continue; }
  const html = fs.readFileSync(file, 'utf8');
  checkDownloads(p, html, 2);
  const dir = path.dirname(file);
  const need = ['<title>', 'name="description"', 'rel="canonical"', 'property="og:title"', 'property="og:image"', 'name="twitter:card"', 'hreflang="en"', 'hreflang="ru"', 'rel="icon"', 'application/ld+json', '<h1'];
  for (const n of need) if (!html.includes(n)) err(`${p}: нет ${n}`);
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  if (title.length > 80) err(`${p}: title длиннее 80 символов (${title.length})`);
  const desc = (html.match(/name="description" content="([^"]*)"/) || [])[1] || '';
  if (desc.length < 70 || desc.length > 200) err(`${p}: description ${desc.length} символов`);
  if ((html.match(/<h1[\s>]/g) || []).length !== 1) err(`${p}: должен быть ровно один h1`);
  for (const m of html.matchAll(/<img\b[^>]*>/g)) if (!/\balt="/.test(m[0])) err(`${p}: img без alt: ${m[0].slice(0, 60)}`);
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const app = JSON.parse(m[1]).find(item => item['@type'] === 'SoftwareApplication');
      if (app?.softwareVersion !== version || !downloads.every(u => app.downloadUrl.includes(u)) ||
          !['Windows', 'Android'].every(os => app.operatingSystem.some(s => s.startsWith(os))))
        err(`${p}: проверьте платформы, версию и загрузки в JSON-LD`);
    } catch (e) { err(`${p}: JSON-LD не разбирается: ${e.message}`); }
  }
  for (const m of html.matchAll(/(?:href|src|poster)="([^"#]+)(?:#[^"]*)?"/g)) {
    const u = m[1];
    if (/^(https?:|mailto:|data:)/.test(u)) {
      if (u.startsWith(SITE)) { const rel = u.slice(SITE.length) || 'index.html'; if (!fs.existsSync(path.join(docs, rel.endsWith('/') ? rel + 'index.html' : rel))) err(`${p}: нет файла для ${u}`); }
      continue;
    }
    const target = path.join(dir, u.endsWith('/') ? u + 'index.html' : u);
    if (!fs.existsSync(target)) err(`${p}: битая ссылка ${u}`);
  }
  for (const m of html.matchAll(/href="#([^"]+)"/g)) if (m[1] && !html.includes(`id="${m[1]}"`)) err(`${p}: нет якоря #${m[1]}`);
}
for (const f of ['sitemap.xml', 'robots.txt', '.nojekyll', 'style.css', 'site.js', 'waves.svg', 'og-image.png', 'favicon.ico']) if (!fs.existsSync(path.join(docs, f))) err(`docs/${f}: нет файла`);
const sm = fs.existsSync(path.join(docs, 'sitemap.xml')) ? fs.readFileSync(path.join(docs, 'sitemap.xml'), 'utf8') : '';
for (const m of sm.matchAll(/<loc>([^<]+)<\/loc>/g)) {
  const rel = m[1].slice(SITE.length) || 'index.html';
  if (!m[1].startsWith(SITE) || !fs.existsSync(path.join(docs, rel.endsWith('/') ? rel + 'index.html' : rel))) err(`sitemap: ${m[1]} не соответствует файлу`);
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('site ok');
