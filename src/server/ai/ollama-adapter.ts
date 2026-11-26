import type { AIProviderType } from '../../shared/types.js';
import { type AIProvider, extractJsonFromOutput } from './provider.js';

export class OllamaAdapter implements AIProvider {
  readonly id: AIProviderType;
  readonly name: string;
  private model: string;
  private baseUrl: string;

  constructor(
    id: 'ollama' | 'lmstudio',
    options: { model: string; baseUrl: string }
  ) {
    this.id = id;
    this.name = id === 'ollama' ? 'Ollama Local LLM' : 'LM Studio Local LLM';
    this.model = options.model;
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
  }

  async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(2500),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async generateText(prompt: string, systemPrompt?: string): Promise<string> {
    if (this.id === 'lmstudio' || this.baseUrl.endsWith('/v1')) {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          messages: [
            ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
            { role: 'user', content: prompt },
          ],
          temperature: 0.2,
        }),
      });
      if (!res.ok) {
        throw new Error(`Local LLM HTTP ${res.status}: ${await res.text()}`);
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content ?? '';
    }

    const res = await fetch(`${this.baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        system: systemPrompt,
        prompt,
        stream: false,
      }),
    });

    if (!res.ok) {
      throw new Error(`Ollama HTTP ${res.status}: ${await res.text()}`);
    }
    const data = (await res.json()) as { response?: string };
    return data.response ?? '';
  }

  async generateStructured<T>(
    prompt: string,
    _jsonSchema?: Record<string, unknown>,
    systemPrompt?: string
  ): Promise<T> {
    const raw = await this.generateText(
      `${prompt}\n\nIMPORTANT: Return ONLY valid JSON.`,
      systemPrompt
    );
    return extractJsonFromOutput<T>(raw);
  }
}
