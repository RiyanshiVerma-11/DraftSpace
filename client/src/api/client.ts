import type { FloorPlanProject, ProjectConfig, UserProfile } from '../types/floorplan.ts';

const TOKEN_KEY = 'draftspace_auth_token';
const GEMINI_SESSION_KEY = 'draftspace_gemini_key';
const GROQ_SESSION_KEY = 'draftspace_groq_key';

export function getSessionAiKeys(): { geminiKey: string; groqKey: string } {
  if (typeof window === 'undefined') return { geminiKey: '', groqKey: '' };
  return {
    geminiKey: sessionStorage.getItem(GEMINI_SESSION_KEY) ?? '',
    groqKey: sessionStorage.getItem(GROQ_SESSION_KEY) ?? '',
  };
}

export function setSessionAiKeys(keys: {
  geminiKey?: string;
  groqKey?: string;
}): void {
  if (typeof window === 'undefined') return;
  if (keys.geminiKey !== undefined) {
    const k = keys.geminiKey.trim();
    if (k) sessionStorage.setItem(GEMINI_SESSION_KEY, k);
    else sessionStorage.removeItem(GEMINI_SESSION_KEY);
  }
  if (keys.groqKey !== undefined) {
    const k = keys.groqKey.trim();
    if (k) sessionStorage.setItem(GROQ_SESSION_KEY, k);
    else sessionStorage.removeItem(GROQ_SESSION_KEY);
  }
}

