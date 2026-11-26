import type {
  AgentStepRecord,
  ExecutionRecommendation,
  ExecutionReport,
  Finding,
  FindingSeverity,
  PerformanceReport,
  RemediationItem,
  TestCaseExecutionResult,
  TestPlan,
} from '../../shared/types.js';
import type { CodebaseSummary } from '../context/code-scanner.js';

export interface SynthesisInput {
  findings: Finding[];
  performance?: PerformanceReport;
  codebaseSummary?: CodebaseSummary;
  targetUrl?: string;
  testPlan?: TestPlan;
  stepsLog?: AgentStepRecord[];
}

export interface SynthesisResult {
  healthScore: number;
  summary: string;
  remediations: RemediationItem[];
  executionReport: ExecutionReport;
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
 * source files, builds a prioritized Remediation Roadmap ("Hal yang Harus Diperbaiki"),
 * and synthesizes a full Test Execution Report + Proactive Recommendations (even when 0 bugs are found).
 */
export function synthesizeRemediationAndScore(
  input: SynthesisInput
): SynthesisResult {
  const { findings, performance, codebaseSummary, targetUrl, testPlan, stepsLog } =
    input;

  let penalty = 0;
  for (const f of findings) {
    penalty += SEVERITY_WEIGHT[f.severity] ?? 0;
  }

  const basePerfScore = performance ? performance.score : 100;
  const rawScore = Math.round(
    basePerfScore * 0.3 + Math.max(0, 100 - penalty) * 0.7
  );
  const healthScore = Math.max(5, Math.min(100, rawScore));

  const sortedFindings = [...findings].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
  );

