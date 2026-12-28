#!/usr/bin/env node
/**
 * Post-build service worker preparation.
 *
 *  - Collects the fingerprinted production JS/CSS assets from dist/assets and
 *    writes dist/sw-assets.json so the service worker precaches the exact
 *    current build (and the app shell loads offline).
 *  - Injects a deterministic cache version derived from the build contents into
 *    dist/sw.js so every deployment updates caches safely without leaving
 *    users permanently on an outdated version.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');
const assetsDir = path.join(distDir, 'assets');

if (!fs.existsSync(distDir)) {
  console.error('ORIENS: dist/ was not found. Run "vite build" first.');
  process.exit(1);
}

const assets = [];
if (fs.existsSync(assetsDir)) {
  for (const entry of fs.readdirSync(assetsDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (!/\.(js|css|woff2?|ttf|png|jpe?g|webp|svg|ico|webmanifest)$/i.test(entry.name)) continue;
    assets.push(`/assets/${entry.name}`);
  }
}
assets.sort();

const extra = [];
for (const file of [
  'favicon.svg',
  'offline.html',
  'fonts/anton-latin-400.woff2',
  'fonts/plus-jakarta-sans-latin-400-800.woff2',
  'fonts/space-mono-latin-400.woff2',
  'fonts/space-mono-latin-700.woff2',
]) {
  if (fs.existsSync(path.join(distDir, file))) extra.push(`/${file}`);
}
const allAssets = [...assets, ...extra];

const hash = crypto.createHash('sha256');
for (const asset of allAssets) hash.update(asset);
const indexPath = path.join(distDir, 'index.html');
if (fs.existsSync(indexPath)) hash.update(fs.readFileSync(indexPath));
const version = hash.digest('hex').slice(0, 12);

const manifest = { version, generatedAt: new Date().toISOString(), assets: allAssets };
fs.writeFileSync(path.join(distDir, 'sw-assets.json'), `${JSON.stringify(manifest)}\n`);

const swPath = path.join(distDir, 'sw.js');
if (!fs.existsSync(swPath)) {
  console.error('ORIENS: dist/sw.js is missing; public/sw.js was not copied by Vite.');
  process.exit(1);
}
const sw = fs.readFileSync(swPath, 'utf8').replace(/__ORIENS_SW_VERSION__/g, version);
fs.writeFileSync(swPath, sw);

console.log(
  `ORIENS service worker prepared: cache version ${version}, ${allAssets.length} assets.`,
);
