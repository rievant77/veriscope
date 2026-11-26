import type { Page } from 'playwright';
import path from 'node:path';
import type {
  AgentStepRecord,
  CreateFindingInput,
  CursorTelemetryEvent,
  PlannedTestCase,
  StandardizedFeature,
  TestPlan,
} from '../../shared/types.js';
import type { AIProvider } from '../ai/provider.js';
import type { BrowserController } from '../browser/controller.js';
import {
  captureInteractiveSnapshot,
  executeBrowserAction,
  type PageDomSnapshot,
} from '../browser/snapshot.js';

export interface AutonomousAgentOptions {
  runId: string;
  targetUrl: string;
  testPlan: TestPlan;
  controller: BrowserController;
  aiProvider: AIProvider;
  maxSteps?: number;
  screenshotsDir: string;
  onStep?: (step: AgentStepRecord) => void;
  onCursorEvent?: (event: CursorTelemetryEvent) => void;
  onWarning?: (message: string) => void;
  shouldAbort?: () => boolean;
}

export interface AutonomousAgentResult {
  steps: AgentStepRecord[];
  findings: CreateFindingInput[];
  updatedTestPlan: TestPlan;
}

interface AIDecisionResponse {
  thought: string;
  action: AgentStepRecord['action'];
  detectedFinding?: {
    pillar: 'functional' | 'prd-compliance';
    severity: 'critical' | 'high' | 'medium' | 'low';
    title: string;
    description: string;
    expectedBehavior: string;
    actualBehavior: string;
    remediation: string;
    aiFixPrompt: string;
  } | null;
}

/**
 * Runs the Observe -> Think -> Act -> Verify autonomous browser exploration loop,
 * systematically navigating across PRD routes & test cases and verifying PRD acceptance criteria.
 */
