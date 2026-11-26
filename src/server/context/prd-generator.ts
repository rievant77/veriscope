import fs from 'node:fs';
import path from 'node:path';
import type {
  StandardizedPRD,
  StandardizedFeature,
  PlannedTestCase,
  TestPlan,
  TestPillar,
} from '../../shared/types.js';
import type { AIProvider } from '../ai/provider.js';
import type { CodebaseSummary } from './code-scanner.js';

export interface ParsedPrdContext {
  overview: string;
  routes: string[];
  features: StandardizedFeature[];
  condensedText: string;
}

/**
 * Resolves PRD / test instructions from an explicit Markdown/Text file path,
 * an inline string, or an inline string that points to an existing .md/.markdown/.txt file on disk.
 */
export function resolvePrdInstructionInput(
  inlineTextOrPath?: string,
  explicitFilePath?: string
): string | undefined {
  const parts: string[] = [];

  if (explicitFilePath && explicitFilePath.trim()) {
    const resolvedFile = path.resolve(explicitFilePath.trim());
    if (!fs.existsSync(resolvedFile) || !fs.statSync(resolvedFile).isFile()) {
      throw new Error(`File instruksi PRD tidak ditemukan: ${resolvedFile}`);
    }
    parts.push(fs.readFileSync(resolvedFile, 'utf8').trim());
  }

  if (inlineTextOrPath && inlineTextOrPath.trim()) {
    const candidate = inlineTextOrPath.trim();
    const looksLikeFile =
      /\.(md|markdown|txt)$/i.test(candidate) && !candidate.includes('\n');
    if (looksLikeFile) {
      const resolvedCandidate = path.resolve(candidate);
      if (
        fs.existsSync(resolvedCandidate) &&
        fs.statSync(resolvedCandidate).isFile()
      ) {
        parts.push(fs.readFileSync(resolvedCandidate, 'utf8').trim());
      } else {
        parts.push(candidate);
      }
    } else {
      parts.push(candidate);
    }
  }

  return parts.length > 0 ? parts.join('\n\n') : undefined;
}

/**
 * Parses a Markdown PRD (even large 40KB-100KB documents) to extract:
 * - Overview
 * - All clean web routes (/login, /penagihan, /warga, /laporan, etc.)
 * - Feature headings and acceptance criteria
 * - A condensed summary safe for CLI/LLM prompt limits (< 10,000 chars)
 */
