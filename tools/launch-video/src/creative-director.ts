import type {
  CreativeBrief,
  ProjectAnalysis,
  SupportedDuration,
  SupportedLanguage,
  VideoStyleId,
} from './types.js';

export interface StyleMeta {
  id: VideoStyleId;
  label: string;
  tone: string;
  pacing: 'fast' | 'balanced' | 'measured';
  colorDirection: string;
  cameraAndTransitions: string;
  musicMood: string;
  bpm: number;
  key: string;
}

export const VIDEO_STYLES: Record<VideoStyleId, StyleMeta> = {
  cinematic: {
    id: 'cinematic',
    label: 'Cinematic SaaS Launch',
    tone: 'Confident, sharp, elevated product storytelling — zero fluff',
    pacing: 'balanced',
    colorDirection: 'Deep emerald-obsidian backdrop with crisp luminous highlights and subtle film grain',
    cameraAndTransitions: 'Slow push-in dolly moves, 3D-tilted UI frames, smooth crossfades and directional wipes',
    musicMood: 'Ambient electronic pulse with warm pad swells',
    bpm: 108,
    key: 'D minor',
  },
  enterprise: {
    id: 'enterprise',
    label: 'Premium Enterprise Product',
    tone: 'Trustworthy, architectural, security-first executive framing',
    pacing: 'measured',
    colorDirection: 'Slate-navy and cool steel surfaces with restrained brand accent lines',
    cameraAndTransitions: 'Controlled linear pans, crisp card settles, subtle depth parallax',
    musicMood: 'Warm modern corporate synth with steady pulse',
    bpm: 98,
    key: 'C major',
  },
  'futuristic-ai': {
    id: 'futuristic-ai',
    label: 'Futuristic AI Technology',
    tone: 'Precision engineering meets high-velocity automation',
    pacing: 'fast',
    colorDirection: 'Dark carbon canvas with electric cyan/emerald glow meshes and fine grid overlays',
    cameraAndTransitions: 'Dynamic zoom cuts, kinetic word reveals, floating 3D node layers',
    musicMood: 'Propulsive sci-fi synthwave arpeggio',
    bpm: 120,
    key: 'A minor',
  },
  startup: {
    id: 'startup',
    label: 'Startup Product Announcement',
    tone: 'Energetic, builder-focused, crisp announcement rhythm',
    pacing: 'fast',
    colorDirection: 'High-contrast modern dark/light blocks driven by primary brand color',
    cameraAndTransitions: 'Snappy spring entrances, rhythmic slide-left cuts, bold title punches',
    musicMood: 'Upbeat indie-electronic groove',
    bpm: 118,
    key: 'G major',
  },
  'developer-tool': {
    id: 'developer-tool',
    label: 'Developer Tool Showcase',
    tone: 'Technical, concrete, grounded in architecture and primitives',
    pacing: 'balanced',
    colorDirection: 'Terminal obsidian surface with monospace accents and hairline borders',
    cameraAndTransitions: 'Crisp snap transitions, DAG pipeline reveals, subtle scanline grid',
    musicMood: 'Focused lo-fi synth tech pulse',
    bpm: 112,
    key: 'E minor',
  },
  dashboard: {
    id: 'dashboard',
    label: 'Dashboard and Analytics Showcase',
    tone: 'Operational clarity, observability, and role-specific control',
    pacing: 'balanced',
    colorDirection: 'Refined dark teal cards with luminous metric edges and clean hierarchy',
    cameraAndTransitions: 'Smooth zoom into modular UI cards, staggered feature sweeps',
    musicMood: 'Clean minimal tech underscore',
    bpm: 104,
    key: 'F major',
  },
  minimal: {
    id: 'minimal',
    label: 'Minimal Professional Explainer',
    tone: 'Calm, articulate, typography-forward product clarity',
    pacing: 'measured',
    colorDirection: 'Generous negative space, monochrome base with single brand accent',
    cameraAndTransitions: 'Gentle fades, quiet vertical rises, long reading holds',
    musicMood: 'Soft ambient piano-inspired pads',
    bpm: 88,
    key: 'C major',
  },
};

