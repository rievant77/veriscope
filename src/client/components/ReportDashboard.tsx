import React, { useState } from 'react';
import type {
  ExecutionReport,
  Finding,
  PerformanceReport,
  TestPillar,
} from '../../shared/types.js';

interface ReportDashboardProps {
  healthScore?: number;
  summary?: string;
  performance?: PerformanceReport;
  executionReport?: ExecutionReport;
  findings: Finding[];
}

export function ReportDashboard({
  healthScore,
  summary,
  performance,
  executionReport,
  findings,
}: ReportDashboardProps) {
  const [selectedPillar, setSelectedPillar] = useState<TestPillar | 'all'>('all');

  const filteredFindings =
    selectedPillar === 'all'
      ? findings
      : findings.filter((f) => f.pillar === selectedPillar);

  const countByPillar = (pillar: TestPillar) =>
    findings.filter((f) => f.pillar === pillar).length;

  const critHighCount = findings.filter(
    (f) => f.severity === 'critical' || f.severity === 'high'
  ).length;
  const mediumCount = findings.filter((f) => f.severity === 'medium').length;
  const lowCount = findings.filter(
    (f) => f.severity === 'low' || f.severity === 'info'
  ).length;

  const scoreValue = typeof healthScore === 'number' ? healthScore : 0;
  const scoreVerdict =
    executionReport?.executiveVerdict === 'PASS'
      ? 'LULUS SEMPURNA'
      : executionReport?.executiveVerdict === 'PASS_WITH_RECOMMENDATIONS'
        ? 'LULUS + REKOMENDASI'
        : executionReport?.executiveVerdict === 'NEEDS_ATTENTION'
          ? 'PERLU PERBAIKAN'
          : executionReport?.executiveVerdict === 'CRITICAL_FAILURE'
            ? 'RISIKO KRITIS'
            : typeof healthScore !== 'number'
              ? 'MENUNGGU DATA'
              : healthScore >= 85
                ? 'KONDISI PRIMA'
                : healthScore >= 65
                  ? 'PERLU PERBAIKAN'
                  : 'RISIKO TINGGI';

  return (
    <div className="space-y-6">
      {/* RHYTHM 3 Asymmetric Hero Diagnostic + Core Web Vitals Calibration Deck */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left 4 cols: Flagship Health Gauge & Executive Verdict */}
        <section
          aria-label="Skor Kesehatan Aplikasi"
          className="lg:col-span-4 wat-panel-flagship p-5 flex flex-col justify-between space-y-4"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="wat-coord">02.A / HEALTH INDEX</span>
              <span
                className={
                  typeof healthScore !== 'number'
                    ? 'wat-coord'
                    : healthScore >= 85
                      ? 'wat-chip-pass'
                      : healthScore >= 65
                        ? 'wat-chip-warn'
                        : 'wat-chip-crit'
                }
              >
                {scoreVerdict}
              </span>
            </div>

            <div className="flex items-baseline gap-2 pt-1">
              <div className="wat-hero-score">
                {typeof healthScore === 'number' ? healthScore : '--'}
              </div>
              <span className="text-sm font-mono" style={{ color: 'var(--text-muted)' }}>
                / 100 PTS
              </span>
            </div>

            {/* Calibration Progress Bar */}
            <div className="space-y-1">
              <div className="wat-meter-track" aria-hidden="true">
                <div
                  className="wat-meter-fill"
                  style={{ width: `${Math.min(100, Math.max(0, scoreValue))}%` }}
                />
              </div>
              <div className="flex justify-between text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                <span>00</span>
                <span>TARGET &gt;= 85</span>
                <span>100</span>
              </div>
            </div>

            <p className="text-sm m-0 pt-1" style={{ color: 'var(--text-muted)' }}>
              {executionReport?.executiveNarrative ||
                summary ||
                'Jalankan sesi pengujian otonom untuk menghitung indeks kesehatan aplikasi, laporan pengujian PRD, dan rekomendasi peningkatan.'}
            </p>
          </div>

          {/* 3-Column Severity Breakdown Table */}
          <div className="grid grid-cols-3 gap-2 pt-3 border-t text-xs" style={{ borderColor: 'var(--border-color)' }}>
            <div className="wat-subtle p-2.5">
              <div style={{ color: 'var(--text-muted)' }}>Critical/High</div>
              <div className="text-lg font-bold wat-tabular mt-0.5">
                {critHighCount}
              </div>
            </div>
            <div className="wat-subtle p-2.5">
              <div style={{ color: 'var(--text-muted)' }}>Medium</div>
              <div className="text-lg font-bold wat-tabular mt-0.5">
                {mediumCount}
              </div>
            </div>
            <div className="wat-subtle p-2.5">
              <div style={{ color: 'var(--text-muted)' }}>Low / Info</div>
              <div className="text-lg font-bold wat-tabular mt-0.5">
                {lowCount}
              </div>
            </div>
          </div>
        </section>

        {/* Right 8 cols: Core Web Vitals & Network Calibration Instrument */}
        <section
          aria-label="Kecepatan dan Core Web Vitals"
          className="lg:col-span-8 wat-panel p-5 flex flex-col justify-between"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b" style={{ borderColor: 'var(--border-color)' }}>
            <div className="flex items-center gap-2.5">
              <span className="wat-coord">02.B</span>
              <div>
                <h2 className="wat-section-title m-0">
                  Kecepatan &amp; Core Web Vitals
                </h2>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Telemetri waktu muat nyata dari PerformanceNavigationTiming &amp; PerformanceObserver
                </div>
              </div>
            </div>

            {performance && (
              <div className="flex items-center gap-2">
                <span className="wat-coord">CWV SCORE</span>
                <span
                  className={
                    performance.score >= 85
                      ? 'wat-chip-pass wat-tabular'
                      : performance.score >= 60
                        ? 'wat-chip-warn wat-tabular'
                        : 'wat-chip-crit wat-tabular'
                  }
                >
                  {performance.score} / 100
                </span>
              </div>
            )}
          </div>

          {!performance ? (
            <div className="wat-subtle p-8 text-center my-auto space-y-1">
              <div className="wat-coord inline-block">TELEMETRY EMPTY</div>
              <div className="font-bold text-sm">
                Belum Ada Data Kecepatan Halaman
              </div>
              <p className="text-xs m-0" style={{ color: 'var(--text-muted)' }}>
                Aktifkan pilar &quot;Kecepatan &amp; Core Web Vitals&quot; lalu mulai pengujian untuk mengukur TTFB, FCP, LCP, dan CLS.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {/* TTFB Meter */}
              <div className="wat-subtle p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">TTFB (Server)</span>
                  <span className={performance.ttfbMs <= 600 ? 'wat-chip-pass' : 'wat-chip-warn'}>
                    {performance.ttfbMs <= 600 ? 'CEPAT' : 'LAMBAT'}
                  </span>
                </div>
                <div className="text-2xl font-bold wat-tabular">
                  {performance.ttfbMs} <span className="text-xs font-mono">ms</span>
                </div>
                <div className="wat-meter-track" aria-hidden="true">
                  <div
                    className="wat-meter-fill"
                    style={{
                      width: `${Math.min(100, Math.max(8, Math.round((performance.ttfbMs / 1200) * 100)))}%`,
                    }}
                  />
                </div>
                <div className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                  Ambang Ideal: &lt; 600 ms
                </div>
              </div>

              {/* FCP Meter */}
              <div className="wat-subtle p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">FCP (First Paint)</span>
                  <span className={performance.fcpMs <= 1800 ? 'wat-chip-pass' : 'wat-chip-warn'}>
                    {performance.fcpMs <= 1800 ? 'LULUS' : 'LAMBAT'}
                  </span>
                </div>
                <div className="text-2xl font-bold wat-tabular">
                  {performance.fcpMs} <span className="text-xs font-mono">ms</span>
                </div>
                <div className="wat-meter-track" aria-hidden="true">
                  <div
                    className="wat-meter-fill"
                    style={{
                      width: `${Math.min(100, Math.max(8, Math.round((performance.fcpMs / 3000) * 100)))}%`,
                    }}
                  />
                </div>
                <div className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                  Ambang Ideal: &lt; 1800 ms
                </div>
              </div>

              {/* LCP Meter */}
              <div className="wat-subtle p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">LCP (Konten Utama)</span>
                  <span className={performance.lcpMs <= 2500 ? 'wat-chip-pass' : 'wat-chip-crit'}>
                    {performance.lcpMs <= 2500 ? 'LULUS' : 'KRITIS'}
                  </span>
                </div>
                <div className="text-2xl font-bold wat-tabular">
                  {performance.lcpMs} <span className="text-xs font-mono">ms</span>
                </div>
                <div className="wat-meter-track" aria-hidden="true">
                  <div
                    className="wat-meter-fill"
                    style={{
                      width: `${Math.min(100, Math.max(8, Math.round((performance.lcpMs / 4000) * 100)))}%`,
                    }}
                  />
                </div>
                <div className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                  Ambang Ideal: &lt; 2500 ms
                </div>
              </div>

              {/* CLS Meter */}
              <div className="wat-subtle p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">CLS (Tata Letak)</span>
                  <span className={performance.clsScore <= 0.1 ? 'wat-chip-pass' : 'wat-chip-warn'}>
                    {performance.clsScore <= 0.1 ? 'STABIL' : 'GESER'}
                  </span>
                </div>
                <div className="text-2xl font-bold wat-tabular">
                  {performance.clsScore}
                </div>
                <div className="wat-meter-track" aria-hidden="true">
                  <div
                    className="wat-meter-fill"
                    style={{
                      width: `${Math.min(100, Math.max(6, Math.round((performance.clsScore / 0.25) * 100)))}%`,
                    }}
                  />
                </div>
                <div className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                  Ambang Ideal: &lt; 0.10
                </div>
              </div>

              {/* DOM Complete */}
              <div className="wat-subtle p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">DOM Complete</span>
                  <span className="wat-coord">{performance.requestCount} REQ</span>
                </div>
                <div className="text-2xl font-bold wat-tabular">
                  {performance.domCompleteMs} <span className="text-xs font-mono">ms</span>
                </div>
                <div className="wat-meter-track" aria-hidden="true">
                  <div
                    className="wat-meter-fill"
                    style={{
                      width: `${Math.min(100, Math.max(8, Math.round((performance.domCompleteMs / 4000) * 100)))}%`,
                    }}
                  />
                </div>
                <div className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                  Load Event: {performance.loadEventMs} ms
                </div>
              </div>

              {/* Network Payload Weight */}
              <div className="wat-subtle p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Total Beban Transfer</span>
                  <span
                    className={
                      performance.totalTransferBytes <= 2_500_000
                        ? 'wat-chip-pass'
                        : 'wat-chip-warn'
                    }
                  >
                    {performance.totalTransferBytes <= 2_500_000 ? 'RINGAN' : 'BERAT'}
                  </span>
                </div>
                <div className="text-2xl font-bold wat-tabular">
                  {(performance.totalTransferBytes / 1024).toFixed(1)}{' '}
                  <span className="text-xs font-mono">KB</span>
                </div>
                <div className="wat-meter-track" aria-hidden="true">
                  <div
                    className="wat-meter-fill"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.max(8, Math.round((performance.totalTransferBytes / 3_000_000) * 100))
                      )}%`,
                    }}
                  />
                </div>
                <div className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                  Ambang Ideal: &lt; 2500 KB
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 02.C & 02.D: Test Execution Report Matrix + Proactive Recommendations */}
      {executionReport && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* 02.C: Laporan Hasil Pengujian PRD & Cakupan Rute (7 cols) */}
          <section
            aria-label="Laporan Hasil Pengujian PRD dan Cakupan Rute"
            className="lg:col-span-7 wat-panel p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--border-color)' }}>
              <div className="flex items-center gap-2.5">
                <span className="wat-coord">02.C</span>
                <div>
                  <h2 className="wat-section-title m-0">
                    Laporan Hasil Pengujian PRD &amp; Cakupan Rute
                  </h2>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Ringkasan eksekusi setiap kasus uji PRD beserta observasi nyata di browser
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs font-mono">
                <span className="wat-chip-pass">
                  {executionReport.passedCases} LULUS
                </span>
                {executionReport.failedCases > 0 && (
                  <span className="wat-chip-crit">
                    {executionReport.failedCases} GAGAL
                  </span>
                )}
                {executionReport.notRunCases > 0 && (
                  <span className="wat-coord">
                    {executionReport.notRunCases} BELUM DIUJI
                  </span>
                )}
              </div>
            </div>

            {/* Route Coverage Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="wat-subtle p-3 space-y-1.5">
                <div className="font-bold uppercase" style={{ color: 'var(--text-muted)' }}>
                  Route Terverifikasi ({executionReport.testedRoutes.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {executionReport.testedRoutes.map((route) => (
                    <span key={route} className="wat-chip-pass font-mono">
                      {route}
                    </span>
                  ))}
                </div>
              </div>

              <div className="wat-subtle p-3 space-y-1.5">
                <div className="font-bold uppercase" style={{ color: 'var(--text-muted)' }}>
                  Route PRD Belum Dikunjungi ({executionReport.untestedPrdRoutes.length})
                </div>
                {executionReport.untestedPrdRoutes.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)' }}>
                    Seluruh route utama pada PRD telah dikunjungi.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {executionReport.untestedPrdRoutes.slice(0, 8).map((route) => (
                      <span key={route} className="wat-chip-warn font-mono">
                        {route}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Test Case Execution Matrix */}
            {executionReport.testCaseResults.length > 0 && (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {executionReport.testCaseResults.map((tc, idx) => (
                  <article key={tc.id} className="wat-subtle p-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="wat-coord">
                          TC-{String(idx + 1).padStart(2, '0')}
                        </span>
                        <span
                          className={
                            tc.status === 'passed'
                              ? 'wat-chip-pass uppercase'
                              : tc.status === 'failed'
                                ? 'wat-chip-crit uppercase'
                                : 'wat-chip-warn uppercase'
                          }
                        >
                          {tc.status === 'passed'
                            ? 'LULUS'
                            : tc.status === 'failed'
                              ? 'GAGAL'
                              : 'BELUM DIUJI'}
                        </span>
                        <span className="font-bold text-sm">{tc.title}</span>
                      </div>
                      <span className="wat-coord">{tc.targetRoute}</span>
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>
                      <strong>Observasi:</strong> {tc.observation}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* 02.D: Rekomendasi Peningkatan & Saran Proaktif (5 cols) */}
          <section
            aria-label="Rekomendasi Peningkatan dan Saran Proaktif"
            className="lg:col-span-5 wat-panel-flagship p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--border-color)' }}>
              <div className="flex items-center gap-2.5">
                <span className="wat-coord">02.D</span>
                <div>
                  <h2 className="wat-section-title m-0">
                    Rekomendasi Peningkatan ({executionReport.recommendations.length})
                  </h2>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Saran proaktif untuk kualitas, cakupan PRD, keamanan, &amp; performa
                  </div>
                </div>
              </div>
            </div>

            {executionReport.recommendations.length === 0 ? (
              <div className="wat-subtle p-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                Belum ada rekomendasi tambahan pada sesi ini.
              </div>
            ) : (
              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                {executionReport.recommendations.map((rec, idx) => (
                  <article key={rec.id} className="wat-subtle p-3.5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="wat-coord">
                        R-{String(idx + 1).padStart(2, '0')}
                      </span>
                      <span
                        className={
                          rec.priority === 'high'
                            ? 'wat-chip-crit uppercase'
                            : rec.priority === 'medium'
                              ? 'wat-chip-warn uppercase'
                              : 'wat-chip-pass uppercase'
                        }
                      >
                        {rec.priority}
                      </span>
                      <span className="wat-coord uppercase">{rec.category}</span>
                    </div>
                    <h3 className="text-sm font-bold m-0">{rec.title}</h3>
                    <p className="m-0" style={{ color: 'var(--text-muted)' }}>
                      {rec.rationale}
                    </p>
                    <div
                      className="p-2.5 rounded border"
                      style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderColor: 'var(--border-color)',
                      }}
                    >
                      <strong>Saran Tindakan:</strong> {rec.suggestedAction}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 02.E: Findings Matrix with Visual Hierarchy between High-Priority & Supporting Items (R-14) */}
      <section
        aria-label="Daftar Laporan Bug dan Ketidaksesuaian Fitur"
        className="wat-panel p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <div className="flex items-center gap-2.5">
            <span className="wat-coord">02.E</span>
            <div>
              <h2 className="wat-section-title m-0">
                Matriks Temuan Bug &amp; Ketidaksesuaian Fitur ({filteredFindings.length})
              </h2>
              <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Perbandingan ekspektasi spesifikasi (PRD) terhadap perilaku aktual browser beserta bukti teknis
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedPillar('all')}
              className={
                selectedPillar === 'all'
                  ? 'wat-btn-primary text-xs'
                  : 'wat-btn-secondary text-xs'
              }
            >
              Semua ({findings.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedPillar('prd-compliance')}
              className={
                selectedPillar === 'prd-compliance'
                  ? 'wat-btn-primary text-xs'
                  : 'wat-btn-secondary text-xs'
              }
            >
              Ketidaksesuaian Fitur ({countByPillar('prd-compliance')})
            </button>
            <button
              type="button"
              onClick={() => setSelectedPillar('functional')}
              className={
                selectedPillar === 'functional'
                  ? 'wat-btn-primary text-xs'
                  : 'wat-btn-secondary text-xs'
              }
            >
              Functional ({countByPillar('functional')})
            </button>
            <button
              type="button"
              onClick={() => setSelectedPillar('console-network')}
              className={
                selectedPillar === 'console-network'
                  ? 'wat-btn-primary text-xs'
                  : 'wat-btn-secondary text-xs'
              }
            >
              Console &amp; Network ({countByPillar('console-network')})
            </button>
            <button
              type="button"
              onClick={() => setSelectedPillar('performance')}
              className={
                selectedPillar === 'performance'
                  ? 'wat-btn-primary text-xs'
                  : 'wat-btn-secondary text-xs'
              }
            >
              Kecepatan ({countByPillar('performance')})
            </button>
            <button
              type="button"
              onClick={() => setSelectedPillar('ui-security')}
              className={
                selectedPillar === 'ui-security'
                  ? 'wat-btn-primary text-xs'
                  : 'wat-btn-secondary text-xs'
              }
            >
              UI / Mobile / Security ({countByPillar('ui-security')})
            </button>
          </div>
        </div>

        {filteredFindings.length === 0 ? (
          <div className="wat-subtle p-8 text-center space-y-2">
            <div className="wat-chip-pass inline-block">0 DEFECTS DETECTED</div>
            <div className="font-bold text-sm">
              Tidak Ditemukan Bug atau Error pada Kategori Ini
            </div>
            <p className="text-xs m-0" style={{ color: 'var(--text-muted)' }}>
              Tinjau bagian <strong>02.C Laporan Hasil Pengujian PRD</strong> dan <strong>02.D Rekomendasi Peningkatan</strong> di atas untuk melihat rincian hasil pengujian dan saran optimasi.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredFindings.map((finding, idx) => {
              const isHighImpact =
                finding.severity === 'critical' || finding.severity === 'high';
              return (
                <article
                  key={finding.id}
                  className={
                    isHighImpact
                      ? 'wat-panel-flagship p-4 sm:p-5 space-y-3'
                      : 'wat-subtle p-4 space-y-2.5'
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="wat-coord">
                        #{String(idx + 1).padStart(2, '0')}
                      </span>
                      <span
                        className={
                          finding.severity === 'critical' ||
                          finding.severity === 'high'
                            ? 'wat-chip-crit uppercase'
                            : finding.severity === 'medium'
                              ? 'wat-chip-warn uppercase'
                              : 'wat-chip-pass uppercase'
                        }
                      >
                        SEVERITY: {finding.severity}
                      </span>
                      <span className="wat-coord uppercase">
                        {finding.pillar}
                      </span>
                      <h3 className="text-sm sm:text-base font-bold m-0">
                        {finding.title}
                      </h3>
                    </div>

                    {finding.suspectedSourceFile && (
                      <span className="text-xs font-mono wat-coord">
                        SOURCE (READ-ONLY): {finding.suspectedSourceFile}
                      </span>
                    )}
                  </div>

                  <p className="text-sm m-0">{finding.description}</p>

                  {/* Expected vs Actual Evidence Comparison Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                    <div
                      className="p-3 rounded border space-y-1"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-color)',
                      }}
                    >
                      <div className="font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                        Ekspektasi (PRD / Standar Kualitas)
                      </div>
                      <div className="text-sm">{finding.expectedBehavior}</div>
                    </div>

                    <div
                      className="p-3 rounded border space-y-1"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-control)',
                      }}
                    >
                      <div className="font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                        Perilaku Aktual di Browser
                      </div>
                      <div className="font-mono break-all text-sm">
                        {finding.actualBehavior}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                    <div>
                      <strong>Langkah Reproduksi:</strong>{' '}
                      <span style={{ color: 'var(--text-muted)' }}>
                        {finding.stepsToReproduce.join(' -> ')}
                      </span>
                    </div>
                    <div>
                      <strong>Saran Perbaikan Teknis:</strong>{' '}
                      <span style={{ color: 'var(--text-muted)' }}>
                        {finding.remediation}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
