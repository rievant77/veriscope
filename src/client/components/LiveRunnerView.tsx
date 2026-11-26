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
  const consoleErrCount = telemetry?.consoleErrors?.length ?? 0;
  const networkErrCount = telemetry?.networkErrors?.length ?? 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left 7 columns: Machined Browser Optical Viewport & Telemetry Strip */}
      <section
        aria-label="Live Remote Browser Viewport"
        className="lg:col-span-7 wat-panel-flagship p-4 sm:p-5 flex flex-col justify-between space-y-4"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--border-color)' }}>
            <div className="flex items-center gap-2.5">
              <span className="wat-coord">01.A</span>
              <h2 className="wat-section-title m-0">
                Live Remote Browser Viewport
              </h2>
            </div>

            <div
              className={
                isRunning ? 'wat-chip-warn font-mono' : 'wat-coord'
              }
            >
              {isRunning ? `AKTIF: ${phaseText}` : 'MODE: SIAGA'}
            </div>
          </div>

          {/* Hardware Instrument Address Bar Bezel */}
          <div className="wat-subtle px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="wat-coord">TARGET</span>
              <span className="truncate">
                {liveUrl || 'Menunggu inisialisasi sesi browser...'}
              </span>
            </div>
            <span className="wat-tabular" style={{ color: 'var(--text-muted)' }}>
              FRAME #{String(steps.length).padStart(2, '0')}
            </span>
          </div>

          {/* Optical Viewport Frame */}
          <div
            className="wat-subtle min-h-[300px] sm:min-h-[380px] flex items-center justify-center overflow-hidden p-2 sm:p-3"
          >
            {liveScreenshot ? (
              <img
                src={liveScreenshot}
                alt="Tangkapan layar live browser yang sedang diuji"
                className="max-w-full max-h-[480px] object-contain rounded border"
                style={{ borderColor: 'var(--border-control)' }}
              />
            ) : (
              <div className="text-center p-6 max-w-md space-y-2">
                <div className="wat-coord inline-block">OPTICAL VIEWPORT STANDBY</div>
                <div className="font-bold text-sm">
                  Belum Ada Tangkapan Layar Browser
                </div>
                <p className="text-xs m-0" style={{ color: 'var(--text-muted)' }}>
                  Tekan tombol &quot;Jalankan Pengujian Otonom&quot; pada panel kiri untuk meluncurkan browser Playwright dan memantau setiap langkah interaksi AI secara langsung.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* 3-Cell Recessed Hardware Telemetry Readout Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="wat-subtle p-3 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                Langkah Agen AI
              </span>
              <span className="wat-coord">ACT</span>
            </div>
            <div className="text-2xl font-bold wat-tabular mt-1">
              {String(steps.length).padStart(2, '0')}
            </div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Siklus Observe-Think-Act
            </div>
          </div>

          <div className="wat-subtle p-3 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                Console / JS Error
              </span>
              <span className={consoleErrCount > 0 ? 'wat-chip-crit' : 'wat-chip-pass'}>
                {consoleErrCount > 0 ? 'ERROR' : 'BERSIH'}
              </span>
            </div>
            <div className="text-2xl font-bold wat-tabular mt-1">
              {String(consoleErrCount).padStart(2, '0')}
            </div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Uncaught exception &amp; log
            </div>
          </div>

          <div className="wat-subtle p-3 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                HTTP 4xx/5xx Gagal
              </span>
              <span className={networkErrCount > 0 ? 'wat-chip-warn' : 'wat-chip-pass'}>
                {networkErrCount > 0 ? 'GAGAL' : 'NORMAL'}
              </span>
            </div>
            <div className="text-2xl font-bold wat-tabular mt-1">
              {String(networkErrCount).padStart(2, '0')}
            </div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Respons API &amp; asset jaringan
            </div>
          </div>
        </div>
      </section>

      {/* Right 5 columns: Observe-Think-Act Chronometer Log */}
      <section
        aria-label="Log Penalaran dan Aksi Agen"
        className="lg:col-span-5 wat-panel p-4 sm:p-5 flex flex-col"
      >
        <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <div className="flex items-center gap-2.5">
            <span className="wat-coord">01.B</span>
            <div>
              <h2 className="wat-section-title m-0">
                Log Penalaran &amp; Aksi Agen
              </h2>
            </div>
          </div>
          <span className="text-xs font-mono wat-tabular" style={{ color: 'var(--text-muted)' }}>
            {steps.length} STEP
          </span>
        </div>

        {steps.length === 0 ? (
          <div className="wat-subtle p-6 text-center my-auto space-y-2">
            <div className="wat-coord inline-block">CHRONOMETER IDLE</div>
            <div className="font-bold text-sm">
              Belum Ada Langkah Eksekusi
            </div>
            <p className="text-xs m-0" style={{ color: 'var(--text-muted)' }}>
              Urutan pemindaian DOM (`data-wat-ref`), alasan pemilihan aksi oleh AI CLI, serta hasil interaksi pada halaman akan tercatat di sini langkah demi langkah.
            </p>
          </div>
        ) : (
          <div className="space-y-3 overflow-y-auto max-h-[540px] pr-1">
            {steps.map((step) => (
              <article
                key={step.stepNumber}
                className="wat-subtle p-3.5 text-sm space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="wat-coord">
                      STEP {String(step.stepNumber).padStart(2, '0')}
                    </span>
                    <span className="font-mono text-xs font-bold uppercase px-2 py-0.5 rounded border" style={{ borderColor: 'var(--border-control)' }}>
                      {step.action.type}
                    </span>
                  </div>
                  {step.action.ref && (
                    <span className="text-xs font-mono wat-tabular" style={{ color: 'var(--text-muted)' }}>
                      REF: [{step.action.ref}]
                    </span>
                  )}
                </div>

                <div className="font-bold text-sm">
                  {step.action.description}
                </div>

                <div
                  className="text-xs p-2.5 rounded border"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderColor: 'var(--border-color)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <strong style={{ color: 'var(--text-primary)' }}>
                    Penalaran AI:
                  </strong>{' '}
                  {step.thought}
                </div>

                {step.error && (
                  <div className="wat-chip-crit block font-mono text-xs p-2">
                    Kegagalan Aksi: {step.error}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
