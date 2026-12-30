import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { CreativeBrief, Storyboard } from './types.js';

const SAMPLE_RATE = 44100;

function writeWavStereo(filePath: string, left: Float32Array, right: Float32Array): void {
  const numSamples = left.length;
  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = numSamples * numChannels * bytesPerSample;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * numChannels * bytesPerSample, 28);
  buffer.writeUInt16LE(numChannels * bytesPerSample, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    buffer.writeInt16LE(Math.round(l * 32767), offset);
    buffer.writeInt16LE(Math.round(r * 32767), offset + 2);
    offset += 4;
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, buffer);
}

function getChordProgression(key: string): number[][] {
  if (key.includes('A minor')) {
    return [
      [110.0, 164.81, 220.0, 261.63],
      [87.31, 130.81, 174.61, 220.0],
      [130.81, 196.0, 261.63, 329.63],
      [98.0, 146.83, 196.0, 246.94],
    ];
  }
  if (key.includes('E minor')) {
    return [
      [82.41, 123.47, 164.81, 196.0],
      [130.81, 196.0, 246.94, 329.63],
      [98.0, 146.83, 196.0, 246.94],
      [73.42, 110.0, 146.83, 220.0],
    ];
  }
  if (key.includes('C major') || key.includes('G major') || key.includes('F major')) {
    return [
      [130.81, 196.0, 261.63, 329.63],
      [110.0, 164.81, 220.0, 261.63],
      [87.31, 130.81, 174.61, 220.0],
      [98.0, 146.83, 196.0, 246.94],
    ];
  }
  return [
    [73.42, 110.0, 146.83, 174.61],
    [116.54, 174.61, 233.08, 293.66],
    [87.31, 130.81, 174.61, 220.0],
    [130.81, 196.0, 261.63, 329.63],
  ];
}

function addSfxCue(
  left: Float32Array,
  right: Float32Array,
  startSec: number,
  cue: Storyboard['scenes'][number]['sfxCue'],
): void {
  if (cue === 'none') return;
  const startSample = Math.max(0, Math.floor(startSec * SAMPLE_RATE));
  const put = (offset: number, l: number, r: number) => {
    const idx = startSample + offset;
    if (idx >= 0 && idx < left.length) {
      left[idx] += l;
      right[idx] += r;
    }
  };

  if (cue === 'impact') {
    const len = Math.floor(0.55 * SAMPLE_RATE);
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const freq = 110 * Math.exp(-t * 5.2) + 38;
      const env = Math.exp(-t * 6.5) * 0.28;
      const sample = Math.sin(2 * Math.PI * freq * t) * env;
      put(i, sample, sample);
    }
  } else if (cue === 'whoosh') {
    const len = Math.floor(0.45 * SAMPLE_RATE);
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647) * 2 - 1;
    };
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.sin(Math.PI * t) * 0.14;
      const cutoff = 0.04 + 0.18 * Math.sin(Math.PI * t);
      lp += (rand() - lp) * cutoff;
      put(i, lp * env * (1 - t * 0.5), lp * env * (0.5 + t * 0.5));
    }
  } else if (cue === 'rise') {
    const len = Math.floor(0.9 * SAMPLE_RATE);
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const prog = i / len;
      const freq = 160 + prog * prog * 420;
      const env = Math.sin(prog * Math.PI) * 0.09;
      const sample = Math.sin(2 * Math.PI * freq * t) * env;
      put(i, sample, sample * 0.92);
    }
  } else if (cue === 'chime') {
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((f, idx) => {
      const delay = Math.floor(idx * 0.07 * SAMPLE_RATE);
      const len = Math.floor(0.6 * SAMPLE_RATE);
      for (let i = 0; i < len; i++) {
        const t = i / SAMPLE_RATE;
        const env = Math.exp(-t * 5.0) * 0.07;
        const s = Math.sin(2 * Math.PI * f * t) * env;
        put(delay + i, s * (idx % 2 === 0 ? 1 : 0.7), s * (idx % 2 === 0 ? 0.7 : 1));
      }
    });
  } else if (cue === 'click') {
    const len = Math.floor(0.08 * SAMPLE_RATE);
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const env = Math.exp(-t * 60) * 0.14;
      const s = Math.sin(2 * Math.PI * 980 * t) * env;
      put(i, s, s);
    }
  }
}

