import type { ResolvedAiCredentials } from './envLoader.js';

export type AiProviderChoice = 'auto' | 'gemini' | 'groq';

export interface StructuredAiRequest {
  provider: AiProviderChoice;
  creds: ResolvedAiCredentials;
  systemPrompt: string;
  userPrompt: string;
  imageDataUrl?: string;
  secondaryImageDataUrl?: string;
  preferOrder?: Array<'gemini' | 'groq'>;
}

export interface StructuredAiResult<T> {
  data: T;
  usedProvider: 'gemini' | 'groq';
  model: string;
}

function stripJsonFences(text: string): string {
  const withoutThink = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const trimmed = withoutThink.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const m = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

export async function callGeminiJson<T>(opts: {
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  imageDataUrl?: string;
  secondaryImageDataUrl?: string;
}): Promise<{ data: T; model: string }> {
  const models = [
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash',
    'gemini-flash-lite-latest',
    'gemini-flash-latest',
  ];
  const parts: Array<Record<string, unknown>> = [
    { text: `${opts.systemPrompt}\n\n${opts.userPrompt}` },
  ];

  for (const img of [opts.imageDataUrl, opts.secondaryImageDataUrl]) {
    if (!img) continue;
    const parsed = parseDataUrl(img);
    if (parsed) {
      parts.push({
        inlineData: {
          mimeType: parsed.mimeType,
          data: parsed.data,
        },
      });
    }
  }

  let lastError = 'Gemini request failed';
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      opts.apiKey
    )}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.2,
        },
      }),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      lastError = errBody.error?.message || `Gemini HTTP ${res.status}`;
      // Retry with next fallback model on missing model, rate limits, or temporary demand spikes
      if (
        res.status === 404 ||
        res.status === 429 ||
        res.status === 500 ||
        res.status === 502 ||
        res.status === 503 ||
        res.status === 504
      ) {
        continue;
      }
      throw new Error(lastError);
    }

    const payload = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const jsonText = stripJsonFences(rawText);
    try {
      return { data: JSON.parse(jsonText) as T, model };
    } catch (parseErr) {
      lastError =
        parseErr instanceof Error ? parseErr.message : 'Invalid JSON from Gemini';
      continue;
    }
  }

  throw new Error(lastError);
}

export async function callGroqJson<T>(opts: {
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  imageDataUrl?: string;
  secondaryImageDataUrl?: string;
}): Promise<{ data: T; model: string }> {
  const models = opts.imageDataUrl
    ? [
        'qwen/qwen3.8-27b',
        'meta-llama/llama-4-scout-17b-16e-instruct',
        'meta-llama/llama-4-maverick-17b-128e-instruct',
      ]
    : [
        'openai/gpt-oss-120b',
        'qwen/qwen3.8-27b',
        'openai/gpt-oss-20b',
        'llama-3.3-70b-versatile',
        'llama-3.1-8b-instant',
      ];

  const userContent: unknown = opts.imageDataUrl
    ? [
        { type: 'text', text: opts.userPrompt },
        { type: 'image_url', image_url: { url: opts.imageDataUrl } },
        ...(opts.secondaryImageDataUrl
          ? [
              {
                type: 'image_url',
                image_url: { url: opts.secondaryImageDataUrl },
              },
            ]
          : []),
      ]
    : opts.userPrompt;

  let lastError = 'Groq request failed';
  for (const model of models) {
    const body: Record<string, unknown> = {
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: `${opts.systemPrompt}\nReturn ONLY valid JSON.` },
        { role: 'user', content: userContent },
      ],
    };

    if (!opts.imageDataUrl) {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${opts.apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      lastError = errBody.error?.message || `Groq HTTP ${res.status}`;
      const modelMissing =
        res.status === 404 ||
        res.status === 429 ||
        res.status >= 500 ||
        /does not exist|do not have access|decommissioned|not found|not supported|image|vision|content must be a string/i.test(
          lastError
        );
      if (modelMissing) {
        continue;
      }
      throw new Error(lastError);
    }

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawText = payload.choices?.[0]?.message?.content ?? '';
    const jsonText = stripJsonFences(rawText);
    try {
      return { data: JSON.parse(jsonText) as T, model };
    } catch (parseErr) {
      lastError =
        parseErr instanceof Error ? parseErr.message : 'Invalid JSON from Groq';
      continue;
    }
  }

  throw new Error(lastError);
}

export async function invokeStructuredAi<T>(
  req: StructuredAiRequest
): Promise<StructuredAiResult<T>> {
  const order: Array<'gemini' | 'groq'> =
    req.preferOrder ??
    (req.provider === 'gemini'
      ? ['gemini', 'groq']
      : req.provider === 'groq'
        ? ['groq', 'gemini']
        : ['gemini', 'groq']);

  // When a specific provider is explicitly requested, only use that provider unless in 'auto'.
  const candidates =
    req.provider === 'auto'
      ? order
      : ([req.provider] as Array<'gemini' | 'groq'>);

  const errors: string[] = [];

  for (const p of candidates) {
    if (p === 'gemini' && req.creds.geminiKey) {
      try {
        const res = await callGeminiJson<T>({
          apiKey: req.creds.geminiKey,
          systemPrompt: req.systemPrompt,
          userPrompt: req.userPrompt,
          imageDataUrl: req.imageDataUrl,
          secondaryImageDataUrl: req.secondaryImageDataUrl,
        });
        return { data: res.data, usedProvider: 'gemini', model: res.model };
      } catch (err) {
        errors.push(
          `Gemini: ${err instanceof Error ? err.message : 'failed'}`
        );
      }
    } else if (p === 'groq' && req.creds.groqKey) {
      try {
        const res = await callGroqJson<T>({
          apiKey: req.creds.groqKey,
          systemPrompt: req.systemPrompt,
          userPrompt: req.userPrompt,
          imageDataUrl: req.imageDataUrl,
          secondaryImageDataUrl: req.secondaryImageDataUrl,
        });
        return { data: res.data, usedProvider: 'groq', model: res.model };
      } catch (err) {
        errors.push(`Groq: ${err instanceof Error ? err.message : 'failed'}`);
      }
    }
  }

  if (errors.length === 0) {
    throw new Error('NO_API_KEY_CONFIGURED');
  }
  throw new Error(errors.join(' | '));
}
