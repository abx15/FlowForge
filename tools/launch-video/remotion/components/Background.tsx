import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import type { ThemePalette } from '../styles.js';

export const Background: React.FC<{
  theme: ThemePalette;
  primaryColor: string;
  accentColor: string;
}> = ({ theme, primaryColor, accentColor }) => {
  const frame = useCurrentFrame();
  const driftX = Math.sin(frame / 75) * 48;
  const driftY = Math.cos(frame / 95) * 32;
  const pulse = interpolate(Math.sin(frame / 55), [-1, 1], [0.86, 1.12]);

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(1200px circle at 50% 42%, ${theme.bgSecondary} 0%, ${theme.bg} 78%)`,
        overflow: 'hidden',
      }}
    >
      {/* Subtle architectural grid */}
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(${theme.gridColor} 1px, transparent 1px), linear-gradient(90deg, ${theme.gridColor} 1px, transparent 1px)`,
          backgroundSize: '64px 64px',
          opacity: 0.9,
        }}
      />

      {/* Ambient glow orb A */}
      <div
        style={{
          position: 'absolute',
          width: 900,
          height: 900,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${primaryColor}55 0%, ${theme.glowA} 32%, transparent 70%)`,
          top: -260 + driftY,
          left: -140 + driftX,
          transform: `scale(${pulse})`,
          filter: 'blur(30px)',
        }}
      />

      {/* Ambient glow orb B */}
      <div
        style={{
          position: 'absolute',
          width: 780,
          height: 780,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${accentColor}38 0%, ${theme.glowB} 36%, transparent 72%)`,
          bottom: -260 - driftY,
          right: -120 - driftX,
          transform: `scale(${1.18 - (pulse - 0.86)})`,
          filter: 'blur(36px)',
        }}
      />

      {/* Fine vignette */}
      <AbsoluteFill
        style={{
          background: theme.isDark
            ? 'radial-gradient(circle at 50% 50%, transparent 48%, rgba(0,0,0,0.48) 100%)'
            : 'radial-gradient(circle at 50% 50%, transparent 60%, rgba(20,32,28,0.08) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};
