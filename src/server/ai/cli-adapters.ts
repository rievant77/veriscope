import type { AIProviderType } from '../../shared/types.js';
import {
  type AIProvider,
  type CommandRunner,
  defaultCommandRunner,
  extractJsonFromOutput,
  resolveCliBinary,
  stripAnsi,
} from './provider.js';

export class GenericCliAdapter implements AIProvider {
  readonly id: AIProviderType;
  readonly name: string;
  private model?: string;
  private runner: CommandRunner;

  constructor(
    id: 'claude' | 'gemini' | 'codex',
    options: { model?: string; commandRunner?: CommandRunner } = {}
  ) {
    this.id = id;
    this.name = `${id.toUpperCase()} CLI`;
    this.model =
      options.model && options.model !== 'default' ? options.model : undefined;
    this.runner = options.commandRunner ?? defaultCommandRunner;
  }

  async isAvailable(): Promise<boolean> {
    return Boolean(resolveCliBinary(this.id));
  }

  async generateText(prompt: string, systemPrompt?: string): Promise<string> {
    const binary = resolveCliBinary(this.id) ?? this.id;
    const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${prompt}` : prompt;
    const args: string[] = ['-p', fullPrompt];
    if (this.model) {
      args.push('--model', this.model);
    }

    const res = await this.runner(binary, args, { timeoutMs: 90_000 });
    if (res.exitCode !== 0) {
      throw new Error(
        `${this.name} exited with code ${res.exitCode}: ${stripAnsi(res.stderr || res.stdout)}`
      );
    }
    return stripAnsi(res.stdout).trim();
  }

  async generateStructured<T>(
    prompt: string,
    _jsonSchema?: Record<string, unknown>,
    systemPrompt?: string
  ): Promise<T> {
    const raw = await this.generateText(
      `${prompt}\n\nRespond ONLY with a valid JSON object.`,
      systemPrompt
    );
    return extractJsonFromOutput<T>(raw);
  }
}
