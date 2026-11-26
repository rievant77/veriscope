import { type AIProvider, extractJsonFromOutput } from './provider.js';

export interface CustomOpenAIApiOptions {
  baseUrl: string;
  apiKey?: string;
  model: string;
  timeoutMs?: number;
}

/**
 * Adapter for any OpenAI-Compatible Custom AI API endpoint
 * (OpenAI, OpenRouter, Groq, DeepSeek, Together, LiteLLM, vLLM, or private proxies).
 */
export class CustomOpenAIApiAdapter implements AIProvider {
  readonly id = 'custom-api' as const;
  readonly name = 'Custom API (OpenAI-Compatible)';
  private baseUrl: string;
  private apiKey?: string;
  private model: string;
  private timeoutMs: number;

  constructor(options: CustomOpenAIApiOptions) {
    this.baseUrl = (options.baseUrl || '').trim().replace(/\/+$/, '');
    this.apiKey = options.apiKey?.trim() || undefined;
    this.model =
      options.model && options.model !== 'default'
        ? options.model.trim()
        : 'gpt-4o-mini';
    this.timeoutMs = options.timeoutMs ?? 60_000;
  }

  private getCompletionsUrl(): string {
    if (!this.baseUrl) {
      throw new Error(
        'Base URL Custom API belum diatur. Masukkan endpoint OpenAI-compatible (contoh: https://api.openai.com/v1).'
      );
    }
    if (/\/chat\/completions$/i.test(this.baseUrl)) {
      return this.baseUrl;
    }
    return `${this.baseUrl}/chat/completions`;
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }
    return headers;
  }

  async isAvailable(): Promise<boolean> {
    return Boolean(this.baseUrl);
  }

  async testConnection(): Promise<{
    ok: boolean;
    message: string;
    modelUsed: string;
    latencyMs: number;
  }> {
    const start = Date.now();
    try {
      const reply = await this.generateText(
        'Reply with the single word: OK',
        'You are a connectivity health probe.'
      );
      return {
        ok: true,
        message: `Koneksi berhasil (${Date.now() - start}ms). Respons: "${reply.slice(0, 60)}"`,
        modelUsed: this.model,
        latencyMs: Date.now() - start,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
        modelUsed: this.model,
        latencyMs: Date.now() - start,
      };
    }
  }

  async generateText(prompt: string, systemPrompt?: string): Promise<string> {
    const endpoint = this.getCompletionsUrl();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: this.buildHeaders(),
      signal: AbortSignal.timeout(this.timeoutMs),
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
      const bodyText = await res.text().catch(() => '');
      throw new Error(
        `Custom API HTTP ${res.status} (${endpoint}): ${bodyText.slice(0, 260) || res.statusText}`
      );
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };

    if (data.error?.message) {
      throw new Error(`Custom API Error: ${data.error.message}`);
    }

    return data.choices?.[0]?.message?.content?.trim() ?? '';
  }

  async generateStructured<T>(
    prompt: string,
    _jsonSchema?: Record<string, unknown>,
    systemPrompt?: string
  ): Promise<T> {
    const raw = await this.generateText(
      `${prompt}\n\nIMPORTANT: Respond ONLY with valid JSON.`,
      systemPrompt
    );
    return extractJsonFromOutput<T>(raw);
  }
}
