import React, { useState } from 'react';
import type {
  Finding,
  PerformanceReport,
  TestPillar,
} from '../../shared/types.js';

interface ReportDashboardProps {
  healthScore?: number;
  summary?: string;
  performance?: PerformanceReport;
  findings: Finding[];
}

export function ReportDashboard({
  healthScore,
  summary,
  performance,
  findings,
}: ReportDashboardProps) {
  const [selectedPillar, setSelectedPillar] = useState<TestPillar | 'all'>('all');

  const filteredFindings =
    selectedPillar === 'all'
      ? findings
      : findings.filter((f) => f.pillar === selectedPillar);

  const countByPillar = (pillar: TestPillar) =>
    findings.filter((f) => f.pillar === pillar).length;

  return (
    <div className="space-y-6">
      {/* Executive Health & Core Web Vitals Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 wat-panel p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
              Skor Kesehatan Aplikasi
            </div>
            <div className="text-4xl font-bold mt-2">
              {typeof healthScore === 'number' ? `${healthScore} / 100` : 'Belum Ada Data'}
            </div>
            <p className="text-sm mt-2 mb-0" style={{ color: 'var(--text-muted)' }}>
              {summary || 'Jalankan sesi pengujian untuk menghasilkan skor kualitas dan analisis 5 pilar.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-4 pt-3 border-t text-xs" style={{ borderColor: 'var(--border-color)' }}>
            <div>
              Total Temuan: <strong>{findings.length}</strong>
            </div>
            <div>
              Critical / High:{' '}
              <strong className="text-red-400">
                {findings.filter((f) => f.severity === 'critical' || f.severity === 'high').length}
              </strong>
            </div>
          </div>
        </div>

        {/* Core Web Vitals & Speed Audit Panel */}
        <div className="lg:col-span-8 wat-panel p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-bold m-0">
                Kecepatan & Core Web Vitals
              </h2>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Pengukuran waktu muat nyata dari PerformanceNavigationTiming & PerformanceObserver
              </div>
            </div>
            {performance && (
              <div className="wat-subtle px-3 py-1 text-sm font-bold">
                Skor Kecepatan: {performance.score}/100
              </div>
            )}
          </div>

          {!performance ? (
            <div className="wat-subtle p-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              Belum ada metrik kecepatan. Aktifkan pilar &quot;Kecepatan & Core Web Vitals&quot; dan jalankan pengujian.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="wat-subtle p-3">
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  TTFB (Respons Server)
                </div>
                <div className="text-xl font-bold mt-1">{performance.ttfbMs} ms</div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Target: &lt; 600 ms
                </div>
              </div>
              <div className="wat-subtle p-3">
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  FCP (First Contentful Paint)
                </div>
                <div className="text-xl font-bold mt-1">{performance.fcpMs} ms</div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Target: &lt; 1800 ms
                </div>
              </div>
              <div className="wat-subtle p-3">
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  LCP (Largest Contentful Paint)
                </div>
                <div className="text-xl font-bold mt-1">{performance.lcpMs} ms</div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Target: &lt; 2500 ms
                </div>
              </div>
              <div className="wat-subtle p-3">
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  CLS (Stabilitas Tata Letak)
                </div>
                <div className="text-xl font-bold mt-1">{performance.clsScore}</div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Target: &lt; 0.1
                </div>
              </div>
              <div className="wat-subtle p-3">
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  DOM Complete
                </div>
                <div className="text-xl font-bold mt-1">{performance.domCompleteMs} ms</div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Total Request: {performance.requestCount}
                </div>
              </div>
              <div className="wat-subtle p-3">
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Total Beban Jaringan
                </div>
                <div className="text-xl font-bold mt-1">
                  {(performance.totalTransferBytes / 1024).toFixed(1)} KB
                </div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Target: &lt; 2500 KB
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Findings Filter Bar & Detailed Findings List */}
      <div className="wat-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <div>
            <h2 className="text-base font-bold m-0">
              Daftar Laporan Bug & Ketidaksesuaian Fitur ({filteredFindings.length})
            </h2>
            <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Filter berdasarkan pilar pengujian untuk meninjau bukti error dan langkah reproduksi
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
              Console & Network ({countByPillar('console-network')})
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
          <div className="wat-subtle p-8 text-center">
            <div className="font-semibold text-sm mb-1">
              Tidak Ada Temuan pada Kategori Ini
            </div>
            <p className="text-xs m-0" style={{ color: 'var(--text-muted)' }}>
              Pilih tab filter lain atau jalankan pengujian baru untuk memeriksa aplikasi web target.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredFindings.map((finding) => (
              <div key={finding.id} className="wat-subtle p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${
                        finding.severity === 'critical' || finding.severity === 'high'
                          ? 'bg-red-900/70 text-red-200'
                          : finding.severity === 'medium'
                            ? 'bg-amber-900/70 text-amber-200'
                            : 'bg-sky-900/70 text-sky-200'
                      }`}
                    >
                      {finding.severity}
                    </span>
                    <span className="text-xs font-mono px-2 py-0.5 rounded border" style={{ borderColor: 'var(--border-color)' }}>
                      {finding.pillar}
                    </span>
                    <h3 className="text-sm font-bold m-0">{finding.title}</h3>
                  </div>

                  {finding.suspectedSourceFile && (
                    <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                      File Terkait (Read-Only): <code>{finding.suspectedSourceFile}</code>
                    </span>
                  )}
                </div>

                <p className="text-sm m-0">{finding.description}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                  <div className="p-2.5 rounded border" style={{ borderColor: 'var(--border-color)' }}>
                    <div className="font-semibold mb-1">Ekspektasi (PRD / Standar):</div>
                    <div>{finding.expectedBehavior}</div>
                  </div>
                  <div className="p-2.5 rounded border" style={{ borderColor: 'var(--border-color)' }}>
                    <div className="font-semibold mb-1">Perilaku Aktual di Browser:</div>
                    <div className="font-mono break-all">{finding.actualBehavior}</div>
                  </div>
                </div>

                <div className="text-xs pt-1">
                  <strong>Langkah Reproduksi:</strong>{' '}
                  {finding.stepsToReproduce.join(' -> ')}
                </div>

                <div className="text-xs pt-1" style={{ color: 'var(--text-muted)' }}>
                  <strong>Rekomendasi Perbaikan:</strong> {finding.remediation}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
