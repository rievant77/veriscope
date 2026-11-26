import fs from 'node:fs';
import path from 'node:path';
import type { Finding, TestRun } from '../../shared/types.js';
import { assertSafeOutputWrite } from '../context/code-scanner.js';
import { synthesizeRemediationAndScore } from './synthesizer.js';

export interface ExportedReportPaths {
  markdownPath: string;
  htmlPath: string;
  jsonPath: string;
}

/**
 * Exports a completed TestRun and its Findings to Markdown (.md),
 * standalone HTML (.html), and structured JSON (.json).
 * Enforces the 100% Read-Only Guardrail so output files are never written inside the target repo.
 */
export function exportRunReports(
  run: TestRun,
  findings: Finding[],
  outputDir: string,
  targetRepoPath?: string
): ExportedReportPaths {
  assertSafeOutputWrite(outputDir, targetRepoPath ?? run.repoPath);
  fs.mkdirSync(outputDir, { recursive: true });

  const markdownPath = path.join(outputDir, 'report.md');
  const htmlPath = path.join(outputDir, 'report.html');
  const jsonPath = path.join(outputDir, 'report.json');

  assertSafeOutputWrite(markdownPath, targetRepoPath ?? run.repoPath);
  assertSafeOutputWrite(htmlPath, targetRepoPath ?? run.repoPath);
  assertSafeOutputWrite(jsonPath, targetRepoPath ?? run.repoPath);

  const enrichedRun: TestRun = run.executionReport
    ? run
    : {
        ...run,
        executionReport: synthesizeRemediationAndScore({
          findings,
          performance: run.performance,
          targetUrl: run.targetUrl,
          testPlan: run.testPlan,
          stepsLog: run.stepsLog,
        }).executionReport,
      };

  const md = buildMarkdownReport(enrichedRun, findings);
  const html = buildHtmlReport(enrichedRun, findings);
  const json = JSON.stringify({ run: enrichedRun, findings }, null, 2);

  fs.writeFileSync(markdownPath, md, 'utf8');
  fs.writeFileSync(htmlPath, html, 'utf8');
  fs.writeFileSync(jsonPath, json, 'utf8');

  return { markdownPath, htmlPath, jsonPath };
}

