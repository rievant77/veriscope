import path from 'node:path';
import type {
  CreateFindingInput,
  Finding,
  PerformanceReport,
  Project,
  TestRun,
  WSMessage,
} from '../../shared/types.js';
import type { AppDatabase } from '../db.js';
import { createAIProvider } from '../ai/provider.js';
import {
  scanTargetCodebaseReadOnly,
  type CodebaseSummary,
} from '../context/code-scanner.js';
import { generateStandardizedPRDAndPlan } from '../context/prd-generator.js';
import { BrowserController } from '../browser/controller.js';
import { captureInteractiveSnapshot } from '../browser/snapshot.js';
import { PageTelemetryCollector } from '../browser/telemetry.js';
import { auditPagePerformance } from '../auditors/performance-auditor.js';
import { auditUiAndAccessibility } from '../auditors/ui-a11y-auditor.js';
import { auditSecurityHygiene } from '../auditors/security-auditor.js';
import { runAutonomousBrowserAgent } from './autonomous-agent.js';
import { generatePlaywrightSpecFile } from './spec-generator.js';
import { synthesizeRemediationAndScore } from '../reporting/synthesizer.js';
import {
  exportRunReports,
  type ExportedReportPaths,
} from '../reporting/exporter.js';

export interface OrchestratorCallbacks {
  onBroadcast?: (msg: WSMessage) => void;
}

export interface RunExecutionResult {
  run: TestRun;
  findings: Finding[];
  exportedPaths: ExportedReportPaths;
}

export class TestOrchestrator {
  private db: AppDatabase;
  private dataDir: string;
  private callbacks: OrchestratorCallbacks;
  private cancelledRuns = new Set<string>();

  constructor(
    db: AppDatabase,
    dataDir = path.resolve(process.cwd(), 'data'),
    callbacks: OrchestratorCallbacks = {}
  ) {
    this.db = db;
    this.dataDir = dataDir;
    this.callbacks = callbacks;
  }

  cancelRun(runId: string): void {
    this.cancelledRuns.add(runId);
  }

  private emit(runId: string, type: WSMessage['type'], payload: unknown): void {
    this.callbacks.onBroadcast?.({
      type,
      runId,
      timestamp: new Date().toISOString(),
      payload,
    });
  }

