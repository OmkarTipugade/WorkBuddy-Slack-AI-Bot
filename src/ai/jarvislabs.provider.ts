import type {
  AIProvider,
  AiCompletionRequest,
  AiCompletionResponse,
} from './provider.interface.js';

export interface JarvisLabsProviderConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs?: number;
  maxRetries?: number;
}

export class JarvisLabsProvider implements AIProvider {
  private readonly apiKey: string;
  private readonly endpoint: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;

  constructor(config: JarvisLabsProviderConfig) {
    this.apiKey = config.apiKey;
    const trimmed = config.baseUrl.replace(/\/+$/, '');
    this.endpoint = `${trimmed}/chat/completions`;
    this.model = config.model;
    this.timeoutMs = config.timeoutMs ?? 15_000;
    this.maxRetries = config.maxRetries ?? 1;
  }

  async complete(request: AiCompletionRequest): Promise<AiCompletionResponse> {
    const body = JSON.stringify({
      model: this.model,
      messages: request.messages,
      temperature: request.temperature ?? 0.3,
      max_tokens: request.maxTokens ?? 512,
    });

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const res = await fetch(this.endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${this.apiKey}`,
          },
          body,
          signal: controller.signal,
        });

        if (res.status === 429 || res.status >= 500) {
          lastError = new Error(`AI provider HTTP ${res.status}`);
          if (attempt < this.maxRetries) continue;
          throw lastError;
        }

        if (!res.ok) {
          throw new Error(`AI provider rejected request with HTTP ${res.status}`);
        }

        const data = (await res.json()) as {
          model?: string;
          choices?: Array<{ message?: { content?: string | null } }>;
        };
        const rawText = data.choices?.[0]?.message?.content ?? '';
        if (!rawText) {
          throw new Error('AI provider returned empty content');
        }
        return {
          rawText,
          model: data.model ?? this.model,
        };
      } catch (err) {
        lastError = err;
        if (attempt >= this.maxRetries) break;
      } finally {
        clearTimeout(timer);
      }
    }

    throw lastError instanceof Error ? lastError : new Error('AI provider call failed');
  }
}
