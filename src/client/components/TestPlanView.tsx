import React from 'react';
import type { TestPlan } from '../../shared/types.js';

interface TestPlanViewProps {
  testPlan?: TestPlan;
}

export function TestPlanView({ testPlan }: TestPlanViewProps) {
  if (!testPlan) {
    return (
      <div className="wat-panel p-8 text-center space-y-2">
        <div className="wat-coord inline-block">BLUEPRINT STANDBY</div>
        <div className="font-bold text-sm">
          Standardized PRD &amp; Test Plan Belum Tersedia
        </div>
        <p className="text-xs m-0 max-w-lg mx-auto" style={{ color: 'var(--text-muted)' }}>
          Saat pengujian dimulai, AI akan menganalisis source code (read-only), file instruksi `.md`, serta struktur DOM halaman untuk menyusun Standardized PRD dan daftar kasus uji secara otomatis.
        </p>
      </div>
    );
  }

  const { prd, testCases } = testPlan;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left 5 columns: Standardized PRD Specification Blueprint */}
      <section
        aria-label="Standardized PRD"
        className="lg:col-span-5 wat-panel-flagship p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-color)' }}>
          <div className="flex items-center gap-2.5">
            <span className="wat-coord">04.A</span>
            <h2 className="wat-section-title m-0">
              Standardized PRD Blueprint
            </h2>
          </div>
          <span className="wat-coord">{prd.features.length} FITUR</span>
        </div>

        <p className="text-sm m-0">{prd.projectOverview}</p>

        <div className="wat-subtle p-3 space-y-1.5">
          <div className="text-xs font-bold uppercase" style={{ color: 'var(--text-muted)' }}>
            Route Terdeteksi ({prd.detectedRoutes.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {prd.detectedRoutes.map((route) => (
              <span key={route} className="wat-coord">
                {route}
              </span>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {prd.features.map((feat, idx) => (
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
              <ul className="text-xs pl-4 m-0 space-y-1">
                {feat.acceptanceCriteria.map((ac, i) => (
                  <li key={i}>{ac}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      {/* Right 7 columns: Ordered Autonomous Test Execution Queue */}
      <section
        aria-label="Rencana Kasus Uji Otonom"
        className="lg:col-span-7 wat-panel p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-color)' }}>
          <div className="flex items-center gap-2.5">
            <span className="wat-coord">04.B</span>
            <h2 className="wat-section-title m-0">
              Antrean Kasus Uji Otonom ({testCases.length} Test Cases)
            </h2>
          </div>
          <span className="wat-coord">5-PILLAR MATRIX</span>
        </div>

        <div className="space-y-3">
          {testCases.map((tc, idx) => (
            <article key={tc.id} className="wat-subtle p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="wat-coord">
                    TC-{String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="wat-coord uppercase">{tc.pillar}</span>
                  <span className="font-bold text-sm">{tc.title}</span>
                </div>
                <span
                  className={
                    tc.status === 'passed'
                      ? 'wat-chip-pass uppercase'
                      : 'wat-coord uppercase'
                  }
                >
                  {tc.targetRoute} &bull; {(tc.status || 'pending').toUpperCase()}
                </span>
              </div>

              <div className="text-xs">{tc.objective}</div>

              <div className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                <strong>Alur Uji:</strong> {tc.steps.join(' -> ')}
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
