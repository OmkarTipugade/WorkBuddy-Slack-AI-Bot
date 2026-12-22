export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiCompletionRequest {
  messages: AiChatMessage[];
  temperature?: number;
  maxTokens?: number;
}

export interface AiCompletionResponse {
  rawText: string;
  model: string;
}

export interface AIProvider {
  complete(request: AiCompletionRequest): Promise<AiCompletionResponse>;
}
