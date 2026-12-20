'use client';

import Link from 'next/link';
import { useState } from 'react';

const recipes = [
  {
    category: 'Webhooks',
    title: 'Lead intake & AI triage',
    desc: 'Receive a signed enquiry webhook, validate email/company presence, summarise intent with OpenAI, and log the routed action.',
    nodes: ['trigger.manual / webhook', 'logic.condition', 'ai.generate', 'output.log'],
    accent: '#18765e',
  },
  {
    category: 'Operations',
    title: 'Scheduled ops digest',
    desc: 'Run on a timezone-aware cron schedule, gather structured state payloads, and generate a clean daily operational summary.',
    nodes: ['schedule (cron)', 'data.set', 'ai.generate', 'output.log'],
    accent: '#0f766e',
  },
  {
    category: 'Data',
    title: 'Conditional branch router',
    desc: 'Evaluate numeric or text rules (`greater_than`, `contains`, `exists`) and route records down distinct TRUE/FALSE paths.',
    nodes: ['trigger.manual', 'data.get', 'logic.condition', 'output.log'],
    accent: '#4f46e5',
  },
  {
    category: 'Code',
    title: 'Sandboxed payload transform',
    desc: 'Normalise messy webhook JSON inside the isolated `@flowforge/private-service` runtime with strict payload and timeout caps.',
    nodes: ['webhook', 'code.run', 'data.set', 'output.log'],
    accent: '#7c3aed',
  },
  {
    category: 'AI',
    title: 'Workspace AI summarizer',
    desc: 'Interpolate state variables with `{{key}}` prompts using your own encrypted OpenAI credential and track token budgets.',
    nodes: ['trigger.manual', 'data.set', 'ai.generate', 'output.log'],
    accent: '#059669',
  },
  {
    category: 'Operations',
    title: 'Audit-ready run tracking',
    desc: 'Pin every execution to an immutable published version so operators can inspect exact inputs, outputs, and retry attempts.',
    nodes: ['trigger.manual', 'logic.condition', 'code.run', 'output.log'],
    accent: '#b45309',
  },
];

const categories = ['All', 'Webhooks', 'Operations', 'AI', 'Data', 'Code'];

export function UseCaseExplorer() {
  const [filter, setFilter] = useState('All');
  const visible = filter === 'All' ? recipes : recipes.filter((r) => r.category === filter);

  return (
    <div>
      <div className="filter-bar" role="group" aria-label="Filter use cases">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            className={`filter-chip${filter === cat ? ' is-active' : ''}`}
            onClick={() => setFilter(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="recipe-grid">
        {visible.map((item) => (
          <article key={item.title} className="recipe-card">
            <span className="recipe-cat" style={{ color: item.accent, background: `${item.accent}14` }}>
              {item.category}
            </span>
            <h3>{item.title}</h3>
            <p>{item.desc}</p>
            <div className="recipe-flow" aria-label="Workflow nodes">
              {item.nodes.map((node, i) => (
                <span key={`${item.title}-${node}`} className="recipe-node-wrap">
                  <code>{node}</code>
                  {i < item.nodes.length - 1 && <i aria-hidden="true">→</i>}
                </span>
              ))}
            </div>
            <Link href="/register" className="recipe-link">
              Try in studio <span aria-hidden="true">→</span>
            </Link>
          </article>
        ))}
      </div>
    </div>
  );
}
