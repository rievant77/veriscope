import type { Locator, Page } from 'playwright';
import type {
  AgentStepRecord,
  CursorTelemetryEvent,
} from '../../shared/types.js';

export interface InteractiveElementInfo {
  ref: string;
  tag: string;
  type?: string;
  role?: string;
  text: string;
  name?: string;
  placeholder?: string;
  href?: string;
  value?: string;
  disabled: boolean;
}

export interface PageDomSnapshot {
  url: string;
  title: string;
  headings: string[];
  visibleTextExcerpt: string;
  elements: InteractiveElementInfo[];
}

export interface ExecuteActionOptions {
  onCursorEvent?: (event: CursorTelemetryEvent) => void;
  typingDelayMs?: number;
}

/**
 * Tags interactive DOM controls with `data-wat-ref="wat-N"` and extracts a
 * compact representation for AI reasoning and Playwright selector generation.
 */
export async function captureInteractiveSnapshot(
  page: Page
): Promise<PageDomSnapshot> {
  const evaluated = await page.evaluate(() => {
    const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
      .map((el) => (el.textContent || '').trim())
      .filter(Boolean)
      .slice(0, 20);

    const interactiveSelector =
      'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="tab"]';
    const rawNodes = Array.from(
      document.querySelectorAll<HTMLElement>(interactiveSelector)
    );

    const elements: Array<{
      ref: string;
      tag: string;
      type?: string;
      role?: string;
      text: string;
      name?: string;
      placeholder?: string;
      href?: string;
      value?: string;
      disabled: boolean;
    }> = [];

    let counter = 1;
    for (const node of rawNodes) {
      if (elements.length >= 60) break;
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        (rect.width === 0 && rect.height === 0)
      ) {
        continue;
      }

      const ref = `wat-${counter++}`;
      node.setAttribute('data-wat-ref', ref);

      const tag = node.tagName.toLowerCase();
      const inputNode = node as HTMLInputElement;
      const anchorNode = node as HTMLAnchorElement;

      const labelEl = node.id
        ? document.querySelector(`label[for="${CSS.escape(node.id)}"]`)
        : node.closest('label');

      const text = (
        node.textContent ||
        node.getAttribute('aria-label') ||
        (labelEl ? labelEl.textContent : '') ||
        inputNode.placeholder ||
        inputNode.value ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);

      elements.push({
        ref,
        tag,
        type: inputNode.type || undefined,
        role: node.getAttribute('role') || undefined,
        text,
        name: inputNode.name || node.id || undefined,
        placeholder: inputNode.placeholder || undefined,
        href:
          tag === 'a' ? anchorNode.getAttribute('href') || undefined : undefined,
        value:
          tag === 'input' || tag === 'textarea' || tag === 'select'
            ? inputNode.value?.slice(0, 60)
            : undefined,
        disabled: Boolean(inputNode.disabled),
      });
    }

    const visibleTextExcerpt = (document.body?.innerText || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1500);

    return {
      url: window.location.href,
      title: document.title || '',
      headings,
      visibleTextExcerpt,
      elements,
    };
  });

  return evaluated;
}

/**
 * Renders a non-intrusive precision crosshair cursor & target highlight box inside
 * the Playwright browser page so cursor movement and active input targets are clearly
 * visible in both headed windows and CDP live screencast frames.
 */