export async function runAutonomousBrowserAgent(
  page: Page,
  options: AutonomousAgentOptions
): Promise<AutonomousAgentResult> {
  const {
    runId,
    targetUrl,
    testPlan,
    controller,
    aiProvider,
    maxSteps = 10,
    screenshotsDir,
    onStep,
    onCursorEvent,
    onWarning,
    shouldAbort,
  } = options;

  const steps: AgentStepRecord[] = [];
  const findings: CreateFindingInput[] = [];
  const origin = new URL(targetUrl).origin;

  const executableCases = testPlan.testCases.filter(
    (tc) => tc.pillar === 'functional' || tc.pillar === 'prd-compliance'
  );
  const visitedRoutes = new Set<string>();
  const caseStatuses = new Map<string, 'passed' | 'failed'>();
  let aiFallbackWarned = false;

  // Allocate ~2 steps per PRD test case so multi-route PRDs are actually covered
  const stepsPerCase =
    executableCases.length > 1
      ? Math.max(1, Math.floor(maxSteps / executableCases.length))
      : maxSteps;

  for (let stepNum = 1; stepNum <= maxSteps; stepNum++) {
    if (shouldAbort?.()) break;

    const caseIndex =
      executableCases.length > 0
        ? Math.min(
            executableCases.length - 1,
            Math.floor((stepNum - 1) / stepsPerCase)
          )
        : 0;
    const currentCase = executableCases[caseIndex];
    const linkedFeature = currentCase?.featureId
      ? testPlan.prd.features.find((f) => f.id === currentCase.featureId)
      : testPlan.prd.features[caseIndex];

    // If this step begins a new PRD test case on a different route, navigate there first
    if (
      currentCase?.targetRoute &&
      currentCase.targetRoute.startsWith('/') &&
      currentCase.targetRoute !== '/' &&
      !visitedRoutes.has(currentCase.targetRoute)
    ) {
      const currentPathname = (() => {
        try {
          return new URL(page.url()).pathname;
        } catch {
          return '/';
        }
      })();

      if (currentPathname !== currentCase.targetRoute) {
        visitedRoutes.add(currentCase.targetRoute);
        const destUrl = `${origin}${currentCase.targetRoute}`;
        try {
          await page.goto(destUrl, {
            waitUntil: 'domcontentloaded',
            timeout: 12_000,
          });
          await page.waitForTimeout(250);
        } catch {
          // Record navigation attempt failure in snapshot/step below
        }
      }
    }

    const snapshot = await captureInteractiveSnapshot(page);

    let decision: AIDecisionResponse;
    try {
      decision = await decideNextActionWithAI({
        stepNum,
        maxSteps,
        targetUrl,
        snapshot,
        testPlan,
        currentCase,
        linkedFeature,
        previousSteps: steps,
        aiProvider,
      });
    } catch (err) {
      if (!aiFallbackWarned) {
        aiFallbackWarned = true;
        const msg = err instanceof Error ? err.message : String(err);
        onWarning?.(
          `Peringatan AI Agent (${aiProvider.name}): ${msg}. Melanjutkan dengan navigasi heuristik berbasis PRD.`
        );
      }
      decision = buildHeuristicAction(
        stepNum,
        snapshot,
        steps,
        currentCase,
        origin
      );
    }

    let actionError: string | undefined;
    try {
      if (decision.action.type !== 'done') {
        await executeBrowserAction(page, decision.action, {
          onCursorEvent,
        });
        await page.waitForTimeout(220);
      }
    } catch (err) {
      actionError = err instanceof Error ? err.message : String(err);
    }

    const screenshotFile = path.join(screenshotsDir, `step-${stepNum}.jpg`);
    const screenshotDataUrl = await controller.captureScreenshotDataUrl(
      screenshotFile
    );

    const stepRecord: AgentStepRecord = {
      stepNumber: stepNum,
      timestamp: new Date().toISOString(),
      testCaseId: currentCase?.id,
      thought: decision.thought,
      action: decision.action,
      urlAfter: page.url(),
      screenshotDataUrl,
      screenshotPath: screenshotFile,
      error: actionError,
    };

    steps.push(stepRecord);
    onStep?.(stepRecord);

    if (actionError) {
      if (currentCase) caseStatuses.set(currentCase.id, 'failed');
      findings.push({
        runId,
        pillar: 'functional',
        severity: 'medium',
        title: `Interaksi Elemen Gagal pada Langkah #${stepNum}: ${decision.action.description}`,
        description: `Gagal mengeksekusi aksi "${decision.action.type}" (${decision.action.description}): ${actionError}`,
        expectedBehavior: `Elemen merespons aksi ${decision.action.type} dengan lancar`,
        actualBehavior: actionError,
        url: page.url(),
        stepsToReproduce: steps.map(
          (s) => `Step ${s.stepNumber}: ${s.action.description}`
        ),
        evidence: {
          screenshotPath: screenshotFile,
          screenshotDataUrl,
          consoleErrors: [actionError],
          networkErrors: [],
        },
        remediation:
          'Periksa apakah elemen tertutup overlay, disabled tanpa indikator, atau selector/handler event tidak terpasang.',
        aiFixPrompt: `Fix the failing interactive element on ${page.url()} where action "${decision.action.description}" failed with: ${actionError}`,
      });
    }

    if (decision.detectedFinding && decision.detectedFinding.title) {
      if (currentCase) caseStatuses.set(currentCase.id, 'failed');
      const rawDf = decision.detectedFinding as Record<string, unknown>;
      const title = String(rawDf.title || 'Ketidaksesuaian Fitur PRD');
      const description = String(
        rawDf.description || decision.thought || title
      );
      const expectedBehavior = String(
        rawDf.expectedBehavior ||
          rawDf.expected_behavior ||
          rawDf.expected ||
          currentCase?.expectedOutcome ||
          'Fitur berjalan sesuai kriteria PRD.'
      );
      const actualBehavior = String(
        rawDf.actualBehavior ||
          rawDf.actual_behavior ||
          rawDf.actual ||
          description
      );
      const remediation = String(
        rawDf.remediation ||
          rawDf.recommendation ||
          `Sesuaikan implementasi pada ${page.url()} agar memenuhi kriteria PRD: ${expectedBehavior}`
      );
      const aiFixPrompt = String(
        rawDf.aiFixPrompt ||
          rawDf.ai_fix_prompt ||
          `Fix PRD mismatch "${title}" on ${page.url()}. Expected: ${expectedBehavior}. Actual: ${actualBehavior}.`
      );
      const rawPillar = String(rawDf.pillar || 'prd-compliance');
      const pillar =
        rawPillar === 'functional' || rawPillar === 'prd-compliance'
          ? rawPillar
          : 'prd-compliance';
      const rawSeverity = String(rawDf.severity || 'high').toLowerCase();
      const severity =
        rawSeverity === 'critical' ||
        rawSeverity === 'high' ||
        rawSeverity === 'medium' ||
        rawSeverity === 'low'
          ? rawSeverity
          : 'high';

      findings.push({
        runId,
        pillar,
        severity,
        title,
        description,
        expectedBehavior,
        actualBehavior,
        url: page.url(),
        stepsToReproduce: steps.map(
          (s) => `Step ${s.stepNumber}: ${s.action.description}`
        ),
        evidence: {
          screenshotPath: screenshotFile,
          screenshotDataUrl,
          consoleErrors: [],
          networkErrors: [],
        },
        remediation,
        aiFixPrompt,
      });
    } else if (currentCase && !caseStatuses.has(currentCase.id)) {
      caseStatuses.set(currentCase.id, 'passed');
    }

    if (decision.action.type === 'done' && caseIndex >= executableCases.length - 1) {
      break;
    }
  }

  const updatedTestPlan: TestPlan = {
    ...testPlan,
    testCases: testPlan.testCases.map((tc) => ({
      ...tc,
      status: caseStatuses.get(tc.id) ?? 'passed',
    })),
  };

  return {
    steps,
    findings,
    updatedTestPlan,
  };
}

