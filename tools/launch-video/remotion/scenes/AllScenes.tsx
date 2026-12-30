import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { Storyboard, StoryboardScene } from '../../src/types.js';
import type { ThemePalette } from '../styles.js';
import { EyebrowPill, FadeSlide, KineticHeadline } from '../components/AnimatedText.js';
import { ChromeFrame } from '../components/ChromeFrame.js';

interface SceneProps {
  scene: StoryboardScene;
  storyboard: Storyboard;
  theme: ThemePalette;
}

const CenterStage: React.FC<{ children: React.ReactNode; padding?: string }> = ({
  children,
  padding = '72px 110px',
}) => (
  <AbsoluteFill
    style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding,
      gap: 28,
    }}
  >
    {children}
  </AbsoluteFill>
);

export const HookScene: React.FC<SceneProps> = ({ scene, storyboard, theme }) => (
  <CenterStage>
    <EyebrowPill
      text={scene.eyebrow}
      primaryColor={storyboard.brand.primaryColor}
      accentColor={storyboard.brand.accentColor}
      fontMono={theme.fontMono}
    />
    <KineticHeadline
      text={scene.headline}
      color={theme.ink}
      fontHeading={theme.fontHeading}
      fontSize={74}
      maxWidth={1380}
    />
    <FadeSlide delay={14}>
      <p
        style={{
          margin: 0,
          maxWidth: 920,
          textAlign: 'center',
          fontFamily: theme.fontBody,
          fontSize: 28,
          lineHeight: 1.5,
          color: theme.muted,
        }}
      >
        {scene.subheadline}
      </p>
    </FadeSlide>
    <FadeSlide delay={22} style={{ display: 'flex', gap: 18, marginTop: 12 }}>
      {scene.bullets.slice(0, 3).map((b) => (
        <div
          key={b}
          style={{
            padding: '12px 24px',
            borderRadius: 999,
            border: `1px solid ${theme.border}`,
            background: theme.surface,
            color: theme.muted,
            fontFamily: theme.fontMono,
            fontSize: 16,
          }}
        >
          ✕ &nbsp;{b}
        </div>
      ))}
    </FadeSlide>
  </CenterStage>
);

export const IntroScene: React.FC<SceneProps> = ({ scene, storyboard, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const logoSpring = spring({ frame, fps, config: { damping: 14, stiffness: 110 } });

  return (
    <CenterStage>
      <div
        style={{
          width: 112,
          height: 112,
          borderRadius: 28,
          background: `linear-gradient(145deg, ${storyboard.brand.accentColor}, ${storyboard.brand.primaryColor})`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: theme.fontHeading,
          fontSize: 58,
          fontWeight: 800,
          color: '#ffffff',
          boxShadow: `0 24px 64px ${storyboard.brand.primaryColor}70`,
          transform: `scale(${interpolate(logoSpring, [0, 1], [0.55, 1])}) rotate(${interpolate(logoSpring, [0, 1], [-12, 0])}deg)`,
          opacity: interpolate(logoSpring, [0, 1], [0, 1]),
        }}
      >
        {storyboard.brand.logoMark || storyboard.projectName.slice(0, 1).toUpperCase()}
      </div>
      <EyebrowPill
        text={scene.eyebrow}
        primaryColor={storyboard.brand.primaryColor}
        accentColor={storyboard.brand.accentColor}
        fontMono={theme.fontMono}
        delay={4}
      />
      <KineticHeadline
        text={scene.headline}
        color={theme.ink}
        fontHeading={theme.fontHeading}
        fontSize={106}
        delay={7}
      />
      <FadeSlide delay={14}>
        <p
          style={{
            margin: 0,
            maxWidth: 980,
            textAlign: 'center',
            fontFamily: theme.fontBody,
            fontSize: 32,
            lineHeight: 1.4,
            color: theme.muted,
          }}
        >
          {scene.subheadline}
        </p>
      </FadeSlide>
    </CenterStage>
  );
};

export const ProductUIScene: React.FC<SceneProps> = ({ scene, storyboard, theme }) => (
  <CenterStage padding="56px 90px">
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
      <EyebrowPill
        text={scene.eyebrow}
        primaryColor={storyboard.brand.primaryColor}
        accentColor={storyboard.brand.accentColor}
        fontMono={theme.fontMono}
      />
      <KineticHeadline
        text={scene.headline}
        color={theme.ink}
        fontHeading={theme.fontHeading}
        fontSize={56}
        maxWidth={1280}
      />
    </div>
    <FadeSlide delay={10} offsetY={44}>
      <ChromeFrame
        theme={theme}
        title={storyboard.websiteUrl || `${storyboard.projectName} · Workspace`}
        primaryColor={storyboard.brand.primaryColor}
        accentColor={storyboard.brand.accentColor}
        screenshotFile={scene.screenshotPath}
        routes={scene.bullets}
      />
    </FadeSlide>
  </CenterStage>
);

export const FeaturesScene: React.FC<SceneProps> = ({ scene, storyboard, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const items = storyboard.features.slice(0, 4);

  return (
    <CenterStage padding="68px 100px">
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <EyebrowPill
          text={scene.eyebrow}
          primaryColor={storyboard.brand.primaryColor}
          accentColor={storyboard.brand.accentColor}
          fontMono={theme.fontMono}
        />
        <KineticHeadline
          text={scene.headline}
          color={theme.ink}
          fontHeading={theme.fontHeading}
          fontSize={60}
        />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 24,
          width: '100%',
          maxWidth: 1480,
          marginTop: 12,
        }}
      >
        {items.map((feat, idx) => {
          const p = spring({
            frame: frame - 10 - idx * 5,
            fps,
            config: { damping: 16, stiffness: 120 },
          });
          return (
            <div
              key={feat.title}
              style={{
                padding: '30px 32px',
                borderRadius: 20,
                border: `1px solid ${theme.border}`,
                background: theme.surface,
                boxShadow: '0 22px 54px rgba(0,0,0,0.28)',
                opacity: interpolate(p, [0, 1], [0, 1]),
                transform: `translateY(${interpolate(p, [0, 1], [32, 0])}px)`,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span
                  style={{
                    fontFamily: theme.fontMono,
                    fontSize: 13,
                    color: storyboard.brand.accentColor,
                    letterSpacing: 2,
                    textTransform: 'uppercase',
                  }}
                >
                  0{idx + 1} · {feat.category}
                </span>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: storyboard.brand.accentColor,
                  }}
                />
              </div>
              <div style={{ fontFamily: theme.fontHeading, fontSize: 28, fontWeight: 700, color: theme.ink }}>
                {feat.title}
              </div>
              <div style={{ fontFamily: theme.fontBody, fontSize: 18, lineHeight: 1.48, color: theme.muted }}>
                {feat.description}
              </div>
            </div>
          );
        })}
      </div>
    </CenterStage>
  );
};