export function getAiHeaders(): Record<string, string> {
  const { geminiKey, groqKey } = getSessionAiKeys();
  const h: Record<string, string> = {};
  if (geminiKey) h['X-Gemini-Api-Key'] = geminiKey;
  if (groqKey) h['X-Groq-Api-Key'] = groqKey;
  return h;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

const API_BASE = `${
  ((import.meta as { env?: Record<string, string> }).env?.VITE_API_URL ?? '')
    .trim()
    .replace(/\/+$/, '')
}/api`;

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const authApi = {
  register(payload: { name: string; email: string; password: string }) {
    return request<{ token: string; user: UserProfile }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  login(payload: { email: string; password: string }) {
    return request<{ token: string; user: UserProfile }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  demoLogin() {
    return request<{ token: string; user: UserProfile }>('/auth/demo', {
      method: 'POST',
    });
  },
  me() {
    return request<{ user: UserProfile }>('/auth/me');
  },
  logout() {
    return request<{ ok: boolean }>('/auth/logout', { method: 'POST' });
  },
};

export const projectsApi = {
  list() {
    return request<{ projects: FloorPlanProject[] }>('/projects');
  },
  get(id: string) {
    return request<{ project: FloorPlanProject }>(`/projects/${id}`);
  },
  create(payload: {
    name: string;
    config: ProjectConfig;
    walls: FloorPlanProject['walls'];
    openings?: FloorPlanProject['openings'];
    rooms?: FloorPlanProject['rooms'];
    furniture?: FloorPlanProject['furniture'];
    pillars?: FloorPlanProject['pillars'];
    underlay?: FloorPlanProject['underlay'];
    mepItems?: FloorPlanProject['mepItems'];
    mepRuns?: FloorPlanProject['mepRuns'];
    floors?: FloorPlanProject['floors'];
    activeFloorIndex?: number;
  }) {
    return request<{ project: FloorPlanProject }>('/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  update(
    id: string,
    payload: Partial<
      Pick<
        FloorPlanProject,
        | 'name'
        | 'config'
        | 'walls'
        | 'openings'
        | 'rooms'
        | 'furniture'
        | 'pillars'
        | 'underlay'
        | 'mepItems'
        | 'mepRuns'
        | 'floors'
        | 'activeFloorIndex'
      >
    >
  ) {
    return request<{ project: FloorPlanProject }>(`/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
  duplicate(id: string) {
    return request<{ project: FloorPlanProject }>(`/projects/${id}/duplicate`, {
      method: 'POST',
    });
  },
  remove(id: string) {
    return request<{ ok: boolean }>(`/projects/${id}`, {
      method: 'DELETE',
    });
  },
  share(id: string) {
    return request<{ shareId: string }>(`/projects/${id}/share`, {
      method: 'POST',
    });
  },
  revokeShare(id: string) {
    return request<{ ok: boolean }>(`/projects/${id}/share`, {
      method: 'DELETE',
    });
  },
  getPublic(shareId: string) {
    return request<{ project: FloorPlanProject }>(
      `/projects/public/${shareId}`
    );
  },
};

export type AiProviderMode = 'auto' | 'gemini' | 'groq' | 'local';

export interface AiStatusResponse {
  geminiConfigured: boolean;
  groqConfigured: boolean;
  geminiSource: 'header' | 'env' | 'none';
  groqSource: 'header' | 'env' | 'none';
}

export interface RemoteAiLayoutSpec {
  name?: string;
  unit?: 'ft' | 'in' | 'cm' | 'm' | 'mm';
  breadthVal?: number;
  lengthVal?: number;
  facing?: 'north' | 'south' | 'east' | 'west';
  splits: Array<{
    axis: 'h' | 'v';
    posRatio: number;
    startRatio: number;
    endRatio: number;
    role?: 'interior' | 'divider';
  }>;
  rooms: Array<{
    name: string;
    type: string;
    xRatio: number;
    yRatio: number;
  }>;
  furniture: Array<{
    catalogId: string;
    xRatio: number;
    yRatio: number;
    rotationDeg?: number;
  }>;
}

export const aiApi = {
  status() {
    return request<AiStatusResponse>('/ai/status', {
      headers: getAiHeaders(),
    });
  },
  generatePlan(payload: {
    prompt: string;
    provider?: 'auto' | 'gemini' | 'groq';
  }) {
    return request<{
      spec: RemoteAiLayoutSpec;
      usedProvider: 'gemini' | 'groq';
      model: string;
    }>('/ai/generate-plan', {
      method: 'POST',
      headers: getAiHeaders(),
      body: JSON.stringify(payload),
    });
  },
  critic(payload: {
    projectSummary: Record<string, unknown>;
    provider?: 'auto' | 'gemini' | 'groq';
  }) {
    return request<{
      advice: string;
      extraIssues: Array<{
        severity: 'warning' | 'tip';
        category: string;
        title: string;
        description: string;
        fixSuggestion: string;
      }>;
      usedProvider: 'gemini' | 'groq';
      model: string;
    }>('/ai/critic', {
      method: 'POST',
      headers: getAiHeaders(),
      body: JSON.stringify(payload),
    });
  },
  traceBlueprint(payload: {
    imageDataUrl: string;
    provider?: 'auto' | 'gemini' | 'groq';
  }) {
    return request<{
      walls: Array<{
        x1: number;
        y1: number;
        x2: number;
        y2: number;
        role?: 'boundary' | 'interior';
      }>;
      rooms: Array<{ name: string; type: string; x: number; y: number }>;
      usedProvider: 'gemini' | 'groq';
      model: string;
    }>('/ai/trace-blueprint', {
      method: 'POST',
      headers: getAiHeaders(),
      body: JSON.stringify(payload),
    });
  },
  consultVastu(payload: {
    roomReport: Record<string, unknown>;
    houseRooms: Array<Record<string, unknown>>;
    language: 'en' | 'hinglish';
    provider?: 'auto' | 'gemini' | 'groq';
  }) {
    return request<AiVastuConsultResponse>('/ai/vastu-consult', {
      method: 'POST',
      headers: getAiHeaders(),
      body: JSON.stringify(payload),
    });
  },
  chatVastu(payload: {
    message: string;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
    houseContext: Record<string, unknown>;
    language: 'en' | 'hinglish';
    provider?: 'auto' | 'gemini' | 'groq';
  }) {
    return request<AiVastuChatResponse>('/ai/vastu-chat', {
      method: 'POST',
      headers: getAiHeaders(),
      body: JSON.stringify(payload),
    });
  },
  renderRoom(payload: {
    imageDataUrl: string;
    stylePreset: string;
    roomName?: string;
  }) {
    return request<{ imageDataUrl: string; model: string }>('/ai/render-room', {
      method: 'POST',
      headers: getAiHeaders(),
      body: JSON.stringify(payload),
    });
  },
  analyzeRoomPhoto(payload: {
    imageDataUrl: string;
    secondaryImageDataUrl?: string;
    roomType?: string;
    dimensionsLabel?: string;
    plotFacing?: 'north' | 'south' | 'east' | 'west';
    roomGateFacing?: 'north' | 'south' | 'east' | 'west';
    aheadWallCompass?: 'north' | 'south' | 'east' | 'west';
    houseZone?: string;
    behindCameraDoor?: boolean;
    suggestNewItems?: boolean;
    goalNotes?: string;
    provider?: 'auto' | 'gemini' | 'groq';
  }) {
    return request<AnalyzeRoomPhotoResponse>('/ai/analyze-room-photo', {
      method: 'POST',
      headers: getAiHeaders(),
      body: JSON.stringify(payload),
    });
  },
};

export type PhotoWallPosition =
  | 'ahead'
  | 'left'
  | 'right'
  | 'center'
  | 'foreground';

export interface DetectedPhotoFurniture {
  label: string;
  catalogId: string;
  photoWall: PhotoWallPosition;
  currentOrientationNote: string;
  approxSizeNote: string;
}

export interface DetectedPhotoOpening {
  kind: 'door' | 'window';
  photoWall: PhotoWallPosition;
  note: string;
}

export interface OptionalSuggestedItem {
  label: string;
  catalogId: string;
  reason: string;
  targetWallNote: string;
}

export interface AnalyzeRoomPhotoResponse {
  detectedRoomType: string;
  summary: string;
  existingFurniture: DetectedPhotoFurniture[];
  openings: DetectedPhotoOpening[];
  lightingIssues: string[];
  clutterNotes: string[];
  aestheticTips: string[];
  optionalNewItems: OptionalSuggestedItem[];
  upayTips: string[];
  usedProvider: 'gemini' | 'groq';
  model: string;
}

export interface AiVastuConsultResponse {
  summary: string;
  score: number;
  idealPlacements: string[];
  issuesFound: string[];
  remedies: string[];
  usedProvider: 'gemini' | 'groq';
  model: string;
}

export interface VastuChatGoodItem {
  item: string;
  zone?: string;
  facing?: string;
  note: string;
}

export interface VastuChatFixItem {
  item: string;
  zone?: string;
  facing?: string;
  issue: string;
  fix: string;
}

export interface AiVastuChatResponse {
  summary?: string;
  good?: VastuChatGoodItem[];
  needsFix?: VastuChatFixItem[];
  quickTip?: string;
  reply: string;
  referencedRooms: string[];
  usedProvider: 'gemini' | 'groq';
  model: string;
}
