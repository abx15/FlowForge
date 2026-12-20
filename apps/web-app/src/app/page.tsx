const features = [
  { icon: '⌘', title: 'Visual workflow builder', text: 'Map a process on a canvas. Arrange triggers, conditions and actions, then shape the path your work should follow.' },
  { icon: '↗', title: 'Queue-backed execution', text: 'Run published workflow versions through a queue-backed runtime instead of relying on a fragile chain of browser requests.' },
  { icon: '◷', title: 'Execution visibility', text: 'Inspect execution status and step-level history to understand what ran, what failed and where to investigate.' },
  { icon: '◇', title: 'Encrypted credentials', text: 'Store workspace provider secrets in an encrypted vault. Keep sensitive values out of workflow definitions.' },
  { icon: '✳', title: 'AI-powered steps', text: 'Add AI-assisted actions to workflows and track token usage against workspace limits.' },
  { icon: '⌁', title: 'Webhooks and schedules', text: 'Start workflows from signed webhook requests or configured schedules, with delivery and run records.' },
  { icon: '▤', title: 'Version-aware publishing', text: 'Keep drafts separate from published versions so executions can reference a known workflow definition.' },
  { icon: '◎', title: 'Workspace controls', text: 'Organise work in workspaces with owner, admin, member and viewer access levels.' },
];

const workflowSteps = [
  { number: '01', title: 'Choose a trigger', text: 'Start manually, receive a webhook, or configure a schedule for a workflow.' },
  { number: '02', title: 'Build the logic', text: 'Arrange nodes on the visual canvas and connect the path your process should take.' },
  { number: '03', title: 'Configure actions', text: 'Set inputs, connect encrypted workspace credentials and add AI-assisted steps where useful.' },
  { number: '04', title: 'Validate and publish', text: 'Save your work and publish a version that can be used by new executions.' },
  { number: '05', title: 'Run and inspect', text: 'Follow execution status and review step-level history when you need to troubleshoot.' },
];

const useCases = [
  { icon: '↳', title: 'Lead and enquiry routing', text: 'Receive a webhook, check incoming details and route the next action to the right process.' },
  { icon: '▦', title: 'Operations workflows', text: 'Connect recurring operational steps and reduce manual hand-offs between people and tools.' },
  { icon: '✳', title: 'AI-assisted processes', text: 'Use AI steps for supported generation tasks while keeping credentials and usage inside the workspace.' },
  { icon: '◷', title: 'Scheduled processes', text: 'Run time-based workflows for recurring checks, reminders and routine data operations.' },
];

const faqs = [
  { q: 'What is FlowForge?', a: 'FlowForge is a visual workflow automation platform. It helps teams design workflows, publish versions, run automated processes and inspect execution history from one workspace.' },
  { q: 'Do I need to write code to build a workflow?', a: 'The visual editor is designed around connecting nodes on a canvas. Advanced integrations and custom execution capabilities are being expanded as the platform develops.' },
  { q: 'How do workflows start?', a: 'The current platform includes manual execution, signed webhook endpoints and scheduled workflow dispatch. Available trigger options can vary by workflow configuration.' },
  { q: 'Can I use AI in a workflow?', a: 'Yes. FlowForge includes OpenAI-powered generation capabilities, encrypted credential storage and workspace-level monthly token usage limits.' },
  { q: 'How can I troubleshoot a failed run?', a: 'Open the execution record and inspect its status and step-level history. The execution engine is designed around queue-backed processing and retry handling.' },
  { q: 'Are team collaboration features available?', a: 'Workspace membership and role-based access are available. Real-time collaborative editing is still being developed and is not presented as a released feature.' },
];

