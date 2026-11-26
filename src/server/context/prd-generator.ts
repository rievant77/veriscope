import fs from 'node:fs';
import path from 'node:path';
import type {
  StandardizedPRD,
  PlannedTestCase,
  TestPlan,
  TestPillar,
} from '../../shared/types.js';
import type { AIProvider } from '../ai/provider.js';
import type { CodebaseSummary } from './code-scanner.js';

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
    const looksLikeFile = /\.(md|markdown|txt)$/i.test(candidate) && !candidate.includes('\n');
    if (looksLikeFile) {
      const resolvedCandidate = path.resolve(candidate);
      if (fs.existsSync(resolvedCandidate) && fs.statSync(resolvedCandidate).isFile()) {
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

export interface GeneratePlanOptions {
  targetUrl: string;
  codebaseSummary?: CodebaseSummary;
  prdText?: string;
  initialDomSummary?: string;
  pillars: TestPillar[];
  aiProvider: AIProvider;
}

/**
 * Synthesizes a TestSprite-style Standardized PRD and categorized Test Plan
 * from target codebase summary, user PRD text, and initial DOM snapshot.
 * Includes a deterministic fallback if the AI CLI call fails or times out.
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
  } = options;

  const detectedRoutes = codebaseSummary?.detectedRoutes?.length
    ? codebaseSummary.detectedRoutes
    : ['/'];

  const prompt = `You are a Principal QA Architect building a TestSprite-style Standardized PRD and Autonomous Test Plan.

Target URL: ${targetUrl}
Active Testing Pillars: ${pillars.join(', ')}

${
  codebaseSummary
    ? `Codebase Summary (Read-Only Analysis):
- Project Name: ${codebaseSummary.projectName}
- Framework: ${codebaseSummary.framework}
- Detected Routes: ${codebaseSummary.detectedRoutes.join(', ')}
- Key Source Files:
${codebaseSummary.sourceFiles
  .slice(0, 25)
  .map(
    (f) =>
      `  * ${f.relativePath}${f.inferredRoute ? ` (route: ${f.inferredRoute})` : ''}${
        f.formsCount ? ` [forms: ${f.formsCount}]` : ''
      }${f.headingsFound.length ? ` headings: ${f.headingsFound.join(' | ')}` : ''}`
  )
  .join('\n')}`
    : 'Codebase Summary: Not provided (Black-box mode)'
}

${prdText ? `User PRD / Expected Features Specification:\n${prdText}` : 'User PRD: Not provided (Infer expected features from codebase/DOM)'}

${initialDomSummary ? `Initial Landing Page DOM Snapshot:\n${initialDomSummary.slice(0, 3000)}` : ''}

Generate a JSON object with this exact shape:
{
  "prd": {
    "projectOverview": "Concise overview of the application and its core purpose",
    "targetUrl": "${targetUrl}",
    "detectedRoutes": ["/"],
    "generatedAt": "${new Date().toISOString()}",
    "features": [
      {
        "id": "feat-1",
        "name": "Feature Name",
        "description": "What this feature should do",
        "expectedRoutes": ["/"],
        "acceptanceCriteria": ["Criterion 1", "Criterion 2"]
      }
    ]
  },
  "testCases": [
    {
      "id": "tc-1",
      "pillar": "functional",
      "title": "Test Case Title",
      "featureId": "feat-1",
      "targetRoute": "/",
      "objective": "What to verify",
      "steps": ["Step 1", "Step 2"],
      "expectedOutcome": "Expected result"
    }
  ]
}
Include 3 to 7 high-value testCases covering the active pillars (${pillars.join(', ')}).`;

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
            `Autonomous test specification for ${targetUrl}`,
          targetUrl,
          detectedRoutes:
            generated.prd.detectedRoutes?.length
              ? generated.prd.detectedRoutes
              : detectedRoutes,
          generatedAt: generated.prd.generatedAt || new Date().toISOString(),
          features: generated.prd.features,
        },
        testCases: generated.testCases.map((tc, idx) => ({
          ...tc,
          id: tc.id || `tc-${idx + 1}`,
          status: 'pending',
        })),
      };
    }
  } catch {
    // Fallback to deterministic synthesis below
  }

  return buildFallbackTestPlan({
    targetUrl,
    codebaseSummary,
    prdText,
    pillars,
    detectedRoutes,
  });
}

function buildFallbackTestPlan(params: {
  targetUrl: string;
  codebaseSummary?: CodebaseSummary;
  prdText?: string;
  pillars: TestPillar[];
  detectedRoutes: string[];
}): TestPlan {
  const { targetUrl, codebaseSummary, prdText, pillars, detectedRoutes } = params;
  const projectName = codebaseSummary?.projectName || new URL(targetUrl).hostname;

  const prd: StandardizedPRD = {
    projectOverview: prdText
      ? `Standardized PRD for ${projectName}: ${prdText.slice(0, 240)}`
      : `Standardized specification synthesized for ${projectName} (${targetUrl}) across ${detectedRoutes.length} route(s).`,
    targetUrl,
    detectedRoutes,
    generatedAt: new Date().toISOString(),
    features: detectedRoutes.slice(0, 5).map((route, idx) => ({
      id: `feat-${idx + 1}`,
      name: route === '/' ? 'Landing & Navigation Flow' : `Route ${route} Feature Flow`,
      description:
        prdText && idx === 0
          ? prdText.slice(0, 300)
          : `Core user interface and interactive controls on ${route}`,
      expectedRoutes: [route],
      acceptanceCriteria: [
        `Route ${route} renders with HTTP 200 and zero uncaught JS exceptions`,
        'All visible interactive buttons, links, and forms respond properly',
      ],
    })),
  };

  const testCases: PlannedTestCase[] = [];

  if (pillars.includes('functional')) {
    for (const route of detectedRoutes.slice(0, 3)) {
      testCases.push({
        id: `tc-func-${testCases.length + 1}`,
        pillar: 'functional',
        title: `Functional Flow & Interactive Elements on ${route}`,
        featureId: 'feat-1',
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

  if (pillars.includes('prd-compliance')) {
    testCases.push({
      id: `tc-prd-${testCases.length + 1}`,
      pillar: 'prd-compliance',
      title: 'PRD & Expected Feature Compliance Verification',
      featureId: 'feat-1',
      targetRoute: '/',
      objective: prdText
        ? `Verify implementation matches PRD requirements: ${prdText.slice(0, 160)}`
        : 'Verify rendered UI features match expected routes and components',
      steps: [
        'Compare visible UI sections and controls against Standardized PRD criteria',
        'Flag any missing, incomplete, or mismatched features',
      ],
      expectedOutcome: 'All expected PRD features are present and functional',
      status: 'pending',
    });
  }

  if (pillars.includes('console-network')) {
    testCases.push({
      id: `tc-err-${testCases.length + 1}`,
      pillar: 'console-network',
      title: 'Runtime Console & Network 4xx/5xx Error Audit',
      targetRoute: '/',
      objective: 'Detect uncaught JS exceptions, console.error logs, and failed network requests',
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
      objective: 'Measure TTFB, FCP, LCP, CLS, DOM completion, and slow network resources',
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
      title: 'Responsive Layout (Desktop/Mobile), Accessibility & Security Hygiene',
      targetRoute: '/',
      objective: 'Check desktop/mobile overflow, broken images, ARIA labels, and HTTP security headers',
      steps: [
        'Audit Desktop (1280x800) and Mobile (390x844) layout for horizontal overflow',
        'Check images, form labels, and security headers',
      ],
      expectedOutcome: 'No horizontal scroll bleed on mobile, accessible forms, and clean security headers',
      status: 'pending',
    });
  }

  return { prd, testCases };
}
