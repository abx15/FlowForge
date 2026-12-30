import fs from 'node:fs';
import path from 'node:path';
import type { CreativeBrief, ProjectAnalysis, QAReport, Storyboard } from './types.js';

export function writeProjectAnalysisReport(analysis: ProjectAnalysis, outputDir: string): string {
  const outPath = path.join(outputDir, 'project-analysis.md');
  const featureRows = analysis.features
    .map((f) => `| ${f.title} | ${f.category} | ${f.source} | ${f.verified ? 'Verified' : 'Conceptual'} |`)
    .join('\n');

  const routeRows = analysis.routes
    .slice(0, 20)
    .map((r) => `| ${r.app} | \`${r.route}\` | ${r.isPublic ? 'Public' : 'Auth-gated'} |`)
    .join('\n');

  const content = `# Project Analysis — ${analysis.projectName}

- **Tagline:** ${analysis.tagline}
- **Repository Type:** ${analysis.repoType}
- **Package Manager:** ${analysis.packageManager}
- **Website URL:** ${analysis.websiteUrl || '_Not detected (not invented)_'}
- **Packages Discovered:** ${analysis.packages.length}
- **Routes Discovered:** ${analysis.routes.length}
- **Secret Redactions Applied:** ${analysis.redactionsApplied}
- **Analyzed At:** ${analysis.analyzedAt}

## Summary
${analysis.summary}

## Tech Stack
${analysis.techStack.map((t) => `- ${t}`).join('\n') || '- _None detected_'}

## Verified Features
| Feature | Category | Source | Status |
|---|---|---|---|
${featureRows || '| _No bullet features parsed_ | — | — | — |'}

## Integrations
${analysis.integrations.map((i) => `- ${i}`).join('\n') || '- _None detected_'}

## Discovered Routes (Top 20)
| App | Route | Access |
|---|---|---|
${routeRows || '| — | — | — |'}

## Brand Tokens
- **Primary Color:** \`${analysis.brand.primaryColor}\`
- **Secondary Color:** \`${analysis.brand.secondaryColor}\`
- **Accent Color:** \`${analysis.brand.accentColor}\`
- **Heading Font:** ${analysis.brand.headingFont}
- **Body Font:** ${analysis.brand.bodyFont}
- **Logo Asset:** ${analysis.brand.logoPath || '_Using typographic brand mark_'}

## Warnings & Notes
${analysis.warnings.map((w) => `- ${w}`).join('\n') || '- None'}
`;

  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(outPath, content, 'utf8');
  return outPath;
}

export function writeCreativeBriefReport(brief: CreativeBrief, outputDir: string): string {
  const outPath = path.join(outputDir, 'creative-brief.md');
  const content = `# Creative Brief — ${brief.title}

- **Style:** ${brief.styleLabel} (\`${brief.style}\`)
- **Duration:** ${brief.durationSec}s
- **Language:** ${brief.language}
- **Pacing:** ${brief.pacing}
- **Target Audience:** ${brief.targetAudience}
- **CTA:** ${brief.cta}

## Hook Angle
> ${brief.hookAngle}

## Biggest Selling Point
${brief.bigSellingPoint}

## Tone & Visual Direction
- **Tone:** ${brief.tone}
- **Color Direction:** ${brief.colorDirection}
- **Camera & Transitions:** ${brief.cameraAndTransitions}

## Audio Direction
- **Mood:** ${brief.audioDirection.mood}
- **Tempo / Key:** ${brief.audioDirection.bpm} BPM · ${brief.audioDirection.key}
- **SFX Enabled:** ${brief.audioDirection.sfxEnabled ? 'Yes' : 'No'}
- **Voiceover Requested:** ${brief.audioDirection.voiceoverRequested ? 'Yes' : 'No'}
- **License:** ${brief.audioDirection.musicLicense}

## Narrative Arc
${brief.narrativeArc.map((step, i) => `${i + 1}. ${step}`).join('\n')}

## Verification Guardrails
${brief.excludedUnverifiedNotes.map((n) => `- ${n}`).join('\n')}
`;

  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(outPath, content, 'utf8');
  return outPath;
}

export function writeGenerationReport(params: {
  analysis: ProjectAnalysis;
  brief: CreativeBrief;
  storyboard: Storyboard;
  qa?: QAReport;
  videoPath?: string;
  previewPath?: string;
  notes: string[];
  outputDir: string;
}): string {
  const outPath = path.join(params.outputDir, 'generation-report.md');
  const qaRows = (params.qa?.checks ?? [])
    .map((c) => `| ${c.name} | ${c.status.toUpperCase()} | ${c.detail} |`)
    .join('\n');

  const sceneRows = params.storyboard.scenes
    .map((s) => `| ${s.id} | ${s.title} | ${s.startSec}s–${s.endSec}s | ${s.durationSec}s | ${s.visualMode} |`)
    .join('\n');

  const content = `# Launch Video Generation Report — ${params.analysis.projectName}

- **Generated At:** ${new Date().toISOString()}
- **Style:** ${params.brief.styleLabel}
- **Resolution:** ${params.storyboard.width}x${params.storyboard.height} (16:9)
- **Frame Rate:** ${params.storyboard.fps} FPS
- **Target Duration:** ${params.storyboard.totalDurationSec}s (${params.storyboard.totalFrames} frames)
- **Language:** ${params.storyboard.language}
- **Final Video:** ${params.videoPath ? `\`${params.videoPath}\`` : '_Not rendered_'}
- **Preview Video:** ${params.previewPath ? `\`${params.previewPath}\`` : '_Not rendered_'}
- **QA Status:** ${params.qa ? (params.qa.passed ? 'PASSED' : 'NEEDS REVIEW') : 'NOT RUN'}

## Scene Timeline
| # | Scene | Window | Duration | Visual Mode |
|---|---|---|---|---|
${sceneRows}

## QA Checks
| Check | Status | Detail |
|---|---|---|
${qaRows || '| — | — | QA not executed |'}

## Pipeline Notes
${params.notes.map((n) => `- ${n}`).join('\n') || '- Completed cleanly.'}
`;

  fs.mkdirSync(params.outputDir, { recursive: true });
  fs.writeFileSync(outPath, content, 'utf8');
  return outPath;
}
