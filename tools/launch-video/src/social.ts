import fs from 'node:fs';
import path from 'node:path';
import type { CreativeBrief, ProjectAnalysis, Storyboard } from './types.js';

export function generateSocialCopy(
  analysis: ProjectAnalysis,
  brief: CreativeBrief,
  storyboard: Storyboard,
  socialDir: string,
): { files: string[] } {
  fs.mkdirSync(socialDir, { recursive: true });

  const featureBullets = analysis.features
    .slice(0, 4)
    .map((f) => `- **${f.title}**: ${f.description}`)
    .join('\n');

  const stackLine = analysis.techStack.slice(0, 6).join(', ');
  const urlLine = analysis.websiteUrl ? `\n${analysis.websiteUrl}` : '';

  const linkedin = `# LinkedIn Launch Post — ${analysis.projectName}

${brief.hookAngle}

Today we're sharing **${analysis.projectName}** — ${analysis.tagline}

Here is what's built in:
${featureBullets}

Built on: ${stackLine || 'modern full-stack TypeScript'}.

Watch the ${storyboard.totalDurationSec}-second launch video above and let us know what you'd build first.

${brief.cta}${urlLine}

#ProductLaunch #Engineering #SaaS #Automation #BuildInPublic
`;

  const twitter = `# X / Twitter Launch Copy — ${analysis.projectName}

## Single Post
${brief.hookAngle}

Introducing ${analysis.projectName}: ${analysis.tagline}

Key capabilities:
${analysis.features.slice(0, 3).map((f) => `• ${f.title}`).join('\n')}

${brief.cta}${urlLine}

## Thread Follow-Up
1/ Built with ${stackLine || 'TypeScript'} — ${analysis.packages.length} packages inside a clean repository.
2/ Verified architecture: ${analysis.workflowSteps.map((s) => s.label).join(' → ')}.
3/ Generated automatically with our local \`/launch-video\` pipeline.
`;

  const instagram = `# Instagram Caption — ${analysis.projectName}

${analysis.projectName} — ${analysis.tagline}

${brief.hookAngle}

Inside this build:
${analysis.features.slice(0, 3).map((f) => `→ ${f.title}`).join('\n')}

${brief.cta}${urlLine}

#TechLaunch #SoftwareEngineering #DeveloperTools #ProductDesign #BuildInPublic
`;

  const chapters = storyboard.scenes
    .map((s) => {
      const m = Math.floor(s.startSec / 60);
      const sec = Math.floor(s.startSec % 60);
      return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')} ${s.title}`;
    })
    .join('\n');

  const youtube = `# YouTube Description — ${analysis.projectName}

${analysis.projectName} — ${analysis.tagline}

${analysis.summary}

## Highlights
${featureBullets}

## Chapters
${chapters}

## Stack
${stackLine || 'See repository README'}

${brief.cta}${urlLine}

---
Audio: Original royalty-free procedurally synthesized soundtrack generated locally.
`;

  const outputs: Array<[string, string]> = [
    ['linkedin.md', linkedin],
    ['twitter.md', twitter],
    ['instagram.md', instagram],
    ['youtube-description.md', youtube],
  ];

  const files: string[] = [];
  for (const [name, content] of outputs) {
    const outPath = path.join(socialDir, name);
    fs.writeFileSync(outPath, content, 'utf8');
    files.push(outPath);
  }
  return { files };
}
