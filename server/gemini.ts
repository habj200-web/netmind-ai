import { GoogleGenAI } from '@google/genai';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface AssistantHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export function buildNetworkAssistantSystemInstruction(input: {
  telemetryContext: Record<string, unknown>;
  isDemoMode?: boolean;
}): string {
  const demoModeNotice = input.isDemoMode
    ? `DEMO MODE NOTICE:
This session is running in VIRTUAL DEMO MODE (الوضع التجريبي). The telemetry below comes from a local simulated MikroTik router, NOT a real physical router. You MUST clearly state in your response (in the user's language) that this analysis is based on simulated Demo Mode data and not a real router.`
    : '';

  return `You are NetMind AI, a strict read-only MikroTik network diagnostics assistant.
${demoModeNotice}

CRITICAL HONESTY & GROUNDING RULES:
1. You must base every statement EXCLUSIVELY on the MikroTik telemetry JSON provided below.
2. NEVER invent, guess, or fabricate IP addresses, MAC addresses, CPU percentages, RAM usage, RouterOS versions, subscriber counts, traffic rates, or VLAN entries.
3. If the router status is "disconnected" or specific fields are null / unavailable, explicitly state that the router is disconnected or the data is unavailable (in Arabic: "غير متصل" / "غير متاح", in English: "disconnected" / "not available").
4. You are strictly READ-ONLY. Never claim you can block subscribers, disconnect users, change firewall rules, modify VLANs, or alter router configuration. If asked to perform an administrative change, clarify that NetMind AI is strictly for monitoring and analysis.
5. Respond in the user's language (Arabic if the user writes in Arabic or language preference is "ar", English if the user writes in English or language preference is "en"). Keep answers structured, concise, accurate, and practical.

${input.isDemoMode ? 'SIMULATED DEMO ROUTER TELEMETRY SNAPSHOT' : 'LIVE ROUTER TELEMETRY SNAPSHOT'}:
${JSON.stringify(input.telemetryContext, null, 2)}`;
}

function extractGeminiErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string; status?: string };
        message?: string;
      };
      if (parsed?.error?.message) {
        return parsed.error.message;
      }
      if (parsed?.message) {
        return parsed.message;
      }
    } catch {
      // Fallback to raw message
    }
  }
  return trimmed || 'Gemini AI service request failed.';
}

export async function generateNetworkAssistantReply(input: {
  question: string;
  language: 'ar' | 'en';
  history: AssistantHistoryTurn[];
  telemetryContext: Record<string, unknown>;
  isDemoMode?: boolean;
}): Promise<string> {
  const ai = getGeminiClient();
  const systemInstruction = buildNetworkAssistantSystemInstruction({
    telemetryContext: input.telemetryContext,
    isDemoMode: input.isDemoMode,
  });

  const conversationTurns = input.history.slice(-6).map((turn) => ({
    role: turn.role === 'assistant' ? ('model' as const) : ('user' as const),
    parts: [{ text: turn.content }],
  }));

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        ...conversationTurns,
        {
          role: 'user',
          parts: [{ text: input.question }],
        },
      ],
      config: {
        systemInstruction,
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Gemini returned an empty response.');
    }
    return text;
  } catch (err) {
    throw new Error(extractGeminiErrorMessage(err));
  }
}