function inferAudience(analysis: ProjectAnalysis): string {
  const text = `${analysis.summary} ${analysis.features.map((f) => f.title).join(' ')}`.toLowerCase();
  if (/admin|rbac|enterprise|sla|ticket|audit/.test(text)) {
    return 'Engineering leaders, operations teams, and product builders shipping multi-step automations';
  }
  if (/cli|sdk|api|library|compiler/.test(text)) {
    return 'Software engineers and technical teams';
  }
  return 'Product teams, developers, and operators looking for reliable modern software';
}

function inferHookAngle(analysis: ProjectAnalysis, language: SupportedLanguage): string {
  const hasWorkflow = analysis.features.some((f) => /workflow|dag|automation/i.test(f.title));
  if (language === 'Hindi') {
    return hasWorkflow
      ? 'Bikhre hue scripts aur brittle automations se aage badhiye.'
      : `${analysis.projectName} ke saath kaam ko tez aur bharosemand banaiye.`;
  }
  if (language === 'Hinglish') {
    return hasWorkflow
      ? 'Manual glue scripts aur unreliable automations ka time khatam.'
      : `${analysis.projectName} — real engineering, zero clutter.`;
  }
  return hasWorkflow
    ? 'Fragile glue scripts break when teams scale. Automation should not.'
    : `Modern teams outgrow cobbled-together tools fast.`;
}

export function createCreativeBrief(
  analysis: ProjectAnalysis,
  options: {
    style: VideoStyleId;
    durationSec: SupportedDuration;
    language: SupportedLanguage;
    targetAudience?: string;
    cta?: string;
    voiceover: boolean;
    musicPreference?: string;
  },
): CreativeBrief {
  const styleMeta = VIDEO_STYLES[options.style];
  const topFeature = analysis.features[0];
  const bigSellingPoint = topFeature
    ? `${topFeature.title}: ${topFeature.description}`
    : analysis.tagline;

  const narrativeArc = [
    'Hook — surface the real operational friction the product eliminates.',
    `Reveal — introduce ${analysis.projectName} with brand mark and tagline.`,
    'Proof — showcase verified application capabilities and screens.',
    'Core Features — highlight repository-verified strengths with crisp motion.',
    'Workflow — animate how work moves through the system end-to-end.',
    'Architecture — visualize the real tech stack, integrations, and security posture.',
    'Outcome — anchor on concrete platform value without fabricated metrics.',
    'Closing — brand lockup, tagline, and clear call to action.',
  ];

  const cta =
    options.cta?.trim() ||
    (analysis.websiteUrl ? `Explore ${analysis.projectName}` : `Start building with ${analysis.projectName}`);

  const excludedUnverifiedNotes = [
    'Zero fabricated revenue, customer count, or benchmark claims are included.',
    'API keys, .env values, tokens, and internal credentials are strictly excluded.',
    analysis.screenshots.length === 0
      ? 'No live screenshots captured; Product UI scene uses verified route & architecture representations labeled transparently.'
      : `Using ${analysis.screenshots.length} verified screenshot asset(s).`,
  ];

  return {
    title: `${analysis.projectName} — ${styleMeta.label}`,
    style: options.style,
    styleLabel: styleMeta.label,
    durationSec: options.durationSec,
    language: options.language,
    targetAudience: options.targetAudience?.trim() || inferAudience(analysis),
    hookAngle: inferHookAngle(analysis, options.language),
    bigSellingPoint,
    narrativeArc,
    tone: styleMeta.tone,
    pacing: styleMeta.pacing,
    colorDirection: `${styleMeta.colorDirection} (Brand primary: ${analysis.brand.primaryColor})`,
    cameraAndTransitions: styleMeta.cameraAndTransitions,
    audioDirection: {
      mood: options.musicPreference?.trim() || styleMeta.musicMood,
      bpm: styleMeta.bpm,
      key: styleMeta.key,
      sfxEnabled: true,
      voiceoverRequested: options.voiceover,
      musicLicense: 'Procedurally synthesized royalty-free original WAV generated locally (CC0 / self-owned)',
    },
    cta,
    verifiedClaimsOnly: true,
    excludedUnverifiedNotes,
  };
}