async function updateInPageVisualCursor(
  page: Page,
  params: {
    x: number;
    y: number;
    box?: { x: number; y: number; width: number; height: number };
    label: string;
    phase: CursorTelemetryEvent['phase'];
  }
): Promise<void> {
  await page
    .evaluate(({ x, y, box, label, phase }) => {
      const CURSOR_ID = '__veriscope_live_cursor';
      const BOX_ID = '__veriscope_live_target_box';

      let boxEl = document.getElementById(BOX_ID);
      if (!boxEl) {
        boxEl = document.createElement('div');
        boxEl.id = BOX_ID;
        boxEl.style.cssText =
          'position:fixed;pointer-events:none;z-index:2147483645;border:2px dashed #F97316;background:rgba(249,115,22,0.10);border-radius:4px;transition:all 150ms cubic-bezier(0.22,1,0.36,1);box-sizing:border-box;';
        document.documentElement.appendChild(boxEl);
      }

      if (box) {
        boxEl.style.display = 'block';
        boxEl.style.left = `${Math.max(0, box.x - 2)}px`;
        boxEl.style.top = `${Math.max(0, box.y - 2)}px`;
        boxEl.style.width = `${box.width + 4}px`;
        boxEl.style.height = `${box.height + 4}px`;
      } else {
        boxEl.style.display = 'none';
      }

      let cursorEl = document.getElementById(CURSOR_ID);
      if (!cursorEl) {
        cursorEl = document.createElement('div');
        cursorEl.id = CURSOR_ID;
        cursorEl.style.cssText =
          'position:fixed;pointer-events:none;z-index:2147483646;left:0;top:0;transition:transform 160ms cubic-bezier(0.22,1,0.36,1);will-change:transform;';
        cursorEl.innerHTML = `
          <svg width="26" height="26" viewBox="0 0 26 26" fill="none" style="display:block;filter:drop-shadow(0 1px 2px rgba(0,0,0,0.55));">
            <path d="M3 2L20 11.5L12.5 13.8L9.5 21.5L3 2Z" fill="#F97316" stroke="#141413" stroke-width="1.8" stroke-linejoin="round"/>
          </svg>
          <div id="__veriscope_cursor_tag" style="margin-left:14px;margin-top:-4px;background:#141413;color:#F3F4F6;border:1px solid #F97316;padding:2px 7px;border-radius:3px;font-family:ui-monospace,Consolas,monospace;font-size:11px;font-weight:700;white-space:nowrap;max-width:260px;overflow:hidden;text-overflow:ellipsis;"></div>
        `;
        document.documentElement.appendChild(cursorEl);
      }

      cursorEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) scale(${phase === 'clicking' ? 0.88 : 1})`;
      const tagEl = document.getElementById('__veriscope_cursor_tag');
      if (tagEl) {
        tagEl.textContent = label;
      }
    }, params)
    .catch(() => {});
}

async function moveCursorToLocator(
  page: Page,
  locator: Locator,
  action: AgentStepRecord['action'],
  onCursorEvent?: (event: CursorTelemetryEvent) => void
): Promise<{
  x: number;
  y: number;
  xPct: number;
  yPct: number;
  box?: { x: number; y: number; width: number; height: number };
  boxPct?: { left: number; top: number; width: number; height: number };
} | null> {
  await locator.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
  const box = await locator.boundingBox({ timeout: 5000 }).catch(() => null);
  if (!box) return null;

  const viewport = page.viewportSize() ?? { width: 1280, height: 800 };
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  const xPct = Number(
    Math.min(100, Math.max(0, (x / viewport.width) * 100)).toFixed(2)
  );
  const yPct = Number(
    Math.min(100, Math.max(0, (y / viewport.height) * 100)).toFixed(2)
  );
  const boxPct = {
    left: Number(Math.max(0, (box.x / viewport.width) * 100).toFixed(2)),
    top: Number(Math.max(0, (box.y / viewport.height) * 100).toFixed(2)),
    width: Number(Math.min(100, (box.width / viewport.width) * 100).toFixed(2)),
    height: Number(
      Math.min(100, (box.height / viewport.height) * 100).toFixed(2)
    ),
  };

  const label = `${action.type.toUpperCase()}${action.ref ? ` [${action.ref}]` : ''}`;

  onCursorEvent?.({
    phase: 'moving',
    x,
    y,
    xPct,
    yPct,
    boxPct,
    ref: action.ref,
    actionLabel: action.description || label,
    timestamp: new Date().toISOString(),
  });

  await updateInPageVisualCursor(page, {
    x,
    y,
    box,
    label,
    phase: 'moving',
  });
  await page.mouse.move(x, y, { steps: 8 }).catch(() => {});
  await page.waitForTimeout(80);

  return { x, y, xPct, yPct, box, boxPct };
}

/**
 * Executes a single browser action chosen by the Autonomous Agent, with smooth
 * real-time cursor motion, target reticle highlighting, and live typing telemetry.
 */
export async function executeBrowserAction(
  page: Page,
  action: AgentStepRecord['action'],
  options: ExecuteActionOptions = {}
): Promise<void> {
  const { onCursorEvent, typingDelayMs = 28 } = options;
  const selector = action.ref
    ? `[data-wat-ref="${action.ref}"]`
    : action.selector;

  switch (action.type) {
    case 'navigate': {
      const targetUrl = action.url || action.value;
      if (!targetUrl) throw new Error('Navigate action requires url');
      await page.goto(targetUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 15_000,
      });
      break;
    }
    case 'click': {
      if (!selector) throw new Error('Click action requires ref or selector');
      const locator = page.locator(selector).first();
      const target = await moveCursorToLocator(
        page,
        locator,
        action,
        onCursorEvent
      );
      if (target) {
        onCursorEvent?.({
          phase: 'clicking',
          x: target.x,
          y: target.y,
          xPct: target.xPct,
          yPct: target.yPct,
          boxPct: target.boxPct,
          ref: action.ref,
          actionLabel: action.description || `CLICK [${action.ref || ''}]`,
          timestamp: new Date().toISOString(),
        });
        await updateInPageVisualCursor(page, {
          x: target.x,
          y: target.y,
          box: target.box,
          label: `CLICK: ${action.description.slice(0, 32)}`,
          phase: 'clicking',
        });
      }
      await locator.click({ timeout: 6000 });
      break;
    }
    case 'fill': {
      if (!selector) throw new Error('Fill action requires ref or selector');
      const locator = page.locator(selector).first();
      const value = action.value ?? '';
      const target = await moveCursorToLocator(
        page,
        locator,
        action,
        onCursorEvent
      );

      await locator.click({ timeout: 6000 });
      await locator.fill('', { timeout: 4000 }).catch(() => {});

      if (value.length > 0 && value.length <= 120) {
        let typedSoFar = '';
        const chunkSize = value.length > 30 ? 3 : 1;
        for (let i = 0; i < value.length; i += chunkSize) {
          const chunk = value.slice(i, i + chunkSize);
          await page.keyboard.type(chunk, { delay: typingDelayMs });
          typedSoFar += chunk;
          if (target) {
            onCursorEvent?.({
              phase: 'typing',
              x: target.x,
              y: target.y,
              xPct: target.xPct,
              yPct: target.yPct,
              boxPct: target.boxPct,
              ref: action.ref,
              actionLabel: action.description || 'TYPE',
              typedText: typedSoFar,
              timestamp: new Date().toISOString(),
            });
            await updateInPageVisualCursor(page, {
              x: target.x,
              y: target.y,
              box: target.box,
              label: `TYPE: "${typedSoFar}"`,
              phase: 'typing',
            });
          }
        }
      } else {
        await locator.fill(value, { timeout: 6000 });
        if (target) {
          onCursorEvent?.({
            phase: 'typing',
            x: target.x,
            y: target.y,
            xPct: target.xPct,
            yPct: target.yPct,
            boxPct: target.boxPct,
            ref: action.ref,
            actionLabel: action.description || 'TYPE',
            typedText: value,
            timestamp: new Date().toISOString(),
          });
        }
      }
      break;
    }
    case 'select': {
      if (!selector) throw new Error('Select action requires ref or selector');
      const locator = page.locator(selector).first();
      const target = await moveCursorToLocator(
        page,
        locator,
        action,
        onCursorEvent
      );
      if (target) {
        onCursorEvent?.({
          phase: 'selecting',
          x: target.x,
          y: target.y,
          xPct: target.xPct,
          yPct: target.yPct,
          boxPct: target.boxPct,
          ref: action.ref,
          actionLabel: action.description || 'SELECT',
          typedText: action.value,
          timestamp: new Date().toISOString(),
        });
      }
      await locator.selectOption(action.value ?? '', { timeout: 6000 });
      break;
    }
    case 'press': {
      await page.keyboard.press(action.value || 'Enter');
      break;
    }
    case 'assert': {
      if (action.value) {
        const bodyText = await page.evaluate(
          () => document.body?.innerText || ''
        );
        if (!bodyText.toLowerCase().includes(action.value.toLowerCase())) {
          throw new Error(
            `Assertion failed: expected page to contain "${action.value}"`
          );
        }
      }
      break;
    }
    case 'done':
      break;
  }
}