export function generateSoundtrackWav(
  storyboard: Storyboard,
  brief: CreativeBrief,
  outputPath: string,
): { musicPath: string; durationSec: number } {
  const durationSec = storyboard.totalDurationSec;
  const totalSamples = Math.ceil(durationSec * SAMPLE_RATE);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const chords = getChordProgression(brief.audioDirection.key);
  const beatSec = 60 / Math.max(80, Math.min(136, brief.audioDirection.bpm));
  const barSec = beatSec * 4;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / SAMPLE_RATE;
    const barIndex = Math.floor(t / barSec);
    const barLocal = (t % barSec) / barSec;
    const chord = chords[barIndex % chords.length];

    const padEnv = Math.min(1, barLocal * 5) * Math.min(1, (1 - barLocal) * 5 + 0.35);
    let padL = 0;
    let padR = 0;
    for (let n = 0; n < chord.length; n++) {
      const freq = chord[n];
      const detune = n % 2 === 0 ? 1.0025 : 0.9975;
      const weight = n === 0 ? 0.35 : 0.18;
      padL += Math.sin(2 * Math.PI * freq * t) * weight;
      padR += Math.sin(2 * Math.PI * freq * detune * t) * weight;
    }

    const beatPhase = (t % beatSec) / beatSec;
    const pulse = Math.sin(2 * Math.PI * chord[0] * t) * Math.exp(-beatPhase * 4.5) * 0.16;

    const eighthSec = beatSec / 2;
    const stepIdx = Math.floor(t / eighthSec);
    const stepPhase = (t % eighthSec) / eighthSec;
    const arp = Math.sin(2 * Math.PI * (chord[stepIdx % chord.length] * 2) * t) * Math.exp(-stepPhase * 8.5) * 0.055;

    const fadeIn = Math.min(1, t / 1.0);
    const fadeOut = Math.min(1, Math.max(0, (durationSec - t) / 1.6));
    const master = fadeIn * fadeOut * 0.62;

    left[i] = (padL * padEnv * 0.36 + pulse + arp * 0.9) * master;
    right[i] = (padR * padEnv * 0.36 + pulse + arp * 1.1) * master;
  }

  if (brief.audioDirection.sfxEnabled) {
    for (const scene of storyboard.scenes) {
      addSfxCue(left, right, scene.startSec, scene.sfxCue);
    }
  }

  for (let i = 0; i < totalSamples; i++) {
    left[i] = Math.tanh(left[i] * 1.15);
    right[i] = Math.tanh(right[i] * 1.15);
  }

  writeWavStereo(outputPath, left, right);
  return { musicPath: outputPath, durationSec };
}

export function generateLocalVoiceoverWav(
  storyboard: Storyboard,
  outputPath: string,
): { generated: boolean; path?: string; note: string } {
  if (process.platform !== 'win32') {
    return {
      generated: false,
      note: 'Built-in SAPI local voiceover is only available on Windows; skipping voiceover without paid APIs.',
    };
  }
  const narrationText = storyboard.scenes
    .map((s) => s.narration)
    .join(' ')
    .replace(/"/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!narrationText) {
    return { generated: false, note: 'No narration text found in storyboard.' };
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const escapedText = narrationText.replace(/'/g, "''");
  const escapedOut = outputPath.replace(/'/g, "''");
  const psScript = `
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.Rate = 0
$synth.Volume = 100
$synth.SetOutputToWaveFile('${escapedOut}')
$synth.Speak('${escapedText}')
$synth.Dispose()
`;

  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
    encoding: 'utf8',
    timeout: 60_000,
  });

  if (result.status === 0 && fs.existsSync(outputPath) && fs.statSync(outputPath).size > 1000) {
    return { generated: true, path: outputPath, note: 'Generated local Windows SAPI narration WAV (free, offline).' };
  }
  return {
    generated: false,
    note: `Local voiceover synthesis unavailable: ${(result.stderr || result.stdout || 'unknown error').trim().slice(0, 200)}`,
  };
}
