import fs from 'node:fs';
import path from 'node:path';

const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MAX_FILES = 8000;
const MAX_TOTAL_BYTES = 250 * 1024 * 1024;
const MAX_INITIAL_BYTES = 30 * 1024 * 1024;
const RECOMMENDED_INITIAL_BYTES = 15 * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES = 30 * 1024 * 1024;

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

if (!fs.existsSync(DIST_DIR)) {
  console.error('ERROR: dist/ does not exist. Run npm run build first.');
  process.exit(1);
}

const files = walkFiles(DIST_DIR);
const failures = [];
let totalBytes = 0;
let largestFile = { path: '', size: 0 };

for (const file of files) {
  const stat = fs.statSync(file);
  totalBytes += stat.size;
  if (stat.size > largestFile.size) {
    largestFile = { path: path.relative(DIST_DIR, file), size: stat.size };
  }
  if (stat.size >= MAX_SINGLE_FILE_BYTES) {
    failures.push(`File exceeds 30 MiB hard limit: ${path.relative(DIST_DIR, file)}`);
  }
  if (/\.(br|gz|unityweb)$/i.test(file)) {
    failures.push(`Pre-compressed double-compression risk file detected: ${path.relative(DIST_DIR, file)}`);
  }
}

if (files.length > MAX_FILES) {
  failures.push(`File count ${files.length} exceeds 8000 limit.`);
}
if (totalBytes >= MAX_TOTAL_BYTES) {
  failures.push(`Total bundle ${(totalBytes / 1048576).toFixed(2)} MiB exceeds 250 MiB limit.`);
}
if (totalBytes >= MAX_INITIAL_BYTES) {
  failures.push(`Initial bundle ${(totalBytes / 1048576).toFixed(2)} MiB exceeds 30 MiB hard limit.`);
}

const indexPath = path.join(DIST_DIR, 'index.html');
if (!fs.existsSync(indexPath)) {
  failures.push('Missing index.html at root of dist/.');
} else {
  const html = fs.readFileSync(indexPath, 'utf8');
  const ytTag = '<script src="https://www.youtube.com/game_api/v1"></script>';
  const ytIdx = html.indexOf(ytTag);
  const firstScriptIdx = html.indexOf('<script');
  if (ytIdx === -1) {
    failures.push('Missing official YouTube Playables SDK <script> tag in dist/index.html.');
  } else if (ytIdx !== firstScriptIdx) {
    failures.push('YouTube Playables SDK <script> must be the very first <script> tag in dist/index.html.');
  }
  if (/src="\/assets\//i.test(html) || /href="\/assets\//i.test(html)) {
    failures.push('Root-absolute /assets/ path found in dist/index.html (must be relative ./).');
  }
}

const allowedUrls = new Set([
  'https://www.youtube.com/game_api/v1',
  'http://www.w3.org/2000/svg',
]);

const bannedTerms = [
  'fonts.googleapis.com',
  'googletagmanager',
  'google-analytics',
  'gameanalytics',
  'firebase',
  'crazygames',
  'PokiSDK',
  'poki-sdk',
  'window.open',
  'navigator.share',
  'orientation.lock',
];

for (const file of files) {
  if (!/\.(html|js|css|json)$/i.test(file)) continue;
  const content = fs.readFileSync(file, 'utf8');
  const rel = path.relative(DIST_DIR, file);

  const urlMatches = content.match(/(?:https?|wss?):\/\/[^\s"'`)<>\\]+/g) || [];
  for (const url of urlMatches) {
    if (!allowedUrls.has(url)) {
      failures.push(`Disallowed external URL "${url}" in ${rel}`);
    }
  }

  for (const term of bannedTerms) {
    if (content.includes(term)) {
      failures.push(`Banned API/SDK pattern "${term}" found in ${rel}`);
    }
  }
}

console.log('=== YouTube Playables Bundle Audit ===');
console.log(`Files: ${files.length} / ${MAX_FILES}`);
console.log(`Total Size: ${(totalBytes / 1024).toFixed(2)} KiB (${(totalBytes / 1048576).toFixed(3)} MiB)`);
console.log(`Recommended Initial Cap (< 15 MiB): ${totalBytes < RECOMMENDED_INITIAL_BYTES ? 'PASS' : 'WARN'}`);
console.log(`Largest File: ${largestFile.path} (${(largestFile.size / 1024).toFixed(2)} KiB)`);

if (failures.length > 0) {
  console.error('\nAUDIT FAILED:');
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}

console.log('\nALL STATIC PLAYABLES COMPLIANCE CHECKS PASSED.');
