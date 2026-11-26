export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  error?: boolean;
  dataBasis?: {
    routerStatus: 'connected' | 'disconnected';
    checkedAt: string;
  };
}

export interface AssistantChatResponse {
  reply: string;
  checkedAt: string;
  routerStatus: 'connected' | 'disconnected';
  networkName: string;
}
