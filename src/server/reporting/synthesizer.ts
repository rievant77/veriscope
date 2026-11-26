import type {
  Finding,
  FindingSeverity,
  PerformanceReport,
  RemediationItem,
} from '../../shared/types.js';
import type { CodebaseSummary } from '../context/code-scanner.js';

export interface SynthesisInput {
  findings: Finding[];
  performance?: PerformanceReport;
  codebaseSummary?: CodebaseSummary;
}

export interface SynthesisResult {
  healthScore: number;
  summary: string;
  remediations: RemediationItem[];
}

const SEVERITY_WEIGHT: Record<FindingSeverity, number> = {
  critical: 22,
  high: 14,
  medium: 7,
  low: 3,
  info: 0,
};

const SEVERITY_ORDER: Record<FindingSeverity, number> = {
  critical: 1,
  high: 2,
  medium: 3,
  low: 4,
  info: 5,
};

/**
 * Computes overall application health score, maps findings back to read-only
 * source files when available, and builds a prioritized Remediation Roadmap
 * ("Hal yang Harus Diperbaiki") with copy-ready AI Fix Prompts.
 */
export function synthesizeRemediationAndScore(
  input: SynthesisInput
): SynthesisResult {
  const { findings, performance, codebaseSummary } = input;

  let penalty = 0;
  for (const f of findings) {
    penalty += SEVERITY_WEIGHT[f.severity] ?? 0;
  }

  const basePerfScore = performance ? performance.score : 100;
  const rawScore = Math.round(basePerfScore * 0.3 + Math.max(0, 100 - penalty) * 0.7);
  const healthScore = Math.max(5, Math.min(100, rawScore));

  const sortedFindings = [...findings].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
  );

  const remediations: RemediationItem[] = sortedFindings.map((finding, idx) => {
    const suspectedFiles = correlateSuspectedSourceFiles(finding, codebaseSummary);
    if (suspectedFiles.length > 0 && !finding.suspectedSourceFile) {
      finding.suspectedSourceFile = suspectedFiles[0];
    }

    const fileContext =
      suspectedFiles.length > 0
        ? `Target File(s): ${suspectedFiles.join(', ')}\n`
        : '';

    const enrichedPrompt = `${fileContext}Issue [${finding.severity.toUpperCase()} / ${finding.pillar}]: ${finding.title}
URL: ${finding.url}
Expected: ${finding.expectedBehavior}
Actual: ${finding.actualBehavior}
Remediation Plan: ${finding.remediation}
Task: ${finding.aiFixPrompt}`;

    return {
      id: `rem-${idx + 1}`,
      priority: idx + 1,
      severity: finding.severity,
      pillar: finding.pillar,
      title: finding.title,
      actionRequired: finding.remediation,
      suspectedFiles,
      aiFixPrompt: enrichedPrompt,
    };
  });

  const critCount = findings.filter((f) => f.severity === 'critical').length;
  const highCount = findings.filter((f) => f.severity === 'high').length;
  const medCount = findings.filter((f) => f.severity === 'medium').length;
  const prdMismatchCount = findings.filter((f) => f.pillar === 'prd-compliance').length;

  const summary =
    findings.length === 0
      ? `Semua pengujian lulus tanpa temuan bug. Skor kesehatan: ${healthScore}/100.`
      : `Ditemukan ${findings.length} temuan (${critCount} Critical, ${highCount} High, ${medCount} Medium; termasuk ${prdMismatchCount} ketidaksesuaian fitur/PRD). Skor kesehatan: ${healthScore}/100.`;

  return {
    healthScore,
    summary,
    remediations,
  };
}

function correlateSuspectedSourceFiles(
  finding: Finding,
  codebaseSummary?: CodebaseSummary
): string[] {
  const matched = new Set<string>();
  if (finding.suspectedSourceFile) {
    matched.add(finding.suspectedSourceFile);
  }
  if (!codebaseSummary) return Array.from(matched);

  let pathname = '/';
  try {
    pathname = new URL(finding.url).pathname || '/';
  } catch {
    pathname = '/';
  }

  for (const sf of codebaseSummary.sourceFiles) {
    if (sf.inferredRoute && sf.inferredRoute === pathname) {
      matched.add(sf.relativePath);
    } else if (
      pathname !== '/' &&
      sf.relativePath.toLowerCase().includes(pathname.replace(/^\//, '').toLowerCase())
    ) {
      matched.add(sf.relativePath);
    }
  }

  if (matched.size === 0 && codebaseSummary.sourceFiles.length > 0) {
    const rootPage = codebaseSummary.sourceFiles.find(
      (sf) => sf.inferredRoute === '/'
    );
    if (rootPage) matched.add(rootPage.relativePath);
  }

  return Array.from(matched).slice(0, 3);
}
