import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { sanitizeUrl } from './security.js';

export function findLocalBrowserExecutable(): string | undefined {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

export async function captureScreenshots(params: {
  url: string;
  screenshotsDir: string;
  routes?: string[];
  includeMobile?: boolean;
}): Promise<{ captured: string[]; notes: string[] }> {
  const safeBase = sanitizeUrl(params.url);
  if (!safeBase) {
    return { captured: [], notes: ['Invalid or unsafe capture URL; skipping Playwright capture.'] };
  }

  const executablePath = findLocalBrowserExecutable();
  if (!executablePath) {
    return { captured: [], notes: ['No local Chrome/Edge binary found; skipping Playwright capture.'] };
  }

  fs.mkdirSync(params.screenshotsDir, { recursive: true });
  const captured: string[] = [];
  const notes: string[] = [];

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);

    const targets = params.routes?.length ? params.routes.slice(0, 3) : ['/'];
    for (let i = 0; i < targets.length; i++) {
      const route = targets[i].startsWith('/') ? targets[i] : `/${targets[i]}`;
      const fullUrl = `${safeBase}${route === '/' ? '' : route}`;
      try {
        await page.goto(fullUrl, { waitUntil: 'networkidle' });
        await page.waitForTimeout(800);
        const name = route === '/' ? 'home-desktop.png' : `route-${i + 1}-desktop.png`;
        const outPath = path.join(params.screenshotsDir, name);
        await page.screenshot({ path: outPath, fullPage: false });
        captured.push(outPath);
        notes.push(`Captured ${fullUrl} -> ${name}`);
      } catch (err) {
        notes.push(`Could not capture ${fullUrl}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (params.includeMobile && captured.length > 0) {
      await page.setViewportSize({ width: 390, height: 844 });
      try {
        await page.goto(safeBase, { waitUntil: 'networkidle' });
        await page.waitForTimeout(500);
        const mobilePath = path.join(params.screenshotsDir, 'home-mobile.png');
        await page.screenshot({ path: mobilePath, fullPage: false });
        captured.push(mobilePath);
        notes.push(`Captured mobile view -> home-mobile.png`);
      } catch {
        notes.push('Skipped mobile capture due to navigation timeout.');
      }
    }
  } finally {
    await browser.close();
  }

  return { captured, notes };
}
