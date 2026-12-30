import React from 'react';
import { Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import type { ThemePalette } from '../styles.js';

export const ChromeFrame: React.FC<{
  theme: ThemePalette;
  title: string;
  primaryColor: string;
  accentColor: string;
  screenshotFile?: string;
  routes: string[];
  children?: React.ReactNode;
}> = ({ theme, title, primaryColor, accentColor, screenshotFile, routes, children }) => {
  const frame = useCurrentFrame();
  const tiltY = interpolate(Math.sin(frame / 65), [-1, 1], [-5.5, -1.5]);
  const tiltX = interpolate(Math.cos(frame / 80), [-1, 1], [2.2, 4.4]);

  return (
    <div
      style={{
        width: 1180,
        borderRadius: 22,
        overflow: 'hidden',
        border: `1px solid ${theme.border}`,
        background: theme.surface,
        boxShadow: `0 42px 110px rgba(0,0,0,0.48), 0 0 0 1px ${primaryColor}28`,
        transform: `perspective(1600px) rotateY(${tiltY}deg) rotateX(${tiltX}deg)`,
        transformStyle: 'preserve-3d',
      }}
    >
      {/* Window chrome bar */}
      <div
        style={{
          height: 50,
          padding: '0 22px',
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          borderBottom: `1px solid ${theme.border}`,
          background: theme.isDark ? 'rgba(6, 12, 11, 0.72)' : 'rgba(240, 244, 242, 0.9)',
        }}
      >
        <div style={{ display: 'flex', gap: 8 }}>
          {['#f87171', '#fbbf24', '#34d399'].map((c) => (
            <span
              key={c}
              style={{ width: 11, height: 11, borderRadius: '50%', background: c, opacity: 0.8 }}
            />
          ))}
        </div>
        <div
          style={{
            marginLeft: 10,
            padding: '5px 16px',
            borderRadius: 8,
            background: `${primaryColor}1e`,
            color: theme.muted,
            fontFamily: theme.fontMono,
            fontSize: 13,
          }}
        >
          {title}
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, color: accentColor, fontSize: 12, fontFamily: theme.fontMono }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: accentColor }} />
          {screenshotFile ? 'LIVE CAPTURE' : 'VERIFIED ROUTES'}
        </div>
      </div>

      {/* Body */}
      <div style={{ position: 'relative', minHeight: 500, display: 'flex', flexDirection: 'column' }}>
        {screenshotFile ? (
          <Img
            src={staticFile(screenshotFile)}
            style={{ width: '100%', height: 520, objectFit: 'cover', objectPosition: 'top' }}
          />
        ) : (
          children || (
            <div style={{ padding: 40, display: 'grid', gridTemplateColumns: '260px 1fr', gap: 28, flex: 1 }}>
              <div style={{ borderRight: `1px solid ${theme.border}`, paddingRight: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontSize: 11, letterSpacing: 2, color: accentColor, fontFamily: theme.fontMono, marginBottom: 4 }}>
                  DISCOVERED ROUTES
                </div>
                {routes.slice(0, 6).map((route) => (
                  <div
                    key={route}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 10,
                      background: `${primaryColor}18`,
                      border: `1px solid ${theme.border}`,
                      color: theme.ink,
                      fontFamily: theme.fontMono,
                      fontSize: 13,
                    }}
                  >
                    {route}
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 20 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
                  {['Design', 'Execute', 'Observe'].map((label, i) => (
                    <div
                      key={label}
                      style={{
                        padding: 22,
                        borderRadius: 14,
                        border: `1px solid ${theme.border}`,
                        background: theme.isDark ? 'rgba(255,255,255,0.03)' : '#fff',
                      }}
                    >
                      <div style={{ color: accentColor, fontFamily: theme.fontMono, fontSize: 12 }}>0{i + 1}</div>
                      <div style={{ color: theme.ink, fontFamily: theme.fontHeading, fontSize: 22, fontWeight: 700, marginTop: 8 }}>
                        {label}
                      </div>
                    </div>
                  ))}
                </div>
                <div
                  style={{
                    height: 210,
                    borderRadius: 14,
                    border: `1px dashed ${accentColor}55`,
                    background: `linear-gradient(135deg, ${primaryColor}16, transparent)`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 26,
                  }}
                >
                  {['Trigger', 'Condition', 'Worker', 'Log'].map((node, idx) => (
                    <React.Fragment key={node}>
                      <div
                        style={{
                          padding: '14px 22px',
                          borderRadius: 12,
                          border: `1px solid ${accentColor}66`,
                          background: theme.surface,
                          color: theme.ink,
                          fontFamily: theme.fontBody,
                          fontWeight: 600,
                          fontSize: 16,
                          boxShadow: `0 12px 30px rgba(0,0,0,0.28)`,
                        }}
                      >
                        {node}
                      </div>
                      {idx < 3 && <span style={{ color: accentColor, fontSize: 22 }}>→</span>}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
};