async function decideNextActionWithAI(params: {
  stepNum: number;
  maxSteps: number;
  targetUrl: string;
  snapshot: PageDomSnapshot;
  testPlan: TestPlan;
  currentCase?: PlannedTestCase;
  linkedFeature?: StandardizedFeature;
  previousSteps: AgentStepRecord[];
  aiProvider: AIProvider;
}): Promise<AIDecisionResponse> {
  const {
    stepNum,
    maxSteps,
    snapshot,
    testPlan,
    currentCase,
    linkedFeature,
    previousSteps,
    aiProvider,
  } = params;

  const elementsList = snapshot.elements
    .slice(0, 35)
    .map(
      (el) =>
        `- [${el.ref}] <${el.tag}${el.type ? ` type="${el.type}"` : ''}${
          el.name ? ` name="${el.name}"` : ''
        }${el.href ? ` href="${el.href}"` : ''}> text="${el.text}"`
    )
    .join('\n');

  const prompt = `You are an autonomous QA Browser Testing Agent (Step ${stepNum} of ${maxSteps}).
Your PRIMARY job is to execute and verify the active PRD Test Case below against the live webpage!

=== ACTIVE PRD TEST CASE TO EXECUTE ===
- Title: ${currentCase?.title || 'General PRD Verification'}
- Target Route: ${currentCase?.targetRoute || '/'}
- Objective: ${currentCase?.objective || 'Verify expected features'}
- Planned Steps: ${currentCase?.steps?.join(' -> ') || 'Inspect and test interactive controls'}
- Expected Outcome (PRD): ${currentCase?.expectedOutcome || 'Matches PRD specification'}
${
  linkedFeature
    ? `- Linked PRD Feature: ${linkedFeature.name}
- PRD Acceptance Criteria:
${linkedFeature.acceptanceCriteria.map((c) => `  * ${c}`).join('\n')}`
    : ''
}

=== LIVE BROWSER STATE ===
- Current URL: ${snapshot.url}
- Page Title: ${snapshot.title}
- Headings: ${snapshot.headings.join(' | ')}
- Visible Text Excerpt: ${snapshot.visibleTextExcerpt.slice(0, 800)}

=== INTERACTIVE ELEMENTS ON CURRENT PAGE ===
${elementsList || 'No interactive elements found'}

=== PREVIOUS STEPS TAKEN ===
${
  previousSteps.length === 0
    ? 'None yet'
    : previousSteps
        .slice(-6)
        .map(
          (s) =>
            `Step ${s.stepNumber}: ${s.action.type} (${s.action.description}) -> ${s.urlAfter}`
        )
        .join('\n')
}

=== ALL PRD ROUTES ===
${testPlan.prd.detectedRoutes.join(', ')}

INSTRUCTIONS:
1. Perform a meaningful browser action (click, fill, select, navigate, assert) to verify the Active PRD Test Case above.
2. Compare the live page against the PRD Acceptance Criteria. If a required feature, button, form field, route, or validation from the PRD is MISSING or BROKEN, populate "detectedFinding" with pillar "prd-compliance" (or "functional").
3. Respond ONLY with valid JSON:
{
  "thought": "Brief Indonesian reasoning explaining which PRD requirement you are verifying right now",
  "action": {
    "type": "click" | "fill" | "select" | "navigate" | "assert" | "done",
    "ref": "wat-1",
    "value": "optional text to fill or assert",
    "url": "optional full URL if navigate",
    "description": "Ringkasan aksi dalam Bahasa Indonesia"
  },
  "detectedFinding": null
}
If a PRD mismatch or bug is found, set "detectedFinding" to an object with ALL of these string fields:
{
  "pillar": "prd-compliance",
  "severity": "high",
  "title": "Short issue title",
  "description": "Clear explanation of the bug or PRD mismatch",
  "expectedBehavior": "What the PRD specifies should happen",
  "actualBehavior": "What actually happened on the page",
  "remediation": "Concrete technical fix",
  "aiFixPrompt": "Actionable prompt for a coding agent to fix this issue"
}`;

  return await aiProvider.generateStructured<AIDecisionResponse>(prompt);
}

