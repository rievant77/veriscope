import {
  type AIProvider,
  type CommandRunner,
  defaultCommandRunner,
  extractJsonFromOutput,
  resolveCliBinary,
  stripAnsi,
} from './provider.js';

export interface AgyAdapterOptions {
  model?: string;
  binaryOverride?: string;
  commandRunner?: CommandRunner;
  timeoutMs?: number;
}

export class AgyAdapter implements AIProvider {
  readonly id = 'agy' as const;
  readonly name = 'Antigravity CLI (agy)';
  private model?: string;
  private binaryOverride?: string;
  private runner: CommandRunner;
  private timeoutMs: number;

  constructor(options: AgyAdapterOptions = {}) {
    this.model =
      options.model && options.model !== 'default' ? options.model : undefined;
    this.binaryOverride = options.binaryOverride;
    this.runner = options.commandRunner ?? defaultCommandRunner;
    this.timeoutMs = options.timeoutMs ?? 90_000;
  }

  private getBinary(): string {
    if (this.binaryOverride) return this.binaryOverride;
    const resolved = resolveCliBinary('agy');
    if (!resolved) {
      throw new Error(
        'Antigravity CLI (agy) tidak ditemukan di sistem. Pastikan agy sudah terinstal dan berada di PATH.'
      );
    }
    return resolved;
  }

  async isAvailable(): Promise<boolean> {
    try {
      return Boolean(this.getBinary());
    } catch {
      return false;
    }
  }

  async generateText(prompt: string, systemPrompt?: string): Promise<string> {
    const binary = this.getBinary();
    const combinedPrompt = systemPrompt
      ? `${systemPrompt}\n\n---\n\n${prompt}`
      : prompt;

    const args: string[] = [
      '--print',
      '--disable-slash-commands',
      '--output-format',
      'text',
    ];

    if (this.model) {
      args.push('--model', this.model);
    }

    args.push(combinedPrompt);

    const result = await this.runner(binary, args, {
      timeoutMs: this.timeoutMs,
    });

    if (result.exitCode !== 0) {
      const errDetail = stripAnsi(result.stderr || result.stdout).trim();
      throw new Error(
        `Antigravity CLI (agy) exited with code ${result.exitCode}: ${errDetail || 'Unknown error'}`
      );
    }

    return stripAnsi(result.stdout).trim();
  }

  async generateStructured<T>(
    prompt: string,
    jsonSchema?: Record<string, unknown>,
    systemPrompt?: string
  ): Promise<T> {
    const binary = this.getBinary();
    const schemaInstruction =
      'CRITICAL: Return ONLY valid JSON matching the requested structure. Do not wrap in conversational prose.';
    const combinedPrompt = [systemPrompt, schemaInstruction, prompt]
      .filter(Boolean)
      .join('\n\n');

    const args: string[] = [
      '--print',
      '--disable-slash-commands',
      '--output-format',
      'json',
    ];

    if (this.model) {
      args.push('--model', this.model);
    }

    if (jsonSchema) {
      args.push('--json-schema', JSON.stringify(jsonSchema));
    }

    args.push(combinedPrompt);

    const result = await this.runner(binary, args, {
      timeoutMs: this.timeoutMs,
    });

    if (result.exitCode !== 0) {
      const errDetail = stripAnsi(result.stderr || result.stdout).trim();
      throw new Error(
        `Antigravity CLI (agy) exited with code ${result.exitCode}: ${errDetail || 'Unknown error'}`
      );
    }

    return extractJsonFromOutput<T>(result.stdout);
  }
}
