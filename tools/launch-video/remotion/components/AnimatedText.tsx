import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

export const EyebrowPill: React.FC<{
  text: string;
  primaryColor: string;
  accentColor: string;
  fontMono: string;
  delay?: number;
}> = ({ text, primaryColor, accentColor, fontMono, delay = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const progress = spring({ frame: frame - delay, fps, config: { damping: 16, stiffness: 120 } });

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 20px',
        borderRadius: 999,
        border: `1px solid ${accentColor}66`,
        background: `${primaryColor}22`,
        color: accentColor,
        fontFamily: fontMono,
        fontSize: 16,
        fontWeight: 600,
        letterSpacing: 3,
        textTransform: 'uppercase',
        opacity: interpolate(progress, [0, 1], [0, 1]),
        transform: `translateY(${interpolate(progress, [0, 1], [14, 0])}px)`,
      }}
    >
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          backgroundColor: accentColor,
          boxShadow: `0 0 12px ${accentColor}`,
        }}
      />
      {text}
    </div>
  );
};

export const KineticHeadline: React.FC<{
  text: string;
  color: string;
  fontHeading: string;
  fontSize?: number;
  maxWidth?: number;
  align?: 'left' | 'center';
  delay?: number;
}> = ({ text, color, fontHeading, fontSize = 78, maxWidth = 1400, align = 'center', delay = 4 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = text.split(' ');

  return (
    <h1
      style={{
        margin: 0,
        maxWidth,
        textAlign: align,
        fontFamily: fontHeading,
        fontSize,
        fontWeight: 700,
        lineHeight: 1.07,
        letterSpacing: '-0.03em',
        color,
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: align === 'center' ? 'center' : 'flex-start',
        gap: '0 18px',
      }}
    >
      {words.map((word, idx) => {
        const p = spring({
          frame: frame - delay - idx * 2,
          fps,
          config: { damping: 16, stiffness: 130 },
        });
        return (
          <span
            key={`${word}-${idx}`}
            style={{
              display: 'inline-block',
              opacity: interpolate(p, [0, 1], [0, 1]),
              transform: `translateY(${interpolate(p, [0, 1], [34, 0])}px)`,
            }}
          >
            {word}
          </span>
        );
      })}
    </h1>
  );
};

export const FadeSlide: React.FC<{
  children: React.ReactNode;
  delay?: number;
  offsetY?: number;
  style?: React.CSSProperties;
}> = ({ children, delay = 10, offsetY = 22, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: frame - delay, fps, config: { damping: 18, stiffness: 110 } });

  return (
    <div
      style={{
        opacity: interpolate(p, [0, 1], [0, 1]),
        transform: `translateY(${interpolate(p, [0, 1], [offsetY, 0])}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};
