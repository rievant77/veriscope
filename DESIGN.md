# DESIGN.md: Web-App-Tester Visual & Interaction Direction

## Product Identity
Web-App-Tester is a local autonomous QA inspection workbench. Every screen is structured around the engineer's immediate workflow: configure the target URL/CLI/browser mode, watch the live autonomous browser run, inspect verified findings across the 5 testing pillars, and copy actionable remediation prompts.

## Liveliness Dials
- **ENERGY**: 2 (Balanced) - Clear typographic hierarchy and high-contrast status indicators suited for technical inspection.
- **RHYTHM**: 2 (Structured Workbench) - Asymmetric two-column live monitor (Browser viewport canvas paired with step-by-step reasoning log) transitioning into an evidence-first report matrix.
- **MOTION**: 1 (Functional Only) - Instant state transitions and clear focus/hover rings; zero endless pulse loops or decorative animations.

## One-Line Reasons for Design Decisions (R-31)
- **Color Palette (2 core + 1 accent)**: Deep Slate (`#0d1117` / `#161b22` in dark, `#f8fafc` / `#ffffff` in light) provides >7:1 WCAG AA contrast for log and code reading, paired with Ocean Cyan (`#0284c7` / `#38bdf8`) reserved exclusively for primary actions and active tabs.
- **Theme Support**: Native `color-scheme: light dark` with `light-dark()` tokens and a tri-state/two-state `<meta name="color-scheme">` toggle lets developers inspect dark screenshots in dark mode or read reports in light mode without FOUC.
- **Typography**: System UI sans-serif (`system-ui, -apple-system, sans-serif`) for dense Indonesian/English diagnostic prose paired with system monospace (`ui-monospace, Consolas, monospace`) strictly for selectors, CLI paths, HTTP statuses, and generated Playwright `.spec.ts` code.
- **Layout**: Left project rail + top run bar + main workspace tabs (`Live Browser & Agent`, `Laporan & 5 Pilar`, `Prioritas Perbaikan & AI Prompt`, `Standardized PRD & Test Plan`, `Playwright .spec.ts`) keeps every control one click away without nested navigation menus.
- **Radius & Elevation**: 6px border radius on panels and 4px on controls differentiates containers from inputs without pill-shape monotony; flat 1px borders replace soft floating shadows.
