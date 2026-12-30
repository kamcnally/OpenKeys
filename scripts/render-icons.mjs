// Renders public/icon.svg to the PNG icons used by the PWA manifest (needs Playwright's Chromium).
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage();
// icon-maskable: the artwork inside Android's safe circle, for launchers that crop icons.
for (const [src, out, sizes] of [
  ['public/icon.svg', 'icon', [192, 512]],
  ['public/icon-maskable.svg', 'icon-maskable', [512]],
]) {
  const svg = readFileSync(src, 'utf8');
  for (const size of sizes) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
    writeFileSync(`public/${out}-${size}.png`, await page.screenshot({ omitBackground: true }));
  }
}
await browser.close();
console.log('icons rendered');
