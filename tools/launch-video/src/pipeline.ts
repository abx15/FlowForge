import fs from 'node:fs';
import path from 'node:path';
import type { LaunchVideoOptions, ProjectAnalysis, Storyboard } from './types.js';
import { inspectProject } from './inspector.js';
import { createCreativeBrief } from './creative-director.js';
import { generateStoryboard } from './storyboard.js';
import { generateLocalVoiceoverWav, generateSoundtrackWav } from './audio.js';
import { generateSubtitles } from './subtitles.js';
import { captureScreenshots } from './capture.js';
import { renderLaunchVideo } from './renderer.js';
import { runQualityAssurance } from './qa.js';
import { generateSocialCopy } from './social.js';
import {
  writeCreativeBriefReport,
  writeGenerationReport,
  writeProjectAnalysisReport,
} from './report.js';

export async function runLaunchVideoPipeline(options: LaunchVideoOptions): Promise<{
  outputDir: string;
  videoPath?: string;
  previewPath?: string;
  qaPassed?: boolean;
  notes: string[];
}> {
  const out = path.resolve(options.outputDir);
  const dirs = {
    sceneAssets: path.join(out, 'scene-assets'),
    screenshots: path.join(out, 'screenshots'),
    audio: path.join(out, 'audio'),
    subtitles: path.join(out, 'subtitles'),
    render: path.join(out, 'render'),
    social: path.join(out, 'social'),
    qa: path.join(out, 'scene-assets', 'qa'),
  };
  Object.values(dirs).forEach((d) => fs.mkdirSync(d, { recursive: true }));

  const notes: string[] = [];

  // Phase 1/2: Project Inspection (with caching)
  const analysisCachePath = path.join(dirs.sceneAssets, 'project-analysis.json');
  let analysis: ProjectAnalysis;
  if (!options.skipCache && fs.existsSync(analysisCachePath)) {
    analysis = JSON.parse(fs.readFileSync(analysisCachePath, 'utf8')) as ProjectAnalysis;
    notes.push('Loaded cached project analysis (use --no-cache to re-scan).');
  } else {
    analysis = inspectProject(options.projectDir, {
      projectName: options.projectName,
      websiteUrl: options.websiteUrl,
      primaryColor: options.primaryColor,
      accentColor: options.accentColor,
      logoPath: options.logoPath,
    });
    fs.writeFileSync(analysisCachePath, JSON.stringify(analysis, null, 2), 'utf8');
    notes.push(`Inspected ${analysis.packages.length} packages and ${analysis.routes.length} routes.`);
  }

  writeProjectAnalysisReport(analysis, out);

  // Optional Playwright capture of live URL
  let capturedScreenshots: string[] = [];
  if (options.captureScreenshots && options.captureUrl) {
    const publicRoutes = analysis.routes.filter((r) => r.isPublic).map((r) => r.route);
    const cap = await captureScreenshots({
      url: options.captureUrl,
      screenshotsDir: dirs.screenshots,
      routes: publicRoutes.length ? publicRoutes : ['/'],
      includeMobile: true,
    });
    capturedScreenshots = cap.captured;
    notes.push(...cap.notes);
  }

  // Phase 3: AI Creative Director
  const brief = createCreativeBrief(analysis, {
    style: options.style,
    durationSec: options.durationSec,
    language: options.language,
    targetAudience: options.targetAudience,
    cta: options.cta,
    voiceover: options.voiceover,
    musicPreference: options.musicPreference,
  });
  writeCreativeBriefReport(brief, out);

  // Phase 4: Storyboard (or reuse existing when regenerating a single scene)
  const storyboardPath = path.join(out, 'storyboard.json');
  let storyboard: Storyboard;
  if (options.regenerateScene && fs.existsSync(storyboardPath)) {
    storyboard = JSON.parse(fs.readFileSync(storyboardPath, 'utf8')) as Storyboard;
    notes.push(`Reused existing storyboard.json to regenerate scene ${options.regenerateScene}.`);
  } else {
    storyboard = generateStoryboard(analysis, brief, {
      fps: options.fps,
      capturedScreenshots,
    });
    fs.writeFileSync(storyboardPath, JSON.stringify(storyboard, null, 2), 'utf8');
    notes.push(`Generated storyboard with ${storyboard.scenes.length} scenes (${storyboard.totalDurationSec}s @ ${storyboard.fps} FPS).`);
  }

  // Phase 5: Audio & Subtitles
  const musicPath = path.join(dirs.audio, 'soundtrack.wav');
  generateSoundtrackWav(storyboard, brief, musicPath);
  notes.push(`Synthesized royalty-free soundtrack (${brief.audioDirection.bpm} BPM, ${brief.audioDirection.key}) -> soundtrack.wav`);

  let voiceoverPath: string | undefined;
  if (options.voiceover) {
    const voOut = path.join(dirs.audio, 'voiceover.wav');
    const vo = generateLocalVoiceoverWav(storyboard, voOut);
    if (vo.generated && vo.path) {
      voiceoverPath = vo.path;
    }
    notes.push(vo.note);
  }

  const subs = generateSubtitles(storyboard, dirs.subtitles);
  notes.push(`Generated subtitles: ${path.basename(subs.srtPath)}, ${path.basename(subs.vttPath)}`);

  // Social copy
  const social = generateSocialCopy(analysis, brief, storyboard, dirs.social);
  notes.push(`Generated ${social.files.length} social copy files.`);

  // Rendering
  let videoPath: string | undefined;
  let previewPath: string | undefined;
  let qa;

  if (options.skipRender) {
    notes.push('Rendering skipped (--skip-render).');
  } else if (options.regenerateScene) {
    const sceneOut = path.join(dirs.render, `scene-${options.regenerateScene}.mp4`);
    const result = await renderLaunchVideo({
      storyboard,
      outputPath: sceneOut,
      singleSceneId: options.regenerateScene,
      preview: options.previewOnly,
      lowResource: options.lowResource,
      showSubtitles: options.voiceover,
    });
    videoPath = result.outputPath;
    notes.push(`Regenerated scene ${options.regenerateScene} in ${(result.durationMs / 1000).toFixed(1)}s -> ${sceneOut}`);
  } else if (options.previewOnly) {
    previewPath = path.join(dirs.render, 'launch-video-preview.mp4');
    const result = await renderLaunchVideo({
      storyboard,
      outputPath: previewPath,
      musicPath,
      voiceoverPath,
      preview: true,
      lowResource: options.lowResource,
      showSubtitles: options.voiceover,
    });
    notes.push(`Rendered preview MP4 in ${(result.durationMs / 1000).toFixed(1)}s -> ${previewPath}`);
    qa = runQualityAssurance({ videoPath: previewPath, storyboard, qaFramesDir: dirs.qa, isPreview: true });
  } else {
    videoPath = path.join(dirs.render, 'launch-video.mp4');
    const result = await renderLaunchVideo({
      storyboard,
      outputPath: videoPath,
      musicPath,
      voiceoverPath,
      preview: false,
      lowResource: options.lowResource,
      showSubtitles: options.voiceover,
    });
    notes.push(`Rendered Full HD MP4 in ${(result.durationMs / 1000).toFixed(1)}s -> ${videoPath}`);

    previewPath = path.join(dirs.render, 'launch-video-preview.mp4');
    const previewResult = await renderLaunchVideo({
      storyboard,
      outputPath: previewPath,
      musicPath,
      voiceoverPath,
      preview: true,
      lowResource: true,
      showSubtitles: options.voiceover,
    });
    notes.push(`Rendered preview MP4 in ${(previewResult.durationMs / 1000).toFixed(1)}s -> ${previewPath}`);

    qa = runQualityAssurance({ videoPath, storyboard, qaFramesDir: dirs.qa, isPreview: false });
  }

  writeGenerationReport({
    analysis,
    brief,
    storyboard,
    qa,
    videoPath,
    previewPath,
    notes,
    outputDir: out,
  });

  return {
    outputDir: out,
    videoPath,
    previewPath,
    qaPassed: qa?.passed,
    notes,
  };
}
