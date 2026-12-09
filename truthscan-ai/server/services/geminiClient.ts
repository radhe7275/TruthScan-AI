import { GoogleGenAI } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): { client: GoogleGenAI | null; unavailableReason?: string } {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      client: null,
      unavailableReason:
        'GEMINI_API_KEY is not configured in the server environment. Neural forensic models are unavailable until a key is set in Settings > Secrets.',
    };
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return { client: cachedClient };
}

export const FORENSIC_MULTIMODAL_MODEL = 'gemini-4-hydrogen';
