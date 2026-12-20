'use client';

import { useEffect, useState } from 'react';

const stages = [
  {
    id: 'draft',
    num: '01',
    title: 'Design & Validate',
    layer: 'Web App + Zod Validator',
    summary: 'Build your DAG on the visual canvas with typed nodes. Every save runs cycle detection, edge checks, and schema validation on the API.',
    payload: `{
  "nodes": 4,
  "edges": 3,
  "acyclic": true,
  "status": "DRAFT"
}`,
    color: '#1b8a6b',
  },
  {
    id: 'publish',
    num: '02',
    title: 'Publish Version',
    layer: 'PostgreSQL (Prisma)',
    summary: 'Publishing stamps an immutable WorkflowVersion snapshot so live runs are never corrupted by in-progress edits.',
    payload: `{
  "workflowVersion": "v3",
  "immutable": true,
  "publishedAt": "2026-12-20T14:30:00Z"
}`,
    color: '#0f766e',
  },
  {
    id: 'queue',
    num: '03',
    title: 'Trigger & Enqueue',
    layer: 'API + Redis (BullMQ)',
    summary: 'Manual runs, cron schedules, or HMAC-signed webhooks create a QUEUED Execution row and push a job to BullMQ with exponential backoff.',
    payload: `{
  "executionId": "exec_91f2a",
  "trigger": "WEBHOOK",
  "idempotencyKey": "ord_88412",
  "attempts": 3
}`,
    color: '#4f46e5',
  },
  {
    id: 'execute',
    num: '04',
    title: 'Execute & Branch',
    layer: 'Worker + Private Sandbox',
    summary: 'The worker resolves the pinned version, routes conditional TRUE/FALSE branches, decrypts AI credentials in-memory, and runs code.run inside an isolated sandbox.',
    payload: `{
  "node": "logic.condition",
  "branch": "TRUE",
  "next": "ai.generate",
  "sandbox": "isolated"
}`,
    color: '#7c3aed',
  },
  {
    id: 'observe',
    num: '05',
    title: 'Observe & Audit',
    layer: 'Execution History',
    summary: 'Every retry attempt persists separate ExecutionStep inputs, outputs, token usage, and timing so troubleshooting is transparent.',
    payload: `{
  "status": "SUCCEEDED",
  "steps": 4,
  "tokensUsed": 214,
  "durationMs": 726
}`,
    color: '#059669',
  },
];

export function ExecutionSimulator() {
  const [selected, setSelected] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);

  useEffect(() => {
    if (!autoPlay) return;
    const timer = window.setInterval(() => {
      setSelected((prev) => (prev + 1) % stages.length);
    }, 2200);
    return () => window.clearInterval(timer);
  }, [autoPlay]);

  const current = stages[selected] ?? stages[0]!;

  return (
    <div className="sim-container">
      <div className="sim-controls">
        <div className="sim-pills" role="tablist" aria-label="Execution lifecycle stages">
          {stages.map((stage, i) => (
            <button
              key={stage.id}
              type="button"
              role="tab"
              aria-selected={i === selected}
              className={`sim-pill${i === selected ? ' is-active' : ''}`}
              onClick={() => {
                setAutoPlay(false);
                setSelected(i);
              }}
            >
              <span>{stage.num}</span>
              <b>{stage.title}</b>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="sim-autoplay"
          onClick={() => setAutoPlay((p) => !p)}
        >
          {autoPlay ? 'Pause ⏸' : 'Auto-play ▶'}
        </button>
      </div>

      <div className="sim-stage-card">
        <div className="sim-stage-info">
          <span className="sim-layer-badge" style={{ borderColor: current.color, color: current.color }}>
            {current.num} · {current.layer}
          </span>
          <h3>{current.title}</h3>
          <p>{current.summary}</p>
          <div className="sim-progress">
            {stages.map((s, i) => (
              <span
                key={s.id}
                className={`sim-bar${i <= selected ? ' is-filled' : ''}`}
                style={i <= selected ? { background: current.color } : undefined}
              />
            ))}
          </div>
        </div>

        <div className="sim-code-panel">
          <div className="sim-code-head">
            <span className="dot" style={{ background: current.color }} />
            <span>state-snapshot.json</span>
          </div>
          <pre>
            <code>{current.payload}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
