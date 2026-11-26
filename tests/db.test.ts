import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { AppDatabase } from '../src/server/db.js';
import type { Project, TestRun, Finding } from '../src/shared/types.js';

describe('AppDatabase (SQLite Persistence)', () => {
  let db: AppDatabase;

  beforeEach(() => {
    db = new AppDatabase(':memory:');
  });

  afterEach(() => {
    db.close();
  });

  it('creates and retrieves a project configuration', () => {
    const project = db.createProject({
      name: 'E-Commerce Portal',
      targetUrl: 'http://localhost:3000',
      repoPath: 'D:/PROJECTS/WEB/sample-shop',
      prdText: 'Users must be able to login and checkout.',
      aiProvider: 'agy',
      aiModel: 'default',
      browserMode: 'managed-headless',
      cdpUrl: 'http://127.0.0.1:9222',
      pillars: ['functional', 'prd-compliance', 'console-network', 'performance', 'ui-security'],
    });

    expect(project.id).toBeDefined();
    expect(project.name).toBe('E-Commerce Portal');

    const loaded = db.getProject(project.id);
    expect(loaded).not.toBeNull();
    expect(loaded?.targetUrl).toBe('http://localhost:3000');
    expect(loaded?.pillars).toContain('prd-compliance');
  });

  it('creates a test run, inserts findings, and retrieves full run report', () => {
    const project = db.createProject({
      name: 'Portal',
      targetUrl: 'http://localhost:3000',
      aiProvider: 'agy',
      browserMode: 'managed-headless',
      pillars: ['functional', 'performance'],
    });

    const run = db.createRun({
      projectId: project.id,
      targetUrl: project.targetUrl,
      aiProvider: 'agy',
      browserMode: 'managed-headless',
      pillars: ['functional', 'performance'],
    });

    expect(run.status).toBe('running');

    const finding = db.addFinding({
      runId: run.id,
      pillar: 'prd-compliance',
      severity: 'high',
      title: 'Missing Discount Code Input on Checkout',
      description: 'PRD requires discount code field on /checkout, but none was rendered.',
      expectedBehavior: 'Discount code input visible on checkout form',
      actualBehavior: 'Only total price and pay button exist',
      url: 'http://localhost:3000/checkout',
      stepsToReproduce: ['Navigate to /checkout', 'Inspect form controls'],
      evidence: {
        consoleErrors: [],
        networkErrors: [],
        domSnippet: '<form id="checkout"><button>Pay</button></form>',
      },
      suspectedSourceFile: 'src/pages/Checkout.tsx',
      remediation: 'Add <input name="discountCode" /> and apply coupon reducer.',
      aiFixPrompt: 'In src/pages/Checkout.tsx, add a discount code input field matching the PRD specification.',
    });

    expect(finding.id).toBeDefined();

    db.completeRun(run.id, {
      status: 'completed',
      healthScore: 78,
      summary: 'Found 1 high severity PRD mismatch.',
      performance: {
        ttfbMs: 45,
        fcpMs: 320,
        lcpMs: 890,
        clsScore: 0.02,
        domCompleteMs: 950,
        loadEventMs: 1100,
        totalTransferBytes: 245000,
        requestCount: 14,
        slowestRequests: [],
        score: 92,
      },
      remediations: [
        {
          id: 'rem-1',
          priority: 1,
          severity: 'high',
          pillar: 'prd-compliance',
          title: 'Implement Discount Code Field on Checkout',
          actionRequired: 'Add discount code input and validation handler in Checkout component.',
          suspectedFiles: ['src/pages/Checkout.tsx'],
          aiFixPrompt: 'In src/pages/Checkout.tsx, add a discount code input field matching the PRD specification.',
        },
      ],
    });

    const loadedRun = db.getRun(run.id);
    expect(loadedRun?.status).toBe('completed');
    expect(loadedRun?.healthScore).toBe(78);
    expect(loadedRun?.performance?.lcpMs).toBe(890);

    const findings = db.getFindingsByRun(run.id);
    expect(findings).toHaveLength(1);
    expect(findings[0].title).toBe('Missing Discount Code Input on Checkout');
  });

  it('normalizes missing optional/LLM-omitted fields in addFinding without failing NOT NULL constraints', () => {
    const project = db.createProject({
      name: 'Iuran',
      targetUrl: 'http://iuran-warga.test',
      aiProvider: 'agy',
      browserMode: 'managed-headless',
      pillars: ['prd-compliance'],
    });
    const run = db.createRun({
      projectId: project.id,
      targetUrl: project.targetUrl,
      aiProvider: 'agy',
      browserMode: 'managed-headless',
      pillars: ['prd-compliance'],
    });

    // Simulate an AI provider returning a partial detectedFinding missing expectedBehavior & other fields
    const partialInput = {
      runId: run.id,
      pillar: 'prd-compliance',
      severity: 'high',
      title: 'Tombol Export CSV tidak muncul pada halaman laporan',
      description: undefined,
      expectedBehavior: undefined,
      actualBehavior: undefined,
      url: 'http://iuran-warga.test/laporan',
      stepsToReproduce: undefined,
      evidence: undefined,
      remediation: undefined,
      aiFixPrompt: undefined,
    } as unknown as Parameters<AppDatabase['addFinding']>[0];

    const saved = db.addFinding(partialInput);
    expect(saved.id).toBeDefined();
    expect(saved.expectedBehavior).toBeTruthy();
    expect(saved.actualBehavior).toBeTruthy();
    expect(saved.description).toBeTruthy();
    expect(saved.remediation).toBeTruthy();
    expect(saved.aiFixPrompt).toBeTruthy();
  });

  it('supports deleting a single run, clearing logs/reports, deleting all project runs, and deleting a project', () => {
    const project = db.createProject({
      name: 'Temp App',
      targetUrl: 'http://localhost:3000',
      aiProvider: 'agy',
      browserMode: 'managed-headless',
      pillars: ['functional'],
    });

    const run1 = db.createRun({
      projectId: project.id,
      targetUrl: project.targetUrl,
      aiProvider: 'agy',
      browserMode: 'managed-headless',
      pillars: ['functional'],
    });
    const run2 = db.createRun({
      projectId: project.id,
      targetUrl: project.targetUrl,
      aiProvider: 'agy',
      browserMode: 'managed-headless',
      pillars: ['functional'],
    });

    db.addFinding({
      runId: run1.id,
      pillar: 'functional',
      severity: 'high',
      title: 'Bug 1',
      description: 'Desc',
      expectedBehavior: 'Exp',
      actualBehavior: 'Act',
      url: 'http://localhost:3000',
      stepsToReproduce: ['Step 1'],
      evidence: { consoleErrors: [], networkErrors: [] },
      remediation: 'Fix it',
      aiFixPrompt: 'Fix it',
    });

    // Clear logs and reports on run1
    const cleared = db.clearRunLogsAndReports(run1.id);
    expect(cleared).not.toBeNull();
    expect(cleared?.stepsLog).toBeUndefined();
    expect(cleared?.executionReport).toBeUndefined();
    expect(db.getFindingsByRun(run1.id)).toHaveLength(0);

    // Delete single run
    expect(db.deleteRun(run1.id)).toBe(true);
    expect(db.getRun(run1.id)).toBeNull();
    expect(db.listRuns(project.id)).toHaveLength(1);

    // Delete project cascades remaining runs
    const delResult = db.deleteProject(project.id);
    expect(delResult.deleted).toBe(true);
    expect(delResult.runIds).toContain(run2.id);
    expect(db.getProject(project.id)).toBeNull();
    expect(db.listRuns(project.id)).toHaveLength(0);
  });
});
