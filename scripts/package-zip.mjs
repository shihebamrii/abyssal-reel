import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const RELEASE_DIR = path.resolve(process.cwd(), 'release');
const zipName = process.argv[2] || 'abyssal-reel-youtube-playables.zip';
const ZIP_PATH = path.join(RELEASE_DIR, zipName);

if (!fs.existsSync(DIST_DIR)) {
  console.error('ERROR: dist/ not found.');
  process.exit(1);
}

fs.mkdirSync(RELEASE_DIR, { recursive: true });
if (fs.existsSync(ZIP_PATH)) {
  fs.unlinkSync(ZIP_PATH);
}

const pyScript = `
import os, zipfile, sys
dist_dir = sys.argv[1]
zip_path = sys.argv[2]
with zipfile.ZipFile(zip_path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for root, _, files in os.walk(dist_dir):
        for file in sorted(files):
            full_path = os.path.join(root, file)
            rel_path = os.path.relpath(full_path, dist_dir).replace(os.sep, '/')
            zf.write(full_path, rel_path)
print('Packaged:', zip_path)
`;

execFileSync('python', ['-c', pyScript, DIST_DIR, ZIP_PATH], { stdio: 'inherit' });
const sizeKiB = (fs.statSync(ZIP_PATH).size / 1024).toFixed(2);
console.log(`ZIP ready: ${path.relative(process.cwd(), ZIP_PATH)} (${sizeKiB} KiB)`);