  async executeProjectRun(
    project: Project,
    existingRunId?: string,
    maxAgentSteps = 4
  ): Promise<RunExecutionResult> {
    const run =
      (existingRunId ? this.db.getRun(existingRunId) : null) ??
      this.db.createRun({
        projectId: project.id,
        targetUrl: project.targetUrl,
        repoPath: project.repoPath,
        aiProvider: project.aiProvider,
        aiModel: project.aiModel,
        browserMode: project.browserMode,
        cdpUrl: project.cdpUrl,
        pillars: project.pillars,
      });

    const runDir = path.join(this.dataDir, 'runs', run.id);
    const screenshotsDir = path.join(runDir, 'screenshots');
    const specsDir = path.join(runDir, 'specs');
    const reportsDir = path.join(runDir, 'reports');
    const storageStatePath = path.join(
      this.dataDir,
      'sessions',
      `${project.id}-storage.json`
    );

    this.emit(run.id, 'run:status', {
      status: 'running',
      phase: 'Memulai analisis konteks & preflight browser...',
    });

    // 1. Read-Only Codebase Scan (if repoPath configured)
    let codebaseSummary: CodebaseSummary | undefined;
    if (project.repoPath) {
      try {
        codebaseSummary = scanTargetCodebaseReadOnly(project.repoPath);
      } catch (err) {
        this.emit(run.id, 'run:status', {
          status: 'running',
          phase: `Peringatan scan repo: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }

    const aiProvider = createAIProvider(project.aiProvider, {
      model: project.aiModel,
      baseUrl: project.customApiBaseUrl || project.ollamaBaseUrl,
      apiKey: project.customApiKey,
    });

    const controller = new BrowserController({
      mode: project.browserMode,
      cdpUrl: project.cdpUrl,
      storageStatePath,
    });

    try {
      const page = await controller.launch();
      const telemetry = new PageTelemetryCollector(page);

      // 1b. Perform Auto-Login if credentials are configured on the project
      if (project.auth && (project.auth.username || project.auth.password)) {
        this.emit(run.id, 'run:status', {
          status: 'running',
          phase: `Melakukan Auto-Login kredensial pada ${project.auth.loginUrl || project.targetUrl}...`,
        });
        await controller.performAutoLogin({
          ...project.auth,
          loginUrl: project.auth.loginUrl || project.targetUrl,
        });
        await controller.saveStorageState(storageStatePath).catch(() => {});
      }

      // 2. Navigate to target URL and start real-time CDP live screencast
      await controller.navigateWithPreflight(project.targetUrl);
      await controller.startLiveScreencast((dataUrl, currentUrl) => {
        this.emit(run.id, 'run:screenshot', {
          screenshotDataUrl: dataUrl,
          url: currentUrl,
        });
      });

      const initialShot = await controller.captureScreenshotDataUrl(
        path.join(screenshotsDir, 'initial.jpg')
      );
      if (initialShot) {
        this.emit(run.id, 'run:screenshot', {
          screenshotDataUrl: initialShot,
          url: page.url(),
        });
      }

      const initialSnapshot = await captureInteractiveSnapshot(page);

      // 3. Generate Standardized PRD & Test Plan
      this.emit(run.id, 'run:status', {
        status: 'running',
        phase: `Menyusun Standardized PRD & Test Plan menggunakan ${aiProvider.name}...`,
      });

      const testPlan = await generateStandardizedPRDAndPlan({
        targetUrl: project.targetUrl,
        codebaseSummary,
        prdText: project.prdText,
        initialDomSummary: JSON.stringify(initialSnapshot),
        pillars: project.pillars,
        aiProvider,
        onWarning: (msg) => {
          this.emit(run.id, 'run:status', {
            status: 'running',
            phase: msg,
          });
        },
      });

      this.db.updateRunPlan(run.id, testPlan);
      this.emit(run.id, 'run:plan', testPlan);

      const pendingFindings: CreateFindingInput[] = [];

      // 4. Run Autonomous Live Browser Agent (Functional + PRD Compliance)
      if (
        project.pillars.includes('functional') ||
        project.pillars.includes('prd-compliance')
      ) {
        this.emit(run.id, 'run:status', {
          status: 'running',
          phase: 'Menjalankan Autonomous Browser Agent mengikuti Standardized PRD...',
        });

        const agentResult = await runAutonomousBrowserAgent(page, {
          runId: run.id,
          targetUrl: project.targetUrl,
          testPlan,
          controller,
          aiProvider,
          maxSteps: maxAgentSteps,
          screenshotsDir,
          shouldAbort: () => this.cancelledRuns.has(run.id),
          onCursorEvent: (cursorEvent) => {
            this.emit(run.id, 'run:cursor', cursorEvent);
          },
          onWarning: (msg) => {
            this.emit(run.id, 'run:status', {
              status: 'running',
              phase: msg,
            });
          },
          onStep: (step) => {
            this.emit(run.id, 'run:step', step);
            if (step.screenshotDataUrl) {
              this.emit(run.id, 'run:screenshot', {
                screenshotDataUrl: step.screenshotDataUrl,
                url: step.urlAfter,
              });
            }
          },
        });

        pendingFindings.push(...agentResult.findings);

        // Save generated Playwright .spec.ts regression script
        const specPath = generatePlaywrightSpecFile({
          runId: run.id,
          projectName: project.name,
          targetUrl: project.targetUrl,
          steps: agentResult.steps,
          outputDir: specsDir,
          targetRepoPath: project.repoPath,
        });

        run.stepsLog = agentResult.steps;
        run.generatedSpecPaths = [specPath];
        run.testPlan = agentResult.updatedTestPlan;
      }

      // 5. Console & Network 4xx/5xx Error Hunting
      const telemetrySummary = telemetry.getSummary();
      this.emit(run.id, 'run:telemetry', telemetrySummary);

      if (project.pillars.includes('console-network')) {
        if (telemetrySummary.consoleErrors.length > 0) {
          pendingFindings.push({
            runId: run.id,
            pillar: 'console-network',
            severity: 'high',
            title: `Runtime JavaScript / Console Error Terdeteksi (${telemetrySummary.consoleErrors.length} error)`,
            description: `Browser mencatat ${telemetrySummary.consoleErrors.length} error pada console/pageerror selama sesi pengujian.`,
            expectedBehavior: 'Halaman berjalan bersih tanpa uncaught exception atau console.error',
            actualBehavior: telemetrySummary.consoleErrors.slice(0, 4).join(' | '),
            url: page.url(),
            stepsToReproduce: [
              `Buka ${project.targetUrl} dengan DevTools Console aktif`,
              'Jalankan interaksi halaman dan amati error merah di Console',
            ],
            evidence: {
              consoleErrors: telemetrySummary.consoleErrors,
              networkErrors: [],
            },
            remediation:
              'Tambahkan error boundary / null-check pada fungsi JavaScript pemicu error dan tangani Promise rejection.',
            aiFixPrompt: `Resolve the following browser runtime console errors on ${project.targetUrl}:\n${telemetrySummary.consoleErrors.join('\n')}`,
          });
        }

        if (telemetrySummary.networkErrors.length > 0) {
          const has5xx = telemetrySummary.networkErrors.some((n) => n.status >= 500);
          pendingFindings.push({
            runId: run.id,
            pillar: 'console-network',
            severity: has5xx ? 'critical' : 'medium',
            title: `Kegagalan Request Network HTTP 4xx/5xx (${telemetrySummary.networkErrors.length} request)`,
            description: `Terdeteksi ${telemetrySummary.networkErrors.length} request jaringan gagal atau mengembalikan status HTTP >= 400.`,
            expectedBehavior: 'Seluruh endpoint API dan asset statis mengembalikan HTTP 2xx/3xx',
            actualBehavior: telemetrySummary.networkErrors
              .slice(0, 5)
              .map((n) => `${n.method} ${n.url} -> ${n.status} (${n.statusText})`)
              .join(' | '),
            url: page.url(),
            stepsToReproduce: [
              `Buka ${project.targetUrl}`,
              'Pantau tab Network pada browser DevTools',
            ],
            evidence: {
              consoleErrors: [],
              networkErrors: telemetrySummary.networkErrors.map(
                (n) => `${n.method} ${n.url} -> ${n.status}`
              ),
            },
            remediation:
              'Periksa handler route API backend yang mengembalikan status 4xx/5xx serta pastikan URL endpoint atau asset sudah benar.',
            aiFixPrompt: `Fix the failing HTTP requests detected while testing ${project.targetUrl}:\n${telemetrySummary.networkErrors
              .map((n) => `- ${n.method} ${n.url} (Status: ${n.status} ${n.statusText})`)
              .join('\n')}`,
          });
        }
      }

      // 6. Performance & Core Web Vitals Audit
      let perfReport: PerformanceReport | undefined;
      if (project.pillars.includes('performance')) {
        this.emit(run.id, 'run:status', {
          status: 'running',
          phase: 'Mengukur kecepatan halaman & Core Web Vitals (TTFB, FCP, LCP, CLS)...',
        });
        const perfResult = await auditPagePerformance(
          page,
          telemetrySummary,
          run.id
        );
        perfReport = perfResult.report;
        pendingFindings.push(...perfResult.findings);
      }

      // 7. UI/Responsiveness, Accessibility & Security Hygiene Audit
      if (project.pillars.includes('ui-security')) {
        this.emit(run.id, 'run:status', {
          status: 'running',
          phase: 'Mengaudit responsivitas Desktop/Mobile, Accessibility, & Security Hygiene...',
        });
        const uiFindings = await auditUiAndAccessibility(page, run.id);
        const secFindings = await auditSecurityHygiene(
          page,
          telemetrySummary,
          run.id
        );
        pendingFindings.push(...uiFindings, ...secFindings);
      }

      await controller.saveStorageState(storageStatePath).catch(() => {});

      // 8. Persist Findings & Synthesize Remediation Roadmap
      const savedFindings: Finding[] = [];
      for (const fInput of pendingFindings) {
        const saved = this.db.addFinding(fInput);
        savedFindings.push(saved);
        this.emit(run.id, 'run:finding', saved);
      }

      const synthesis = synthesizeRemediationAndScore({
        findings: savedFindings,
        performance: perfReport,
        codebaseSummary,
        targetUrl: project.targetUrl,
        testPlan: run.testPlan ?? testPlan,
        stepsLog: run.stepsLog,
      });

      const completedRun =
        this.db.completeRun(run.id, {
          status: this.cancelledRuns.has(run.id) ? 'cancelled' : 'completed',
          healthScore: synthesis.healthScore,
          summary: synthesis.summary,
          testPlan: run.testPlan ?? testPlan,
          performance: perfReport,
          remediations: synthesis.remediations,
          executionReport: synthesis.executionReport,
          stepsLog: run.stepsLog,
          generatedSpecPaths: run.generatedSpecPaths,
        }) ?? run;

      const exportedPaths = exportRunReports(
        completedRun,
        savedFindings,
        reportsDir,
        project.repoPath
      );

      this.emit(run.id, 'run:completed', {
        run: completedRun,
        findings: savedFindings,
        exportedPaths,
      });

      return {
        run: completedRun,
        findings: savedFindings,
        exportedPaths,
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const failedRun =
        this.db.completeRun(run.id, {
          status: 'failed',
          summary: `Pengujian gagal: ${errMsg}`,
        }) ?? run;

      this.emit(run.id, 'run:error', { error: errMsg, run: failedRun });
      throw err;
    } finally {
      await controller.close();
    }
  }
}
