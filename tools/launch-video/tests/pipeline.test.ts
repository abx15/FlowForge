import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { inspectProject } from '../src/inspector.js';
import { createCreativeBrief } from '../src/creative-director.js';
import { generateStoryboard } from '../src/storyboard.js';
import { generateSoundtrackWav } from '../src/audio.js';
import { generateSubtitles } from '../src/subtitles.js';
import { generateSocialCopy } from '../src/social.js';
import { isSensitiveFile, redactSecrets, sanitizeUrl } from '../src/security.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');

test('security redacts common API keys and blocks .env files', () => {
  assert.equal(isSensitiveFile('.env'), true);
  assert.equal(isSensitiveFile('apps/api/.env.production'), true);
  assert.equal(isSensitiveFile('.env.example'), false);

  const secret = 'key=sk-1234567890abcdefghijklmnop';
  const result = redactSecrets(secret);
  assert.equal(result.count >= 1, true);
  assert.equal(result.text.includes('sk-1234567890'), false);

  assert.equal(sanitizeUrl('https://user:pass@example.com/app/'), 'https://example.com/app');
  assert.equal(sanitizeUrl('javascript:alert(1)'), '');
});

test('inspector discovers FlowForge repository accurately', () => {
  const analysis = inspectProject(REPO_ROOT);
  assert.equal(analysis.projectName, 'FlowForge');
  assert.equal(analysis.repoType, 'monorepo');
  assert.ok(analysis.packages.length >= 4);
  assert.ok(analysis.routes.length >= 10);
  assert.ok(analysis.features.length >= 4);
  assert.ok(analysis.techStack.includes('Next.js'));
  assert.ok(analysis.techStack.includes('NestJS'));
});

test('creative director and storyboard adapt across durations and languages', () => {
  const analysis = inspectProject(REPO_ROOT);
  for (const durationSec of [15, 20, 30, 45, 60, 90] as const) {
    const brief = createCreativeBrief(analysis, {
      style: 'cinematic',
      durationSec,
      language: durationSec === 30 ? 'Hinglish' : 'English',
      voiceover: false,
    });
    const sb = generateStoryboard(analysis, brief, { fps: 30 });
    const sum = sb.scenes.reduce((acc, s) => acc + s.durationSec, 0);
    assert.ok(Math.abs(sum - durationSec) < 0.15, `duration mismatch for ${durationSec}s: ${sum}`);
    assert.equal(sb.width, 1920);
    assert.equal(sb.height, 1080);
  }
});

test('audio, subtitles, and social copy generators produce valid artifacts', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lv-test-'));
  try {
    const analysis = inspectProject(REPO_ROOT);
    const brief = createCreativeBrief(analysis, {
      style: 'cinematic',
      durationSec: 15,
      language: 'English',
      voiceover: false,
    });
    const sb = generateStoryboard(analysis, brief, { fps: 30 });

    const wavPath = path.join(tmp, 'audio', 'soundtrack.wav');
    const audio = generateSoundtrackWav(sb, brief, wavPath);
    assert.ok(fs.existsSync(audio.musicPath));
    assert.ok(fs.statSync(audio.musicPath).size > 100_000);

    const subs = generateSubtitles(sb, path.join(tmp, 'subtitles'));
    assert.ok(fs.readFileSync(subs.srtPath, 'utf8').includes('-->'));
    assert.ok(fs.readFileSync(subs.vttPath, 'utf8').startsWith('WEBVTT'));

    const social = generateSocialCopy(analysis, brief, sb, path.join(tmp, 'social'));
    assert.equal(social.files.length, 4);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
