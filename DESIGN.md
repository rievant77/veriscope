# DESIGN.md: Web-App-Tester Visual & Interaction Direction

## Design Read
Reading this as: `Autonomous QA & Browser Telemetry Studio` for `Web Engineers & QA Architects`, in a `Precision Telemetry Instrument (Braun / Teenage Engineering inspired)` visual language, dial `ENERGY 2 / RHYTHM 3 / MOTION 2`.

## Product Identity & Motif
Web-App-Tester is a hardware-grade QA telemetry instrument for inspecting live web applications.
- **Identity Motif**:
  1. **Numeric Index Coordinates (`01`, `02`, `03`, `04`)**: Every primary workspace module and step carries a tabular monospace index coordinate (`01 / VIEWPORT`, `02 / AUDIT MATRIX`, `03 / REMEDIATION`, `04 / SPEC BLUEPRINT`).
  2. **Calibration Ruler & Threshold Bars**: Core Web Vitals (`TTFB`, `FCP`, `LCP`, `CLS`) and Health Scores are rendered with precision calibration bars showing the real measured value against the target threshold mark.
  3. **Browser Device Bezel with Live Address Bar**: The live remote browser viewport sits inside a machined instrument bezel displaying the active protocol, target origin, step counter, and live execution state.

## Liveliness Dials
- **ENERGY**: 2 (Balanced) - Bold typographic scale contrast (`clamp()` fluid display numbers paired with crisp technical labels) and high-contrast machined surfaces.
- **RHYTHM**: 3 (Varied Asymmetric Compositions) - Each workspace view has a distinct structural rhythm tailored to its decision:
  - *View 01 (Live Browser)*: 7:5 asymmetric split between the dark-framed Browser Optical Viewport and a vertical chronometer timeline of AI Observe-Think-Act steps.
  - *View 02 (Audit Report)*: Hero Diagnostic Banner (large tabular Health Score gauge + executive verdict + Core Web Vitals calibration meters) above an interactive 5-pillar matrix where Critical/High findings expand with side-by-side Expected vs. Actual diff blocks.
  - *View 03 (Remediation & `.spec.ts`)*: Split between numbered Actionable Fix Cards (with one-click AI Fix Prompt copy) and a syntax-framed Playwright `.spec.ts` code viewer.
  - *View 04 (Standardized PRD & Test Plan)*: Editorial 2-column specification sheet pairing extracted routes/acceptance criteria with the ordered test execution queue.
- **MOTION**: 2 (Purposeful Transitions) - Smooth `180ms cubic-bezier(0.22, 1, 0.36, 1)` tab, meter, and drawer transitions that guide the eye when switching modules or receiving live WebSocket frames. Zero endless loops or decorative floating animations.

## Color System (2 Core Surfaces + 1 Deliberate Accent, Verified WCAG AA via `contrast-check.py`)
- **Light Mode (Warm Engineering Paper & Carbon Ink)**:
  - Canvas Base: `#F3F2EE` (Warm Alabaster Paper)
  - Primary Instrument Panel: `#FFFFFF` (Crisp White)
  - Recessed Telemetry Well: `#E7E5DF` (Machined Warm Stone)
  - Primary Ink: `#141413` (Deep Carbon, 16.46:1 on canvas)
  - Muted Technical Ink: `#4F4D46` (Warm Graphite, >7.0:1 on white and stone)
  - Interactive Control Border: `#78756E` (>4.5:1 on white, passing 3:1 WCAG 1.4.11 non-text contrast)
  - Deliberate Accent (Signal Vermilion): `#C2410C` with `#FFFFFF` label text (5.18:1 contrast)
- **Dark Mode (Anodized Carbon & Signal Amber-Orange)**:
  - Canvas Base: `#0E1012` (Anodized Carbon)
  - Primary Instrument Panel: `#16191D` (Machined Slate)
  - Recessed Telemetry Well: `#1E2228` (Deep Instrument Well)
  - Primary Ink: `#F3F4F6` (Crisp Chalk, 17.1:1 on canvas)
  - Muted Technical Ink: `#A1A8B3` (Anodized Silver, >6.8:1 on slate and well)
  - Interactive Control Border: `#6E7681` (>3.5:1 on slate, passing 3:1 WCAG 1.4.11 non-text contrast)
  - Deliberate Accent (Signal Amber-Orange): `#F97316` with `#111315` carbon label text (7.85:1 contrast)

## One-Line Reasons for Major Visual Decisions (R-31)
- **Why Warm Paper (`#F3F2EE`) / Anodized Carbon (`#0E1012`) + Signal Vermilion/Amber (`#C2410C` / `#F97316`)?** Warm neutral instrument surfaces prevent eye fatigue during long log inspections while a single industrial Signal Orange accent draws immediate focus to the primary "Run Autonomous Test" trigger and active module indicator (R-01, R-29).
- **Why Asymmetric Module Rhythm (RHYTHM 3)?** Each of the 4 tabs serves a different engineering task (watching live browser frames, diagnosing CWV metrics, copying fix prompts, reading PRD specs), so each tab uses a distinct layout structure rather than repeating a uniform card grid (R-05, R-14).
- **Why Fluid Sans + Tabular Monospace Typography?** System geometric sans-serif with `clamp()` fluid sizing ensures readable Indonesian/English diagnostic copy across phone to desktop, while tabular monospace (`font-variant-numeric: tabular-nums`) aligns millisecond latencies, HTTP status codes, and DOM selectors vertically (R-06).
- **Why 3-Breakpoint Responsive Reflow (Phone `<640px`, Tablet/Small Laptop `640px-1024px`, Desktop `>1024px`)?** Three distinct layout states ensure tablet viewports get a 2-column instrument grid while phone viewports stack cleanly with a compact project bar and 44px+ touch targets (R-03).
- **Why Controlled Radius Hierarchy (`8px` outer chassis, `4px` inner telemetry wells and buttons)?** Differentiating outer panel frames (`8px`) from recessed data wells and buttons (`4px`) creates tactile hardware hierarchy without pill-shaped uniformity (R-11).
- **Why Purposeful `180ms` State Transitions (`MOTION 2`)?** Short, hardware-damped transitions on meter fills and tab changes give tactile confirmation of live WebSocket updates without endless pulse loops (R-19).