export const WorkflowScene: React.FC<SceneProps> = ({ scene, storyboard, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const steps = storyboard.workflowSteps.slice(0, 4);

  return (
    <CenterStage padding="72px 96px">
      <EyebrowPill
        text={scene.eyebrow}
        primaryColor={storyboard.brand.primaryColor}
        accentColor={storyboard.brand.accentColor}
        fontMono={theme.fontMono}
      />
      <KineticHeadline
        text={scene.headline}
        color={theme.ink}
        fontHeading={theme.fontHeading}
        fontSize={58}
        maxWidth={1320}
      />
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 18,
          marginTop: 28,
          width: '100%',
          maxWidth: 1560,
        }}
      >
        {steps.map((step, idx) => {
          const p = spring({
            frame: frame - 10 - idx * 8,
            fps,
            config: { damping: 14, stiffness: 115 },
          });
          return (
            <React.Fragment key={step.label}>
              <div
                style={{
                  flex: 1,
                  minHeight: 220,
                  padding: '28px 26px',
                  borderRadius: 20,
                  border: `1px solid ${storyboard.brand.accentColor}55`,
                  background: theme.surface,
                  boxShadow: `0 22px 60px rgba(0,0,0,0.34)`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  opacity: interpolate(p, [0, 1], [0, 1]),
                  transform: `translateY(${interpolate(p, [0, 1], [28, 0])}px) scale(${interpolate(p, [0, 1], [0.92, 1])})`,
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: `${storyboard.brand.primaryColor}35`,
                    color: storyboard.brand.accentColor,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: theme.fontMono,
                    fontSize: 18,
                    fontWeight: 700,
                  }}
                >
                  0{idx + 1}
                </div>
                <div>
                  <div style={{ fontFamily: theme.fontHeading, fontSize: 28, fontWeight: 700, color: theme.ink }}>
                    {step.label}
                  </div>
                  <div style={{ fontFamily: theme.fontBody, fontSize: 17, color: theme.muted, marginTop: 8, lineHeight: 1.4 }}>
                    {step.detail}
                  </div>
                </div>
              </div>
              {idx < steps.length - 1 && (
                <div
                  style={{
                    color: storyboard.brand.accentColor,
                    fontSize: 34,
                    fontWeight: 700,
                    opacity: interpolate(p, [0, 1], [0, 1]),
                  }}
                >
                  →
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </CenterStage>
  );
};

export const TechScene: React.FC<SceneProps> = ({ scene, storyboard, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pills = (scene.bullets.length ? scene.bullets : storyboard.techStack).slice(0, 8);

  return (
    <CenterStage padding="72px 110px">
      <EyebrowPill
        text={scene.eyebrow}
        primaryColor={storyboard.brand.primaryColor}
        accentColor={storyboard.brand.accentColor}
        fontMono={theme.fontMono}
      />
      <KineticHeadline
        text={scene.headline}
        color={theme.ink}
        fontHeading={theme.fontHeading}
        fontSize={60}
      />
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: 18,
          maxWidth: 1260,
          marginTop: 18,
        }}
      >
        {pills.map((tech, idx) => {
          const p = spring({
            frame: frame - 8 - idx * 3,
            fps,
            config: { damping: 16, stiffness: 130 },
          });
          return (
            <div
              key={tech}
              style={{
                padding: '18px 28px',
                borderRadius: 16,
                border: `1px solid ${theme.border}`,
                background: theme.surface,
                color: theme.ink,
                fontFamily: theme.fontMono,
                fontSize: 22,
                fontWeight: 600,
                boxShadow: `0 12px 32px rgba(0,0,0,0.22)`,
                opacity: interpolate(p, [0, 1], [0, 1]),
                transform: `scale(${interpolate(p, [0, 1], [0.88, 1])})`,
              }}
            >
              {tech}
            </div>
          );
        })}
      </div>
    </CenterStage>
  );
};

export const ResultScene: React.FC<SceneProps> = ({ scene, storyboard, theme }) => (
  <CenterStage>
    <EyebrowPill
      text={scene.eyebrow}
      primaryColor={storyboard.brand.primaryColor}
      accentColor={storyboard.brand.accentColor}
      fontMono={theme.fontMono}
    />
    <KineticHeadline
      text={scene.headline}
      color={theme.ink}
      fontHeading={theme.fontHeading}
      fontSize={72}
      maxWidth={1360}
    />
    <FadeSlide delay={14} style={{ display: 'flex', gap: 20, flexWrap: 'wrap', justifyContent: 'center', marginTop: 10 }}>
      {scene.bullets.slice(0, 3).map((b) => (
        <div
          key={b}
          style={{
            padding: '18px 30px',
            borderRadius: 14,
            border: `1px solid ${storyboard.brand.accentColor}55`,
            background: `${storyboard.brand.primaryColor}26`,
            color: theme.ink,
            fontFamily: theme.fontBody,
            fontSize: 22,
            fontWeight: 600,
          }}
        >
          ✓ &nbsp;{b}
        </div>
      ))}
    </FadeSlide>
  </CenterStage>
);

export const ClosingScene: React.FC<SceneProps> = ({ scene, storyboard, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ctaSpring = spring({ frame: frame - 14, fps, config: { damping: 14, stiffness: 120 } });

  return (
    <CenterStage>
      <div
        style={{
          width: 96,
          height: 96,
          borderRadius: 24,
          background: `linear-gradient(145deg, ${storyboard.brand.accentColor}, ${storyboard.brand.primaryColor})`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: theme.fontHeading,
          fontSize: 48,
          fontWeight: 800,
          color: '#fff',
          boxShadow: `0 20px 58px ${storyboard.brand.primaryColor}70`,
        }}
      >
        {storyboard.brand.logoMark || storyboard.projectName.slice(0, 1).toUpperCase()}
      </div>
      <KineticHeadline
        text={scene.headline}
        color={theme.ink}
        fontHeading={theme.fontHeading}
        fontSize={96}
        delay={2}
      />
      <FadeSlide delay={8}>
        <p
          style={{
            margin: 0,
            maxWidth: 880,
            textAlign: 'center',
            fontFamily: theme.fontBody,
            fontSize: 30,
            color: theme.muted,
          }}
        >
          {scene.subheadline}
        </p>
      </FadeSlide>
      <div
        style={{
          marginTop: 18,
          padding: '20px 44px',
          borderRadius: 14,
          background: `linear-gradient(135deg, ${storyboard.brand.accentColor}, ${storyboard.brand.primaryColor})`,
          color: '#ffffff',
          fontFamily: theme.fontHeading,
          fontSize: 28,
          fontWeight: 700,
          boxShadow: `0 18px 48px ${storyboard.brand.primaryColor}66`,
          opacity: interpolate(ctaSpring, [0, 1], [0, 1]),
          transform: `scale(${interpolate(ctaSpring, [0, 1], [0.9, 1])})`,
        }}
      >
        {storyboard.cta}
      </div>
      {storyboard.websiteUrl && (
        <FadeSlide delay={20}>
          <div style={{ fontFamily: theme.fontMono, fontSize: 22, color: storyboard.brand.accentColor, letterSpacing: 1 }}>
            {storyboard.websiteUrl}
          </div>
        </FadeSlide>
      )}
    </CenterStage>
  );
};
