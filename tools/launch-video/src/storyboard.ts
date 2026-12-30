import type {
  CreativeBrief,
  ProjectAnalysis,
  SceneType,
  Storyboard,
  StoryboardScene,
  SupportedDuration,
  SupportedLanguage,
} from './types.js';
import { clampText } from './security.js';

interface SceneTemplateSlot {
  type: SceneType;
  weight: number;
}

const DURATION_PLANS: Record<SupportedDuration, SceneTemplateSlot[]> = {
  15: [
    { type: 'hook', weight: 2.5 },
    { type: 'intro', weight: 3.0 },
    { type: 'features', weight: 4.0 },
    { type: 'workflow', weight: 2.5 },
    { type: 'closing', weight: 3.0 },
  ],
  20: [
    { type: 'hook', weight: 2.8 },
    { type: 'intro', weight: 3.2 },
    { type: 'product-ui', weight: 3.6 },
    { type: 'features', weight: 4.2 },
    { type: 'workflow', weight: 3.2 },
    { type: 'closing', weight: 3.0 },
  ],
  30: [
    { type: 'hook', weight: 3.5 },
    { type: 'intro', weight: 3.8 },
    { type: 'product-ui', weight: 4.5 },
    { type: 'features', weight: 5.0 },
    { type: 'workflow', weight: 4.0 },
    { type: 'tech', weight: 3.2 },
    { type: 'result', weight: 2.5 },
    { type: 'closing', weight: 3.5 },
  ],
  45: [
    { type: 'hook', weight: 4.5 },
    { type: 'intro', weight: 5.0 },
    { type: 'product-ui', weight: 6.5 },
    { type: 'features', weight: 7.5 },
    { type: 'workflow', weight: 6.5 },
    { type: 'tech', weight: 5.5 },
    { type: 'result', weight: 4.5 },
    { type: 'closing', weight: 5.0 },
  ],
  60: [
    { type: 'hook', weight: 6.0 },
    { type: 'intro', weight: 6.5 },
    { type: 'product-ui', weight: 9.0 },
    { type: 'features', weight: 10.5 },
    { type: 'workflow', weight: 8.5 },
    { type: 'tech', weight: 7.5 },
    { type: 'result', weight: 5.5 },
    { type: 'closing', weight: 6.5 },
  ],
  90: [
    { type: 'hook', weight: 8.5 },
    { type: 'intro', weight: 9.5 },
    { type: 'product-ui', weight: 14.0 },
    { type: 'features', weight: 16.0 },
    { type: 'workflow', weight: 13.0 },
    { type: 'tech', weight: 11.0 },
    { type: 'result', weight: 9.0 },
    { type: 'closing', weight: 9.0 },
  ],
};

function localizedText(
  lang: SupportedLanguage,
  en: string,
  hi: string,
  hinglish: string,
): string {
  if (lang === 'Hindi') return hi;
  if (lang === 'Hinglish') return hinglish;
  return en;
}

function distributeDurations(totalSec: SupportedDuration, slots: SceneTemplateSlot[]): number[] {
  const sum = slots.reduce((acc, s) => acc + s.weight, 0);
  const raw = slots.map((s) => Number(((s.weight / sum) * totalSec).toFixed(2)));
  const diff = Number((totalSec - raw.reduce((a, b) => a + b, 0)).toFixed(2));
  raw[raw.length - 1] = Number((raw[raw.length - 1] + diff).toFixed(2));
  return raw;
}

