'use strict';

const demo = document.querySelector('video');
document.querySelector('.showcase').addEventListener('change', () => demo.pause());

// The static links stay usable if GitHub is offline, rate-limited or mid-release.
async function updateDownloads() {
  const response = await fetch('https://api.github.com/repos/luviel19/Music_Island/releases/latest');
  if (!response.ok) return;
  const { tag_name: tag, assets, draft, prerelease } = await response.json();
  if (draft || prerelease || !/^v\d+\.\d+\.\d+$/.test(tag)) return;
  const version = tag.slice(1);
  const names = [`Music-Island-Setup-${version}.exe`, `Music-Island-Android-${version}.apk`];
  const pair = names.map(name => assets.find(a => a.name === name && a.state === 'uploaded' && a.size > 0));
  if (!pair.every(Boolean)) return;

  const base = 'https://github.com/luviel19/Music_Island/releases/';
  const format = new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 1 });
  for (const link of document.querySelectorAll('[data-platform]')) {
    const file = pair[link.dataset.platform];
    link.href = base + 'download/' + tag + '/' + file.name;
    link.querySelector('.size').textContent = format.format(file.size / 1048576) + ' MiB';
  }
  for (const a of document.querySelectorAll('.release')) a.href = base + 'tag/' + tag;
  for (const span of document.querySelectorAll('.ver')) span.textContent = version;
}
updateDownloads().catch(() => {});
