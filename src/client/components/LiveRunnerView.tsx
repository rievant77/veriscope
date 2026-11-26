import React from 'react';
import type { AgentStepRecord } from '../../shared/types.js';
import type { TelemetrySummary } from '../../server/browser/telemetry.js';

interface LiveRunnerViewProps {
  isRunning: boolean;
  phaseText: string;
  liveScreenshot: string;
  liveUrl: string;
  steps: AgentStepRecord[];
  telemetry?: TelemetrySummary | null;
}

export function LiveRunnerView({
  isRunning,
  phaseText,
  liveScreenshot,
  liveUrl,
  steps,
  telemetry,
}: LiveRunnerViewProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left 7 columns: Live Remote Browser Viewport */}
      <div className="lg:col-span-7 wat-panel p-4 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <div>
            <h2 className="text-base font-bold m-0">
              Live Remote Browser Viewport
            </h2>
            <div className="text-xs font-mono mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {liveUrl || 'Menunggu sesi browser dimulai...'}
            </div>
          </div>
          <div className="text-xs font-semibold px-2.5 py-1 rounded wat-subtle">
            {isRunning ? `STATUS: AKTIF (${phaseText})` : 'STATUS: SIAGA'}
          </div>
        </div>

        <div
          className="wat-subtle flex-1 min-h-[340px] flex items-center justify-center overflow-hidden p-2"
        >
          {liveScreenshot ? (
            <img
              src={liveScreenshot}
              alt="Tangkapan layar live browser yang sedang diuji"
              className="max-w-full max-h-[480px] object-contain rounded border"
              style={{ borderColor: 'var(--border-color)' }}
            />
          ) : (
            <div className="text-center p-6 max-w-md">
              <div className="font-semibold text-sm mb-1">
                Belum Ada Tangkapan Layar Browser
              </div>
              <p className="text-xs m-0" style={{ color: 'var(--text-muted)' }}>
                Klik tombol &quot;Jalankan Pengujian Otonom&quot; di bilah atas untuk membuka browser dan memantau interaksi AI secara real-time.
              </p>
            </div>
          )}
        </div>

        {/* Live Telemetry Counters */}
        <div className="grid grid-cols-3 gap-3 mt-3">
          <div className="wat-subtle p-2.5">
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Langkah Agen AI
            </div>
            <div className="text-lg font-bold">{steps.length}</div>
          </div>
          <div className="wat-subtle p-2.5">
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Console / JS Error
            </div>
            <div className="text-lg font-bold text-red-400">
              {telemetry?.consoleErrors?.length ?? 0}
            </div>
          </div>
          <div className="wat-subtle p-2.5">
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              HTTP 4xx/5xx Gagal
            </div>
            <div className="text-lg font-bold text-amber-400">
              {telemetry?.networkErrors?.length ?? 0}
            </div>
          </div>
        </div>
      </div>

      {/* Right 5 columns: Autonomous Agent Reasoning & Action Log */}
      <div className="lg:col-span-5 wat-panel p-4 flex flex-col">
        <div className="pb-3 mb-3 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <h2 className="text-base font-bold m-0">
            Log Penalaran & Aksi Agen (Observe - Think - Act)
          </h2>
          <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Urutan keputusan otonom AI saat menguji elemen halaman
          </div>
        </div>

        {steps.length === 0 ? (
          <div className="wat-subtle p-6 text-center my-auto">
            <div className="font-semibold text-sm mb-1">
              Belum Ada Langkah Eksekusi
            </div>
            <p className="text-xs m-0" style={{ color: 'var(--text-muted)' }}>
              Setiap observasi DOM, penalaran AI, dan aksi klik/ketik akan tercatat di sini secara langsung saat pengujian berlangsung.
            </p>
          </div>
        ) : (
          <div className="space-y-3 overflow-y-auto max-h-[520px] pr-1">
            {steps.map((step) => (
              <div key={step.stepNumber} className="wat-subtle p-3 text-sm space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs uppercase tracking-wider">
                    Langkah #{step.stepNumber} &bull; {step.action.type.toUpperCase()}
                  </span>
                  <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                    {step.action.ref ? `[${step.action.ref}]` : ''}
                  </span>
                </div>
                <div className="font-medium">{step.action.description}</div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  <strong>Penalaran AI:</strong> {step.thought}
                </div>
                {step.error && (
                  <div className="text-xs text-red-400 font-mono bg-red-950/40 p-1.5 rounded">
                    Error: {step.error}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
