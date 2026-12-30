import fs from 'node:fs';
import path from 'node:path';
import type {
  BrandTokens,
  FeatureEvidence,
  PackageSummary,
  ProjectAnalysis,
  RouteInfo,
} from './types.js';
import { clampText, isSensitiveFile, redactSecrets, sanitizeUrl } from './security.js';

const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.turbo',
  'dist',
  'build',
  'out',
  'coverage',
  '.pnpm-store',
  '__pycache__',
  '.venv',
  'venv',
  'launch-video-output',
]);

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);

function safeReadText(filePath: string): { content: string; redactions: number } | null {
  if (isSensitiveFile(filePath)) return null;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > 512_000) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const { text, count } = redactSecrets(raw);
    return { content: text, redactions: count };
  } catch {
    return null;
  }
}

function safeReadJson<T = Record<string, unknown>>(filePath: string): T | null {
  const res = safeReadText(filePath);
  if (!res) return null;
  try {
    return JSON.parse(res.content) as T;
  } catch {
    return null;
  }
}

function walkFiles(root: string, maxDepth = 5, maxFiles = 2000): string[] {
  const results: string[] = [];
  const stack: Array<{ dir: string; depth: number }> = [{ dir: root, depth: 0 }];

  while (stack.length > 0 && results.length < maxFiles) {
    const current = stack.pop();
    if (!current) break;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (IGNORE_DIRS.has(entry.name) || entry.name.startsWith('.git')) continue;
        if (current.depth < maxDepth) {
          stack.push({ dir: path.join(current.dir, entry.name), depth: current.depth + 1 });
        }
      } else if (entry.isFile()) {
        const full = path.join(current.dir, entry.name);
        if (!isSensitiveFile(full)) results.push(full);
        if (results.length >= maxFiles) break;
      }
    }
  }
  return results;
}

