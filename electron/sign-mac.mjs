// Apple Silicon refuses to start apps without a valid signature, and packaging breaks the one Electron ships with.
// On a Mac electron-builder signs by itself ("identity": "-"); elsewhere rcodesign writes the same ad-hoc signature.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

export default function sign({ electronPlatformName, appOutDir, packager }) {
  if (electronPlatformName !== 'darwin' || process.platform === 'darwin') return;
  const app = path.join(appOutDir, `${packager.appInfo.productFilename}.app`);
  try { execFileSync('rcodesign', ['sign', app], { stdio: ['ignore', 'ignore', 'inherit'] }); }
  catch (e) {
    if (e.code !== 'ENOENT') throw e;
    throw new Error('Building the Mac app here needs rcodesign on the PATH: https://github.com/indygreg/apple-platform-rs/releases');
  }
}
