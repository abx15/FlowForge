---
name: launch-video
description: Inspect any software repository and generate a Full HD (1920x1080) product launch video, royalty-free soundtrack, subtitles, QA report, and social-media launch copy — locally with Remotion + Playwright.
---

# Launch Video Skill (`/launch-video`)

Use this skill whenever the user asks to create, preview, or regenerate a product launch video for the current repository or another project directory.

## Supported Invocation Patterns

- `/launch-video` — Full HD 30s cinematic launch video with music, subtitles, social copy, and QA.
- `/launch-video --duration 30` — Choose `15`, `20`, `30`, `45`, `60`, or `90` seconds.
- `/launch-video --style cinematic` — Choose `cinematic`, `enterprise`, `futuristic-ai`, `startup`, `developer-tool`, `dashboard`, or `minimal`.
- `/launch-video --voice` — Add optional local offline voiceover narration.
- `/launch-video --language Hindi` — Choose `English`, `Hindi`, or `Hinglish`.
- `/launch-video --preview` — Fast half-resolution preview render.
- `/launch-video --regenerate-scene 3` — Re-render a single scene from `launch-video-output/storyboard.json`.
- `/launch-video --capture-url http://localhost:3000` — Capture real screens from a running authorized app with Playwright.

## Exact Local Command

Run from the repository root:

```powershell
pnpm --dir tools/launch-video lv --project ../.. [flags]
```

Examples:

```powershell
pnpm --dir tools/launch-video lv --project ../.. --duration 30 --style cinematic
pnpm --dir tools/launch-video lv --project ../.. --duration 20 --preview
pnpm --dir tools/launch-video lv --project ../.. --duration 30 --language Hinglish --voice
pnpm --dir tools/launch-video lv --project ../.. --regenerate-scene 3
```

## Workflow Rules

1. **Project Inspection (Ground Truth Only)**
   - Inspect README, `package.json`, routes, architecture, assets, and brand tokens.
   - **Never** read or expose `.env`, secrets, tokens, API keys, passwords, or private user data.
   - **Never** invent features, metrics, customer counts, or production URLs. Label unverified items as conceptual or omit them.

2. **Creative Direction**
   - Pick a fitting style (`cinematic`, `enterprise`, `futuristic-ai`, `startup`, `developer-tool`, `dashboard`, or `minimal`).
   - Draft `creative-brief.md` and `storyboard.json` before rendering.

3. **Real Product Screen Capture**
   - Use `--capture-url` with Playwright only on public URLs or authorized local test environments.
   - Never bypass authentication or hardcode production credentials.
   - If no live screenshots are available, label Product UI scenes honestly as verified route/architecture representations.

4. **Rendering & Audio**
   - Default output: `1920x1080` (16:9), `30 FPS` (`--fps 60` optional).
   - Soundtrack is procedurally synthesized locally as royalty-free WAV (`audio/soundtrack.wav`).
   - Subtitles are generated in both `.srt` and `.vtt`.

5. **Quality Assurance**
   - Never report success until `launch-video-output/render/launch-video.mp4` (or preview) exists and passes QA.
   - Inspect `generation-report.md` and the sampled frames in `launch-video-output/scene-assets/qa/`.
   - Confirm resolution, FPS, duration, product name, and URL accuracy.

6. **Error Recovery**
   - If rendering fails due to Chromium memory pressure, retry with `--low-resource`.
   - Preserve intermediate files so single scenes can be fixed and re-rendered with `--regenerate-scene <n>`.
