import fs from 'node:fs';
import path from 'node:path';
import type { Finding, TestRun } from '../../shared/types.js';
import { assertSafeOutputWrite } from '../context/code-scanner.js';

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

  const md = buildMarkdownReport(run, findings);
  const html = buildHtmlReport(run, findings);
  const json = JSON.stringify({ run, findings }, null, 2);

  fs.writeFileSync(markdownPath, md, 'utf8');
  fs.writeFileSync(htmlPath, html, 'utf8');
  fs.writeFileSync(jsonPath, json, 'utf8');

  return { markdownPath, htmlPath, jsonPath };
}

function buildMarkdownReport(run: TestRun, findings: Finding[]): string {
  const perf = run.performance;
  const remediations = run.remediations ?? [];

  const lines: string[] = [
    `# Laporan Pengujian Otonom Web-App-Tester`,
    ``,
    `- **Run ID**: \`${run.id}\``,
    `- **Target URL**: ${run.targetUrl}`,
    `- **AI Provider**: \`${run.aiProvider}\`${run.aiModel ? ` (${run.aiModel})` : ''}`,
    `- **Mode Browser**: \`${run.browserMode}\``,
    `- **Skor Kesehatan Aplikasi**: **${run.healthScore ?? 0} / 100**`,
    `- **Waktu Selesai**: ${run.completedAt || run.createdAt}`,
    ``,
    `## Ringkasan Eksekutif`,
    `${run.summary || 'Pengujian selesai.'}`,
    ``,
  ];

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
    lines.push(`Tidak ditemukan bug atau ketidaksesuaian fitur.`);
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
    lines.push(`Tidak ada tindakan perbaikan yang diperlukan saat ini.`);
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

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Laporan Pengujian - ${escapeHtml(run.targetUrl)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f1419; color: #e7e9ea; margin: 0; padding: 32px; line-height: 1.5; }
    .container { max-width: 1040px; margin: 0 auto; }
    header { border-bottom: 1px solid #2f3336; padding-bottom: 20px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 16px; }
    h1 { margin: 0 0 8px 0; font-size: 24px; color: #ffffff; }
    h2 { font-size: 18px; color: #ffffff; margin-top: 32px; border-bottom: 1px solid #2f3336; padding-bottom: 8px; }
    .score-box { background: #16181c; border: 1px solid #2f3336; padding: 16px 24px; border-radius: 6px; text-align: center; }
    .score-val { font-size: 36px; font-weight: 700; color: #1d9bf0; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-top: 12px; }
    .metric { background: #16181c; border: 1px solid #2f3336; padding: 12px; border-radius: 6px; }
    .metric-label { font-size: 12px; color: #8b98a5; }
    .metric-val { font-size: 20px; font-weight: 600; margin-top: 4px; }
    .card { background: #16181c; border: 1px solid #2f3336; padding: 16px; border-radius: 6px; margin-bottom: 16px; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 12px; font-weight: 600; text-transform: uppercase; margin-right: 8px; }
    .sev-critical, .sev-high { background: #4a151b; color: #f87171; }
    .sev-medium { background: #422c0b; color: #fbbf24; }
    .sev-low, .sev-info { background: #132f4c; color: #60a5fa; }
    pre { background: #000000; border: 1px solid #2f3336; padding: 12px; border-radius: 4px; overflow-x: auto; font-size: 13px; color: #d1d5db; white-space: pre-wrap; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <h1>Laporan Pengujian Otonom Web-App-Tester</h1>
        <div>Target URL: <strong>${escapeHtml(run.targetUrl)}</strong></div>
        <div>AI CLI: <code>${escapeHtml(run.aiProvider)}</code> &bull; Mode Browser: <code>${escapeHtml(run.browserMode)}</code></div>
        <p>${escapeHtml(run.summary || '')}</p>
      </div>
      <div class="score-box">
        <div class="metric-label">Skor Kesehatan</div>
        <div class="score-val">${run.healthScore ?? 0}/100</div>
      </div>
    </header>

    ${
      perf
        ? `<h2>Kecepatan & Core Web Vitals (Skor: ${perf.score}/100)</h2>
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

    <h2>Daftar Temuan Bug & Ketidaksesuaian Fitur (${findings.length})</h2>
    ${findings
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
      .join('\n')}

    <h2>Hal yang Harus Diperbaiki (Prioritas & AI Fix Prompt)</h2>
    ${remediations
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
      .join('\n')}
  </div>
</body>
</html>`;
}
