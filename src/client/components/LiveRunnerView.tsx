import React, { useState } from 'react';
import type {
  AgentStepRecord,
  CursorTelemetryEvent,
  PrdStepsOutline,
  TestPlan,
} from '../../shared/types.js';
import type { TelemetrySummary } from '../../server/browser/telemetry.js';

interface LiveRunnerViewProps {
  isRunning: boolean;
  phaseText: string;
  liveScreenshot: string;
  liveUrl: string;
  liveCursor?: CursorTelemetryEvent | null;
  steps: AgentStepRecord[];
  telemetry?: TelemetrySummary | null;
  prdOutline?: PrdStepsOutline | null;
  testPlan?: TestPlan;
  onRequestClearLogs?: () => void;
}

export function LiveRunnerView({
  isRunning,
  phaseText,
  liveScreenshot,
  liveUrl,
  liveCursor,
  steps,
  telemetry,
  prdOutline,
  testPlan,
  onRequestClearLogs,
}: LiveRunnerViewProps) {
  const [rightPanelMode, setRightPanelMode] = useState<'log' | 'prd'>('log');
  const [showCursorOverlay, setShowCursorOverlay] = useState(true);
  const consoleErrCount = telemetry?.consoleErrors?.length ?? 0;
  const networkErrCount = telemetry?.networkErrors?.length ?? 0;
  const prdSteps = prdOutline?.stepsList ?? [];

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

          {/* Hardware Instrument Address Bar Bezel & Live Cursor Telemetry */}
          <div className="wat-subtle px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="wat-coord">TARGET</span>
              <span className="truncate">
                {liveUrl || 'Menunggu inisialisasi sesi browser...'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={showCursorOverlay}
                onClick={() => setShowCursorOverlay((prev) => !prev)}
                className="wat-coord cursor-pointer"
                title="Tampilkan atau sembunyikan overlay kursor realtime"
              >
                KURSOR: {showCursorOverlay ? 'ON' : 'OFF'}
              </button>
              <span className="wat-tabular" style={{ color: 'var(--text-muted)' }}>
                FRAME #{String(steps.length).padStart(2, '0')}
              </span>
            </div>
          </div>

          {/* Real-Time Cursor Coordinates & Live Input Keystroke Strip */}
          {(isRunning || liveCursor) && (
            <div className="wat-subtle px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <div className="flex flex-wrap items-center gap-2">
                <span className="wat-chip-warn uppercase">
                  {liveCursor ? liveCursor.phase : 'STREAMING'}
                </span>
                <span className="wat-tabular">
                  {liveCursor
                    ? `X:${liveCursor.x}px  Y:${liveCursor.y}px`
                    : 'CDP LIVE FEED AKTIF'}
                </span>
                {liveCursor?.ref && (
                  <span className="wat-coord">[{liveCursor.ref}]</span>
                )}
              </div>
              <div className="truncate max-w-full sm:max-w-[340px]">
                {liveCursor?.typedText !== undefined ? (
                  <span>
                    INPUT LIVE: <strong>&quot;{liveCursor.typedText}&quot;</strong>
                  </span>
                ) : liveCursor?.actionLabel ? (
                  <span>{liveCursor.actionLabel}</span>
                ) : (
                  <span style={{ color: 'var(--text-muted)' }}>
                    Menunggu aksi kursor / input...
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Optical Viewport Frame with Precision Crosshair Cursor & Target Box Overlay */}
          <div
            className="wat-subtle min-h-[300px] sm:min-h-[380px] flex items-center justify-center overflow-hidden p-2 sm:p-3"
          >
            {liveScreenshot ? (
              <div className="relative inline-block max-w-full">
                <img
                  src={liveScreenshot}
                  alt="Tangkapan layar live browser yang sedang diuji"
                  className="block max-w-full max-h-[480px] w-auto h-auto rounded border"
                  style={{ borderColor: 'var(--border-control)' }}
                />

                {showCursorOverlay && liveCursor && (
                  <div
                    className="pointer-events-none absolute inset-0 overflow-hidden"
                    aria-hidden="true"
                  >
                    {liveCursor.boxPct && (
                      <div
                        className="wat-live-target-box"
                        style={{
                          left: `${liveCursor.boxPct.left}%`,
                          top: `${liveCursor.boxPct.top}%`,
                          width: `${liveCursor.boxPct.width}%`,
                          height: `${liveCursor.boxPct.height}%`,
                        }}
                      />
                    )}
                    <div
                      className="wat-live-cursor"
                      style={{
                        left: `${liveCursor.xPct}%`,
                        top: `${liveCursor.yPct}%`,
                        transform:
                          liveCursor.phase === 'clicking'
                            ? 'translate(-3px, -3px) scale(0.88)'
                            : 'translate(-3px, -3px) scale(1)',
                      }}
                    >
                      <svg
                        width="24"
                        height="24"
                        viewBox="0 0 26 26"
                        fill="none"
                      >
                        <path
                          d="M3 2L20 11.5L12.5 13.8L9.5 21.5L3 2Z"
                          style={{ fill: 'var(--accent-color)' }}
                          stroke="#141413"
                          strokeWidth="1.8"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className="wat-live-cursor-tag">
                        {liveCursor.phase === 'typing' && liveCursor.typedText
                          ? `TYPE: "${liveCursor.typedText.slice(-24)}"`
                          : `${liveCursor.phase.toUpperCase()}${liveCursor.ref ? ` [${liveCursor.ref}]` : ''}`}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center p-6 max-w-md space-y-2">
                <div className="wat-coord inline-block">OPTICAL VIEWPORT STANDBY</div>
                <div className="font-bold text-sm">
                  Belum Ada Tangkapan Layar Browser
                </div>
                <p className="text-xs m-0" style={{ color: 'var(--text-muted)' }}>
                  Tekan tombol &quot;Jalankan Pengujian Otonom&quot; pada panel kiri untuk meluncurkan browser Playwright dan memantau pergerakan kursor serta input secara realtime.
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

      {/* Right 5 columns: Toggle between Agent Execution Log & PRD Step Checklist */}
      <section
        aria-label="Log Penalaran dan Daftar Langkah PRD"
        className="lg:col-span-5 wat-panel p-4 sm:p-5 flex flex-col"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <div className="flex items-center gap-2">
            <span className="wat-coord">01.B</span>
            <h2 className="wat-section-title m-0">
              {rightPanelMode === 'log'
                ? 'Log Penalaran & Aksi Agen'
                : 'Daftar Langkah Sesuai PRD'}
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setRightPanelMode('log')}
              className={
                rightPanelMode === 'log'
                  ? 'wat-btn-primary text-xs'
                  : 'wat-btn-secondary text-xs'
              }
            >
              Log Aksi ({steps.length})
            </button>
            <button
              type="button"
              onClick={() => setRightPanelMode('prd')}
              className={
                rightPanelMode === 'prd'
                  ? 'wat-btn-primary text-xs'
                  : 'wat-btn-secondary text-xs'
              }
            >
              Langkah PRD ({prdSteps.length})
            </button>
            {onRequestClearLogs && steps.length > 0 && !isRunning && (
              <button
                type="button"
                onClick={onRequestClearLogs}
                className="wat-btn-secondary text-xs"
              >
                Hapus Log
              </button>
            )}
          </div>
        </div>

        {rightPanelMode === 'prd' ? (
          prdSteps.length === 0 ? (
            <div className="wat-subtle p-6 text-center my-auto space-y-2">
              <div className="wat-coord inline-block">PRD EMPTY</div>
              <div className="font-bold text-sm">
                Belum Ada Daftar Langkah PRD
              </div>
              <p className="text-xs m-0" style={{ color: 'var(--text-muted)' }}>
                Unggah file instruksi `.md` pada panel kiri untuk menampilkan checklist langkah pengujian sesuai PRD di sini.
              </p>
            </div>
          ) : (
            <div className="space-y-3 overflow-y-auto max-h-[540px] pr-1">
              {prdSteps.map((item) => {
                const matchedCase = testPlan?.testCases.find(
                  (tc) =>
                    tc.featureId === item.featureId ||
                    (item.targetRoute !== '/' &&
                      tc.targetRoute === item.targetRoute)
                );
                return (
                  <article
                    key={item.featureId}
                    className="wat-subtle p-3.5 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="wat-coord">
                          #{String(item.index).padStart(2, '0')}
                        </span>
                        <span className="wat-coord">{item.targetRoute}</span>
                      </div>
                      <span
                        className={
                          matchedCase?.status === 'passed'
                            ? 'wat-chip-pass'
                            : matchedCase?.status === 'failed'
                              ? 'wat-chip-crit'
                              : 'wat-coord'
                        }
                      >
                        {matchedCase?.status === 'passed'
                          ? 'LULUS'
                          : matchedCase?.status === 'failed'
                            ? 'GAGAL'
                            : 'SIAP'}
                      </span>
                    </div>
                    <div className="font-bold text-sm">{item.featureName}</div>
                    <ol className="pl-5 m-0 space-y-0.5" style={{ color: 'var(--text-muted)' }}>
                      {item.steps.map((s, si) => (
                        <li key={si}>{s}</li>
                      ))}
                    </ol>
                  </article>
                );
              })}
            </div>
          )
        ) : steps.length === 0 ? (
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
            {steps.map((step) => {
              const linkedCase = step.testCaseId
                ? testPlan?.testCases.find((tc) => tc.id === step.testCaseId)
                : undefined;
              return (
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

                  {linkedCase && (
                    <div className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                      PRD CASE: <strong>{linkedCase.title}</strong> ({linkedCase.targetRoute})
                    </div>
                  )}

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
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
