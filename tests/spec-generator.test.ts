import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { generatePlaywrightSpecFile } from '../src/server/runner/spec-generator.js';
import type { AgentStepRecord } from '../src/shared/types.js';

describe('Playwright .spec.ts Regression Script Generator', () => {
  let tempOutDir: string;

  beforeEach(() => {
    tempOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wat-specs-'));
  });

  afterEach(() => {
    fs.rmSync(tempOutDir, { recursive: true, force: true });
  });

  it('converts recorded autonomous agent steps into a reusable Playwright .spec.ts file', () => {
    const steps: AgentStepRecord[] = [
      {
        stepNumber: 1,
        timestamp: new Date().toISOString(),
        testCaseId: 'tc-1',
        thought: 'Open landing page',
        action: {
          type: 'navigate',
          url: 'http://localhost:3000/login',
          description: 'Open login page',
        },
        urlAfter: 'http://localhost:3000/login',
      },
      {
        stepNumber: 2,
        timestamp: new Date().toISOString(),
        testCaseId: 'tc-1',
        thought: 'Enter username in input',
        action: {
          type: 'fill',
          selector: 'input[name="username"]',
          value: 'demo_user',
          description: 'Fill username',
        },
        urlAfter: 'http://localhost:3000/login',
      },
      {
        stepNumber: 3,
        timestamp: new Date().toISOString(),
        testCaseId: 'tc-1',
        thought: 'Submit login form',
        action: {
          type: 'click',
          selector: 'button[type="submit"]',
          description: 'Click Login button',
        },
        urlAfter: 'http://localhost:3000/dashboard',
      },
      {
        stepNumber: 4,
        timestamp: new Date().toISOString(),
        testCaseId: 'tc-1',
        thought: 'Verify dashboard heading appears',
        action: {
          type: 'assert',
          value: 'Welcome demo_user',
          description: 'Assert welcome message',
        },
        urlAfter: 'http://localhost:3000/dashboard',
      },
    ];

    const specPath = generatePlaywrightSpecFile({
      runId: 'run-123',
      projectName: 'CRM Portal',
      targetUrl: 'http://localhost:3000',
      steps,
      outputDir: tempOutDir,
    });

    expect(fs.existsSync(specPath)).toBe(true);
    const code = fs.readFileSync(specPath, 'utf8');
    expect(code).toContain("import { test, expect } from '@playwright/test';");
    expect(code).toContain("await page.goto('http://localhost:3000/login'");
    expect(code).toContain(".fill('demo_user')");
    expect(code).toContain('.click()');
    expect(code).toContain("toContainText('Welcome demo_user')");
  });
});
