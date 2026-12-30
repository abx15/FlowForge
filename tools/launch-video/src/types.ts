export type VideoStyleId =
  | 'cinematic'
  | 'enterprise'
  | 'futuristic-ai'
  | 'startup'
  | 'developer-tool'
  | 'dashboard'
  | 'minimal';

export type SupportedDuration = 15 | 20 | 30 | 45 | 60 | 90;

export type SupportedLanguage = 'English' | 'Hindi' | 'Hinglish';

export type SceneType =
  | 'hook'
  | 'intro'
  | 'product-ui'
  | 'features'
  | 'workflow'
  | 'tech'
  | 'result'
  | 'closing';

export interface BrandTokens {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  inkColor: string;
  mutedColor: string;
  headingFont: string;
  bodyFont: string;
  monoFont: string;
  logoPath?: string;
  logoMark?: string;
}

export interface FeatureEvidence {
  title: string;
  description: string;
  source: string;
  verified: boolean;
  category: 'core' | 'architecture' | 'security' | 'platform' | 'integration';
}

export interface RouteInfo {
  app: string;
  route: string;
  file: string;
  isPublic: boolean;
}

export interface PackageSummary {
  name: string;
  path: string;
  description?: string;
  dependencies: string[];
  devDependencies: string[];
  scripts: string[];
}

export interface ProjectAnalysis {
  projectRoot: string;
  projectName: string;
  tagline: string;
  summary: string;
  websiteUrl: string;
  repoType: 'monorepo' | 'fullstack-app' | 'frontend-app' | 'backend-api' | 'library' | 'cli' | 'unknown';
  packageManager: string;
  techStack: string[];
  packages: PackageSummary[];
  routes: RouteInfo[];
  features: FeatureEvidence[];
  workflowSteps: Array<{ label: string; detail: string; kind: 'trigger' | 'process' | 'logic' | 'output' }>;
  integrations: string[];
  assets: string[];
  screenshots: string[];
  brand: BrandTokens;
  docsFound: string[];
  warnings: string[];
  redactionsApplied: number;
  analyzedAt: string;
}

export interface CreativeBrief {
  title: string;
  style: VideoStyleId;
  styleLabel: string;
  durationSec: SupportedDuration;
  language: SupportedLanguage;
  targetAudience: string;
  hookAngle: string;
  bigSellingPoint: string;
  narrativeArc: string[];
  tone: string;
  pacing: 'fast' | 'balanced' | 'measured';
  colorDirection: string;
  cameraAndTransitions: string;
  audioDirection: {
    mood: string;
    bpm: number;
    key: string;
    sfxEnabled: boolean;
    voiceoverRequested: boolean;
    musicLicense: string;
  };
  cta: string;
  verifiedClaimsOnly: true;
  excludedUnverifiedNotes: string[];
}

export interface StoryboardScene {
  id: number;
  key: string;
  type: SceneType;
  title: string;
  eyebrow: string;
  headline: string;
  subheadline: string;
  narration: string;
  bullets: string[];
  durationSec: number;
  startSec: number;
  endSec: number;
  transitionIn: 'fade' | 'slide-left' | 'zoom' | 'wipe';
  cameraMotion: 'push-in' | 'pull-out' | 'pan-right' | 'float-3d' | 'static-focus';
  visualMode: '3d-motion' | 'screenshot' | 'workflow-dag' | 'tech-grid' | 'typography';
  screenshotPath?: string;
  sfxCue: 'whoosh' | 'rise' | 'impact' | 'chime' | 'click' | 'none';
  sourceRefs: string[];
}

export interface Storyboard {
  projectName: string;
  tagline: string;
  websiteUrl: string;
  cta: string;
  style: VideoStyleId;
  language: SupportedLanguage;
  width: number;
  height: number;
  fps: 30 | 60;
  totalDurationSec: number;
  totalFrames: number;
  brand: BrandTokens;
  scenes: StoryboardScene[];
  workflowSteps: ProjectAnalysis['workflowSteps'];
  techStack: string[];
  features: FeatureEvidence[];
  generatedAt: string;
}

export interface LaunchVideoOptions {
  projectDir: string;
  outputDir: string;
  projectName?: string;
  websiteUrl?: string;
  targetAudience?: string;
  durationSec: SupportedDuration;
  fps: 30 | 60;
  language: SupportedLanguage;
  style: VideoStyleId;
  primaryColor?: string;
  accentColor?: string;
  logoPath?: string;
  musicPreference?: string;
  voiceover: boolean;
  cta?: string;
  socialPlatform?: 'all' | 'linkedin' | 'twitter' | 'instagram' | 'youtube';
  previewOnly: boolean;
  lowResource: boolean;
  skipCache: boolean;
  skipRender: boolean;
  regenerateScene?: number;
  captureUrl?: string;
  captureScreenshots: boolean;
}

export interface QACheckItem {
  name: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface QAReport {
  passed: boolean;
  videoPath?: string;
  fileSizeBytes?: number;
  width?: number;
  height?: number;
  fps?: number;
  durationSec?: number;
  hasAudio?: boolean;
  frameChecks: Array<{ label: string; timeSec: number; meanLuma: number; stdLuma: number; isBlank: boolean; path?: string }>;
  checks: QACheckItem[];
  checkedAt: string;
}

export interface VideoInputProps {
  storyboard: Storyboard;
  musicSrc?: string;
  voiceoverSrc?: string;
  singleSceneId?: number;
  showSubtitles: boolean;
}
