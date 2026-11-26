import React from 'react';
import type { TestPlan } from '../../shared/types.js';

interface TestPlanViewProps {
  testPlan?: TestPlan;
}

export function TestPlanView({ testPlan }: TestPlanViewProps) {
  if (!testPlan) {
    return (
      <div className="wat-panel p-8 text-center">
        <div className="font-semibold text-sm mb-1">
          Standardized PRD & Test Plan Belum Tersedia
        </div>
        <p className="text-xs m-0" style={{ color: 'var(--text-muted)' }}>
          Saat pengujian dimulai, AI akan menganalisis source code (read-only), spesifikasi PRD, serta struktur DOM halaman untuk menyusun Standardized PRD dan daftar Test Case secara otomatis.
        </p>
      </div>
    );
  }

  const { prd, testCases } = testPlan;

  return (
    <div className="space-y-6">
      <div className="wat-panel p-5 space-y-4">
        <div className="border-b pb-3" style={{ borderColor: 'var(--border-color)' }}>
          <h2 className="text-base font-bold m-0">
            Standardized PRD (Hasil Sintesis Konteks & Spesifikasi)
          </h2>
          <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Digunakan sebagai acuan kebenaran (ground truth) untuk mendeteksi ketidaksesuaian fitur
          </div>
        </div>

        <p className="text-sm m-0">{prd.projectOverview}</p>

        <div className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
          Route Terdeteksi: {prd.detectedRoutes.join(', ')}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {prd.features.map((feat) => (
            <div key={feat.id} className="wat-subtle p-3.5 space-y-1.5">
              <div className="font-bold text-sm">{feat.name}</div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {feat.description}
              </div>
              <ul className="text-xs pl-4 m-0 space-y-0.5">
                {feat.acceptanceCriteria.map((ac, i) => (
                  <li key={i}>{ac}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="wat-panel p-5 space-y-4">
        <div className="border-b pb-3" style={{ borderColor: 'var(--border-color)' }}>
          <h2 className="text-base font-bold m-0">
            Rencana Kasus Uji Otonom ({testCases.length} Test Cases)
          </h2>
        </div>

        <div className="space-y-3">
          {testCases.map((tc) => (
            <div key={tc.id} className="wat-subtle p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono px-2 py-0.5 rounded border" style={{ borderColor: 'var(--border-color)' }}>
                    {tc.pillar}
                  </span>
                  <span className="font-bold text-sm">{tc.title}</span>
                </div>
                <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                  Route: {tc.targetRoute} &bull; Status: {(tc.status || 'pending').toUpperCase()}
                </span>
              </div>
              <div className="text-xs">{tc.objective}</div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                <strong>Langkah:</strong> {tc.steps.join(' -> ')}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
