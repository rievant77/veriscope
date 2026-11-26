import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { AIProviderType, AIProviderStatus } from '../../shared/types.js';
import { AgyAdapter } from './agy-adapter.js';
import { GenericCliAdapter } from './cli-adapters.js';
import { OllamaAdapter } from './ollama-adapter.js';
import { CustomOpenAIApiAdapter } from './custom-api-adapter.js';

export interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export type CommandRunner = (
  binary: string,
  args: string[],
  options?: { timeoutMs?: number; stdin?: string }
) => Promise<CommandResult>;

export interface AIProvider {
  readonly id: AIProviderType;
  readonly name: string;
  isAvailable(): Promise<boolean>;
  generateText(prompt: string, systemPrompt?: string): Promise<string>;
  generateStructured<T>(
    prompt: string,
    jsonSchema?: Record<string, unknown>,
    systemPrompt?: string
  ): Promise<T>;
}

// Strip ANSI escape sequences
export function stripAnsi(input: string): string {
  // eslint-disable-next-line no-control-regex
  return input.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '');
}

/**
 * Extracts a JSON object or array from potentially noisy CLI stdout
 * (which may include ANSI codes, markdown fences, or outer CLI JSON envelopes).
 */
export function extractJsonFromOutput<T = unknown>(rawOutput: string): T {
  const cleaned = stripAnsi(rawOutput).trim();
  if (!cleaned) {
    throw new Error('Empty output received from AI CLI');
  }

  // 1. Try direct JSON parse first
  try {
    const direct = JSON.parse(cleaned);
    if (
      direct &&
      typeof direct === 'object' &&
      !Array.isArray(direct) &&
      (typeof direct.result === 'string' ||
        typeof direct.response === 'string' ||
        typeof direct.content === 'string' ||
        typeof direct.text === 'string')
    ) {
      const innerStr =
        direct.result ?? direct.response ?? direct.content ?? direct.text;
      try {
        return extractJsonFromOutput<T>(String(innerStr));
      } catch {
        return direct as T;
      }
    }
    return direct as T;
  } catch {
    // Continue to fenced or balanced extraction
  }

  // 2. Try extracting from ```json ... ``` or ``` ... ``` markdown blocks
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim()) as T;
    } catch {
      // Continue
    }
  }

  // 3. Find first balanced {...} or [...] block
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = cleaned.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(candidate) as T;
    } catch {
      // Continue
    }
  }

  const firstBracket = cleaned.indexOf('[');
  const lastBracket = cleaned.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    const candidate = cleaned.slice(firstBracket, lastBracket + 1);
    try {
      return JSON.parse(candidate) as T;
    } catch {
      // Continue
    }
  }

  throw new Error(
    `Failed to parse structured JSON from AI output. Raw snippet: ${cleaned.slice(0, 250)}`
  );
}

/**
 * Resolves a CLI binary on Windows / Unix by scanning known installation locations and PATH.
 */
export function resolveCliBinary(commandName: string): string | null {
  const isWin = process.platform === 'win32';
  const home = os.homedir();

  if (commandName === 'agy' && isWin) {
    const standardAgy = path.join(home, 'AppData', 'Local', 'agy', 'bin', 'agy.exe');
    if (fs.existsSync(standardAgy)) {
      return standardAgy;
    }
  }

  const pathEnv = process.env.PATH || process.env.Path || '';
  const pathDirs = pathEnv.split(path.delimiter).filter(Boolean);
  const extensions = isWin ? ['.exe', '.cmd', '.bat', ''] : [''];

  for (const dir of pathDirs) {
    for (const ext of extensions) {
      const candidate = path.join(dir, `${commandName}${ext}`);
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch {
        // Ignore inaccessible directories
      }
    }
  }

  return null;
}

export const defaultCommandRunner: CommandRunner = (
  binary,
  args,
  options = {}
) => {
  const timeoutMs = options.timeoutMs ?? 90_000;
  const isCmdOrBat =
    process.platform === 'win32' && /\.(cmd|bat)$/i.test(binary);

  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, {
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
      shell: isCmdOrBat,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill();
        reject(new Error(`AI CLI command timed out after ${timeoutMs}ms (${binary})`));
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        resolve({
          stdout,
          stderr,
          exitCode: code ?? 1,
        });
      }
    });

    if (options.stdin) {
      child.stdin.write(options.stdin);
    }
    child.stdin.end();
  });
};

