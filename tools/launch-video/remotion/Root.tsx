import React from 'react';
import { Composition } from 'remotion';
import type { Storyboard, VideoInputProps } from '../src/types.js';
import { LaunchVideoComposition } from './LaunchVideo.js';

const DEFAULT_STORYBOARD: Storyboard = {
  projectName: 'FlowForge',
  tagline: 'Visual workflow automation for teams that ship.',
  websiteUrl: '',
  cta: 'Start building',
  style: 'cinematic',
  language: 'English',
  width: 1920,
  height: 1080,
  fps: 30,
  totalDurationSec: 30,
  totalFrames: 900,
  brand: {
    primaryColor: '#1d8069',
    secondaryColor: '#115b49',
    accentColor: '#35a878',
    backgroundColor: '#08110f',
    surfaceColor: '#13241f',
    inkColor: '#f4f8f6',
    mutedColor: '#9cb3ab',
    headingFont: 'Space Grotesk, sans-serif',
    bodyFont: 'Inter, sans-serif',
    monoFont: 'JetBrains Mono, monospace',
    logoMark: 'F',
  },
  scenes: [
    {
      id: 1,
      key: 'scene-1-intro',
      type: 'intro',
      title: 'Intro',
      eyebrow: 'INTRODUCING',
      headline: 'FlowForge',
      subheadline: 'Visual workflow automation for teams that ship.',
      narration: 'Meet FlowForge.',
      bullets: [],
      durationSec: 3,
      startSec: 0,
      endSec: 3,
      transitionIn: 'fade',
      cameraMotion: 'push-in',
      visualMode: '3d-motion',
      sfxCue: 'impact',
      sourceRefs: ['README.md'],
    },
  ],
  workflowSteps: [],
  techStack: [],
  features: [],
  generatedAt: new Date().toISOString(),
};

const DEFAULT_PROPS: VideoInputProps = {
  storyboard: DEFAULT_STORYBOARD,
  showSubtitles: false,
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="LaunchVideo"
        component={LaunchVideoComposition as unknown as React.FC<Record<string, unknown>>}
        durationInFrames={900}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={DEFAULT_PROPS as unknown as Record<string, unknown>}
        calculateMetadata={({ props }) => {
          const p = props as unknown as VideoInputProps;
          const fps = p.storyboard?.fps || 30;
          if (p.singleSceneId) {
            const target = p.storyboard.scenes.find((s) => s.id === p.singleSceneId);
            const frames = Math.max(15, Math.round((target?.durationSec ?? 3) * fps));
            return {
              durationInFrames: frames,
              fps,
              width: p.storyboard?.width || 1920,
              height: p.storyboard?.height || 1080,
            };
          }
          return {
            durationInFrames: Math.max(15, p.storyboard?.totalFrames || 900),
            fps,
            width: p.storyboard?.width || 1920,
            height: p.storyboard?.height || 1080,
          };
        }}
      />
    </>
  );
};
