import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import type { Storyboard, VideoInputProps } from './types.js';
import { findLocalBrowserExecutable } from './capture.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface RenderParams {
  storyboard: Storyboard;
  outputPath: string;
  musicPath?: string;
  voiceoverPath?: string;
  singleSceneId?: number;
  preview?: boolean;
  lowResource?: boolean;
  showSubtitles?: boolean;
}

function stagePublicAssets(params: {
  publicDir: string;
  storyboard: Storyboard;
  musicPath?: string;
  voiceoverPath?: string;
}): { musicSrc?: string; voiceoverSrc?: string; patchedStoryboard: Storyboard } {
  fs.rmSync(params.publicDir, { recursive: true, force: true });
  fs.mkdirSync(params.publicDir, { recursive: true });

  let musicSrc: string | undefined;
  let voiceoverSrc: string | undefined;

  if (params.musicPath && fs.existsSync(params.musicPath)) {
    const destDir = path.join(params.publicDir, 'audio');
    fs.mkdirSync(destDir, { recursive: true });
    const name = path.basename(params.musicPath);
    fs.copyFileSync(params.musicPath, path.join(destDir, name));
    musicSrc = `audio/${name}`;
  }

  if (params.voiceoverPath && fs.existsSync(params.voiceoverPath)) {
    const destDir = path.join(params.publicDir, 'audio');
    fs.mkdirSync(destDir, { recursive: true });
    const name = path.basename(params.voiceoverPath);
    fs.copyFileSync(params.voiceoverPath, path.join(destDir, name));
    voiceoverSrc = `audio/${name}`;
  }

  const patchedScenes = params.storyboard.scenes.map((scene) => {
    if (!scene.screenshotPath || !fs.existsSync(scene.screenshotPath)) {
      return { ...scene, screenshotPath: undefined };
    }
    const shotDir = path.join(params.publicDir, 'screenshots');
    fs.mkdirSync(shotDir, { recursive: true });
    const name = path.basename(scene.screenshotPath);
    fs.copyFileSync(scene.screenshotPath, path.join(shotDir, name));
    return { ...scene, screenshotPath: `screenshots/${name}` };
  });

  return {
    musicSrc,
    voiceoverSrc,
    patchedStoryboard: {
      ...params.storyboard,
      scenes: patchedScenes,
    },
  };
}

export async function renderLaunchVideo(params: RenderParams): Promise<{ outputPath: string; durationMs: number }> {
  const startMs = Date.now();
  const entryPoint = path.resolve(__dirname, '../remotion/index.ts');
  const publicDir = path.join(os.tmpdir(), `launch-video-public-${process.pid}-${Date.now()}`);

  const { musicSrc, voiceoverSrc, patchedStoryboard } = stagePublicAssets({
    publicDir,
    storyboard: params.storyboard,
    musicPath: params.musicPath,
    voiceoverPath: params.voiceoverPath,
  });

  const inputProps: VideoInputProps = {
    storyboard: patchedStoryboard,
    musicSrc,
    voiceoverSrc,
    singleSceneId: params.singleSceneId,
    showSubtitles: Boolean(params.showSubtitles),
  };

  const browserExecutable = findLocalBrowserExecutable();
  const concurrency = params.lowResource ? 1 : Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2)));

  fs.mkdirSync(path.dirname(params.outputPath), { recursive: true });

  const executeRender = async () => {
    const serveUrl = await bundle({
      entryPoint,
      publicDir,
      webpackOverride: (config) => ({
        ...config,
        resolve: {
          ...config.resolve,
          extensionAlias: {
            '.js': ['.ts', '.tsx', '.js'],
            '.mjs': ['.mts', '.mjs'],
            '.cjs': ['.cts', '.cjs'],
          },
        },
      }),
    });

    const composition = await selectComposition({
      serveUrl,
      id: 'LaunchVideo',
      inputProps: inputProps as unknown as Record<string, unknown>,
      browserExecutable,
    });

    await renderMedia({
      composition,
      serveUrl,
      codec: 'h264',
      outputLocation: params.outputPath,
      inputProps: inputProps as unknown as Record<string, unknown>,
      browserExecutable,
      concurrency,
      scale: params.preview ? 0.5 : 1,
      crf: params.preview ? 26 : 19,
      pixelFormat: 'yuv420p',
      overwrite: true,
      timeoutInMilliseconds: 120_000,
    });
  };

  try {
    try {
      await executeRender();
    } catch (firstErr) {
      // One safe retry with concurrency=1 for transient Chromium memory spikes
      console.warn(
        `[render] First attempt failed (${firstErr instanceof Error ? firstErr.message : String(firstErr)}). Retrying safely with concurrency=1...`,
      );
      const serveUrl = await bundle({
        entryPoint,
        publicDir,
        webpackOverride: (config) => ({
          ...config,
          resolve: {
            ...config.resolve,
            extensionAlias: {
              '.js': ['.ts', '.tsx', '.js'],
              '.mjs': ['.mts', '.mjs'],
              '.cjs': ['.cts', '.cjs'],
            },
          },
        }),
      });
      const composition = await selectComposition({
        serveUrl,
        id: 'LaunchVideo',
        inputProps: inputProps as unknown as Record<string, unknown>,
        browserExecutable,
      });
      await renderMedia({
        composition,
        serveUrl,
        codec: 'h264',
        outputLocation: params.outputPath,
        inputProps: inputProps as unknown as Record<string, unknown>,
        browserExecutable,
        concurrency: 1,
        scale: params.preview ? 0.5 : 1,
        crf: params.preview ? 28 : 21,
        pixelFormat: 'yuv420p',
        overwrite: true,
        timeoutInMilliseconds: 180_000,
      });
    }
  } finally {
    fs.rmSync(publicDir, { recursive: true, force: true });
  }

  return { outputPath: params.outputPath, durationMs: Date.now() - startMs };
}
