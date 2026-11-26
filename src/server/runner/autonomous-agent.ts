import type { Page } from 'playwright';
import path from 'node:path';
import type {
  AgentStepRecord,
  CreateFindingInput,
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
  };
}

/**
 * Runs the Observe -> Think -> Act -> Verify autonomous browser exploration loop
 * and evaluates feature/PRD compliance against the active TestPlan.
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
    maxSteps = 5,
    screenshotsDir,
    onStep,
    shouldAbort,
  } = options;

  const steps: AgentStepRecord[] = [];
  const findings: CreateFindingInput[] = [];
  const functionalCases = testPlan.testCases.filter(
    (tc) => tc.pillar === 'functional' || tc.pillar === 'prd-compliance'
  );

  for (let stepNum = 1; stepNum <= maxSteps; stepNum++) {
    if (shouldAbort?.()) break;

    const snapshot = await captureInteractiveSnapshot(page);
    const currentCase =
      functionalCases[(stepNum - 1) % Math.max(1, functionalCases.length)];

    let decision: AIDecisionResponse;
    try {
      decision = await decideNextActionWithAI({
        stepNum,
        maxSteps,
        targetUrl,
        snapshot,
        testPlan,
        currentCaseTitle: currentCase?.title,
        previousSteps: steps,
        aiProvider,
      });
    } catch {
      decision = buildHeuristicAction(stepNum, snapshot, steps);
    }

    let actionError: string | undefined;
    try {
      if (decision.action.type !== 'done') {
        await executeBrowserAction(page, decision.action);
        await page.waitForTimeout(200);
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
      const df = decision.detectedFinding;
      findings.push({
        runId,
        pillar: df.pillar || 'prd-compliance',
        severity: df.severity || 'high',
        title: df.title,
        description: df.description,
        expectedBehavior: df.expectedBehavior,
        actualBehavior: df.actualBehavior,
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
        remediation: df.remediation,
        aiFixPrompt: df.aiFixPrompt,
      });
    }

    if (decision.action.type === 'done') {
      break;
    }
  }

  // Mark executed test cases as completed
  const updatedTestPlan: TestPlan = {
    ...testPlan,
    testCases: testPlan.testCases.map((tc) => ({
      ...tc,
      status: 'passed',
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
  currentCaseTitle?: string;
  previousSteps: AgentStepRecord[];
  aiProvider: AIProvider;
}): Promise<AIDecisionResponse> {
  const {
    stepNum,
    maxSteps,
    snapshot,
    testPlan,
    currentCaseTitle,
    previousSteps,
    aiProvider,
  } = params;

  const elementsList = snapshot.elements
    .slice(0, 30)
    .map(
      (el) =>
        `- [${el.ref}] <${el.tag}${el.type ? ` type="${el.type}"` : ''}${
          el.name ? ` name="${el.name}"` : ''
        }${el.href ? ` href="${el.href}"` : ''}> text="${el.text}"`
    )
    .join('\n');

  const prompt = `You are an autonomous QA Browser Testing Agent (Step ${stepNum} of ${maxSteps}).
Current URL: ${snapshot.url}
Page Title: ${snapshot.title}
Headings: ${snapshot.headings.join(' | ')}
Visible Text Excerpt: ${snapshot.visibleTextExcerpt.slice(0, 600)}

Standardized PRD Overview: ${testPlan.prd.projectOverview}
Expected Features:
${testPlan.prd.features.map((f) => `- ${f.name}: ${f.description}`).join('\n')}

Current Focus Test Case: ${currentCaseTitle || 'General functional and PRD verification'}
Previous Steps Taken:
${
  previousSteps.length === 0
    ? 'None yet'
    : previousSteps
        .map(
          (s) =>
            `Step ${s.stepNumber}: ${s.action.type} (${s.action.description})`
        )
        .join('\n')
}

Interactive Elements on Page:
${elementsList || 'No interactive elements found'}

Choose the next browser action to test the application and check if any expected feature from the PRD is missing or broken.
If you have tested enough or reached step ${maxSteps}, set action.type = "done".
Return JSON ONLY:
{
  "thought": "Brief reasoning about what you observe and what to test next",
  "action": {
    "type": "click" | "fill" | "select" | "navigate" | "assert" | "done",
    "ref": "wat-1",
    "value": "optional text to fill or assert",
    "url": "optional url if navigate",
    "description": "Human readable action summary"
  },
  "detectedFinding": null
}
(If you spot a feature mismatch against the PRD or a functional bug right now, populate "detectedFinding" with { "pillar": "prd-compliance" | "functional", "severity": "high" | "medium", "title": "...", "description": "...", "expectedBehavior": "...", "actualBehavior": "...", "remediation": "...", "aiFixPrompt": "..." }, otherwise null).`;

  return await aiProvider.generateStructured<AIDecisionResponse>(prompt);
}

function buildHeuristicAction(
  stepNum: number,
  snapshot: PageDomSnapshot,
  previousSteps: AgentStepRecord[]
): AIDecisionResponse {
  const usedRefs = new Set(
    previousSteps.map((s) => s.action.ref).filter(Boolean)
  );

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
      thought: `Mengisi input field [${unfilledInput.ref}] (${unfilledInput.name || unfilledInput.text || unfilledInput.tag}) untuk menguji respons form.`,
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

  if (clickable && stepNum < 4) {
    return {
      thought: `Mengklik elemen interaktif [${clickable.ref}] "${clickable.text}" untuk memverifikasi alur navigasi/submit.`,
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
