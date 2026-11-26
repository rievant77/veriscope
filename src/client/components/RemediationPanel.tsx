import React, { useState } from 'react';
import type { RemediationItem } from '../../shared/types.js';

interface RemediationPanelProps {
  remediations: RemediationItem[];
  generatedSpecCode: string;
}

export function RemediationPanel({
  remediations,
  generatedSpecCode,
}: RemediationPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore if clipboard blocked
    }
  };

  const allPromptsCombined = remediations
    .map(
      (r) =>
        `### Priority #${r.priority}: ${r.title}\n${r.aiFixPrompt}`
    )
    .join('\n\n---\n\n');

  return (
    <div className="space-y-6">
      <div className="wat-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <div>
            <h2 className="text-base font-bold m-0">
              Hal yang Harus Diperbaiki (Prioritized Remediation Roadmap)
            </h2>
            <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              100% Read-Only terhadap proyek target: salin prompt perbaikan di bawah ini untuk ditempelkan ke coding agent Anda
            </div>
          </div>

          {remediations.length > 0 && (
            <button
              type="button"
              onClick={() => copyText('all-prompts', allPromptsCombined)}
              className="wat-btn-primary text-xs"
            >
              {copiedId === 'all-prompts'
                ? 'Tersalin Semua Prompt!'
                : 'Salin Semua AI Fix Prompt'}
            </button>
          )}
        </div>

        {remediations.length === 0 ? (
          <div className="wat-subtle p-8 text-center">
            <div className="font-semibold text-sm mb-1">
              Belum Ada Daftar Perbaikan
            </div>
            <p className="text-xs m-0" style={{ color: 'var(--text-muted)' }}>
              Setelah pengujian selesai, sistem akan menyusun prioritas perbaikan berdasarkan tingkat keparahan bug dan ketidaksesuaian fitur.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {remediations.map((rem) => (
              <div key={rem.id} className="wat-subtle p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded text-xs font-bold wat-panel">
                      Prioritas #{rem.priority}
                    </span>
                    <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-red-900/60 text-red-200">
                      {rem.severity}
                    </span>
                    <h3 className="text-sm font-bold m-0">{rem.title}</h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => copyText(rem.id, rem.aiFixPrompt)}
                    className="wat-btn-secondary text-xs"
                  >
                    {copiedId === rem.id
                      ? 'Prompt Tersalin!'
                      : 'Salin AI Fix Prompt'}
                  </button>
                </div>

                <div className="text-sm">
                  <strong>Tindakan yang Diperlukan:</strong> {rem.actionRequired}
                </div>

                {rem.suspectedFiles.length > 0 && (
                  <div className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                    File Source Terkait (Read-Only): {rem.suspectedFiles.join(', ')}
                  </div>
                )}

                <pre className="p-3 rounded text-xs font-mono overflow-x-auto m-0 border" style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-color)' }}>
                  {rem.aiFixPrompt}
                </pre>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Reusable Playwright .spec.ts Script Section */}
      <div className="wat-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <div>
            <h2 className="text-base font-bold m-0">
              Generated Playwright Regression Script (.spec.ts)
            </h2>
            <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Skrip deterministik hasil rekaman langkah agen otonom yang dapat dijalankan ulang kapan saja tanpa biaya token AI
            </div>
          </div>

          {generatedSpecCode && (
            <button
              type="button"
              onClick={() => copyText('spec-code', generatedSpecCode)}
              className="wat-btn-secondary text-xs"
            >
              {copiedId === 'spec-code' ? 'Kode Spec Tersalin!' : 'Salin Kode .spec.ts'}
            </button>
          )}
        </div>

        {generatedSpecCode ? (
          <pre className="p-4 rounded text-xs font-mono overflow-x-auto m-0 border" style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-color)' }}>
            {generatedSpecCode}
          </pre>
        ) : (
          <div className="wat-subtle p-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
            Skrip Playwright (.spec.ts) akan otomatis dibuat setelah pengujian Functional / Autonomous Agent selesai.
          </div>
        )}
      </div>
    </div>
  );
}
