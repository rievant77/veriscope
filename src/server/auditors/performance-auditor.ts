import type { Page } from 'playwright';
import type {
  CreateFindingInput,
  PerformanceReport,
} from '../../shared/types.js';
import type { TelemetrySummary } from '../browser/telemetry.js';

export interface PerformanceAuditResult {
  report: PerformanceReport;
  findings: CreateFindingInput[];
}

/**
 * Measures Core Web Vitals (TTFB, FCP, LCP, CLS) and resource transfer speeds
 * with non-hanging Navigation Timing fallbacks.
 */
export async function auditPagePerformance(
  page: Page,
  telemetry: TelemetrySummary,
  runId: string
): Promise<PerformanceAuditResult> {
  const currentUrl = page.url();

  const metrics = await page.evaluate(async () => {
    const navEntries = performance.getEntriesByType(
      'navigation'
    ) as PerformanceNavigationTiming[];
    const nav = navEntries[0];

    const paintEntries = performance.getEntriesByType('paint');
    const fcpEntry = paintEntries.find(
      (e) => e.name === 'first-contentful-paint'
    );

    const ttfbMs = nav
      ? Math.max(0, Math.round(nav.responseStart - nav.requestStart))
      : 0;
    const fcpMs = fcpEntry
      ? Math.round(fcpEntry.startTime)
      : nav
        ? Math.max(1, Math.round(nav.domInteractive))
        : 0;
    const domCompleteMs = nav ? Math.max(0, Math.round(nav.domComplete)) : 0;
    const loadEventMs = nav
      ? Math.max(0, Math.round(nav.loadEventEnd || nav.domComplete))
      : 0;

    // Collect buffered LCP & CLS entries with a short bounded timeout (never hangs)
    const { lcpMs, clsScore } = await new Promise<{
      lcpMs: number;
      clsScore: number;
    }>((resolve) => {
      let latestLcp = fcpMs;
      let cumulativeCls = 0;

      try {
        const lcpObs = new PerformanceObserver((list) => {
          const entries = list.getEntries();
          const last = entries[entries.length - 1];
          if (last) latestLcp = Math.round(last.startTime);
        });
        lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });

        const clsObs = new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as Array<
            PerformanceEntry & { hadRecentInput?: boolean; value?: number }
          >) {
            if (!entry.hadRecentInput && typeof entry.value === 'number') {
              cumulativeCls += entry.value;
            }
          }
        });
        clsObs.observe({ type: 'layout-shift', buffered: true });

        setTimeout(() => {
          lcpObs.disconnect();
          clsObs.disconnect();
          resolve({
            lcpMs: latestLcp || fcpMs,
            clsScore: Number(cumulativeCls.toFixed(4)),
          });
        }, 120);
      } catch {
        resolve({ lcpMs: fcpMs, clsScore: 0 });
      }
    });

    return {
      ttfbMs,
      fcpMs,
      lcpMs,
      clsScore,
      domCompleteMs,
      loadEventMs,
    };
  });

  const totalTransferBytes = telemetry.allRequests.reduce(
    (acc, r) => acc + (r.sizeBytes || 0),
    0
  );

  // Calculate 0-100 performance score based on Core Web Vitals thresholds
  let score = 100;
  if (metrics.lcpMs > 4000) score -= 30;
  else if (metrics.lcpMs > 2500) score -= 15;

  if (metrics.ttfbMs > 1200) score -= 20;
  else if (metrics.ttfbMs > 600) score -= 10;

  if (metrics.clsScore > 0.25) score -= 20;
  else if (metrics.clsScore > 0.1) score -= 10;

  if (totalTransferBytes > 5_000_000) score -= 15;
  else if (totalTransferBytes > 2_500_000) score -= 7;

  score = Math.max(10, Math.min(100, score));

  const report: PerformanceReport = {
    ttfbMs: metrics.ttfbMs,
    fcpMs: metrics.fcpMs,
    lcpMs: metrics.lcpMs,
    clsScore: metrics.clsScore,
    domCompleteMs: metrics.domCompleteMs,
    loadEventMs: metrics.loadEventMs,
    totalTransferBytes,
    requestCount: telemetry.allRequests.length,
    slowestRequests: telemetry.slowRequests,
    score,
  };

  const findings: CreateFindingInput[] = [];

  if (metrics.lcpMs > 2500) {
    findings.push({
      runId,
      pillar: 'performance',
      severity: metrics.lcpMs > 4000 ? 'high' : 'medium',
      title: `Largest Contentful Paint (LCP) Lambat: ${metrics.lcpMs}ms`,
      description: `Waktu render elemen konten terbesar mencapai ${metrics.lcpMs}ms (target standar Core Web Vitals < 2500ms).`,
      expectedBehavior: 'LCP <= 2500ms',
      actualBehavior: `LCP tercatat ${metrics.lcpMs}ms`,
      url: currentUrl,
      stepsToReproduce: [
        `Buka halaman ${currentUrl}`,
        'Amati metrik Largest Contentful Paint pada Performance timing',
      ],
      evidence: {
        consoleErrors: [],
        networkErrors: [],
        metricDetails: { lcpMs: metrics.lcpMs, fcpMs: metrics.fcpMs, ttfbMs: metrics.ttfbMs },
      },
      remediation:
        'Optimalkan ukuran gambar hero (WebP/AVIF + fetchpriority="high"), kurangi render-blocking JS/CSS, dan percepat respons server.',
      aiFixPrompt: `Optimize Largest Contentful Paint (LCP currently ${metrics.lcpMs}ms) on ${currentUrl}: add fetchpriority="high" to primary hero media, defer non-critical scripts, and compress heavy assets.`,
    });
  }

  if (metrics.clsScore > 0.1) {
    findings.push({
      runId,
      pillar: 'performance',
      severity: metrics.clsScore > 0.25 ? 'high' : 'medium',
      title: `Cumulative Layout Shift (CLS) Tinggi: ${metrics.clsScore}`,
      description: `Halaman mengalami pergeseran tata letak visual dengan skor CLS ${metrics.clsScore} (target < 0.1).`,
      expectedBehavior: 'CLS <= 0.1 (tata letak stabil saat pemuatan)',
      actualBehavior: `CLS tercatat ${metrics.clsScore}`,
      url: currentUrl,
      stepsToReproduce: [`Muat ulang halaman ${currentUrl} dan amati pergeseran elemen`],
      evidence: {
        consoleErrors: [],
        networkErrors: [],
        metricDetails: { clsScore: metrics.clsScore },
      },
      remediation:
        'Tetapkan atribut width dan height eksplisit atau CSS aspect-ratio pada semua gambar, iklan, dan kontainer asinkron.',
      aiFixPrompt: `Fix Cumulative Layout Shift (CLS = ${metrics.clsScore}) on ${currentUrl} by adding explicit width/height attributes or aspect-ratio containers to images and dynamically loaded blocks.`,
    });
  }

  for (const slowReq of telemetry.slowRequests.slice(0, 3)) {
    findings.push({
      runId,
      pillar: 'performance',
      severity: slowReq.durationMs > 2500 ? 'high' : 'medium',
      title: `Request Lambat / Asset Berat: ${slowReq.method} ${new URL(slowReq.url).pathname} (${slowReq.durationMs}ms)`,
      description: `Resource ${slowReq.url} membutuhkan waktu ${slowReq.durationMs}ms dengan ukuran ${(slowReq.sizeBytes / 1024).toFixed(1)} KB.`,
      expectedBehavior: 'Waktu respons API/asset < 800ms dan ukuran payload terkompresi',
      actualBehavior: `${slowReq.durationMs}ms (${(slowReq.sizeBytes / 1024).toFixed(1)} KB)`,
      url: currentUrl,
      stepsToReproduce: [`Buka ${currentUrl}`, `Periksa request ${slowReq.url} pada tab Network`],
      evidence: {
        consoleErrors: [],
        networkErrors: [],
        metricDetails: { ...slowReq },
      },
      remediation:
        'Tambahkan caching/kompresi (Gzip/Brotli), optimalkan query database pada endpoint terkait, atau lakukan code-splitting bila berupa bundle JS.',
      aiFixPrompt: `Investigate and optimize the slow request "${slowReq.method} ${slowReq.url}" (${slowReq.durationMs}ms, ${(slowReq.sizeBytes / 1024).toFixed(1)} KB) triggered on ${currentUrl}.`,
    });
  }

  return { report, findings };
}
