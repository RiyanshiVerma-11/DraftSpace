import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingHttpHeaders } from 'node:http';

export interface ResolvedAiCredentials {
  geminiKey?: string;
  groqKey?: string;
  geminiSource: 'header' | 'env' | 'none';
  groqSource: 'header' | 'env' | 'none';
}

function parseDotEnvFile(filePath: string): Record<string, string> {
  const vars: Record<string, string> = {};
  try {
    if (!fs.existsSync(filePath)) return vars;
    const raw = fs.readFileSync(filePath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const k = trimmed.slice(0, eq).trim();
      let v = trimmed.slice(eq + 1).trim();
      if (
        (v.startsWith('"') && v.endsWith('"')) ||
        (v.startsWith("'") && v.endsWith("'"))
      ) {
        v = v.slice(1, -1);
      }
      if (v) vars[k] = v;
    }
  } catch {
    // Ignore unreadable paths (e.g. sandboxed home directories)
  }
  return vars;
}

function loadMergedEnvVars(): Record<string, string> {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), 'server/.env'),
    path.resolve(process.cwd(), '../.env'),
    path.join(os.homedir(), '.env'),
  ];

  const merged: Record<string, string> = {};
  // Load reverse-priority first so workspace server/.env overrides home .env
  for (let i = candidates.length - 1; i >= 0; i--) {
    Object.assign(merged, parseDotEnvFile(candidates[i]));
  }
  return merged;
}

function headerStr(
  headers: IncomingHttpHeaders | undefined,
  name: string
): string | undefined {
  if (!headers) return undefined;
  const val = headers[name.toLowerCase()];
  const raw = Array.isArray(val) ? val[0] : val;
  const trimmed = raw?.trim();
  return trimmed && trimmed.length >= 10 ? trimmed : undefined;
}

export function resolveAiCredentials(
  headers?: IncomingHttpHeaders
): ResolvedAiCredentials {
  const fileEnv = loadMergedEnvVars();
  const envGemini =
    process.env.GEMINI_API_KEY?.trim() || fileEnv.GEMINI_API_KEY?.trim();
  const envGroq =
    process.env.GROQ_API_KEY?.trim() || fileEnv.GROQ_API_KEY?.trim();

  const hdrGemini = headerStr(headers, 'x-gemini-api-key');
  const hdrGroq = headerStr(headers, 'x-groq-api-key');

  const geminiKey = hdrGemini || envGemini || undefined;
  const groqKey = hdrGroq || envGroq || undefined;

  return {
    geminiKey,
    groqKey,
    geminiSource: hdrGemini ? 'header' : envGemini ? 'env' : 'none',
    groqSource: hdrGroq ? 'header' : envGroq ? 'env' : 'none',
  };
}