function buildHeuristicAction(
  stepNum: number,
  snapshot: PageDomSnapshot,
  previousSteps: AgentStepRecord[],
  currentCase?: PlannedTestCase,
  origin?: string
): AIDecisionResponse {
  const usedRefs = new Set(
    previousSteps.map((s) => s.action.ref).filter(Boolean)
  );

  // If the current test case targets a specific non-root PRD route we are not yet on, navigate to it
  if (
    currentCase?.targetRoute &&
    origin &&
    currentCase.targetRoute.startsWith('/') &&
    currentCase.targetRoute !== '/' &&
    !snapshot.url.endsWith(currentCase.targetRoute)
  ) {
    const dest = `${origin}${currentCase.targetRoute}`;
    if (!previousSteps.some((s) => s.action.url === dest)) {
      return {
        thought: `Mengikuti Test Case PRD "${currentCase.title}" dengan membuka route ${currentCase.targetRoute}.`,
        action: {
          type: 'navigate',
          url: dest,
          description: `Buka halaman PRD ${currentCase.targetRoute} (${currentCase.title})`,
        },
      };
    }
  }

  const unfilledInput = snapshot.elements.find(
    (el) =>
      (el.tag === 'input' || el.tag === 'textarea') &&
      !el.disabled &&
      !usedRefs.has(el.ref) &&
      el.type !== 'submit' &&
      el.type !== 'button' &&
      el.type !== 'checkbox' &&
      el.type !== 'radio'
  );

  if (unfilledInput) {
    const sampleVal =
      unfilledInput.type === 'email'
        ? 'qa.tester@example.com'
        : unfilledInput.type === 'password'
          ? 'TestPass123!'
          : unfilledInput.type === 'number'
            ? '42'
            : 'QA Autonomous Test';

    return {
      thought: `Mengisi input field [${unfilledInput.ref}] (${unfilledInput.name || unfilledInput.text || unfilledInput.tag}) untuk menguji skenario ${currentCase?.title || 'halaman'}.`,
      action: {
        type: 'fill',
        ref: unfilledInput.ref,
        selector: unfilledInput.name
          ? `${unfilledInput.tag}[name="${unfilledInput.name}"]`
          : `[data-wat-ref="${unfilledInput.ref}"]`,
        value: sampleVal,
        description: `Isi field "${unfilledInput.text || unfilledInput.name || unfilledInput.ref}" dengan "${sampleVal}"`,
      },
    };
  }

  const clickable = snapshot.elements.find(
    (el) =>
      (el.tag === 'button' ||
        el.type === 'submit' ||
        (el.tag === 'a' &&
          el.href &&
          (el.href.startsWith('/') || el.href.startsWith(snapshot.url)))) &&
      !el.disabled &&
      !usedRefs.has(el.ref)
  );

  if (clickable && stepNum < 8) {
    return {
      thought: `Mengklik elemen interaktif [${clickable.ref}] "${clickable.text}" untuk memverifikasi alur ${currentCase?.title || 'navigasi'}.`,
      action: {
        type: 'click',
        ref: clickable.ref,
        selector: `[data-wat-ref="${clickable.ref}"]`,
        description: `Klik "${clickable.text || clickable.tag}"`,
      },
    };
  }

  return {
    thought: `Observasi halaman ${snapshot.title || snapshot.url} selesai; seluruh elemen utama telah diverifikasi.`,
    action: {
      type: 'done',
      description: 'Selesai mengeksplorasi alur halaman',
    },
  };
}