export function extractStructuredPrdContext(prdText: string): ParsedPrdContext {
  const lines = prdText.split(/\r?\n/);
  const routesSet = new Set<string>(['/']);
  const features: StandardizedFeature[] = [];

  // Extract clean navigable routes mentioned in backticks, GET /route, or markdown text
  const routeRegex = /(?:`|\bGET\s+|\bRoute:\s*`?)(\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*)/g;
  for (const match of prdText.matchAll(routeRegex)) {
    const route = match[1];
    if (
      route &&
      !route.startsWith('/api') &&
      !route.includes('{') &&
      !route.includes('.') &&
      route.length <= 45
    ) {
      routesSet.add(route);
    }
  }

  let currentHeading = '';
  let currentLines: string[] = [];

  const flushSection = () => {
    if (!currentHeading) return;
    const lower = currentHeading.toLowerCase();
    if (
      lower.includes('daftar isi') ||
      lower.includes('table of contents') ||
      lower.includes('prasyarat lingkungan')
    ) {
      return;
    }

    const body = currentLines.join('\n').trim();
    if (!body && !/^F-\d+/i.test(currentHeading)) return;

    const sectionRoutes = new Set<string>();
    for (const m of (currentHeading + '\n' + body).matchAll(routeRegex)) {
      const r = m[1];
      if (r && !r.startsWith('/api') && !r.includes('{') && !r.includes('.')) {
        sectionRoutes.add(r);
      }
    }

    const bullets = currentLines
      .map((l) => l.trim())
      .filter((l) => /^[-*+]\s+|^\d+\.\s+/.test(l))
      .map((l) => l.replace(/^[-*+]\s+|^\d+\.\s+/, '').trim())
      .filter((l) => l.length > 6)
      .slice(0, 4);

    const description =
      bullets[0] ||
      body.replace(/\s+/g, ' ').slice(0, 220) ||
      `Verifikasi fitur ${currentHeading}`;

    features.push({
      id: `feat-prd-${features.length + 1}`,
      name: currentHeading,
      description,
      expectedRoutes:
        sectionRoutes.size > 0 ? Array.from(sectionRoutes).slice(0, 3) : ['/'],
      acceptanceCriteria:
        bullets.length > 0
          ? bullets
          : [`Fitur "${currentHeading}" tersedia dan berfungsi sesuai PRD`],
    });
  };

  for (const line of lines) {
    const headingMatch = line.match(/^#{2,3}\s+(.+)$/);
    if (headingMatch && headingMatch[1]) {
      flushSection();
      currentHeading = headingMatch[1].trim();
      currentLines = [];
    } else if (currentHeading) {
      currentLines.push(line);
    }
  }
  flushSection();

  const firstParagraph = lines
    .map((l) => l.trim())
    .filter((l) => l.length > 10 && !l.startsWith('#') && !l.startsWith('|'))
    .slice(0, 3)
    .join(' ')
    .slice(0, 320);

  const routes = Array.from(routesSet).slice(0, 20);
  const prioritizedFeatures = features.slice(0, 25);

  const condensedLines: string[] = [
    `PRD Overview: ${firstParagraph || prdText.slice(0, 240)}`,
    `Extracted Navigable Routes: ${routes.join(', ')}`,
    `Extracted Features (${features.length} total, showing key specifications):`,
    ...prioritizedFeatures.map(
      (f) =>
        `- ${f.name} [Routes: ${f.expectedRoutes.join(', ')}]: ${f.description.slice(0, 140)} | Criteria: ${f.acceptanceCriteria.slice(0, 2).join('; ').slice(0, 180)}`
    ),
  ];

  // If the PRD was short plain text without markdown headings, include full raw text
  const condensedText =
    prdText.length <= 6000
      ? prdText
      : condensedLines.join('\n').slice(0, 9500);

  return {
    overview: firstParagraph || prdText.slice(0, 240),
    routes,
    features: prioritizedFeatures,
    condensedText,
  };
}

export interface GeneratePlanOptions {
  targetUrl: string;
  codebaseSummary?: CodebaseSummary;
  prdText?: string;
  initialDomSummary?: string;
  pillars: TestPillar[];
  aiProvider: AIProvider;
  onWarning?: (message: string) => void;
}

/**
 * Synthesizes a TestSprite-style Standardized PRD and categorized Test Plan
 * from target codebase summary, user PRD text (including large .md documents), and initial DOM snapshot.
 */
export async function generateStandardizedPRDAndPlan(
  options: GeneratePlanOptions
): Promise<TestPlan> {
  const {
    targetUrl,
    codebaseSummary,
    prdText,
    initialDomSummary,
    pillars,
    aiProvider,
    onWarning,
  } = options;

  const parsedPrd = prdText ? extractStructuredPrdContext(prdText) : undefined;
  const initialPathname = (() => {
    try {
      return new URL(targetUrl).pathname || '/';
    } catch {
      return '/';
    }
  })();

  const detectedRoutes = Array.from(
    new Set([
      initialPathname,
      ...(codebaseSummary?.detectedRoutes ?? []),
      ...(parsedPrd?.routes ?? []),
    ])
  )
    .filter((r) => !(initialPathname !== '/' && r === '/' && !prdText?.includes('`/`')))
    .slice(0, 20);

  const prompt = `You are a Principal QA Architect building a TestSprite-style Standardized PRD and Autonomous Test Plan.
You MUST strictly follow the user's PRD features, routes, and business rules below.

Target URL: ${targetUrl}
Active Testing Pillars: ${pillars.join(', ')}
Detected Routes: ${detectedRoutes.join(', ')}

${
  codebaseSummary
    ? `Codebase Summary (Read-Only Analysis):
- Project Name: ${codebaseSummary.projectName}
- Framework: ${codebaseSummary.framework}
- Key Source Files:
${codebaseSummary.sourceFiles
  .slice(0, 15)
  .map(
    (f) =>
      `  * ${f.relativePath}${f.inferredRoute ? ` (route: ${f.inferredRoute})` : ''}${
        f.formsCount ? ` [forms: ${f.formsCount}]` : ''
      }`
  )
  .join('\n')}`
    : ''
}

${
  parsedPrd
    ? `User PRD / Expected Features Specification (MUST FOLLOW THIS):\n${parsedPrd.condensedText}`
    : 'User PRD: Not provided (Infer expected features from codebase/DOM)'
}

${initialDomSummary ? `Initial Landing Page DOM Snapshot:\n${initialDomSummary.slice(0, 2200)}` : ''}

Generate a JSON object with this exact shape:
{
  "prd": {
    "projectOverview": "Concise overview of the application based on the PRD",
    "targetUrl": "${targetUrl}",
    "detectedRoutes": ${JSON.stringify(detectedRoutes.slice(0, 10))},
    "generatedAt": "${new Date().toISOString()}",
    "features": [
      {
        "id": "feat-1",
        "name": "Exact feature name from PRD",
        "description": "What this feature must do according to PRD",
        "expectedRoutes": ["/route"],
        "acceptanceCriteria": ["Specific criterion from PRD"]
      }
    ]
  },
  "testCases": [
    {
      "id": "tc-1",
      "pillar": "prd-compliance",
      "title": "Specific PRD test case title",
      "featureId": "feat-1",
      "targetRoute": "/route",
      "objective": "Verify this specific PRD requirement on /route",
      "steps": ["Navigate to /route", "Interact with feature", "Verify expected behavior"],
      "expectedOutcome": "Exact expected outcome from PRD"
    }
  ]
}
Include 5 to 10 concrete testCases that directly test the routes and features from the User PRD across active pillars (${pillars.join(', ')}).`;

  try {
    const generated = await aiProvider.generateStructured<TestPlan>(prompt);
    if (
      generated &&
      generated.prd &&
      Array.isArray(generated.prd.features) &&
      Array.isArray(generated.testCases) &&
      generated.testCases.length > 0
    ) {
      return {
        prd: {
          projectOverview:
            generated.prd.projectOverview ||
            parsedPrd?.overview ||
            `Autonomous test specification for ${targetUrl}`,
          targetUrl,
          detectedRoutes:
            generated.prd.detectedRoutes?.length
              ? Array.from(new Set([...generated.prd.detectedRoutes, ...detectedRoutes]))
              : detectedRoutes,
          generatedAt: generated.prd.generatedAt || new Date().toISOString(),
          features: generated.prd.features,
        },
        testCases: generated.testCases.map((tc, idx) => ({
          ...tc,
          id: tc.id || `tc-${idx + 1}`,
          targetRoute: tc.targetRoute || '/',
          status: 'pending',
        })),
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    onWarning?.(
      `Peringatan AI Planner (${aiProvider.name}): ${msg}. Menggunakan parser PRD Markdown deterministik.`
    );
  }

  return buildFallbackTestPlan({
    targetUrl,
    codebaseSummary,
    parsedPrd,
    prdText,
    pillars,
    detectedRoutes,
  });
}

function buildFallbackTestPlan(params: {
  targetUrl: string;
  codebaseSummary?: CodebaseSummary;
  parsedPrd?: ParsedPrdContext;
  prdText?: string;
  pillars: TestPillar[];
  detectedRoutes: string[];
}): TestPlan {
  const {
    targetUrl,
    codebaseSummary,
    parsedPrd,
    prdText,
    pillars,
    detectedRoutes,
  } = params;
  const projectName =
    codebaseSummary?.projectName || new URL(targetUrl).hostname;

  const features: StandardizedFeature[] =
    parsedPrd && parsedPrd.features.length > 0
      ? parsedPrd.features.slice(0, 12)
      : detectedRoutes.slice(0, 5).map((route, idx) => ({
          id: `feat-${idx + 1}`,
          name:
            route === '/'
              ? 'Landing & Navigation Flow'
              : `Route ${route} Feature Flow`,
          description:
            prdText && idx === 0
              ? prdText.slice(0, 300)
              : `Core user interface and interactive controls on ${route}`,
          expectedRoutes: [route],
          acceptanceCriteria: [
            `Route ${route} renders with HTTP 200 and zero uncaught JS exceptions`,
            'All visible interactive buttons, links, and forms respond properly',
          ],
        }));

  const prd: StandardizedPRD = {
    projectOverview: parsedPrd?.overview
      ? `Standardized PRD for ${projectName}: ${parsedPrd.overview}`
      : `Standardized specification synthesized for ${projectName} (${targetUrl}) across ${detectedRoutes.length} route(s).`,
    targetUrl,
    detectedRoutes,
    generatedAt: new Date().toISOString(),
    features,
  };

  const testCases: PlannedTestCase[] = [];

  // Map PRD features & routes directly into test cases
  if (pillars.includes('prd-compliance') || pillars.includes('functional')) {
    const usedRoutes = new Set<string>();
    for (const feat of features.slice(0, 8)) {
      const targetRoute = feat.expectedRoutes[0] || '/';
      usedRoutes.add(targetRoute);
      testCases.push({
        id: `tc-prd-${testCases.length + 1}`,
        pillar: pillars.includes('prd-compliance')
          ? 'prd-compliance'
          : 'functional',
        title: `Verifikasi PRD: ${feat.name}`,
        featureId: feat.id,
        targetRoute,
        objective: feat.description,
        steps: [
          `Navigasi ke route ${targetRoute}`,
          ...feat.acceptanceCriteria.slice(0, 2),
        ],
        expectedOutcome: feat.acceptanceCriteria.join('; '),
        status: 'pending',
      });
    }

    for (const route of detectedRoutes) {
      if (usedRoutes.has(route) || testCases.length >= 10) continue;
      testCases.push({
        id: `tc-func-${testCases.length + 1}`,
        pillar: 'functional',
        title: `Functional Flow & Interactive Elements on ${route}`,
        targetRoute: route,
        objective: `Verify navigation, interactive controls, and form behavior on ${route}`,
        steps: [
          `Navigate to ${route}`,
          'Inspect interactive controls (buttons, inputs, links)',
          'Interact with primary controls and verify response',
        ],
        expectedOutcome: 'Controls respond without broken links or unhandled errors',
        status: 'pending',
      });
    }
  }

  if (pillars.includes('console-network')) {
    testCases.push({
      id: `tc-err-${testCases.length + 1}`,
      pillar: 'console-network',
      title: 'Runtime Console & Network 4xx/5xx Error Audit',
      targetRoute: '/',
      objective:
        'Detect uncaught JS exceptions, console.error logs, and failed network requests',
      steps: [
        'Monitor browser console and network waterfall during page load and interactions',
      ],
      expectedOutcome: 'Zero uncaught exceptions and zero unexpected 4xx/5xx responses',
      status: 'pending',
    });
  }

  if (pillars.includes('performance')) {
    testCases.push({
      id: `tc-perf-${testCases.length + 1}`,
      pillar: 'performance',
      title: 'Core Web Vitals & Asset Speed Audit',
      targetRoute: '/',
      objective:
        'Measure TTFB, FCP, LCP, CLS, DOM completion, and slow network resources',
      steps: [
        'Collect navigation timing and Core Web Vitals via PerformanceObserver',
        'Analyze resource transfer weights and slow endpoints (>1500ms)',
      ],
      expectedOutcome: 'LCP < 2500ms, CLS < 0.1, TTFB < 600ms',
      status: 'pending',
    });
  }

  if (pillars.includes('ui-security')) {
    testCases.push({
      id: `tc-uisec-${testCases.length + 1}`,
      pillar: 'ui-security',
      title:
        'Responsive Layout (Desktop/Mobile), Accessibility & Security Hygiene',
      targetRoute: '/',
      objective:
        'Check desktop/mobile overflow, broken images, ARIA labels, and HTTP security headers',
      steps: [
        'Audit Desktop (1280x800) and Mobile (390x844) layout for horizontal overflow',
        'Check images, form labels, and security headers',
      ],
      expectedOutcome:
        'No horizontal scroll bleed on mobile, accessible forms, and clean security headers',
      status: 'pending',
    });
  }

  return { prd, testCases };
}