export default function LandingPage() {
  return (
    <main className="marketing-shell">
      <a className="marketing-skip-link" href="#main-content">Skip to content</a>
      <nav className="marketing-nav" aria-label="Main navigation">
        <a className="marketing-brand" href="/" aria-label="FlowForge home"><span>F</span> FlowForge</a>
        <div className="marketing-nav-links">
          <a href="#platform">Platform</a><a href="#how-it-works">How it works</a><a href="#use-cases">Use cases</a><a href="#security">Security</a>
        </div>
        <div className="marketing-nav-actions"><a className="marketing-signin" href="/login">Sign in</a><a className="marketing-nav-cta" href="/register">Get started <span>↗</span></a></div>
        <details className="marketing-mobile-menu">
          <summary aria-label="Open navigation menu"><span></span><span></span><span></span></summary>
          <div className="marketing-mobile-menu-panel">
            <a href="#platform">Platform</a><a href="#how-it-works">How it works</a><a href="#use-cases">Use cases</a><a href="#security">Security</a>
            <a href="/login">Sign in</a><a href="/register">Create workspace <span>↗</span></a>
          </div>
        </details>
      </nav>

      <section className="marketing-hero" id="main-content" aria-labelledby="hero-title">
        <div className="marketing-hero-copy">
          <p className="marketing-eyebrow"><i/> VISUAL WORKFLOW AUTOMATION</p>
          <h1 id="hero-title">Turn busywork<br/>into <em>workflows.</em></h1>
          <p className="marketing-lead">Design the process once. Connect triggers, logic, AI-assisted actions and schedules. Then run, track and improve the work from one clear workspace.</p>
          <div className="marketing-hero-actions"><a href="/register" className="marketing-primary">Create your workspace <span>→</span></a><a href="#how-it-works" className="marketing-secondary">See how it works</a></div>
          <div className="marketing-trust"><span><b>✓</b> Visual workflow canvas</span><span><b>✓</b> Versioned publishing</span><span><b>✓</b> Step-level visibility</span></div>
        </div>
        <div className="marketing-product-preview" aria-label="Preview of the FlowForge visual workflow editor">
          <div className="preview-glow"/>
          <div className="preview-window">
            <div className="preview-top">
              <div className="preview-dots" aria-hidden="true"><i/><i/><i/></div>
              <span>FlowForge / Workflows / Lead intake</span>
              <b>Published v3</b>
            </div>
            <div className="preview-editor">
              <aside className="preview-rail" aria-label="Editor tools"><b>F</b><span>⌘</span><span>◷</span><span>◇</span><span>⚙</span></aside>
              <div className="preview-editor-main">
                <div className="preview-editor-toolbar"><div><b>Lead intake workflow</b><small>All changes saved</small></div><span>Run test</span><strong>Publish ↗</strong></div>
                <div className="preview-workspace">
                  <div className="preview-workspace-grid"/>
                  <div className="preview-node preview-trigger"><span>↗</span><div><b>New enquiry</b><small>Webhook trigger</small></div><i>TRIGGER</i></div>
                  <div className="preview-connector"/>
                  <div className="preview-node preview-condition"><span>⌁</span><div><b>Check lead details</b><small>Condition · has email</small></div><i>LOGIC</i></div>
                  <div className="preview-branch"><span>YES</span><span>NO</span></div>
                  <div className="preview-branch-nodes">
                    <div className="preview-node preview-action"><span>✳</span><div><b>Summarise with AI</b><small>Generate lead summary</small></div></div>
                    <div className="preview-node preview-fallback"><span>↗</span><div><b>Review manually</b><small>Send to team queue</small></div></div>
                  </div>
                  <div className="preview-canvas-caption"><span>● CANVAS READY</span><span>100% · Fit view</span></div>
                </div>
              </div>
              <aside className="preview-inspector"><small>NODE SETTINGS</small><b>Check lead details</b><p>Continue when the incoming enquiry has the required contact details.</p><span>CONDITION</span><div><i/> Email <b>is present</b></div><div><i/> Company <b>is present</b></div><footer>2 rules · AND</footer></aside>
            </div>
            <div className="preview-bottom"><span><i/> Workflow saved</span><span>3 nodes <b>·</b> 2 paths <b>·</b> 1 condition</span></div>
          </div>
          <div className="preview-float preview-float-top"><span>✓</span><div><b>Version published</b><small>Ready for execution</small></div></div>
          <div className="preview-float preview-float-bottom"><span>↗</span><div><b>Execution history</b><small>Inspect each step</small></div></div>
        </div>
      </section>

      <section className="marketing-strip"><span>FROM PROCESS TO PROGRESS</span><div><b>Design</b><i/> <b>Configure</b><i/> <b>Publish</b><i/> <b>Observe</b></div></section>

      <section className="marketing-features" id="platform">
        <div className="marketing-section-heading"><p className="marketing-eyebrow">THE FLOWFORGE PLATFORM</p><h2>One place to build,<br/>run and <em>understand.</em></h2><p>FlowForge brings the key parts of workflow automation together, from the visual canvas to execution records and workspace controls.</p></div>
        <div className="marketing-feature-grid marketing-feature-grid-expanded">
          {features.map((feature,i)=><article className="marketing-feature-card" key={feature.title}><span className={'marketing-feature-icon feature-icon-'+(i%4)}>{feature.icon}</span><h3>{feature.title}</h3><p>{feature.text}</p><span className="feature-card-arrow">↗</span></article>)}
        </div>
      </section>

      <section className="marketing-how" id="how-it-works">
        <div><p className="marketing-eyebrow">HOW FLOWFORGE WORKS</p><h2>From first idea<br/>to <em>everyday flow.</em></h2><p>Build a process visually, publish a version and let the execution runtime handle the run. Keep the journey understandable at every step.</p><a href="/register" className="marketing-text-link">Build your first workflow <span>→</span></a></div>
        <div className="marketing-steps">
          {workflowSteps.map(step=><article key={step.number}><b>{step.number}</b><div><h3>{step.title}</h3><p>{step.text}</p></div><span>↗</span></article>)}
        </div>
      </section>

      <section className="marketing-use-cases" id="use-cases">
        <div className="marketing-section-heading"><p className="marketing-eyebrow">WHAT CAN YOU AUTOMATE?</p><h2>Make repeatable work<br/>feel <em>less repetitive.</em></h2><p>Start with a clear process and use workflow automation to reduce manual steps and improve visibility.</p></div>
        <div className="marketing-use-grid">{useCases.map((item,i)=><article key={item.title}><span className={'use-icon use-icon-'+i}>{item.icon}</span><h3>{item.title}</h3><p>{item.text}</p></article>)}</div>
      </section>

      <section className="marketing-lifecycle">
        <div className="lifecycle-heading"><p className="marketing-eyebrow">THE WORKFLOW LIFECYCLE</p><h2>Every run has<br/><em>a clear story.</em></h2><p>FlowForge separates designing a workflow from executing it, so teams can understand what is being run and inspect what happened.</p></div>
        <div className="lifecycle-track">
          <article><b>01</b><strong>Draft</strong><span>Design and edit the graph.</span></article><i>→</i>
          <article><b>02</b><strong>Publish</strong><span>Create a version for execution.</span></article><i>→</i>
          <article><b>03</b><strong>Queue</strong><span>Dispatch work to the runtime.</span></article><i>→</i>
          <article><b>04</b><strong>Execute</strong><span>Process workflow steps.</span></article><i>→</i>
          <article><b>05</b><strong>Observe</strong><span>Review status and step history.</span></article>
        </div>
      </section>

      <section className="marketing-security" id="security">
        <div><p className="marketing-eyebrow">CONTROL BUILT INTO THE PLATFORM</p><h2>Automation with<br/><em>guardrails.</em></h2><p>As workflows become important to everyday operations, access, credentials and execution records need to stay understandable and protected.</p></div>
        <div className="security-points"><span><b>✓</b> Workspace-based access roles</span><span><b>✓</b> Encrypted credential storage</span><span><b>✓</b> Signed webhook support</span><span><b>✓</b> Version-aware execution</span><span><b>✓</b> Workspace AI usage limits</span><span><b>✓</b> Step-level execution history</span></div>
      </section>

      <section className="marketing-architecture">
        <div className="marketing-section-heading"><p className="marketing-eyebrow">UNDER THE HOOD</p><h2>A focused stack for<br/><em>reliable automation.</em></h2><p>FlowForge uses a clear separation between the interface, API, persistent data and execution runtime.</p></div>
        <div className="architecture-grid">
          <article><span>01 / EXPERIENCE</span><h3>Visual workspace</h3><p>Next.js interface and workflow canvas for designing, publishing and observing automations.</p></article>
          <article><span>02 / CONTROL PLANE</span><h3>API and data</h3><p>NestJS API with PostgreSQL and Prisma for identity, workspaces, workflow definitions and execution records.</p></article>
          <article><span>03 / EXECUTION</span><h3>Queue and workers</h3><p>Redis and BullMQ coordinate background execution, while scheduled dispatch is designed to run on a free-compatible schedule.</p></article>
        </div>
      </section>

      <section className="marketing-faq">
        <div className="marketing-section-heading"><p className="marketing-eyebrow">GOOD TO KNOW</p><h2>Frequently asked<br/><em>questions.</em></h2></div>
        <div className="faq-list">{faqs.map((faq,i)=><details key={faq.q} open={i===0}><summary>{faq.q}<span>+</span></summary><p>{faq.a}</p></details>)}</div>
      </section>

      <section className="marketing-cta"><div><p className="marketing-eyebrow">START WITH ONE WORKFLOW</p><h2>Make room for<br/><em>better work.</em></h2><p>Create a workspace and turn a repeatable process into a workflow.</p></div><a href="/register" className="marketing-primary">Get started with FlowForge <span>→</span></a></section>
      <footer className="marketing-footer"><a className="marketing-brand" href="/"><span>F</span> FlowForge</a><p>Visual workflow automation for teams.</p><div><a href="#platform">Platform</a><a href="#security">Security</a><a href="/login">Sign in</a><a href="/register">Create account</a></div><small>© 2026 FlowForge. All rights reserved.</small></footer>
    </main>
  );
}
