import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type {
  LaunchVideoOptions,
  SupportedDuration,
  SupportedLanguage,
  VideoStyleId,
} from './types.js';
import { runLaunchVideoPipeline } from './pipeline.js';

const VALID_DURATIONS = new Set<SupportedDuration>([15, 20, 30, 45, 60, 90]);
const VALID_STYLES = new Set<VideoStyleId>([
  'cinematic',
  'enterprise',
  'futuristic-ai',
  'startup',
  'developer-tool',
  'dashboard',
  'minimal',
]);
const VALID_LANGUAGES = new Set<SupportedLanguage>(['English', 'Hindi', 'Hinglish']);

function parseArgs(argv: string[]): LaunchVideoOptions {
  const args = argv.slice(2);
  const getFlag = (name: string): string | undefined => {
    const idx = args.indexOf(name);
    if (idx === -1) return undefined;
    return args[idx + 1];
  };
  const hasFlag = (name: string): boolean => args.includes(name);

  if (hasFlag('--help') || hasFlag('-h')) {
    console.log(`
launch-video — AI Project-to-Launch-Video Generator (local, free-first)

Usage:
  launch-video [options]

Options:
  --project <dir>           Project root to inspect (default: repo root)
  --output <dir>            Output folder (default: <project>/launch-video-output)
  --name <string>           Override project name
  --url <url>               Website URL for closing CTA
  --capture-url <url>       Live URL to capture with Playwright
  --audience <string>       Target audience override
  --duration <15|20|30|45|60|90>  Video duration in seconds (default: 30)
  --fps <30|60>             Frame rate (default: 30)
  --style <id>              cinematic | enterprise | futuristic-ai | startup | developer-tool | dashboard | minimal
  --language <lang>         English | Hindi | Hinglish (default: English)
  --brand-color <hex>       Override primary brand color
  --accent-color <hex>      Override accent brand color
  --logo <path>             Path to logo asset
  --music <mood>            Music mood preference
  --cta <text>              Closing call to action
  --voice                   Generate optional local voiceover (Windows SAPI)
  --preview                 Render lightweight half-res preview MP4 only
  --regenerate-scene <n>    Regenerate a single scene ID from existing storyboard.json
  --low-resource            Force single-worker rendering
  --no-cache                Re-run project inspection ignoring cached JSON
  --skip-render             Generate analysis, brief, storyboard, audio, subtitles, and social copy only
`);
    process.exit(0);
  }

  const rawDuration = Number(getFlag('--duration') ?? '30') as SupportedDuration;
  const durationSec: SupportedDuration = VALID_DURATIONS.has(rawDuration) ? rawDuration : 30;

  const rawFps = Number(getFlag('--fps') ?? '30');
  const fps: 30 | 60 = rawFps === 60 ? 60 : 30;

  const rawStyle = (getFlag('--style') ?? 'cinematic') as VideoStyleId;
  const style: VideoStyleId = VALID_STYLES.has(rawStyle) ? rawStyle : 'cinematic';

  const rawLang = (getFlag('--language') ?? 'English') as SupportedLanguage;
  const language: SupportedLanguage = VALID_LANGUAGES.has(rawLang) ? rawLang : 'English';

  let projectDir = path.resolve(getFlag('--project') ?? process.cwd());
  // When invoked as `pnpm --dir tools/launch-video lv --project .` from a repo root,
  // cwd is the tool dir — "." almost certainly meant the enclosing repository.
  const toolRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  if (projectDir === toolRoot) {
    try {
      const top = execSync('git rev-parse --show-toplevel', {
        cwd: toolRoot,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).toString().trim();
      if (top && path.resolve(top) !== toolRoot) projectDir = path.resolve(top);
    } catch { /* not a git repo — keep toolRoot */ }
  }
  const outputDir = path.resolve(getFlag('--output') ?? path.join(projectDir, 'launch-video-output'));
  const regenRaw = getFlag('--regenerate-scene');
  const regenerateScene = regenRaw ? Number(regenRaw) : undefined;
  const captureUrl = getFlag('--capture-url');

  return {
    projectDir,
    outputDir,
    projectName: getFlag('--name'),
    websiteUrl: getFlag('--url'),
    targetAudience: getFlag('--audience'),
    durationSec,
    fps,
    language,
    style,
    primaryColor: getFlag('--brand-color'),
    accentColor: getFlag('--accent-color'),
    logoPath: getFlag('--logo'),
    musicPreference: getFlag('--music'),
    voiceover: hasFlag('--voice'),
    cta: getFlag('--cta'),
    socialPlatform: (getFlag('--social') as LaunchVideoOptions['socialPlatform']) ?? 'all',
    previewOnly: hasFlag('--preview'),
    lowResource: hasFlag('--low-resource'),
    skipCache: hasFlag('--no-cache'),
    skipRender: hasFlag('--skip-render'),
    regenerateScene: Number.isFinite(regenerateScene) ? regenerateScene : undefined,
    captureUrl,
    captureScreenshots: Boolean(captureUrl),
  };
}

async function main() {
  const options = parseArgs(process.argv);
  console.log(`[launch-video] Project: ${options.projectDir}`);
  console.log(`[launch-video] Output:  ${options.outputDir}`);
  console.log(`[launch-video] Config:  ${options.durationSec}s · ${options.fps} FPS · ${options.style} · ${options.language}`);

  const result = await runLaunchVideoPipeline(options);

  console.log('\n[launch-video] Completed:');
  result.notes.forEach((n) => console.log(`  - ${n}`));
  if (result.videoPath) console.log(`\n  Final MP4:   ${result.videoPath}`);
  if (result.previewPath) console.log(`  Preview MP4: ${result.previewPath}`);
  if (result.qaPassed !== undefined) console.log(`  QA Passed:   ${result.qaPassed ? 'YES' : 'NO'}`);
}

main().catch((err) => {
  console.error('[launch-video] Fatal error:', err);
  process.exit(1);
});
