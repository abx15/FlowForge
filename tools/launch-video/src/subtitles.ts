import fs from 'node:fs';
import path from 'node:path';
import type { Storyboard } from './types.js';

function formatTime(sec: number, separator: ',' | '.'): string {
  const clamped = Math.max(0, sec);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = Math.floor(clamped % 60);
  const millis = Math.round((clamped - Math.floor(clamped)) * 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}${separator}${pad(millis, 3)}`;
}

export function generateSubtitles(
  storyboard: Storyboard,
  subtitlesDir: string,
): { srtPath: string; vttPath: string } {
  fs.mkdirSync(subtitlesDir, { recursive: true });
  const srtLines: string[] = [];
  const vttLines: string[] = ['WEBVTT', ''];

  storyboard.scenes.forEach((scene, idx) => {
    const start = scene.startSec;
    const end = scene.endSec;
    const text = scene.narration || `${scene.headline}. ${scene.subheadline}`;

    srtLines.push(String(idx + 1));
    srtLines.push(`${formatTime(start, ',')} --> ${formatTime(end, ',')}`);
    srtLines.push(text);
    srtLines.push('');

    vttLines.push(`${formatTime(start, '.')} --> ${formatTime(end, '.')}`);
    vttLines.push(text);
    vttLines.push('');
  });

  const srtPath = path.join(subtitlesDir, 'launch-video.srt');
  const vttPath = path.join(subtitlesDir, 'launch-video.vtt');
  fs.writeFileSync(srtPath, srtLines.join('\n'), 'utf8');
  fs.writeFileSync(vttPath, vttLines.join('\n'), 'utf8');
  return { srtPath, vttPath };
}
