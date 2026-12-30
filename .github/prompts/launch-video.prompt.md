---
mode: agent
description: Generate a Full HD product launch video, soundtrack, subtitles, QA report, and social copy for this repository.
---

Follow the reusable skill at `.agents/skills/launch-video/SKILL.md`.

Run the local pipeline from the repository root:

```powershell
pnpm --dir tools/launch-video lv --project ../..
```

Pass any user-requested flags (`--duration`, `--style`, `--voice`, `--language`, `--preview`, `--regenerate-scene`, `--capture-url`, `--low-resource`).

Verify the generated MP4 and report the exact QA results from `launch-video-output/generation-report.md`.
