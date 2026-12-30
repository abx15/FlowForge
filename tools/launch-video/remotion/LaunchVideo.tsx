import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { StoryboardScene, VideoInputProps } from '../src/types.js';
import { THEME_PALETTES } from './styles.js';
import { Background } from './components/Background.js';
import {
  ClosingScene,
  FeaturesScene,
  HookScene,
  IntroScene,
  ProductUIScene,
  ResultScene,
  TechScene,
  WorkflowScene,
} from './scenes/AllScenes.js';

const SceneWrapper: React.FC<{
  durationInFrames: number;
  children: React.ReactNode;
}> = ({ durationInFrames, children }) => {
  const frame = useCurrentFrame();
  const fadeFrames = Math.min(10, Math.floor(durationInFrames / 5));
  const opacity = interpolate(
    frame,
    [0, fadeFrames, Math.max(fadeFrames + 1, durationInFrames - fadeFrames), durationInFrames],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );
  const scale = interpolate(frame, [0, durationInFrames], [1.0, 1.028], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill style={{ opacity, transform: `scale(${scale})` }}>
      {children}
    </AbsoluteFill>
  );
};

function renderSceneContent(
  scene: StoryboardScene,
  storyboard: VideoInputProps['storyboard'],
  theme: (typeof THEME_PALETTES)['cinematic'],
) {
  switch (scene.type) {
    case 'hook':
      return <HookScene scene={scene} storyboard={storyboard} theme={theme} />;
    case 'intro':
      return <IntroScene scene={scene} storyboard={storyboard} theme={theme} />;
    case 'product-ui':
      return <ProductUIScene scene={scene} storyboard={storyboard} theme={theme} />;
    case 'features':
      return <FeaturesScene scene={scene} storyboard={storyboard} theme={theme} />;
    case 'workflow':
      return <WorkflowScene scene={scene} storyboard={storyboard} theme={theme} />;
    case 'tech':
      return <TechScene scene={scene} storyboard={storyboard} theme={theme} />;
    case 'result':
      return <ResultScene scene={scene} storyboard={storyboard} theme={theme} />;
    case 'closing':
      return <ClosingScene scene={scene} storyboard={storyboard} theme={theme} />;
  }
}

export const LaunchVideoComposition: React.FC<VideoInputProps> = ({
  storyboard,
  musicSrc,
  voiceoverSrc,
  singleSceneId,
  showSubtitles,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const theme = THEME_PALETTES[storyboard.style] ?? THEME_PALETTES.cinematic;

  const scenesToRender = singleSceneId
    ? storyboard.scenes.filter((s) => s.id === singleSceneId)
    : storyboard.scenes;

  const progressPct = (frame / Math.max(1, durationInFrames - 1)) * 100;

  // Determine active scene for subtle bottom caption
  let activeScene: StoryboardScene | undefined;
  if (singleSceneId) {
    activeScene = scenesToRender[0];
  } else {
    const currentSec = frame / fps;
    activeScene = storyboard.scenes.find((s) => currentSec >= s.startSec && currentSec < s.endSec) ?? storyboard.scenes[storyboard.scenes.length - 1];
  }

  let runningFrame = 0;

  return (
    <AbsoluteFill>
      <Background
        theme={theme}
        primaryColor={storyboard.brand.primaryColor}
        accentColor={storyboard.brand.accentColor}
      />

      {musicSrc && <Audio src={staticFile(musicSrc)} volume={0.78} />}
      {voiceoverSrc && <Audio src={staticFile(voiceoverSrc)} volume={1.0} />}

      {scenesToRender.map((scene) => {
        const sceneFrames = Math.max(15, Math.round(scene.durationSec * fps));
        const from = singleSceneId ? 0 : runningFrame;
        runningFrame += sceneFrames;

        return (
          <Sequence key={scene.key} from={from} durationInFrames={sceneFrames} name={scene.title}>
            <SceneWrapper durationInFrames={sceneFrames}>
              {renderSceneContent(scene, storyboard, theme)}
            </SceneWrapper>
          </Sequence>
        );
      })}

      {/* Subtle corner brand badge */}
      <div
        style={{
          position: 'absolute',
          top: 34,
          left: 44,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          opacity: 0.72,
          fontFamily: theme.fontHeading,
          fontSize: 18,
          fontWeight: 700,
          color: theme.ink,
        }}
      >
        <span
          style={{
            width: 24,
            height: 24,
            borderRadius: 6,
            background: storyboard.brand.primaryColor,
            color: '#fff',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
          }}
        >
          {storyboard.brand.logoMark || storyboard.projectName.slice(0, 1).toUpperCase()}
        </span>
        {storyboard.projectName}
      </div>

      {/* Optional compact subtitle bar */}
      {showSubtitles && activeScene?.narration && (
        <div
          style={{
            position: 'absolute',
            bottom: 42,
            left: '50%',
            transform: 'translateX(-50%)',
            maxWidth: '76%',
            padding: '10px 22px',
            borderRadius: 10,
            background: 'rgba(6, 12, 11, 0.72)',
            border: `1px solid ${theme.border}`,
            color: '#f8fafc',
            fontFamily: theme.fontBody,
            fontSize: 20,
            textAlign: 'center',
          }}
        >
          {activeScene.narration}
        </div>
      )}

      {/* Sleek bottom progress bar */}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: 5,
          background: 'rgba(255,255,255,0.08)',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${progressPct}%`,
            background: `linear-gradient(90deg, ${storyboard.brand.primaryColor}, ${storyboard.brand.accentColor})`,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
