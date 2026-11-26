import React from 'react';
import type { PrdStepsOutline, TestPlan } from '../../shared/types.js';

interface TestPlanViewProps {
  testPlan?: TestPlan;
  prdOutline?: PrdStepsOutline | null;
}

export function TestPlanView({ testPlan, prdOutline }: TestPlanViewProps) {
  const stepsList = prdOutline?.stepsList ?? [];
  const hasAnyPrdData = stepsList.length > 0 || Boolean(testPlan);

  if (!hasAnyPrdData) {
    return (
      <div className="wat-panel p-8 text-center space-y-2">
        <div className="wat-coord inline-block">BLUEPRINT STANDBY</div>
        <div className="font-bold text-sm">
          Daftar Langkah PRD &amp; Test Plan Belum Tersedia
        </div>
        <p className="text-xs m-0 max-w-lg mx-auto" style={{ color: 'var(--text-muted)' }}>
          Unggah file instruksi `.md` pada panel kiri atau isi deskripsi PRD pada konfigurasi proyek untuk langsung melihat daftar langkah pengujian yang terstruktur sesuai PRD Anda.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left 7 columns: Step-by-Step Checklist Directly From Project PRD */}
      <section
        aria-label="Daftar Langkah Pengujian Sesuai PRD"
        className="lg:col-span-7 wat-panel-flagship p-5 space-y-4"
      >
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <div className="flex items-center gap-2.5">
            <span className="wat-coord">04.A</span>
            <div>
              <h2 className="wat-section-title m-0">
                Daftar Langkah Pengujian Sesuai PRD ({stepsList.length} Fitur)
              </h2>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Diekstrak langsung dari dokumen PRD proyek aktif sebagai acuan urutan pengujian
              </div>
            </div>
          </div>
          <span className="wat-coord">
            {(prdOutline?.routes ?? testPlan?.prd.detectedRoutes ?? []).length}{' '}
            ROUTE
          </span>
        </div>

        <p className="text-sm m-0">
          {prdOutline?.overview || testPlan?.prd.projectOverview}
        </p>

        <div className="wat-subtle p-3 space-y-1.5">
          <div
            className="text-xs font-bold uppercase"
            style={{ color: 'var(--text-muted)' }}
          >
            Route Terdeteksi dari PRD
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(prdOutline?.routes ?? testPlan?.prd.detectedRoutes ?? []).map(
              (route) => (
                <span key={route} className="wat-coord">
                  {route}
                </span>
              )
            )}
          </div>
        </div>

        {stepsList.length > 0 ? (
          <div className="space-y-3 max-h-[620px] overflow-y-auto pr-1">
            {stepsList.map((item) => {
              const matchedCase = testPlan?.testCases.find(
                (tc) =>
                  tc.featureId === item.featureId ||
                  (item.targetRoute !== '/' && tc.targetRoute === item.targetRoute) ||
                  tc.title.toLowerCase().includes(item.featureName.slice(0, 12).toLowerCase())
              );
              const statusLabel =
                matchedCase?.status === 'passed'
                  ? 'LULUS'
                  : matchedCase?.status === 'failed'
                    ? 'GAGAL'
                    : 'SIAP DIUJI';

              return (
                <article key={item.featureId} className="wat-subtle p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="wat-coord">
                        #{String(item.index).padStart(2, '0')}
                      </span>
                      <span
                        className={
                          statusLabel === 'LULUS'
                            ? 'wat-chip-pass'
                            : statusLabel === 'GAGAL'
                              ? 'wat-chip-crit'
                              : 'wat-coord'
                        }
                      >
                        {statusLabel}
                      </span>
                      <h3 className="text-sm font-bold m-0">
                        {item.featureName}
                      </h3>
                    </div>
                    <span className="wat-coord">{item.targetRoute}</span>
                  </div>

                  <p className="text-xs m-0" style={{ color: 'var(--text-muted)' }}>
                    {item.description}
                  </p>

                  <ol className="text-xs pl-5 m-0 space-y-1">
                    {item.steps.map((stepText, sIdx) => (
                      <li key={sIdx}>{stepText}</li>
                    ))}
                  </ol>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3">
            {testPlan?.prd.features.map((feat, idx) => (
              <article key={feat.id} className="wat-subtle p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm">{feat.name}</span>
                  <span className="wat-coord">
                    F-{String(idx + 1).padStart(2, '0')}
                  </span>
                </div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {feat.description}
                </div>
                <ol className="text-xs pl-5 m-0 space-y-1">
                  {feat.acceptanceCriteria.map((ac, i) => (
                    <li key={i}>{ac}</li>
                  ))}
                </ol>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Right 5 columns: AI-Generated Autonomous Test Execution Queue */}
      <section
        aria-label="Antrean Kasus Uji Otonom"
        className="lg:col-span-5 wat-panel p-5 space-y-4"
      >
        <div
          className="flex items-center justify-between border-b pb-3"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <div className="flex items-center gap-2.5">
            <span className="wat-coord">04.B</span>
            <h2 className="wat-section-title m-0">
              Antrean Test Case Sesi ({testPlan?.testCases.length ?? 0})
            </h2>
          </div>
          <span className="wat-coord">AI PLAN</span>
        </div>

        {!testPlan || testPlan.testCases.length === 0 ? (
          <div
            className="wat-subtle p-6 text-center text-xs space-y-1"
            style={{ color: 'var(--text-muted)' }}
          >
            <div className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>
              Belum Ada Sesi Eksekusi Aktif
            </div>
            <p className="m-0">
              Klik &quot;Jalankan Pengujian Otonom&quot; agar AI menyusun dan mengeksekusi Test Case berdasarkan daftar langkah PRD di sebelah kiri.
            </p>
          </div>
        ) : (
          <div className="space-y-3 max-h-[620px] overflow-y-auto pr-1">
            {testPlan.testCases.map((tc, idx) => (
              <article key={tc.id} className="wat-subtle p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="wat-coord">
                      TC-{String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="wat-coord uppercase">{tc.pillar}</span>
                  </div>
                  <span
                    className={
                      tc.status === 'passed'
                        ? 'wat-chip-pass uppercase'
                        : tc.status === 'failed'
                          ? 'wat-chip-crit uppercase'
                          : 'wat-coord uppercase'
                    }
                  >
                    {tc.targetRoute} &bull; {(tc.status || 'pending').toUpperCase()}
                  </span>
                </div>

                <div className="font-bold text-sm">{tc.title}</div>
                <div className="text-xs">{tc.objective}</div>

                <ol
                  className="text-xs font-mono pl-5 m-0 space-y-0.5"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {tc.steps.map((s, si) => (
                    <li key={si}>{s}</li>
                  ))}
                </ol>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
