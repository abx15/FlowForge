'use client';

import { useEffect, useRef, useState } from 'react';

type SimState = 'idle' | 'running' | 'done';

const steps = [
  { id: 'trigger', label: 'Webhook trigger', detail: 'POST /webhooks/lead-intake', tag: 'TRIGGER', ms: 42 },
  { id: 'condition', label: 'Check lead details', detail: 'email exists · score > 70', tag: 'LOGIC', ms: 18 },
  { id: 'ai', label: 'AI summarise', detail: 'OpenAI · 214 tokens', tag: 'AI', ms: 640 },
  { id: 'log', label: 'Persist & notify', detail: 'ExecutionStep saved', tag: 'OUTPUT', ms: 26 },
];

export function WorkflowScene3D() {
  const stageRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 4, ry: -6 });
  const [simState, setSimState] = useState<SimState>('idle');
  const [activeIdx, setActiveIdx] = useState(-1);

  useEffect(() => {
    if (simState !== 'running') return;
    let idx = 0;
    setActiveIdx(0);
    const timer = window.setInterval(() => {
      idx += 1;
      if (idx >= steps.length) {
        window.clearInterval(timer);
        setActiveIdx(steps.length);
        setSimState('done');
        return;
      }
      setActiveIdx(idx);
    }, 680);
    return () => window.clearInterval(timer);
  }, [simState]);

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse') return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -(py * 12), ry: px * 14 });
  }

  function handlePointerLeave() {
    setTilt({ rx: 4, ry: -6 });
  }

  function startSimulation() {
    setSimState('running');
  }

  const totalMs =
    simState === 'done'
      ? steps.reduce((acc, s) => acc + s.ms, 0)
      : activeIdx >= 0
        ? steps.slice(0, Math.min(activeIdx + 1, steps.length)).reduce((acc, s) => acc + s.ms, 0)
        : 0;

  return (
    <div
      ref={stageRef}
      className="scene3d-wrapper"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-label="Interactive 3D workflow execution preview"
    >
      <div className="scene3d-glow" aria-hidden="true" />
      <div className="scene3d-grid-bg" aria-hidden="true" />

      <div
        className="scene3d-card"
        style={{ transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)` }}
      >
        <div className="scene3d-topbar">
          <div className="scene3d-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <span className="scene3d-path">Lead intake workflow · v3</span>
          <button
            type="button"
            className={`scene3d-run-btn${simState === 'running' ? ' is-running' : ''}`}
            onClick={startSimulation}
            disabled={simState === 'running'}
          >
            {simState === 'running' ? 'Running…' : simState === 'done' ? 'Run again ↻' : 'Simulate run ▶'}
          </button>
        </div>

        <div className="scene3d-canvas">
          <div className="scene3d-canvas-dots" aria-hidden="true" />

          {steps.map((step, i) => {
            const isActive = simState === 'running' && activeIdx === i;
            const isDone = simState === 'done' || (simState === 'running' && activeIdx > i);
            const depthClass = `depth-${i}`;
            return (
              <div key={step.id} className="scene3d-step-group">
                {i > 0 && (
                  <div className={`scene3d-wire${isDone || isActive ? ' is-lit' : ''}`} aria-hidden="true">
                    <span className="scene3d-packet" />
                  </div>
                )}
                <div
                  className={`scene3d-node ${depthClass}${isActive ? ' is-active' : ''}${isDone ? ' is-done' : ''}`}
                >
                  <span className={`scene3d-node-icon icon-${step.id}`} aria-hidden="true">
                    {isDone ? '✓' : step.id === 'trigger' ? '⚡' : step.id === 'condition' ? '⎇' : step.id === 'ai' ? '✦' : '▤'}
                  </span>
                  <div className="scene3d-node-copy">
                    <b>{step.label}</b>
                    <small>{step.detail}</small>
                  </div>
                  <span className="scene3d-node-tag">{isDone ? `${step.ms}ms` : isActive ? 'RUN' : step.tag}</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="scene3d-statusbar">
          <span>
            <i className={`status-dot${simState === 'running' ? ' pulse' : ''}`} />
            {simState === 'running'
              ? `Executing step ${Math.min(activeIdx + 1, steps.length)} of ${steps.length}`
              : simState === 'done'
                ? `Succeeded in ${totalMs}ms`
                : 'Published version ready'}
          </span>
          <span className="mono-badge">DAG · 4 nodes</span>
        </div>
      </div>

      {/* Floating 3D depth chips */}
      <div className="scene3d-chip chip-top" style={{ transform: `translateZ(42px) rotateX(${tilt.rx * 0.4}deg) rotateY(${tilt.ry * 0.4}deg)` }}>
        <span className="chip-icon">✓</span>
        <div>
          <b>Version pinned</b>
          <small>Immutable snapshot</small>
        </div>
      </div>

      <div className="scene3d-chip chip-bottom" style={{ transform: `translateZ(48px) rotateX(${tilt.rx * 0.45}deg) rotateY(${tilt.ry * 0.45}deg)` }}>
        <span className="chip-icon chip-purple">⛨</span>
        <div>
          <b>AES-256-GCM</b>
          <small>Vault-backed keys</small>
        </div>
      </div>
    </div>
  );
}