export function generateStoryboard(
  analysis: ProjectAnalysis,
  brief: CreativeBrief,
  options: {
    fps: 30 | 60;
    capturedScreenshots?: string[];
  },
): Storyboard {
  const slots = DURATION_PLANS[brief.durationSec] ?? DURATION_PLANS[30];
  const durations = distributeDurations(brief.durationSec, slots);
  const lang = brief.language;

  const coreFeatures = analysis.features.slice(0, 4);
  const securityFeatures = analysis.features.filter((f) => f.category === 'security').slice(0, 3);
  const routeBullets = analysis.routes
    .slice(0, 4)
    .map((r) => `${r.app}: ${r.route}`);

  const allScreenshots = options.capturedScreenshots?.length
    ? options.capturedScreenshots
    : analysis.screenshots;

  let cursor = 0;
  const scenes: StoryboardScene[] = slots.map((slot, index) => {
    const durationSec = durations[index];
    const startSec = Number(cursor.toFixed(2));
    const endSec = Number((cursor + durationSec).toFixed(2));
    cursor = endSec;

    const id = index + 1;
    const base = {
      id,
      key: `scene-${id}-${slot.type}`,
      type: slot.type,
      durationSec,
      startSec,
      endSec,
    };

    switch (slot.type) {
      case 'hook':
        return {
          ...base,
          title: 'The Hook',
          eyebrow: localizedText(lang, 'THE PROBLEM', 'समस्या', 'THE REALITY'),
          headline: clampText(brief.hookAngle, 86),
          subheadline: localizedText(
            lang,
            'Teams need automation that is visual, versioned, and observable.',
            'टीमों को ऐसे ऑटोमेशन की ज़रूरत है जो विज़ुअल, वर्ज़न्ड और विश्वसनीय हो।',
            'Teams ko chahiye automation jo visual, versioned aur observable ho.',
          ),
          narration: localizedText(
            lang,
            `${brief.hookAngle} Teams need one reliable system to build, run, and observe every step.`,
            `${brief.hookAngle} अब समय है एक भरोसेमंद सिस्टम अपनाने का।`,
            `${brief.hookAngle} Ab waqt hai ek reliable visual system use karne ka.`,
          ),
          bullets: [
            localizedText(lang, 'Brittle scripts', 'कमज़ोर स्क्रिप्ट्स', 'Brittle scripts'),
            localizedText(lang, 'Zero visibility', 'कोई विज़िबिलिटी नहीं', 'Zero visibility'),
            localizedText(lang, 'Hidden failures', 'छिपी हुई त्रुटियाँ', 'Hidden failures'),
          ],
          transitionIn: 'fade',
          cameraMotion: 'push-in',
          visualMode: 'typography',
          sfxCue: 'rise',
          sourceRefs: ['README.md'],
        };

      case 'intro':
        return {
          ...base,
          title: 'Product Introduction',
          eyebrow: localizedText(lang, 'INTRODUCING', 'प्रस्तुत है', 'MEET'),
          headline: analysis.projectName,
          subheadline: clampText(analysis.tagline, 96),
          narration: localizedText(
            lang,
            `Meet ${analysis.projectName}. ${analysis.tagline}`,
            `मिलिए ${analysis.projectName} से। ${analysis.tagline}`,
            `Miliye ${analysis.projectName} se. ${analysis.tagline}`,
          ),
          bullets: analysis.techStack.slice(0, 4),
          transitionIn: 'zoom',
          cameraMotion: 'float-3d',
          visualMode: '3d-motion',
          sfxCue: 'impact',
          sourceRefs: ['README.md', 'package.json'],
        };

      case 'product-ui': {
        const shot = allScreenshots[0];
        return {
          ...base,
          title: 'Product Interface',
          eyebrow: shot
            ? localizedText(lang, 'LIVE CAPTURE', 'लाइव स्क्रीन', 'REAL UI')
            : localizedText(lang, 'VERIFIED SURFACES', 'वेरिफ़ाइड ऐप्स', 'APP ARCHITECTURE'),
          headline: localizedText(
            lang,
            'Built for builders and operators alike.',
            'बिल्डर्स और ऑपरेटर्स दोनों के लिए निर्मित।',
            'Builders aur operators dono ke liye crafted.',
          ),
          subheadline: clampText(
            shot
              ? `Real browser capture from ${analysis.projectName}.`
              : `${analysis.routes.length} routes discovered across ${analysis.packages.length} repository packages.`,
            110,
          ),
          narration: localizedText(
            lang,
            `Inside ${analysis.projectName}, every workspace, workflow, and operations view lives in one coherent interface.`,
            `${analysis.projectName} के अंदर हर वर्कस्पेस, वर्कफ़्लो और ऑपरेशंस व्यू एक साफ़ इंटरफ़ेस में मिलता है।`,
            `${analysis.projectName} ke andar har workspace, workflow aur operations view ek clean UI mein milta hai.`,
          ),
          bullets: routeBullets.length ? routeBullets : coreFeatures.slice(0, 3).map((f) => f.title),
          transitionIn: 'slide-left',
          cameraMotion: 'float-3d',
          visualMode: shot ? 'screenshot' : '3d-motion',
          screenshotPath: shot,
          sfxCue: 'whoosh',
          sourceRefs: analysis.routes.slice(0, 3).map((r) => r.file),
        };
      }

      case 'features':
        return {
          ...base,
          title: 'Core Features',
          eyebrow: localizedText(lang, 'VERIFIED CAPABILITIES', 'मुख्य फ़ीचर्स', 'CORE FEATURES'),
          headline: localizedText(
            lang,
            'Engineered for real production workloads.',
            'असली प्रोडक्शन वर्कलोड्स के लिए तैयार।',
            'Real production workloads ke liye built.',
          ),
          subheadline: clampText(
            `${coreFeatures.length} repository-verified pillars powering ${analysis.projectName}.`,
            95,
          ),
          narration: localizedText(
            lang,
            `From ${coreFeatures.map((f) => f.title).slice(0, 3).join(', ')} — every feature is built straight into the core platform.`,
            `${coreFeatures.map((f) => f.title).slice(0, 3).join(', ')} — हर मुख्य फ़ीचर प्लेटफ़ॉर्म के अंदर ही तैयार है।`,
            `${coreFeatures.map((f) => f.title).slice(0, 3).join(', ')} — sab kuch platform ke core mein built-in hai.`,
          ),
          bullets: coreFeatures.map((f) => f.title),
          transitionIn: 'wipe',
          cameraMotion: 'pan-right',
          visualMode: '3d-motion',
          sfxCue: 'chime',
          sourceRefs: coreFeatures.map((f) => f.source),
        };

      case 'workflow':
        return {
          ...base,
          title: 'How It Works',
          eyebrow: localizedText(lang, 'EXECUTION FLOW', 'वर्कफ़्लो', 'HOW IT WORKS'),
          headline: localizedText(
            lang,
            'Design once. Execute reliably. Observe every step.',
            'एक बार डिज़ाइन करें। भरोसे से चलाएँ। हर स्टेप देखें।',
            'Ek baar design karo. Reliably run karo. Har step observe karo.',
          ),
          subheadline: clampText(
            analysis.workflowSteps.map((s) => s.label).join('  →  '),
            96,
          ),
          narration: localizedText(
            lang,
            `Move seamlessly from ${analysis.workflowSteps.map((s) => s.label).join(' to ')}.`,
            `${analysis.workflowSteps.map((s) => s.label).join(' से ')} तक हर चरण पूरी तरह नियंत्रित है।`,
            `${analysis.workflowSteps.map((s) => s.label).join(' se ')} tak har step seamless hai.`,
          ),
          bullets: analysis.workflowSteps.map((s) => `${s.label} — ${s.detail}`),
          transitionIn: 'slide-left',
          cameraMotion: 'push-in',
          visualMode: 'workflow-dag',
          sfxCue: 'whoosh',
          sourceRefs: ['README.md'],
        };

      case 'tech':
        return {
          ...base,
          title: 'Architecture & Stack',
          eyebrow: localizedText(lang, 'UNDER THE HOOD', 'तकनीकी संरचना', 'ARCHITECTURE'),
          headline: localizedText(
            lang,
            'Modern stack. Isolated execution. Zero guesswork.',
            'आधुनिक टेक स्टैक। सुरक्षित और अलग एक्सीक्यूशन।',
            'Modern stack. Secure execution. Built to scale.',
          ),
          subheadline: clampText(
            `${analysis.techStack.slice(0, 6).join(' · ')}`,
            96,
          ),
          narration: localizedText(
            lang,
            `Powered by ${analysis.techStack.slice(0, 5).join(', ')} with server-enforced security boundaries.`,
            `${analysis.techStack.slice(0, 5).join(', ')} पर आधारित मजबूत आर्किटेक्चर।`,
            `${analysis.techStack.slice(0, 5).join(', ')} se powered rock-solid architecture.`,
          ),
          bullets: analysis.integrations.length
            ? analysis.integrations.slice(0, 6)
            : analysis.techStack.slice(0, 6),
          transitionIn: 'zoom',
          cameraMotion: 'static-focus',
          visualMode: 'tech-grid',
          sfxCue: 'click',
          sourceRefs: analysis.packages.slice(0, 4).map((p) => p.path),
        };

      case 'result':
        return {
          ...base,
          title: 'Platform Outcome',
          eyebrow: localizedText(lang, 'BUILT FOR TRUST', 'विश्वसनीय परिणाम', 'WHY IT MATTERS'),
          headline: localizedText(
            lang,
            'Ship automations with enterprise-grade clarity.',
            'स्पष्टता और सुरक्षा के साथ तेज़ी से शिप करें।',
            'Clarity aur security ke saath fast ship karo.',
          ),
          subheadline: clampText(
            securityFeatures.length
              ? securityFeatures.map((f) => f.title).join(' · ')
              : 'Every claim grounded directly in the repository.',
            96,
          ),
          narration: localizedText(
            lang,
            `Security, auditability, and step-level observability built right into ${analysis.projectName}.`,
            `सुरक्षा, ऑडिट लॉग्स और स्टेप-लेवल विज़िबिलिटी — सब कुछ ${analysis.projectName} में पहले से शामिल है।`,
            `Security, audit trails aur observability — sab ${analysis.projectName} mein built-in hai.`,
          ),
          bullets: securityFeatures.length
            ? securityFeatures.map((f) => f.title)
            : ['Server-enforced boundaries', 'Immutable versioning', 'Full auditability'],
          transitionIn: 'fade',
          cameraMotion: 'pull-out',
          visualMode: 'typography',
          sfxCue: 'chime',
          sourceRefs: securityFeatures.map((f) => f.source),
        };

      case 'closing':
        return {
          ...base,
          title: 'Closing & CTA',
          eyebrow: localizedText(lang, 'SHIP NOW', 'अभी शुरू करें', 'GET STARTED'),
          headline: analysis.projectName,
          subheadline: clampText(analysis.tagline, 80),
          narration: localizedText(
            lang,
            `${brief.cta}. ${analysis.websiteUrl || analysis.projectName}.`,
            `${brief.cta}. ${analysis.websiteUrl || analysis.projectName}.`,
            `${brief.cta}. ${analysis.websiteUrl || analysis.projectName}.`,
          ),
          bullets: [brief.cta, analysis.websiteUrl].filter(Boolean),
          transitionIn: 'zoom',
          cameraMotion: 'push-in',
          visualMode: '3d-motion',
          sfxCue: 'impact',
          sourceRefs: ['README.md'],
        };
    }
  });

  return {
    projectName: analysis.projectName,
    tagline: analysis.tagline,
    websiteUrl: analysis.websiteUrl,
    cta: brief.cta,
    style: brief.style,
    language: lang,
    width: 1920,
    height: 1080,
    fps: options.fps,
    totalDurationSec: brief.durationSec,
    totalFrames: Math.round(brief.durationSec * options.fps),
    brand: analysis.brand,
    scenes,
    workflowSteps: analysis.workflowSteps,
    techStack: analysis.techStack,
    features: analysis.features.slice(0, 6),
    generatedAt: new Date().toISOString(),
  };
}
