# AI Project-to-Launch-Video Generator (`tools/launch-video`)

A local, free-first, reusable launch-video pipeline inspired by the concept of `latent-spaces/brag`, engineered for better customization, multi-duration storytelling, repository grounding, procedural royalty-free audio, automated QA, and cross-agent skill discovery.

## Architecture

- **Engine:** Remotion 4 (`1920x1080` Full HD, 30/60 FPS, React 19 scenes, CSS 3D transforms, kinetic typography)
- **Browser Capture:** `playwright-core` using locally installed Chrome/Edge (optional, authorized URLs only)
- **Audio:** Pure Node.js procedural stereo WAV synthesizer (ambient pad chords, pulse bass, arpeggio, scene-timed SFX cues, fade-in/out) + optional offline Windows SAPI voiceover (`--voice`)
- **Subtitles:** Synced `.srt` and `.vtt`
- **QA:** Python OpenCV frame decoding, resolution/FPS/duration verification, start/middle/end blank-frame detection
- **Cost:** \$0 mandatory API costs — runs 100% locally.

## Modules

| File | Responsibility |
|---|---|
| `src/inspector.ts` | Inspects README, `package.json`, monorepo packages, routes, features, tech stack, integrations, brand tokens, and assets (redacts secrets, blocks `.env`). |
| `src/creative-director.ts` | Produces a structured creative brief across 7 video styles. |
| `src/storyboard.ts` | Generates scene-by-scene storyboards for 15/20/30/45/60/90s in English, Hindi, or Hinglish. |
| `src/audio.ts` | Synthesizes royalty-free WAV soundtrack + SFX cues and optional local voiceover. |
| `src/subtitles.ts` | Generates `.srt` and `.vtt` subtitles. |
| `src/capture.ts` | Optional Playwright live screen capture (desktop & mobile). |
| `src/renderer.ts` | Bundles and renders Remotion composition with retry fallback and `--low-resource` mode. |
| `src/qa.ts` | Validates MP4 file, resolution, FPS, duration, and sampled frames. |
| `src/social.ts` | Generates LinkedIn, X/Twitter, Instagram, and YouTube description copy. |
| `src/pipeline.ts` | Orchestrates the full workflow with caching and single-scene regeneration. |
| `src/cli.ts` | Command-line interface for `/launch-video`. |

## Usage

Run from the repository root:

```powershell
# Full 30s HD launch video (default)
pnpm --dir tools/launch-video lv --project ../..

# Custom duration, style, and language
pnpm --dir tools/launch-video lv --project ../.. --duration 45 --style futuristic-ai --language Hinglish

# Fast preview render
pnpm --dir tools/launch-video lv --project ../.. --duration 20 --preview

# Optional local voiceover (Windows SAPI)
pnpm --dir tools/launch-video lv --project ../.. --duration 30 --voice

# Regenerate a single scene
pnpm --dir tools/launch-video lv --project ../.. --regenerate-scene 3

# Capture live screens from a running authorized local app
pnpm --dir tools/launch-video lv --project ../.. --capture-url http://localhost:3000

# Low-memory single-worker rendering
pnpm --dir tools/launch-video lv --project ../.. --low-resource

# Typecheck & unit tests
pnpm --dir tools/launch-video typecheck
pnpm --dir tools/launch-video test
```

## Video Styles

- `cinematic` — Cinematic SaaS Launch
- `enterprise` — Premium Enterprise Product
- `futuristic-ai` — Futuristic AI Technology
- `startup` — Startup Product Announcement
- `developer-tool` — Developer Tool Showcase
- `dashboard` — Dashboard and Analytics Showcase
- `minimal` — Minimal Professional Explainer

## Output Structure

```text
launch-video-output/
  project-analysis.md
  creative-brief.md
  storyboard.json
  scene-assets/
    project-analysis.json
    qa/
      qa-start.png
      qa-middle.png
      qa-end.png
  screenshots/
  audio/
    soundtrack.wav
  subtitles/
    launch-video.srt
    launch-video.vtt
  render/
    launch-video.mp4
    launch-video-preview.mp4
  social/
    linkedin.md
    twitter.md
    instagram.md
    youtube-description.md
  generation-report.md
```

## Limitations

- Built-in free voiceover uses Windows SAPI (`System.Speech`); on macOS/Linux or for studio-grade Hindi/Hinglish neural voices, users can drop a custom WAV or integrate an optional TTS provider.
- Live screenshots require a running reachable URL and authorized session; protected dashboards are never bypassed.
- Video rendering uses local CPU + Chromium, so 90s @ 60 FPS renders will take noticeably longer than 30s @ 30 FPS.
