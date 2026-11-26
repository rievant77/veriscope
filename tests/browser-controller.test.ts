import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import { BrowserController } from '../src/server/browser/controller.js';
import {
  captureInteractiveSnapshot,
  executeBrowserAction,
} from '../src/server/browser/snapshot.js';
import { PageTelemetryCollector } from '../src/server/browser/telemetry.js';

describe('Playwright Dual-Mode Controller, DOM Snapshotter & Telemetry', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/api/fail') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Internal Server Crash' }));
        return;
      }

      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!DOCTYPE html>
<html>
<head><title>Test Target App</title></head>
<body>
  <h1>Welcome to Test Portal</h1>
  <form id="login-form" onsubmit="event.preventDefault(); document.getElementById('status').textContent = 'Logged in as ' + document.getElementById('user-input').value; fetch('/api/fail'); console.error('Simulated console error');">
    <label for="user-input">Username</label>
    <input id="user-input" name="username" type="text" placeholder="Enter username" />
    <button id="submit-btn" type="submit">Login Now</button>
  </form>
  <div id="status">Not logged in</div>
</body>
</html>`);
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('returns an actionable diagnostic when CDP remote attach port is not open', async () => {
    const controller = new BrowserController({
      mode: 'cdp-attach',
      cdpUrl: 'http://127.0.0.1:59222',
    });

    await expect(controller.launch()).rejects.toThrow(/--remote-debugging-port/);
  });

  it('launches managed headless browser, tags interactive elements with data-wat-ref, executes actions, and collects console/network 500 telemetry', async () => {
    const controller = new BrowserController({
      mode: 'managed-headless',
    });

    const page = await controller.launch();
    const telemetry = new PageTelemetryCollector(page);

    try {
      await controller.navigateWithPreflight(baseUrl);

      const snapshot1 = await captureInteractiveSnapshot(page);
      expect(snapshot1.title).toBe('Test Target App');
      expect(snapshot1.headings).toContain('Welcome to Test Portal');
      expect(snapshot1.elements.length).toBeGreaterThanOrEqual(2);

      const inputEl = snapshot1.elements.find((el) => el.tag === 'input');
      const btnEl = snapshot1.elements.find((el) => el.tag === 'button');
      expect(inputEl).toBeDefined();
      expect(btnEl).toBeDefined();

      await executeBrowserAction(page, {
        type: 'fill',
        ref: inputEl!.ref,
        value: 'admin_tester',
        description: 'Fill username',
      });

      await executeBrowserAction(page, {
        type: 'click',
        ref: btnEl!.ref,
        description: 'Click Login Now button',
      });

      await page.waitForTimeout(150);

      const snapshot2 = await captureInteractiveSnapshot(page);
      expect(snapshot2.visibleTextExcerpt).toContain('Logged in as admin_tester');

      const summary = telemetry.getSummary();
      expect(summary.consoleErrors.some((e) => e.includes('Simulated console error'))).toBe(true);
      expect(summary.networkErrors.some((n) => n.status === 500 && n.url.includes('/api/fail'))).toBe(true);
    } finally {
      await controller.close();
    }
  });

  it('performs automatic credential login before testing protected pages via performAutoLogin', async () => {
    const controller = new BrowserController({
      mode: 'managed-headless',
    });
    const page = await controller.launch();

    try {
      const loginResult = await controller.performAutoLogin({
        loginUrl: baseUrl,
        username: 'qa_auto_user',
        password: 'secret_password_123',
      });

      expect(loginResult.attempted).toBe(true);
      expect(loginResult.filledUsername).toBe(true);
      const snapshot = await captureInteractiveSnapshot(page);
      expect(snapshot.visibleTextExcerpt).toContain('Logged in as qa_auto_user');
    } finally {
      await controller.close();
    }
  });

  it('streams live CDP screencast frames and emits real-time cursor movement and typing coordinates', async () => {
    const controller = new BrowserController({ mode: 'managed-headless' });
    const page = await controller.launch();
    const frames: string[] = [];
    const cursorEvents: Array<{
      phase: string;
      xPct: number;
      yPct: number;
      typedText?: string;
    }> = [];

    try {
      await controller.navigateWithPreflight(baseUrl);
      await controller.startLiveScreencast((dataUrl) => {
        frames.push(dataUrl);
      });

      const snapshot = await captureInteractiveSnapshot(page);
      const inputEl = snapshot.elements.find((el) => el.tag === 'input');
      const btnEl = snapshot.elements.find((el) => el.tag === 'button');
      expect(inputEl).toBeDefined();
      expect(btnEl).toBeDefined();

      await executeBrowserAction(
        page,
        {
          type: 'fill',
          ref: inputEl!.ref,
          value: 'live_user',
          description: 'Ketik username secara realtime',
        },
        {
          onCursorEvent: (ev) => cursorEvents.push(ev),
        }
      );

      await executeBrowserAction(
        page,
        {
          type: 'click',
          ref: btnEl!.ref,
          description: 'Klik Login',
        },
        {
          onCursorEvent: (ev) => cursorEvents.push(ev),
        }
      );

      await page.waitForTimeout(200);
      await controller.stopLiveScreencast();

      expect(frames.length).toBeGreaterThanOrEqual(1);
      expect(frames[0].startsWith('data:image/jpeg;base64,')).toBe(true);
      expect(cursorEvents.some((e) => e.phase === 'moving')).toBe(true);
      expect(
        cursorEvents.some((e) => e.phase === 'typing' && e.typedText === 'live_user')
      ).toBe(true);
      expect(cursorEvents.some((e) => e.phase === 'clicking')).toBe(true);
      expect(cursorEvents[0].xPct).toBeGreaterThanOrEqual(0);
      expect(cursorEvents[0].xPct).toBeLessThanOrEqual(100);
    } finally {
      await controller.close();
    }
  });
});
