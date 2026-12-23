const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

module.exports = async function buildAudioWatch({ electronPlatformName }) {
  const appDir = path.resolve(__dirname, '..');
  if (electronPlatformName !== 'win32') return;
  const compiler = path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  const output = path.join(appDir, 'bin', 'AudioWatch.exe');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  execFileSync(compiler, ['/nologo', '/target:exe', '/platform:x64', '/codepage:65001', '/optimize+',
    '/out:' + output, path.join(appDir, 'native', 'AudioWatch.cs')], { windowsHide: true, stdio: 'inherit' });
};