function titleCase(value: string): string {
  return value
    .replace(/^@[^/]+\//, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase())
    .trim();
}

function extractReadmeMeta(readme: string): {
  title?: string;
  tagline?: string;
  summary?: string;
  features: FeatureEvidence[];
  workflowSteps: ProjectAnalysis['workflowSteps'];
  websiteUrl?: string;
} {
  const lines = readme.split(/\r?\n/);
  let title: string | undefined;
  let tagline: string | undefined;
  const paragraphs: string[] = [];
  const features: FeatureEvidence[] = [];
  const workflowSteps: ProjectAnalysis['workflowSteps'] = [];
  let inCodeFence = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (rawLine.startsWith('```')) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence || !rawLine || rawLine === '---') continue;

    if (!title && rawLine.startsWith('# ')) {
      title = rawLine.replace(/^#\s+/, '').replace(/[*_`]/g, '').trim();
      continue;
    }

    if (
      title &&
      !tagline &&
      ((rawLine.startsWith('**') && rawLine.endsWith('**')) ||
        (rawLine.startsWith('>') && rawLine.length > 8))
    ) {
      tagline = rawLine
        .replace(/^>\s*/, '')
        .replace(/^\*\*|\*\*$/g, '')
        .trim();
      continue;
    }

    if (
      !rawLine.startsWith('#') &&
      !rawLine.startsWith('|') &&
      !rawLine.startsWith('-') &&
      !rawLine.startsWith('*') &&
      !rawLine.startsWith('!') &&
      !rawLine.startsWith('<') &&
      rawLine.length > 45 &&
      paragraphs.length < 3
    ) {
      paragraphs.push(rawLine.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`]/g, ''));
    }

    // Bullet feature extraction: - **Title** — description
    const bulletMatch = rawLine.match(/^[-*]\s+\*\*([^*]{3,70})\*\*\s*[—–:\-]\s*(.{12,240})$/);
    if (bulletMatch && features.length < 14) {
      const fTitle = bulletMatch[1].replace(/[`*]/g, '').trim();
      const fDesc = bulletMatch[2].replace(/[`*]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
      const lower = `${fTitle} ${fDesc}`.toLowerCase();
      let category: FeatureEvidence['category'] = 'core';
      if (/rbac|auth|encrypt|sandbox|audit|suspend|security|cookie|hmac/.test(lower)) category = 'security';
      else if (/queue|worker|redis|postgres|prisma|monorepo|version/.test(lower)) category = 'architecture';
      else if (/dashboard|admin|analyst|support|console/.test(lower)) category = 'platform';
      else if (/webhook|openai|api|http|cron|schedule|integration/.test(lower)) category = 'integration';

      features.push({
        title: clampText(fTitle, 52),
        description: clampText(fDesc, 140),
        source: `README.md:${i + 1}`,
        verified: true,
        category,
      });
    }
  }

  // Extract a clean non-localhost URL if present in README
  let websiteUrl: string | undefined;
  const urlMatches = readme.match(/https?:\/\/[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/[^\s)"'<>]*)?/g) ?? [];
  for (const candidate of urlMatches) {
    if (/github\.com|localhost|example\.com|fonts\.googleapis|shields\.io|badge/i.test(candidate)) continue;
    const cleaned = sanitizeUrl(candidate);
    if (cleaned) {
      websiteUrl = cleaned;
      break;
    }
  }

  // Look for flowchart / mermaid stages in README for authentic workflow steps
  const mermaidBlock = readme.match(/```mermaid([\s\S]*?)```/i);
  if (mermaidBlock) {
    const labelMatches = Array.from(mermaidBlock[1].matchAll(/\["([^"]{3,48})"/g));
    const kinds: Array<'trigger' | 'process' | 'logic' | 'output'> = ['trigger', 'process', 'logic', 'output'];
    for (let idx = 0; idx < labelMatches.length && workflowSteps.length < 5; idx++) {
      const clean = labelMatches[idx][1].replace(/\\n/g, ' · ').trim();
      if (/browser|operator|user/i.test(clean)) continue;
      workflowSteps.push({
        label: clampText(clean.split('·')[0].trim(), 28),
        detail: clampText(clean, 56),
        kind: kinds[workflowSteps.length % kinds.length],
      });
    }
  }

  return {
    title,
    tagline,
    summary: paragraphs[0] ? clampText(paragraphs[0], 260) : undefined,
    features,
    workflowSteps,
    websiteUrl,
  };
}

function detectTechStack(allDeps: Set<string>, files: string[]): string[] {
  const map: Array<[RegExp, string]> = [
    [/^next$/, 'Next.js'],
    [/^react$/, 'React'],
    [/^vue$/, 'Vue'],
    [/^svelte$/, 'Svelte'],
    [/^@nestjs\/core$/, 'NestJS'],
    [/^express$/, 'Express'],
    [/^fastify$/, 'Fastify'],
    [/^prisma$|^@prisma\/client$/, 'Prisma'],
    [/^bullmq$/, 'BullMQ'],
    [/^ioredis$|^redis$/, 'Redis'],
    [/^@xyflow\/react$|^reactflow$/, 'React Flow'],
    [/^typescript$/, 'TypeScript'],
    [/^tailwindcss$/, 'Tailwind CSS'],
    [/^zod$/, 'Zod'],
    [/^argon2$/, 'Argon2id'],
    [/^openai$/, 'OpenAI'],
    [/^quickjs/, 'QuickJS Sandbox'],
    [/^turbo$/, 'Turborepo'],
    [/^docker/, 'Docker'],
    [/^playwright/, 'Playwright'],
    [/^remotion$/, 'Remotion'],
  ];

  const found = new Set<string>();
  for (const dep of allDeps) {
    for (const [regex, label] of map) {
      if (regex.test(dep)) found.add(label);
    }
  }
  const relFiles = files.map((f) => f.replace(/\\/g, '/').toLowerCase());
  if (relFiles.some((f) => f.endsWith('schema.prisma'))) found.add('PostgreSQL');
  if (relFiles.some((f) => f.endsWith('dockerfile') || f.endsWith('docker-compose.yml'))) found.add('Docker');
  if (relFiles.some((f) => f.endsWith('requirements.txt') || f.endsWith('pyproject.toml'))) found.add('Python');
  if (relFiles.some((f) => f.includes('sandbox'))) found.add('Isolated Sandbox');

  return Array.from(found);
}

function detectIntegrations(allDeps: Set<string>, readmeText: string): string[] {
  const candidates: Array<[string, RegExp]> = [
    ['OpenAI', /\bopenai\b/i],
    ['PostgreSQL', /\bpostgres(?:ql)?\b|neon/i],
    ['Redis / BullMQ', /\bredis\b|\bbullmq\b/i],
    ['Signed Webhooks (HMAC-SHA256)', /\bwebhook\b|hmac/i],
    ['Cron Schedules', /\bcron\b|schedule/i],
    ['Stripe', /\bstripe\b/i],
    ['GitHub Actions', /github\/workflows|codeql/i],
    ['Docker', /\bdocker\b/i],
    ['Render Blueprint', /render\.yaml|render blueprint/i],
    ['k6 Load Testing', /\bk6\b/i],
  ];

  const depsStr = Array.from(allDeps).join(' ');
  const found: string[] = [];
  for (const [label, regex] of candidates) {
    if (regex.test(depsStr) || regex.test(readmeText)) {
      found.push(label);
    }
  }
  return found;
}

function extractRoutes(projectRoot: string, files: string[]): RouteInfo[] {
  const routes: RouteInfo[] = [];
  for (const file of files) {
    const rel = path.relative(projectRoot, file).replace(/\\/g, '/');
    const nextAppMatch = rel.match(/^(?:apps\/([^/]+)\/)?(?:src\/)?app\/(.+)\/page\.(?:tsx|jsx|ts|js)$/);
    const nextRootMatch = rel.match(/^(?:apps\/([^/]+)\/)?(?:src\/)?app\/page\.(?:tsx|jsx|ts|js)$/);
    if (nextRootMatch) {
      const app = nextRootMatch[1] ?? 'app';
      routes.push({ app, route: '/', file: rel, isPublic: true });
      continue;
    }
    if (nextAppMatch) {
      const app = nextAppMatch[1] ?? 'app';
      const cleaned = nextAppMatch[2]
        .split('/')
        .filter((seg) => !(seg.startsWith('(') && seg.endsWith(')')))
        .join('/');
      const route = `/${cleaned}`;
      const isPublic =
        !/^\/(dashboard|executions|settings|workflows|admin|support|templates)/.test(route) &&
        !route.includes('[');
      routes.push({ app, route, file: rel, isPublic });
    }
  }
  return routes.sort((a, b) => a.app.localeCompare(b.app) || a.route.localeCompare(b.route));
}

function extractBrandTokens(
  projectRoot: string,
  files: string[],
  projectName: string,
): { brand: BrandTokens; redactions: number } {
  let redactions = 0;
  const brand: BrandTokens = {
    primaryColor: '#1d8069',
    secondaryColor: '#115b49',
    accentColor: '#35a878',
    backgroundColor: '#0b1412',
    surfaceColor: '#13221e',
    inkColor: '#f3f7f5',
    mutedColor: '#98aba4',
    headingFont: 'Space Grotesk, Manrope, Segoe UI, sans-serif',
    bodyFont: 'Inter, DM Sans, Segoe UI, sans-serif',
    monoFont: 'JetBrains Mono, Consolas, monospace',
    logoMark: projectName.slice(0, 1).toUpperCase() || 'P',
  };

  // Search global CSS files for CSS custom properties & fonts
  const cssCandidates = files.filter((f) => /globals?\.css$/i.test(f)).slice(0, 4);
  for (const cssFile of cssCandidates) {
    const res = safeReadText(cssFile);
    if (!res) continue;
    redactions += res.redactions;
    const css = res.content;

    const primaryMatch =
      css.match(/--(?:ff-)?(?:primary|green|brand|accent)\s*:\s*(#[0-9a-fA-F]{3,8})/i) ??
      css.match(/background\s*:\s*(#[0-9a-fA-F]{6})/);
    if (primaryMatch && primaryMatch[1].toLowerCase() !== '#ffffff' && primaryMatch[1].toLowerCase() !== '#f7f9f7') {
      brand.primaryColor = primaryMatch[1];
    }
    const darkMatch = css.match(/--(?:ff-)?(?:primary-dark|green-dark|secondary)\s*:\s*(#[0-9a-fA-F]{3,8})/i);
    if (darkMatch) brand.secondaryColor = darkMatch[1];

    if (/Space\+Grotesk|Space Grotesk/i.test(css)) brand.headingFont = 'Space Grotesk, Segoe UI, sans-serif';
    else if (/Manrope/i.test(css)) brand.headingFont = 'Manrope, Segoe UI, sans-serif';

    if (/Inter/i.test(css)) brand.bodyFont = 'Inter, Segoe UI, sans-serif';
    else if (/DM Sans/i.test(css)) brand.bodyFont = 'DM Sans, Segoe UI, sans-serif';

    if (/JetBrains\+Mono|JetBrains Mono/i.test(css)) brand.monoFont = 'JetBrains Mono, Consolas, monospace';
    break;
  }

  // Look for logo assets
  const logoCandidate = files.find((f) => {
    const lower = path.basename(f).toLowerCase();
    const ext = path.extname(lower);
    return IMAGE_EXTS.has(ext) && /logo|brand|mark|icon/.test(lower) && !/favicon/i.test(lower);
  });
  if (logoCandidate) {
    brand.logoPath = path.relative(projectRoot, logoCandidate).replace(/\\/g, '/');
  }

  return { brand, redactions };
}

export function inspectProject(
  projectRoot: string,
  overrides?: { projectName?: string; websiteUrl?: string; primaryColor?: string; accentColor?: string; logoPath?: string },
): ProjectAnalysis {
  const absRoot = path.resolve(projectRoot);
  if (!fs.existsSync(absRoot)) {
    throw new Error(`Project directory does not exist: ${absRoot}`);
  }

  const files = walkFiles(absRoot);
  let redactionsApplied = 0;
  const warnings: string[] = [];

  // Read docs
  const docsFound = files
    .filter((f) => /\.(md|mdx)$/i.test(f) && !f.includes('launch-video'))
    .map((f) => path.relative(absRoot, f).replace(/\\/g, '/'))
    .slice(0, 40);

  let readmeText = '';
  const readmePath = path.join(absRoot, 'README.md');
  if (fs.existsSync(readmePath)) {
    const res = safeReadText(readmePath);
    if (res) {
      readmeText = res.content;
      redactionsApplied += res.redactions;
    }
  } else {
    warnings.push('No root README.md found; relying on package metadata and code structure.');
  }

  const readmeMeta = extractReadmeMeta(readmeText);

  // Read package.json files
  const pkgFiles = files.filter((f) => path.basename(f) === 'package.json' && !f.includes('tools' + path.sep + 'launch-video'));
  const packages: PackageSummary[] = [];
  const allDeps = new Set<string>();
  let rootPkg: Record<string, unknown> | null = null;

  for (const pkgFile of pkgFiles.slice(0, 25)) {
    const pkg = safeReadJson<{
      name?: string;
      description?: string;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      scripts?: Record<string, string>;
      packageManager?: string;
    }>(pkgFile);
    if (!pkg) continue;
    const rel = path.relative(absRoot, pkgFile).replace(/\\/g, '/');
    if (rel === 'package.json') rootPkg = pkg;
    const deps = Object.keys(pkg.dependencies ?? {});
    const devDeps = Object.keys(pkg.devDependencies ?? {});
    deps.forEach((d) => allDeps.add(d));
    devDeps.forEach((d) => allDeps.add(d));
    packages.push({
      name: pkg.name ?? path.basename(path.dirname(pkgFile)),
      path: rel,
      description: pkg.description,
      dependencies: deps,
      devDependencies: devDeps,
      scripts: Object.keys(pkg.scripts ?? {}),
    });
  }

  // Detect repo type & package manager
  let packageManager = 'npm';
  if (typeof rootPkg?.packageManager === 'string') {
    packageManager = rootPkg.packageManager.split('@')[0];
  } else if (fs.existsSync(path.join(absRoot, 'pnpm-lock.yaml'))) {
    packageManager = 'pnpm';
  } else if (fs.existsSync(path.join(absRoot, 'yarn.lock'))) {
    packageManager = 'yarn';
  } else if (fs.existsSync(path.join(absRoot, 'bun.lockb'))) {
    packageManager = 'bun';
  }

  let repoType: ProjectAnalysis['repoType'] = 'unknown';
  const hasAppsDir = fs.existsSync(path.join(absRoot, 'apps'));
  const hasPackagesDir = fs.existsSync(path.join(absRoot, 'packages'));
  if (hasAppsDir && hasPackagesDir) repoType = 'monorepo';
  else if (allDeps.has('next') || allDeps.has('react') || allDeps.has('vue')) {
    repoType = allDeps.has('@nestjs/core') || allDeps.has('express') ? 'fullstack-app' : 'frontend-app';
  } else if (allDeps.has('@nestjs/core') || allDeps.has('express') || allDeps.has('fastify')) {
    repoType = 'backend-api';
  } else if (rootPkg) {
    repoType = 'library';
  }

  const rawRootName = typeof rootPkg?.name === 'string' ? rootPkg.name : path.basename(absRoot);
  const projectName = overrides?.projectName?.trim() || readmeMeta.title || titleCase(rawRootName);
  const tagline =
    readmeMeta.tagline ||
    (typeof rootPkg?.description === 'string' ? rootPkg.description : '') ||
    `Built with ${detectTechStack(allDeps, files).slice(0, 3).join(', ') || 'modern software engineering'}.`;
  const summary =
    readmeMeta.summary ||
    `${projectName} is a ${repoType.replace('-', ' ')} discovered in this repository with ${packages.length} package(s).`;

  const websiteUrl = sanitizeUrl(overrides?.websiteUrl) || readmeMeta.websiteUrl || '';
  const techStack = detectTechStack(allDeps, files);
  const integrations = detectIntegrations(allDeps, readmeText);
  const routes = extractRoutes(absRoot, files);
  const { brand, redactions: cssRedactions } = extractBrandTokens(absRoot, files, projectName);
  redactionsApplied += cssRedactions;

  if (overrides?.primaryColor) brand.primaryColor = overrides.primaryColor;
  if (overrides?.accentColor) brand.accentColor = overrides.accentColor;
  if (overrides?.logoPath) brand.logoPath = overrides.logoPath;

  const assets = files
    .filter((f) => IMAGE_EXTS.has(path.extname(f).toLowerCase()))
    .map((f) => path.relative(absRoot, f).replace(/\\/g, '/'))
    .slice(0, 50);

  const screenshots = assets.filter((a) => /screenshot|preview|demo|hero|screen|capture/i.test(a));

  // Ensure we always have at least a few verified features grounded in packages/routes
  const features = [...readmeMeta.features];
  if (features.length < 3) {
    for (const pkg of packages.slice(0, 4)) {
      if (pkg.path === 'package.json') continue;
      features.push({
        title: titleCase(pkg.name),
        description: clampText(pkg.description || `Repository module at ${pkg.path}`, 120),
        source: pkg.path,
        verified: true,
        category: 'architecture',
      });
    }
  }

  // Fallback workflow steps derived from verified routes/architecture
  const workflowSteps =
    readmeMeta.workflowSteps.length >= 3
      ? readmeMeta.workflowSteps
      : [
          { label: 'Design', detail: 'Configure inputs & logic', kind: 'trigger' as const },
          { label: 'Validate', detail: 'Type-safe schema & guard checks', kind: 'logic' as const },
          { label: 'Execute', detail: 'Async runtime & worker queue', kind: 'process' as const },
          { label: 'Observe', detail: 'Logs, metrics & audit history', kind: 'output' as const },
        ];

  if (!websiteUrl) {
    warnings.push('No public production URL found in README; closing CTA will avoid inventing a domain.');
  }

  return {
    projectRoot: absRoot,
    projectName,
    tagline,
    summary,
    websiteUrl,
    repoType,
    packageManager,
    techStack,
    packages,
    routes,
    features,
    workflowSteps,
    integrations,
    assets,
    screenshots,
    brand,
    docsFound,
    warnings,
    redactionsApplied,
    analyzedAt: new Date().toISOString(),
  };
}