function buildMarkdownReport(run: TestRun, findings: Finding[]): string {
  const perf = run.performance;
  const remediations = run.remediations ?? [];
  const exec = run.executionReport;

  const lines: string[] = [
    `# Laporan Pengujian Otonom VeriScope`,
    ``,
    `- **Platform**: VeriScope (Autonomous Web QA & Telemetry Studio)`,
    `- **Run ID**: \`${run.id}\``,
    `- **Target URL**: ${run.targetUrl}`,
    `- **AI Provider**: \`${run.aiProvider}\`${run.aiModel ? ` (${run.aiModel})` : ''}`,
    `- **Mode Browser**: \`${run.browserMode}\``,
    `- **Skor Kesehatan Aplikasi**: **${run.healthScore ?? 0} / 100**`,
    exec ? `- **Status Akhir (Verdict)**: **${exec.executiveVerdict}**` : '',
    `- **Waktu Selesai**: ${run.completedAt || run.createdAt}`,
    ``,
    `## Ringkasan Eksekutif`,
    `${exec?.executiveNarrative || run.summary || 'Pengujian selesai.'}`,
    ``,
  ];

  if (exec) {
    lines.push(
      `## Laporan Hasil Pengujian PRD & Cakupan Rute`,
      `- **Kasus Uji Lulus / Gagal / Belum Diuji**: ${exec.passedCases} Lulus, ${exec.failedCases} Gagal, ${exec.notRunCases} Belum Diuji (Total: ${exec.totalCases})`,
      `- **Route Terverifikasi**: ${exec.testedRoutes.length ? exec.testedRoutes.map((r) => `\`${r}\``).join(', ') : '-'}`,
      exec.untestedPrdRoutes.length
        ? `- **Route PRD Belum Dikunjungi**: ${exec.untestedPrdRoutes.map((r) => `\`${r}\``).join(', ')}`
        : `- **Route PRD Belum Dikunjungi**: Tidak ada`,
      ``
    );

    if (exec.testCaseResults.length > 0) {
      lines.push(
        `| Status | Pilar | Route | Judul Kasus Uji | Observasi |`,
        `| :--- | :--- | :--- | :--- | :--- |`,
        ...exec.testCaseResults.map(
          (tc) =>
            `| **${tc.status.toUpperCase()}** | \`${tc.pillar}\` | \`${tc.targetRoute}\` | ${tc.title} | ${tc.observation.replace(/\|/g, '/')} |`
        ),
        ``
      );
    }

    lines.push(`## Rekomendasi Peningkatan & Saran Proaktif (${exec.recommendations.length})`);
    if (exec.recommendations.length === 0) {
      lines.push(`Tidak ada rekomendasi tambahan.`);
    } else {
      for (const [idx, rec] of exec.recommendations.entries()) {
        lines.push(
          `### ${idx + 1}. [${rec.priority.toUpperCase()}] [${rec.category}] ${rec.title}`,
          `- **Alasan / Analisis**: ${rec.rationale}`,
          `- **Saran Tindakan**: ${rec.suggestedAction}`,
          ``
        );
      }
    }
  }

  if (perf) {
    lines.push(
      `## Metrik Kecepatan & Core Web Vitals (Skor: ${perf.score}/100)`,
      `| Metrik | Nilai | Ambang Ideal |`,
      `| :--- | :--- | :--- |`,
      `| **TTFB (Time to First Byte)** | ${perf.ttfbMs} ms | < 600 ms |`,
      `| **FCP (First Contentful Paint)** | ${perf.fcpMs} ms | < 1800 ms |`,
      `| **LCP (Largest Contentful Paint)** | ${perf.lcpMs} ms | < 2500 ms |`,
      `| **CLS (Cumulative Layout Shift)** | ${perf.clsScore} | < 0.1 |`,
      `| **DOM Complete** | ${perf.domCompleteMs} ms | < 3000 ms |`,
      `| **Total Transfer Size** | ${(perf.totalTransferBytes / 1024).toFixed(1)} KB (${perf.requestCount} requests) | < 2500 KB |`,
      ``
    );
  }

  lines.push(`## Daftar Temuan Bug & Ketidaksesuaian Fitur (${findings.length})`);
  if (findings.length === 0) {
    lines.push(`Tidak ditemukan bug atau ketidaksesuaian fitur pada sesi pengujian ini.`);
  } else {
    for (const [idx, f] of findings.entries()) {
      lines.push(
        `### ${idx + 1}. [${f.severity.toUpperCase()}] [${f.pillar}] ${f.title}`,
        `- **URL**: ${f.url}`,
        f.suspectedSourceFile
          ? `- **File Source Terkait (Read-Only)**: \`${f.suspectedSourceFile}\``
          : '',
        `- **Deskripsi**: ${f.description}`,
        `- **Ekspektasi (PRD/Standar)**: ${f.expectedBehavior}`,
        `- **Perilaku Aktual**: ${f.actualBehavior}`,
        `- **Langkah Reproduksi**:`,
        ...f.stepsToReproduce.map((s, i) => `  ${i + 1}. ${s}`),
        `- **Saran Perbaikan**: ${f.remediation}`,
        ``
      );
    }
  }

  lines.push(`## Hal yang Harus Diperbaiki (Prioritized Remediation Roadmap)`);
  if (remediations.length === 0) {
    lines.push(`Tidak ada bug yang perlu diperbaiki saat ini. Tinjau bagian Rekomendasi Peningkatan di atas untuk optimasi lanjutan.`);
  } else {
    for (const rem of remediations) {
      lines.push(
        `### Prioritas #${rem.priority}: ${rem.title} (${rem.severity.toUpperCase()})`,
        `- **Kategori**: \`${rem.pillar}\``,
        rem.suspectedFiles.length > 0
          ? `- **File Source Terkait**: ${rem.suspectedFiles.map((sf) => `\`${sf}\``).join(', ')}`
          : '',
        `- **Tindakan Perbaikan**: ${rem.actionRequired}`,
        ``,
        `**AI Fix Prompt (Siap Copy ke Coding Agent):**`,
        '```text',
        rem.aiFixPrompt,
        '```',
        ``
      );
    }
  }

  return lines.filter((l) => l !== undefined).join('\n');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildHtmlReport(run: TestRun, findings: Finding[]): string {
  const perf = run.performance;
  const remediations = run.remediations ?? [];
  const exec = run.executionReport;

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>VeriScope Report: ${escapeHtml(run.targetUrl)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0E1012; color: #F3F4F6; margin: 0; padding: 32px; line-height: 1.5; }
    .container { max-width: 1080px; margin: 0 auto; }
    header { border-bottom: 1px solid #2C323B; padding-bottom: 20px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 16px; }
    h1 { margin: 0 0 8px 0; font-size: 24px; color: #ffffff; }
    h2 { font-size: 18px; color: #ffffff; margin-top: 32px; border-bottom: 1px solid #2C323B; padding-bottom: 8px; }
    .score-box { background: #16191D; border: 1px solid #6E7681; border-top: 3px solid #F97316; padding: 16px 24px; border-radius: 8px; text-align: center; }
    .score-val { font-size: 36px; font-weight: 800; color: #F97316; font-variant-numeric: tabular-nums; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-top: 12px; }
    .metric { background: #16191D; border: 1px solid #2C323B; padding: 12px; border-radius: 6px; }
    .metric-label { font-size: 12px; color: #A1A8B3; }
    .metric-val { font-size: 20px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .card { background: #16191D; border: 1px solid #2C323B; padding: 16px; border-radius: 6px; margin-bottom: 14px; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 3px; font-size: 12px; font-weight: 700; text-transform: uppercase; margin-right: 8px; }
    .sev-critical, .sev-high { background: #450A0A; color: #FCA5A5; border: 1px solid #FCA5A5; }
    .sev-medium { background: #451A03; color: #FCD34D; border: 1px solid #FCD34D; }
    .sev-low, .sev-info, .sev-pass { background: #052E16; color: #86EFAC; border: 1px solid #86EFAC; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    th, td { text-align: left; padding: 10px; border: 1px solid #2C323B; }
    th { background: #1E2228; color: #F3F4F6; }
    pre { background: #0E1012; border: 1px solid #6E7681; padding: 12px; border-radius: 4px; overflow-x: auto; font-size: 13px; color: #F3F4F6; white-space: pre-wrap; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <h1>VeriScope: Laporan Pengujian Otonom</h1>
        <div>Target URL: <strong>${escapeHtml(run.targetUrl)}</strong></div>
        <div>AI CLI: <code>${escapeHtml(run.aiProvider)}</code> &bull; Mode Browser: <code>${escapeHtml(run.browserMode)}</code></div>
        <p>${escapeHtml(exec?.executiveNarrative || run.summary || '')}</p>
      </div>
      <div class="score-box">
        <div class="metric-label">Skor Kesehatan</div>
        <div class="score-val">${run.healthScore ?? 0}/100</div>
      </div>
    </header>

    ${
      exec
        ? `<h2>Laporan Hasil Pengujian PRD (${exec.passedCases}/${exec.totalCases} Lulus)</h2>
    <div class="card">
      <div><strong>Route Terverifikasi:</strong> <code>${escapeHtml(exec.testedRoutes.join(', '))}</code></div>
      ${
        exec.untestedPrdRoutes.length > 0
          ? `<div style="margin-top:6px;"><strong>Route PRD Belum Diuji:</strong> <code>${escapeHtml(exec.untestedPrdRoutes.join(', '))}</code></div>`
          : ''
      }
      ${
        exec.testCaseResults.length > 0
          ? `<table>
        <thead>
          <tr><th>Status</th><th>Pilar</th><th>Route</th><th>Kasus Uji</th><th>Observasi</th></tr>
        </thead>
        <tbody>
          ${exec.testCaseResults
            .map(
              (tc) => `<tr>
            <td><span class="badge ${tc.status === 'passed' ? 'sev-pass' : tc.status === 'failed' ? 'sev-high' : 'sev-medium'}">${escapeHtml(tc.status)}</span></td>
            <td><code>${escapeHtml(tc.pillar)}</code></td>
            <td><code>${escapeHtml(tc.targetRoute)}</code></td>
            <td><strong>${escapeHtml(tc.title)}</strong></td>
            <td>${escapeHtml(tc.observation)}</td>
          </tr>`
            )
            .join('\n')}
        </tbody>
      </table>`
          : ''
      }
    </div>

    <h2>Rekomendasi Peningkatan &amp; Saran Proaktif (${exec.recommendations.length})</h2>
    ${exec.recommendations
      .map(
        (rec) => `<div class="card">
      <div><span class="badge sev-${escapeHtml(rec.priority)}">${escapeHtml(rec.priority)}</span><span class="badge sev-info">${escapeHtml(rec.category)}</span><strong>${escapeHtml(rec.title)}</strong></div>
      <p>${escapeHtml(rec.rationale)}</p>
      <div><strong>Saran Tindakan:</strong> ${escapeHtml(rec.suggestedAction)}</div>
    </div>`
      )
      .join('\n')}`
        : ''
    }

    ${
      perf
        ? `<h2>Kecepatan &amp; Core Web Vitals (Skor: ${perf.score}/100)</h2>
    <div class="grid">
      <div class="metric"><div class="metric-label">TTFB</div><div class="metric-val">${perf.ttfbMs} ms</div></div>
      <div class="metric"><div class="metric-label">FCP</div><div class="metric-val">${perf.fcpMs} ms</div></div>
      <div class="metric"><div class="metric-label">LCP</div><div class="metric-val">${perf.lcpMs} ms</div></div>
      <div class="metric"><div class="metric-label">CLS</div><div class="metric-val">${perf.clsScore}</div></div>
      <div class="metric"><div class="metric-label">DOM Complete</div><div class="metric-val">${perf.domCompleteMs} ms</div></div>
      <div class="metric"><div class="metric-label">Total Beban</div><div class="metric-val">${(perf.totalTransferBytes / 1024).toFixed(1)} KB</div></div>
    </div>`
        : ''
    }

    <h2>Daftar Temuan Bug &amp; Ketidaksesuaian Fitur (${findings.length})</h2>
    ${
      findings.length === 0
        ? `<div class="card">Tidak ditemukan bug atau ketidaksesuaian fitur pada sesi pengujian ini.</div>`
        : findings
            .map(
              (f) => `<div class="card">
      <div>
        <span class="badge sev-${escapeHtml(f.severity)}">${escapeHtml(f.severity)}</span>
        <span class="badge sev-info">${escapeHtml(f.pillar)}</span>
        <strong>${escapeHtml(f.title)}</strong>
      </div>
      <p>${escapeHtml(f.description)}</p>
      <div><strong>URL:</strong> ${escapeHtml(f.url)} ${
        f.suspectedSourceFile
          ? `&bull; <strong>Source File (Read-Only):</strong> <code>${escapeHtml(f.suspectedSourceFile)}</code>`
          : ''
      }</div>
      <div><strong>Ekspektasi:</strong> ${escapeHtml(f.expectedBehavior)}</div>
      <div><strong>Aktual:</strong> ${escapeHtml(f.actualBehavior)}</div>
      <div><strong>Rekomendasi Perbaikan:</strong> ${escapeHtml(f.remediation)}</div>
    </div>`
            )
            .join('\n')
    }

    <h2>Hal yang Harus Diperbaiki (Prioritas &amp; AI Fix Prompt)</h2>
    ${
      remediations.length === 0
        ? `<div class="card">Tidak ada bug yang perlu diperbaiki saat ini.</div>`
        : remediations
            .map(
              (rem) => `<div class="card">
      <div><strong>Prioritas #${rem.priority}: ${escapeHtml(rem.title)}</strong> (${escapeHtml(rem.severity.toUpperCase())})</div>
      ${
        rem.suspectedFiles.length
          ? `<div>File Terkait: <code>${escapeHtml(rem.suspectedFiles.join(', '))}</code></div>`
          : ''
      }
      <p>${escapeHtml(rem.actionRequired)}</p>
      <div class="metric-label">AI Fix Prompt:</div>
      <pre>${escapeHtml(rem.aiFixPrompt)}</pre>
    </div>`
            )
            .join('\n')
    }
  </div>
</body>
</html>`;
}
