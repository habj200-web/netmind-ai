import type { Language } from '../i18n/translations';
import { simulateAssistantReply } from '../mock/mockAssistant';
import type { AssistantChatResponse, AssistantMessage } from '../types/assistant';
import {
  ApiRequestError,
  requestJson,
  simulateLatency,
  type ApiRequestOptions,
} from './apiClient';

type AssistantRequest = {
  networkId: string;
  message: string;
  language: Language;
  history: AssistantMessage[];
};

type ApiRequester = <T>(path: string, options?: ApiRequestOptions) => Promise<T>;

const MAX_MESSAGE_LENGTH = 4000;
const MAX_HISTORY_LENGTH = 20;

export function createAssistantService(
  mode: 'mock' | 'real',
  request: ApiRequester = requestJson
): (input: AssistantRequest) => Promise<AssistantChatResponse> {
  return async (input) => {
    const validated = validateAssistantRequest(input);
    if (mode === 'real') {
      const response: unknown = await request(
        `/api/networks/${encodeURIComponent(validated.networkId)}/assistant/chat`,
        {
          method: 'POST',
          body: {
            message: validated.message,
            language: validated.language,
            history: validated.history,
          },
        }
      );
      if (!isAssistantResponse(response)) {
        throw new ApiRequestError(
          'The API returned an invalid assistant response.',
          502,
          'INVALID_API_RESPONSE'
        );
      }
      return {
        reply: response.reply,
        checkedAt: response.checkedAt,
        routerStatus: response.routerStatus,
        networkName: response.networkName,
      };
    }

    await simulateLatency(420);
    try {
      return simulateAssistantReply({
        networkId: validated.networkId,
        message: validated.message,
        language: validated.language,
      });
    } catch (error) {
      throw new ApiRequestError(
        error instanceof Error ? error.message : 'Failed to simulate assistant reply.',
        404,
        'GENERIC'
      );
    }
  };
}

function validateAssistantRequest(input: AssistantRequest): {
  networkId: string;
  message: string;
  language: Language;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
} {
  if (
    typeof input !== 'object' ||
    input === null ||
    typeof input.networkId !== 'string' ||
    !input.networkId.trim()
  ) {
    throw new ApiRequestError('A network must be selected.', 400, 'INVALID_INPUT');
  }

  if (
    typeof input.message !== 'string' ||
    !input.message.trim() ||
    input.message.length > MAX_MESSAGE_LENGTH
  ) {
    throw new ApiRequestError(
      'Enter a message of 1 to 4000 characters.',
      400,
      'INVALID_INPUT'
    );
  }

  if (input.language !== 'ar' && input.language !== 'en') {
    throw new ApiRequestError('The selected language is invalid.', 400, 'INVALID_INPUT');
  }

  if (!Array.isArray(input.history)) {
    throw new ApiRequestError('Conversation history is invalid.', 400, 'INVALID_INPUT');
  }

  const history = input.history.slice(-MAX_HISTORY_LENGTH).map((message) => {
    if (
      typeof message !== 'object' ||
      message === null ||
      (message.role !== 'user' && message.role !== 'assistant') ||
      typeof message.content !== 'string' ||
      message.content.length > MAX_MESSAGE_LENGTH
    ) {
      throw new ApiRequestError(
        'Conversation history is invalid.',
        400,
        'INVALID_INPUT'
      );
    }
    return { role: message.role, content: message.content };
  });

  return {
    networkId: input.networkId.trim(),
    message: input.message.trim(),
    language: input.language,
    history,
  };
}

function isAssistantResponse(value: unknown): value is AssistantChatResponse {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const response = value as Record<string, unknown>;
  return (
    typeof response.reply === 'string' &&
    response.reply.trim().length > 0 &&
    typeof response.checkedAt === 'string' &&
    response.checkedAt.length > 0 &&
    (response.routerStatus === 'connected' ||
      response.routerStatus === 'disconnected') &&
    typeof response.networkName === 'string'
  );
}

const appMode = import.meta.env?.VITE_APP_MODE === 'real' ? 'real' : 'mock';
const sendMessage = createAssistantService(appMode);

export function sendAssistantMessage(input: AssistantRequest): Promise<AssistantChatResponse> {
  return sendMessage(input);
}
