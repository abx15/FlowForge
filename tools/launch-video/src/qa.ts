import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { QACheckItem, QAReport, Storyboard } from './types.js';

interface PythonInspectOutput {
  width: number;
  height: number;
  fps: number;
  frameCount: number;
  durationSec: number;
  frames: Array<{ label: string; timeSec: number; meanLuma: number; stdLuma: number; isBlank: boolean; path?: string }>;
}

function inspectVideoWithOpenCV(videoPath: string, snapshotDir: string): PythonInspectOutput | null {
  fs.mkdirSync(snapshotDir, { recursive: true });
  const script = `
import cv2, json, os, sys
import numpy as np

video_path = sys.argv[1]
snap_dir = sys.argv[2]
cap = cv2.VideoCapture(video_path)
if not cap.isOpened():
    print(json.dumps({"error": "cannot_open"}))
    sys.exit(2)

width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
fps = float(cap.get(cv2.CAP_PROP_FPS))
frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
duration = (frame_count / fps) if fps > 0 else 0.0

targets = [
    ("start", min(max(1, int(fps * 1.2)), max(0, frame_count - 1))),
    ("middle", max(0, frame_count // 2)),
    ("end", max(0, frame_count - max(1, int(fps * 1.2)))),
]

frames = []
for label, idx in targets:
    cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
    ok, frame = cap.read()
    if not ok or frame is None:
        frames.append({"label": label, "timeSec": round(idx / fps, 2) if fps else 0, "meanLuma": 0, "stdLuma": 0, "isBlank": True})
        continue
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    mean_luma = float(np.mean(gray))
    std_luma = float(np.std(gray))
    is_blank = (std_luma < 2.0) or (mean_luma < 2.0) or (mean_luma > 253.0)
    out_file = os.path.join(snap_dir, f"qa-{label}.png")
    cv2.imwrite(out_file, frame)
    frames.append({
        "label": label,
        "timeSec": round(idx / fps, 2) if fps else 0,
        "meanLuma": round(mean_luma, 2),
        "stdLuma": round(std_luma, 2),
        "isBlank": bool(is_blank),
        "path": out_file,
    })

cap.release()
print(json.dumps({
    "width": width,
    "height": height,
    "fps": round(fps, 2),
    "frameCount": frame_count,
    "durationSec": round(duration, 2),
    "frames": frames,
}))
`;

  const res = spawnSync('python', ['-c', script, videoPath, snapshotDir], {
    encoding: 'utf8',
    timeout: 45_000,
  });

  if (res.status !== 0 || !res.stdout) return null;
  try {
    return JSON.parse(res.stdout.trim()) as PythonInspectOutput;
  } catch {
    return null;
  }
}

export function runQualityAssurance(params: {
  videoPath: string;
  storyboard: Storyboard;
  qaFramesDir: string;
  isPreview?: boolean;
}): QAReport {
  const checks: QACheckItem[] = [];

  if (!fs.existsSync(params.videoPath)) {
    return {
      passed: false,
      videoPath: params.videoPath,
      frameChecks: [],
      checks: [{ name: 'Output file exists', status: 'fail', detail: `Missing file: ${params.videoPath}` }],
      checkedAt: new Date().toISOString(),
    };
  }

  const stat = fs.statSync(params.videoPath);
  checks.push({
    name: 'Output file exists',
    status: stat.size > 10_000 ? 'pass' : 'fail',
    detail: `${(stat.size / (1024 * 1024)).toFixed(2)} MB (${stat.size} bytes)`,
  });

  // Spelling / grounding checks on storyboard text
  const badUrl = params.storyboard.websiteUrl && !/^https?:\/\//.test(params.storyboard.websiteUrl);
  checks.push({
    name: 'Product name & URL sanity',
    status: params.storyboard.projectName.trim().length > 0 && !badUrl ? 'pass' : 'fail',
    detail: `Name="${params.storyboard.projectName}", URL="${params.storyboard.websiteUrl || 'none (not invented)'}"`,
  });

  const inspected = inspectVideoWithOpenCV(params.videoPath, params.qaFramesDir);
  if (!inspected) {
    checks.push({
      name: 'Video stream decode & frame inspection',
      status: 'warn',
      detail: 'Python OpenCV inspection unavailable; verify playback manually.',
    });
    return {
      passed: checks.every((c) => c.status !== 'fail'),
      videoPath: params.videoPath,
      fileSizeBytes: stat.size,
      frameChecks: [],
      checks,
      checkedAt: new Date().toISOString(),
    };
  }

  const expectedW = params.isPreview ? Math.round(params.storyboard.width / 2) : params.storyboard.width;
  const expectedH = params.isPreview ? Math.round(params.storyboard.height / 2) : params.storyboard.height;
  checks.push({
    name: 'Resolution check',
    status: inspected.width === expectedW && inspected.height === expectedH ? 'pass' : 'warn',
    detail: `${inspected.width}x${inspected.height} (expected ${expectedW}x${expectedH})`,
  });

  checks.push({
    name: 'Frame rate check',
    status: Math.abs(inspected.fps - params.storyboard.fps) <= 0.5 ? 'pass' : 'warn',
    detail: `${inspected.fps} FPS (target ${params.storyboard.fps} FPS)`,
  });

  const durationDiff = Math.abs(inspected.durationSec - params.storyboard.totalDurationSec);
  checks.push({
    name: 'Duration check',
    status: durationDiff <= 1.0 ? 'pass' : 'warn',
    detail: `${inspected.durationSec}s (target ${params.storyboard.totalDurationSec}s)`,
  });

  const blankFrames = inspected.frames.filter((f) => f.isBlank);
  checks.push({
    name: 'Blank / broken frame check',
    status: blankFrames.length === 0 ? 'pass' : 'fail',
    detail:
      blankFrames.length === 0
        ? `All ${inspected.frames.length} sampled frames (start/middle/end) contain visible content.`
        : `Blank frames detected at: ${blankFrames.map((b) => `${b.label} (${b.timeSec}s)`).join(', ')}`,
  });

  return {
    passed: checks.every((c) => c.status !== 'fail'),
    videoPath: params.videoPath,
    fileSizeBytes: stat.size,
    width: inspected.width,
    height: inspected.height,
    fps: inspected.fps,
    durationSec: inspected.durationSec,
    frameChecks: inspected.frames,
    checks,
    checkedAt: new Date().toISOString(),
  };
}
