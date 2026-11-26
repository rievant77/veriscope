#!/usr/bin/env node
import { Command } from 'commander';
import { serve } from '@hono/node-server';
import type { Server as HttpServer } from 'node:http';
import { detectInstalledProviders } from '../src/server/ai/provider.js';
import { createAppServer } from '../src/server/index.js';
import { resolvePrdInstructionInput } from '../src/server/context/prd-generator.js';
import type { AIProviderType, BrowserMode, TestPillar } from '../src/shared/types.js';

const program = new Command();

program
  .name('web-tester')
  .description(
    'Offline AI-Powered Autonomous Web Application Tester (Antigravity CLI agy default + Playwright Dual-Mode)'
  )
  .version('1.0.0');

program
  .command('providers')
  .description('List detected AI CLI tools and local LLM endpoints with authentication status')
  .action(async () => {
    const providers = await detectInstalledProviders();
    console.log('\n=== Status AI CLI & Local LLM Providers ===\n');
    for (const p of providers) {
      const badge = p.available ? '[READY]' : '[NOT FOUND]';
      const def = p.isDefault ? ' (Default)' : '';
      console.log(`${badge} ${p.name}${def}`);
      console.log(`        ID     : ${p.id}`);
      console.log(`        Detail : ${p.details}\n`);
    }
  });

program
  .command('ui')
  .description('Launch the local Web-App-Tester Dashboard server')
  .option('-p, --port <port>', 'Port number for the local server', '4500')
  .action((opts: { port: string }) => {
    const port = Number(opts.port || 4500);
    const { app, wsHub } = createAppServer();
    const server = serve(
      {
        fetch: app.fetch,
        port,
        hostname: '127.0.0.1',
      },
      (info) => {
        console.log(`\n=============================================================`);
        console.log(` Web-App-Tester Dashboard aktif di: http://127.0.0.1:${info.port}`);
        console.log(` Demo Target Page tersedia di     : http://127.0.0.1:${info.port}/demo-target`);
        console.log(`=============================================================\n`);
      }
    );
    wsHub.attach(server as unknown as HttpServer);
  });

program
  .command('run')
  .description('Run an autonomous 5-pillar web test session directly from the terminal')
  .requiredOption('-u, --url <url>', 'Target web application URL to test')
  .option('-n, --name <name>', 'Project name', 'CLI Autonomous Test')
  .option('-r, --repo <path>', 'Optional local target source code directory (100% Read-Only)')
  .option('--prd <textOrFile>', 'Expected features text or path to a .md instruction file')
  .option('--prd-file <file>', 'Path to a Markdown (.md) or text (.txt) instruction file')
  .option(
    '--provider <provider>',
    'AI provider (agy | claude | gemini | codex | ollama | lmstudio | custom-api)',
    'agy'
  )
  .option('--model <model>', 'AI model name override', 'default')
  .option('--api-url <url>', 'Custom OpenAI-compatible API Base URL (when using --provider custom-api or ollama)')
  .option('--api-key <key>', 'Custom AI API Key (Bearer token when using --provider custom-api)')
  .option(
    '--mode <mode>',
    'Browser control mode (managed-headless | managed-headed | cdp-attach)',
    'managed-headless'
  )
  .option('--cdp-url <url>', 'CDP endpoint when using cdp-attach mode', 'http://127.0.0.1:9222')
  .option('--login-url <url>', 'Optional login page URL if authentication is required before testing')
  .option('--username <username>', 'Optional username or email for automatic login before testing')
  .option('--password <password>', 'Optional password for automatic login before testing')
  .option('--steps <number>', 'Max autonomous browser steps', '4')
  .action(
    async (opts: {
      url: string;
      name: string;
      repo?: string;
      prd?: string;
      prdFile?: string;
      provider: AIProviderType;
      model: string;
      apiUrl?: string;
      apiKey?: string;
      mode: BrowserMode;
      cdpUrl: string;
      loginUrl?: string;
      username?: string;
      password?: string;
      steps: string;
    }) => {
      const { db, orchestrator } = createAppServer();
      try {
        const pillars: TestPillar[] = [
          'functional',
          'prd-compliance',
          'console-network',
          'performance',
          'ui-security',
        ];

        const resolvedPrd = resolvePrdInstructionInput(opts.prd, opts.prdFile);

        const project = db.createProject({
          name: opts.name,
          targetUrl: opts.url,
          repoPath: opts.repo,
          prdText: resolvedPrd,
          aiProvider: opts.provider,
          aiModel: opts.model,
          customApiBaseUrl: opts.apiUrl,
          customApiKey: opts.apiKey,
          browserMode: opts.mode,
          cdpUrl: opts.cdpUrl,
          pillars,
          auth:
            opts.username || opts.password || opts.loginUrl
              ? {
                  loginUrl: opts.loginUrl,
                  username: opts.username,
                  password: opts.password,
                }
              : undefined,
        });

        console.log(`\n[Web-App-Tester] Memulai pengujian otonom...`);
        console.log(`- Target URL   : ${project.targetUrl}`);
        console.log(`- AI Provider  : ${project.aiProvider}`);
        console.log(`- Browser Mode : ${project.browserMode}`);
        if (project.repoPath) {
          console.log(`- Target Repo  : ${project.repoPath} (100% Read-Only)`);
        }

        const result = await orchestrator.executeProjectRun(
          project,
          undefined,
          Number(opts.steps || 4)
        );

        console.log(`\n=== Hasil Pengujian Selesai ===`);
        console.log(`Skor Kesehatan : ${result.run.healthScore}/100`);
        console.log(`Ringkasan      : ${result.run.summary}`);
        if (result.run.performance) {
          const p = result.run.performance;
          console.log(
            `Kecepatan CWV  : Skor ${p.score}/100 (TTFB: ${p.ttfbMs}ms, FCP: ${p.fcpMs}ms, LCP: ${p.lcpMs}ms, CLS: ${p.clsScore})`
          );
        }
        console.log(`\nTotal Temuan (${result.findings.length}):`);
        for (const [i, f] of result.findings.entries()) {
          console.log(`  ${i + 1}. [${f.severity.toUpperCase()}] [${f.pillar}] ${f.title}`);
        }
        console.log(`\nFile Laporan Tersimpan:`);
        console.log(`  - Markdown : ${result.exportedPaths.markdownPath}`);
        console.log(`  - HTML     : ${result.exportedPaths.htmlPath}`);
        console.log(`  - JSON     : ${result.exportedPaths.jsonPath}`);
        if (result.run.generatedSpecPaths?.[0]) {
          console.log(`  - Spec TS  : ${result.run.generatedSpecPaths[0]}`);
        }
      } finally {
        db.close();
      }
    }
  );

program.parseAsync(process.argv);
