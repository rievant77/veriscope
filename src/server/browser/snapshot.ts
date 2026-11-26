import type { Page } from 'playwright';
import type { AgentStepRecord } from '../../shared/types.js';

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
        href: tag === 'a' ? anchorNode.getAttribute('href') || undefined : undefined,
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
 * Executes a single browser action chosen by the Autonomous Agent.
 */
export async function executeBrowserAction(
  page: Page,
  action: AgentStepRecord['action']
): Promise<void> {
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
      await page.locator(selector).first().click({ timeout: 6000 });
      break;
    }
    case 'fill': {
      if (!selector) throw new Error('Fill action requires ref or selector');
      await page
        .locator(selector)
        .first()
        .fill(action.value ?? '', { timeout: 6000 });
      break;
    }
    case 'select': {
      if (!selector) throw new Error('Select action requires ref or selector');
      await page
        .locator(selector)
        .first()
        .selectOption(action.value ?? '', { timeout: 6000 });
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
        if (
          !bodyText.toLowerCase().includes(action.value.toLowerCase())
        ) {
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