  const remediations: RemediationItem[] = sortedFindings.map((finding, idx) => {
    const suspectedFiles = correlateSuspectedSourceFiles(
      finding,
      codebaseSummary
    );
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
  const prdMismatchCount = findings.filter(
    (f) => f.pillar === 'prd-compliance'
  ).length;

  const executionReport = buildExecutionReport({
    findings,
    performance,
    targetUrl,
    testPlan,
    stepsLog,
    healthScore,
  });

  const summary =
    findings.length === 0
      ? `Seluruh pengujian selesai tanpa temuan bug (${executionReport.passedCases}/${executionReport.totalCases} test case terverifikasi, ${executionReport.recommendations.length} rekomendasi peningkatan). Skor kesehatan: ${healthScore}/100.`
      : `Ditemukan ${findings.length} temuan (${critCount} Critical, ${highCount} High, ${medCount} Medium; termasuk ${prdMismatchCount} ketidaksesuaian fitur/PRD). Skor kesehatan: ${healthScore}/100.`;

  return {
    healthScore,
    summary,
    remediations,
    executionReport,
  };
}

function buildExecutionReport(params: {
  findings: Finding[];
  performance?: PerformanceReport;
  targetUrl?: string;
  testPlan?: TestPlan;
  stepsLog?: AgentStepRecord[];
  healthScore: number;
}): ExecutionReport {
  const { findings, performance, targetUrl, testPlan, stepsLog = [], healthScore } =
    params;

  const testedRoutesSet = new Set<string>();
  const addPathFromUrl = (rawUrl?: string) => {
    if (!rawUrl) return;
    try {
      const p = new URL(rawUrl).pathname || '/';
      testedRoutesSet.add(p);
    } catch {
      if (rawUrl.startsWith('/')) testedRoutesSet.add(rawUrl);
    }
  };

  addPathFromUrl(targetUrl);
  for (const step of stepsLog) {
    addPathFromUrl(step.urlAfter);
    if (step.action.url) addPathFromUrl(step.action.url);
  }

  const prdRoutes = testPlan?.prd?.detectedRoutes ?? [];
  const testedRoutes = Array.from(testedRoutesSet);
  const untestedPrdRoutes = prdRoutes.filter(
    (r) =>
      r !== '/' &&
      !r.startsWith('/api') &&
      !r.startsWith('/icons') &&
      !r.startsWith('/build') &&
      !r.startsWith('/sw') &&
      !r.startsWith('/manifest') &&
      !testedRoutesSet.has(r)
  );

  const testCaseResults: TestCaseExecutionResult[] = (
    testPlan?.testCases ?? []
  ).map((tc) => {
    const relatedSteps = stepsLog.filter(
      (s) =>
        s.testCaseId === tc.id ||
        (tc.targetRoute !== '/' && s.urlAfter.includes(tc.targetRoute))
    );
    const relatedFindings = findings.filter(
      (f) =>
        f.pillar === tc.pillar &&
        (tc.targetRoute === '/' || f.url.includes(tc.targetRoute))
    );

    let status: 'passed' | 'failed' | 'not-run' = 'not-run';
    if (relatedFindings.length > 0 || tc.status === 'failed') {
      status = 'failed';
    } else if (
      tc.status === 'passed' ||
      relatedSteps.length > 0 ||
      tc.pillar === 'performance' ||
      tc.pillar === 'console-network' ||
      tc.pillar === 'ui-security'
    ) {
      status = 'passed';
    }

    const lastStep = relatedSteps[relatedSteps.length - 1];
    const observation =
      relatedFindings.length > 0
        ? `Ditemukan masalah: ${relatedFindings[0].title}`
        : lastStep
          ? `${lastStep.action.description} (${lastStep.thought})`
          : status === 'passed'
            ? `Terverifikasi tanpa error pada ${tc.targetRoute}`
            : `Belum dieksekusi dalam batas langkah sesi ini (route target: ${tc.targetRoute})`;

    return {
      id: tc.id,
      title: tc.title,
      pillar: tc.pillar,
      targetRoute: tc.targetRoute,
      status,
      stepsExecuted: relatedSteps.length,
      observation,
    };
  });

  const passedCases = testCaseResults.filter((c) => c.status === 'passed').length;
  const failedCases = testCaseResults.filter((c) => c.status === 'failed').length;
  const notRunCases = testCaseResults.filter((c) => c.status === 'not-run').length;

  // Build actionable proactive recommendations (even when 0 bugs exist)
  const recommendations: ExecutionRecommendation[] = [];

  if (untestedPrdRoutes.length > 0) {
    recommendations.push({
      id: `rec-${recommendations.length + 1}`,
      category: 'prd-coverage',
      priority: 'high',
      title: `Perluas Cakupan Route PRD yang Belum Diuji (${untestedPrdRoutes.length} route)`,
      rationale: `Terdapat route yang tercatat pada PRD tetapi belum dikunjungi dalam batas langkah sesi ini: ${untestedPrdRoutes.slice(0, 6).join(', ')}.`,
      suggestedAction:
        'Naikkan opsi "Kedalaman Langkah Uji (PRD Coverage)" ke 20 atau 30 Langkah lalu jalankan ulang sesi agar seluruh modul dan route PRD terverifikasi penuh.',
    });
  }

  const critHighFindings = findings.filter(
    (f) => f.severity === 'critical' || f.severity === 'high'
  );
  if (critHighFindings.length > 0) {
    recommendations.push({
      id: `rec-${recommendations.length + 1}`,
      category: 'reliability',
      priority: 'high',
      title: `Prioritaskan Perbaikan ${critHighFindings.length} Temuan Critical/High Sebelum Rilis`,
      rationale: `Temuan berdampak tinggi terdeteksi: ${critHighFindings
        .slice(0, 3)
        .map((f) => f.title)
        .join('; ')}.`,
      suggestedAction:
        'Buka Tab "03 / Hal yang Harus Diperbaiki", salin AI Fix Prompt untuk masing-masing prioritas teratas, terapkan perbaikannya, lalu jalankan ulang pengujian regresi.',
    });
  }

  if (performance) {
    if (performance.lcpMs > 1800 || performance.ttfbMs > 400 || performance.totalTransferBytes > 1_200_000) {
      recommendations.push({
        id: `rec-${recommendations.length + 1}`,
        category: 'performance',
        priority: performance.lcpMs > 2500 ? 'high' : 'medium',
        title: 'Optimalkan Waktu Muat Halaman & Ukuran Payload Jaringan',
        rationale: `Metrik saat ini mencatat TTFB ${performance.ttfbMs}ms, LCP ${performance.lcpMs}ms, dan total beban ${(performance.totalTransferBytes / 1024).toFixed(1)} KB.`,
        suggestedAction:
          'Aktifkan kompresi Brotli/Gzip, gunakan lazy-loading pada gambar di bawah lipatan (below-the-fold), dan terapkan cache header pada endpoint statis maupun query berulang.',
      });
    } else {
      recommendations.push({
        id: `rec-${recommendations.length + 1}`,
        category: 'performance',
        priority: 'low',
        title: 'Pertahankan Performa Prima dengan Uji Beban Data Besar',
        rationale: `Kecepatan muat saat ini sangat baik (LCP ${performance.lcpMs}ms, TTFB ${performance.ttfbMs}ms, CLS ${performance.clsScore}).`,
        suggestedAction:
          'Uji ulang halaman tabel/laporan dengan dataset produksi berskala besar (misal ratusan baris) serta simulasi jaringan Slow 3G/4G untuk memastikan tidak ada penurunan responsivitas.',
      });
    }
  }

  const hasSecurityFinding = findings.some(
    (f) => f.pillar === 'ui-security' && f.title.toLowerCase().includes('security')
  );
  if (!hasSecurityFinding) {
    recommendations.push({
      id: `rec-${recommendations.length + 1}`,
      category: 'security',
      priority: 'medium',
      title: 'Verifikasi Ulang Pembatasan Hak Akses (RBAC) Multi-Role',
      rationale:
        'Pengujian otomatis berjalan menggunakan satu konteks sesi login aktif pada satu waktu.',
      suggestedAction:
        'Jalankan satu sesi menggunakan akun non-admin / tamu (atau hapus sesi login sementara) untuk memastikan route khusus admin mengembalikan 403/redirect ke login.',
    });
  }

  recommendations.push({
    id: `rec-${recommendations.length + 1}`,
    category: 'ux-accessibility',
    priority: 'low',
    title: 'Jadikan Skrip Playwright (.spec.ts) sebagai Uji Regresi Rutin',
    rationale:
      'VeriScope telah merekam alur interaksi pengujian ke dalam skrip deterministik .spec.ts pada Tab 03.',
    suggestedAction:
      'Simpan skrip .spec.ts hasil generasi ke pipeline pengujian rutin Anda agar perubahan kode berikutnya tidak memicu regresi pada fitur yang sudah lulus.',
  });

  const hasCritical = findings.some((f) => f.severity === 'critical');
  const hasHigh = findings.some((f) => f.severity === 'high');

  const executiveVerdict: ExecutionReport['executiveVerdict'] = hasCritical
    ? 'CRITICAL_FAILURE'
    : hasHigh || findings.length >= 3
      ? 'NEEDS_ATTENTION'
      : recommendations.length > 0
        ? 'PASS_WITH_RECOMMENDATIONS'
        : 'PASS';

  const executiveNarrative =
    findings.length === 0
      ? `Pengujian otonom terhadap ${targetUrl || 'aplikasi target'} selesai dengan skor kesehatan ${healthScore}/100 tanpa temuan bug kritis maupun error runtime. Sebanyak ${passedCases} dari ${testCaseResults.length || passedCases} kasus uji berhasil diverifikasi pada ${testedRoutes.length} route aktif (${testedRoutes.join(', ')}). Tersedia ${recommendations.length} rekomendasi peningkatan proaktif untuk memperluas cakupan PRD, keamanan multi-role, dan kestabilan performa jangka panjang.`
      : `Pengujian otonom terhadap ${targetUrl || 'aplikasi target'} mencatat skor kesehatan ${healthScore}/100 dengan ${findings.length} temuan yang perlu ditinjau (${passedCases} kasus uji lulus, ${failedCases} gagal). Sebanyak ${testedRoutes.length} route telah diverifikasi (${testedRoutes.join(', ')}). Prioritaskan penyelesaian temuan Critical/High serta ${recommendations.length} rekomendasi strategis yang disusun di bawah ini.`;

  return {
    executiveVerdict,
    executiveNarrative,
    totalCases: testCaseResults.length,
    passedCases,
    failedCases,
    notRunCases,
    testedRoutes,
    untestedPrdRoutes,
    testCaseResults,
    recommendations,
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
      sf.relativePath
        .toLowerCase()
        .includes(pathname.replace(/^\//, '').toLowerCase())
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
