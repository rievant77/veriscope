import { describe, it, expect } from 'vitest';
import http from 'node:http';
import {
  extractJsonFromOutput,
  detectInstalledProviders,
  createAIProvider,
} from '../src/server/ai/provider.js';
import { AgyAdapter } from '../src/server/ai/agy-adapter.js';
import { CustomOpenAIApiAdapter } from '../src/server/ai/custom-api-adapter.js';

describe('Multi-CLI & Local AI Adapter Layer', () => {
  it('extracts structured JSON from noisy CLI output with ANSI codes and markdown fences', () => {
    const noisyOutput = `\u001b[33mWarning: experimental flag enabled\u001b[0m
Loading session...
\`\`\`json
{
  "thought": "Clicking login submit button",
  "action": {
    "type": "click",
    "ref": "wat-3",
    "description": "Click Login"
  }
}
\`\`\`
Done.`;

    const parsed = extractJsonFromOutput<{ thought: string; action: { type: string; ref: string } }>(noisyOutput);
    expect(parsed.thought).toBe('Clicking login submit button');
    expect(parsed.action.type).toBe('click');
    expect(parsed.action.ref).toBe('wat-3');
  });

  it('extracts JSON when wrapped in a CLI envelope like {"response": "..."} or {"result": "..."}', () => {
    const envelopeOutput = JSON.stringify({
      result: 'Here is the plan:\n{"projectOverview":"Shop App","features":[]}',
    });
    const parsed = extractJsonFromOutput<{ projectOverview: string; features: unknown[] }>(envelopeOutput);
    expect(parsed.projectOverview).toBe('Shop App');
    expect(Array.isArray(parsed.features)).toBe(true);
  });

  it('constructs AgyAdapter command arguments inheriting CLI authentication and parses response', async () => {
    let capturedBinary = '';
    let capturedArgs: string[] = [];

    const mockRunner = async (binary: string, args: string[]) => {
      capturedBinary = binary;
      capturedArgs = args;
      return {
        stdout: JSON.stringify({ status: 'ok', steps: ['open page', 'verify title'] }),
        stderr: '',
        exitCode: 0,
      };
    };

    const adapter = new AgyAdapter({
      model: 'gemini-2.5-pro',
      binaryOverride: 'agy',
      commandRunner: mockRunner,
    });

    const res = await adapter.generateStructured<{ status: string; steps: string[] }>(
      'Create a 2-step smoke test plan',
      { type: 'object', properties: { status: { type: 'string' } } }
    );

    expect(capturedBinary).toBe('agy');
    expect(capturedArgs).toContain('--disable-slash-commands');
    expect(capturedArgs).toContain('--model');
    expect(capturedArgs).toContain('gemini-2.5-pro');
    // Crucial regression check: --print must carry the prompt via --print=<prompt>, never bare --print before another flag
    expect(capturedArgs).not.toContain('--print');
    expect(
      capturedArgs.some(
        (arg) =>
          arg.startsWith('--print=') &&
          arg.includes('Create a 2-step smoke test plan')
      )
    ).toBe(true);
    expect(res.status).toBe('ok');
    expect(res.steps).toEqual(['open page', 'verify title']);
  });

  it('caps oversized prompts in AgyAdapter so Windows CLI argument limits are never exceeded', async () => {
    let capturedPromptArg = '';
    const adapter = new AgyAdapter({
      binaryOverride: 'agy',
      commandRunner: async (_bin, args) => {
        capturedPromptArg = args.find((a) => a.startsWith('--print=')) || '';
        return {
          stdout: JSON.stringify({ response: '{"ok":true}' }),
          stderr: '',
          exitCode: 0,
        };
      },
    });

    const hugePrompt = 'A'.repeat(60_000);
    const res = await adapter.generateStructured<{ ok: boolean }>(hugePrompt);
    expect(res.ok).toBe(true);
    expect(capturedPromptArg.startsWith('--print=')).toBe(true);
    expect(capturedPromptArg.length).toBeGreaterThan(100);
    expect(capturedPromptArg.length).toBeLessThan(24_000);
  });

  it('handles non-zero CLI exit codes with a clear diagnostic error', async () => {
    const adapter = new AgyAdapter({
      binaryOverride: 'agy',
      commandRunner: async () => ({
        stdout: '',
        stderr: 'Error: Not authenticated. Run agy to sign in.',
        exitCode: 1,
      }),
    });

    await expect(
      adapter.generateText('Hello')
    ).rejects.toThrow(/Not authenticated/);
  });

  it('detects installed providers on the host system with agy as the default provider', async () => {
    const providers = await detectInstalledProviders();
    expect(providers.length).toBeGreaterThanOrEqual(4);
    const agy = providers.find((p) => p.id === 'agy');
    expect(agy).toBeDefined();
    expect(agy?.isDefault).toBe(true);
    expect(agy?.available).toBe(true);

    const instance = createAIProvider('agy');
    expect(instance.id).toBe('agy');

    const customProviderInfo = providers.find((p) => p.id === 'custom-api');
    expect(customProviderInfo).toBeDefined();
    expect(customProviderInfo?.available).toBe(true);
  });

  it('calls a Custom OpenAI-Compatible API endpoint with Bearer API key and parses structured JSON', async () => {
    let receivedAuth = '';
    let receivedModel = '';

    const mockServer = http.createServer((req, res) => {
      if (req.url === '/v1/chat/completions' && req.method === 'POST') {
        receivedAuth = String(req.headers.authorization || '');
        let rawBody = '';
        req.on('data', (c) => (rawBody += c));
        req.on('end', () => {
          const parsed = JSON.parse(rawBody) as { model?: string };
          receivedModel = parsed.model || '';
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: '```json\n{"thought":"Check custom API","ok":true}\n```',
                  },
                },
              ],
            })
          );
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = mockServer.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}/v1`;

    try {
      const adapter = new CustomOpenAIApiAdapter({
        baseUrl,
        apiKey: 'sk-test-custom-key-999',
        model: 'gpt-4o-mini',
      });

      const result = await adapter.generateStructured<{ thought: string; ok: boolean }>(
        'Return test JSON'
      );

      expect(receivedAuth).toBe('Bearer sk-test-custom-key-999');
      expect(receivedModel).toBe('gpt-4o-mini');
      expect(result.thought).toBe('Check custom API');
      expect(result.ok).toBe(true);
    } finally {
      await new Promise<void>((resolve) => mockServer.close(() => resolve()));
    }
  });
});
