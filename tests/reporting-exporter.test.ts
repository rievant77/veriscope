import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { synthesizeRemediationAndScore } from '../src/server/reporting/synthesizer.js';
import { exportRunReports } from '../src/server/reporting/exporter.js';
import type { Finding, PerformanceReport, TestRun } from '../src/shared/types.js';

describe('Report Synthesizer & Multi-Format Exporter (MD / HTML / JSON)', () => {
  let tempOutDir: string;
  let tempTargetRepo: string;

  beforeEach(() => {
    tempOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wat-reports-'));
    tempTargetRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'wat-readonly-repo-'));
  });

  afterEach(() => {
    fs.rmSync(tempOutDir, { recursive: true, force: true });
    fs.rmSync(tempTargetRepo, { recursive: true, force: true });
  });

  it('synthesizes prioritized remediation roadmap, correlates source files read-only, and exports MD, HTML, and JSON reports', () => {
    const findings: Finding[] = [
      {
        id: 'f-1',
        runId: 'run-99',
        pillar: 'prd-compliance',
        severity: 'critical',
        title: 'Fitur Export PDF Tidak Berfungsi pada Halaman Laporan',
        description: 'Tombol Export PDF tidak memicu unduhan sesuai spesifikasi PRD.',
        expectedBehavior: 'Klik Export PDF mengunduh laporan transaksi',
        actualBehavior: 'Klik tombol memicu HTTP 500 pada /api/export',
        url: 'http://localhost:3000/reports',
        stepsToReproduce: ['Buka /reports', 'Klik tombol Export PDF'],
        evidence: {
          consoleErrors: ['Uncaught Error: Export failed'],
          networkErrors: ['GET /api/export -> 500'],
        },
        remediation: 'Perbaiki endpoint /api/export dan handler onClick pada halaman Reports.',
        aiFixPrompt: 'Fix the PDF export handler on /reports and ensure GET /api/export returns a valid stream.',
        createdAt: new Date().toISOString(),
      },
    ];

    const perf: PerformanceReport = {
      ttfbMs: 85,
      fcpMs: 410,
      lcpMs: 1200,
      clsScore: 0.01,
      domCompleteMs: 1300,
      loadEventMs: 1450,
      totalTransferBytes: 310000,
      requestCount: 18,
      slowestRequests: [],
      score: 94,
    };

    const synthesis = synthesizeRemediationAndScore({
      findings,
      performance: perf,
      codebaseSummary: {
        rootPath: tempTargetRepo,
        projectName: 'SampleApp',
        framework: 'nextjs',
        dependencies: ['next', 'react'],
        detectedRoutes: ['/reports'],
        sourceFiles: [
          {
            relativePath: 'src/pages/reports.tsx',
            inferredRoute: '/reports',
            formsCount: 0,
            linksFound: [],
            headingsFound: ['Reports'],
          },
        ],
      },
    });

    expect(synthesis.healthScore).toBeLessThan(100);
    expect(synthesis.remediations).toHaveLength(1);
    expect(synthesis.remediations[0].suspectedFiles).toContain('src/pages/reports.tsx');

    const run: TestRun = {
      id: 'run-99',
      projectId: 'proj-1',
      targetUrl: 'http://localhost:3000',
      repoPath: tempTargetRepo,
      aiProvider: 'agy',
      browserMode: 'managed-headless',
      pillars: ['functional', 'prd-compliance', 'performance'],
      status: 'completed',
      healthScore: synthesis.healthScore,
      summary: synthesis.summary,
      performance: perf,
      remediations: synthesis.remediations,
      createdAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    };

    // Guardrail check: attempting to export inside targetRepoPath must throw
    expect(() =>
      exportRunReports(run, findings, path.join(tempTargetRepo, 'out'), tempTargetRepo)
    ).toThrow(/READ-ONLY GUARD/);

    const exported = exportRunReports(run, findings, tempOutDir, tempTargetRepo);
    expect(fs.existsSync(exported.markdownPath)).toBe(true);
    expect(fs.existsSync(exported.htmlPath)).toBe(true);
    expect(fs.existsSync(exported.jsonPath)).toBe(true);

    const mdContent = fs.readFileSync(exported.markdownPath, 'utf8');
    expect(mdContent).toContain('Fitur Export PDF Tidak Berfungsi');
    expect(mdContent).toContain('src/pages/reports.tsx');
    expect(mdContent).toContain('Hal yang Harus Diperbaiki');
  });
});
