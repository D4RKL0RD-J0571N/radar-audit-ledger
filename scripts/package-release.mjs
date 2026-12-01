import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const version = pkg.version || '1.0.0';

const releaseDir = path.join(rootDir, 'release');
const distDir = path.join(rootDir, 'dist');
const distPortableDir = path.join(rootDir, 'dist-portable');
const publicDir = path.join(rootDir, 'public');

function run(cmd, extraEnv = {}) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
}

function createZip(sourceGlobOrDir, destZip) {
  if (fs.existsSync(destZip)) {
    fs.unlinkSync(destZip);
  }
  if (process.platform === 'win32') {
    const psCmd = `Compress-Archive -Path '${sourceGlobOrDir.replace(/'/g, "''")}' -DestinationPath '${destZip.replace(/'/g, "''")}' -Force`;
    execSync(`powershell -NoProfile -Command "${psCmd}"`, { cwd: rootDir, stdio: 'inherit' });
  } else {
    const isWildcard = sourceGlobOrDir.endsWith('*');
    const cleanPath = isWildcard ? path.dirname(sourceGlobOrDir) : sourceGlobOrDir;
    if (!isWildcard && fs.statSync(cleanPath).isFile()) {
      execSync(`cd "${path.dirname(cleanPath)}" && zip "${destZip}" "${path.basename(cleanPath)}"`, {
        stdio: 'inherit',
      });
    } else {
      execSync(`cd "${cleanPath}" && zip -r "${destZip}" .`, { stdio: 'inherit' });
    }
  }
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

console.log(`Packaging RADAR Audit & Ledger v${version}...`);

run('npm run lint');
run('npm test');
run('npx vite build --outDir dist-portable', { SINGLEFILE: 'true' });

fs.mkdirSync(publicDir, { recursive: true });
const builtSingleFile = path.join(distPortableDir, 'index.html');
const portableHtmlName = 'RADAR-Audit-Ledger-Portable.html';
const portableHtmlInDist = path.join(distPortableDir, portableHtmlName);
fs.copyFileSync(builtSingleFile, portableHtmlInDist);
fs.copyFileSync(builtSingleFile, path.join(publicDir, 'radar-portable.bin'));

// Build standard web app after radar-portable.bin is in public/
run('npm run build');

fs.rmSync(releaseDir, { recursive: true, force: true });
fs.mkdirSync(releaseDir, { recursive: true });

const portableHtmlDest = path.join(releaseDir, portableHtmlName);
fs.copyFileSync(portableHtmlInDist, portableHtmlDest);

const portableZipName = `RADAR-Audit-Ledger-v${version}-Portable.zip`;
const portableZipDest = path.join(releaseDir, portableZipName);
createZip(portableHtmlDest, portableZipDest);

const webZipName = `RADAR-Audit-Ledger-v${version}-Web.zip`;
const webZipDest = path.join(releaseDir, webZipName);
createZip(path.join(distDir, '*'), webZipDest);

const artifacts = [portableHtmlDest, portableZipDest, webZipDest];
const checksumLines = artifacts.map((file) => `${sha256File(file)}  ${path.basename(file)}`);
fs.writeFileSync(path.join(releaseDir, 'SHA256SUMS.txt'), checksumLines.join('\n') + '\n', 'utf8');

console.log('\nRelease artifacts created in release/:');
for (const line of checksumLines) {
  console.log(`  ${line}`);
}