export async function detectInstalledProviders(): Promise<AIProviderStatus[]> {
  const agyPath = resolveCliBinary('agy');
  const agySettingsPath = path.join(os.homedir(), '.gemini', 'antigravity-cli', 'settings.json');
  const agyAuthExists = Boolean(agyPath) && (fs.existsSync(agySettingsPath) || fs.existsSync(path.join(os.homedir(), '.gemini')));

  const claudePath = resolveCliBinary('claude');
  const geminiPath = resolveCliBinary('gemini');
  const codexPath = resolveCliBinary('codex');
  const ollamaPath = resolveCliBinary('ollama');

  const results: AIProviderStatus[] = [
    {
      id: 'agy',
      name: 'Antigravity CLI (agy)',
      available: Boolean(agyPath),
      binaryPathOrUrl: agyPath ?? undefined,
      authenticated: agyAuthExists,
      details: agyPath
        ? `Terdeteksi di ${agyPath} (mengikuti sesi login CLI yang aktif)`
        : 'Belum terinstal di PATH',
      isDefault: true,
    },
    {
      id: 'claude',
      name: 'Claude Code CLI (claude)',
      available: Boolean(claudePath),
      binaryPathOrUrl: claudePath ?? undefined,
      authenticated: Boolean(claudePath),
      details: claudePath ? `Terdeteksi di ${claudePath}` : 'Tidak ditemukan di PATH',
    },
    {
      id: 'gemini',
      name: 'Gemini CLI (gemini)',
      available: Boolean(geminiPath),
      binaryPathOrUrl: geminiPath ?? undefined,
      authenticated: Boolean(geminiPath),
      details: geminiPath ? `Terdeteksi di ${geminiPath}` : 'Tidak ditemukan di PATH',
    },
    {
      id: 'codex',
      name: 'OpenAI Codex CLI (codex)',
      available: Boolean(codexPath),
      binaryPathOrUrl: codexPath ?? undefined,
      authenticated: Boolean(codexPath),
      details: codexPath ? `Terdeteksi di ${codexPath}` : 'Tidak ditemukan di PATH',
    },
    {
      id: 'ollama',
      name: 'Ollama (Local LLM Server)',
      available: Boolean(ollamaPath),
      binaryPathOrUrl: 'http://127.0.0.1:11434',
      authenticated: true,
      details: ollamaPath
        ? `Binary terdeteksi (${ollamaPath}) • Endpoint: http://127.0.0.1:11434`
        : 'Endpoint HTTP lokal: http://127.0.0.1:11434',
    },
    {
      id: 'lmstudio',
      name: 'LM Studio (OpenAI-Compatible Local Server)',
      available: true,
      binaryPathOrUrl: 'http://127.0.0.1:1234/v1',
      authenticated: true,
      details: 'Endpoint HTTP lokal: http://127.0.0.1:1234/v1',
    },
    {
      id: 'custom-api',
      name: 'Custom API (OpenAI-Compatible)',
      available: true,
      binaryPathOrUrl: 'Custom Base URL + API Key',
      authenticated: true,
      details:
        'Mendukung OpenAI, OpenRouter, Groq, DeepSeek, LiteLLM, vLLM, atau proxy OpenAI-compatible kustom',
    },
  ];

  return results;
}

export function createAIProvider(
  type: AIProviderType,
  options?: {
    model?: string;
    baseUrl?: string;
    apiKey?: string;
    commandRunner?: CommandRunner;
  }
): AIProvider {
  switch (type) {
    case 'agy':
      return new AgyAdapter({
        model: options?.model,
        commandRunner: options?.commandRunner,
      });
    case 'claude':
    case 'gemini':
    case 'codex':
      return new GenericCliAdapter(type, {
        model: options?.model,
        commandRunner: options?.commandRunner,
      });
    case 'ollama':
      return new OllamaAdapter('ollama', {
        model: options?.model || 'qwen2.5-coder:7b',
        baseUrl: options?.baseUrl || 'http://127.0.0.1:11434',
      });
    case 'lmstudio':
      return new OllamaAdapter('lmstudio', {
        model: options?.model || 'local-model',
        baseUrl: options?.baseUrl || 'http://127.0.0.1:1234/v1',
      });
    case 'custom-api':
      return new CustomOpenAIApiAdapter({
        baseUrl: options?.baseUrl || '',
        apiKey: options?.apiKey,
        model: options?.model || 'gpt-4o-mini',
      });
    default:
      return new AgyAdapter({
        model: options?.model,
        commandRunner: options?.commandRunner,
      });
  }
}
