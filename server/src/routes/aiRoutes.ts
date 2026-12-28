import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../auth.js';
import { resolveAiCredentials } from '../ai/envLoader.js';
import {
  invokeStructuredAi,
  type AiProviderChoice,
} from '../ai/llmProviders.js';

export const aiRouter = Router();

aiRouter.use(requireAuth);

export interface AiLayoutSpec {
  name?: string;
  unit?: 'ft' | 'in' | 'cm' | 'm' | 'mm';
  breadthVal?: number;
  lengthVal?: number;
  facing?: 'north' | 'south' | 'east' | 'west';
  splits: Array<{
    axis: 'h' | 'v';
    posRatio: number; // 0.08..0.92
    startRatio: number; // 0..1
    endRatio: number; // 0..1
    role?: 'interior' | 'divider';
  }>;
  rooms: Array<{
    name: string;
    type:
      | 'living'
      | 'bedroom'
      | 'kitchen'
      | 'bathroom'
      | 'dining'
      | 'balcony'
      | 'hallway'
      | 'study'
      | 'garage'
      | 'custom';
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

const VALID_FURNITURE_IDS = [
  'sofa-3seat',
  'sofa-l',
  'armchair',
  'coffee-table',
  'tv-console',
  'bed-queen',
  'bed-king',
  'bed-single',
  'wardrobe',
  'study-desk',
  'dining-4',
  'dining-6',
  'kitchen-counter',
  'kitchen-cabinet-l',
  'kitchen-cabinet-u',
  'kitchen-double-sink',
  'kitchen-open-slab',
  'kitchen-island',
  'stove-hob',
  'fridge',
  'toilet',
  'vanity-sink',
  'shower',
  'bathtub',
  'puja-temple',
  'puja-temple-compact',
  'stairs-straight',
];

function parseProviderChoice(raw: unknown): AiProviderChoice {
  if (raw === 'gemini' || raw === 'groq') return raw;
  return 'auto';
}

aiRouter.get('/status', (req: AuthenticatedRequest, res: Response) => {
  const creds = resolveAiCredentials(req.headers);
  res.json({
    geminiConfigured: Boolean(creds.geminiKey),
    groqConfigured: Boolean(creds.groqKey),
    geminiSource: creds.geminiSource,
    groqSource: creds.groqSource,
  });
});

aiRouter.post('/generate-plan', async (req: AuthenticatedRequest, res: Response) => {
  const { prompt, provider } = req.body as {
    prompt?: string;
    provider?: unknown;
  };
  if (!prompt || typeof prompt !== 'string' || prompt.trim().length < 4) {
    res.status(400).json({ error: 'Prompt text is required.' });
    return;
  }

  const creds = resolveAiCredentials(req.headers);
  const systemPrompt = `You are a licensed residential architect designing realistic, proportional orthogonal floor plans in normalized plot coordinates where xRatio goes 0.0 (left) to 1.0 (right) and yRatio goes 0.0 (back/rear) to 1.0 (FRONT ROAD AT BOTTOM).
Rules:
1. Realistic Architectural Proportions & Wet-Core Discipline (CRITICAL):
   - NEVER slice the entire plot down the middle at xRatio = 0.5 into a symmetric 2-column box grid of identical rooms.
   - Bathrooms MUST stay compact (~1.5m–2.2m wide × 2.0m–2.6m deep, strictly <= 6 sq m / <= 65 sq ft). NEVER draw huge bathrooms (e.g., > 7 sq m or bigger than any bedroom). Keep bathroom normalized width around 0.24–0.32 and depth around 0.12–0.18 on medium/long plots.
   - Bedrooms must be genuinely livable (>= 3.0m × 3.2m, typically >= 9.5–15 sq m), always clearly larger than bathrooms.
   - Kitchens should be functional (~2.4m–3.4m × 2.4m–3.6m) tucked on one side wing so they open directly into the dining/family space.
   - MANDATORY OPEN CENTRAL SPACE: Unless the user explicitly asks for closed corridors everywhere, keep an open, unobstructed central family/dining/living hall ("beech mein khula space") spanning ~65–75% of plot width across the middle of the home! Place bathrooms, utility/stair, and kitchen neatly along one narrow side strip (~0.24–0.33 width) so the center flows openly between living, dining, open kitchen, and bedroom doors. Use role: "divider" (open boundary, no brick wall) between Living, Dining, and Open Kitchen.
   - Plot Length Adaptation: If the requested room count, open central hall, and car parking would cram bedrooms below 3.0m or compress the center hall below 3.5m—especially when the user allows adjusting plot length—you MAY cleanly extend "lengthVal" by +10% to +25% (rounded nicely) so every room breathes naturally.
2. Partition Geometry:
   - axis: "h" (horizontal line at y = posRatio from x = startRatio..endRatio) or "v" (vertical line at x = posRatio from y = startRatio..endRatio).
   - Use role: "divider" for open-plan zones (open kitchen, living-to-dining, hall-to-corridor). Use role: "interior" for enclosed room walls (bedrooms, bathrooms).
   - Ensure every split starts and ends precisely on 0.0, 1.0, or another split's exact posRatio so rooms form watertight closed rectangles!
   - Put front-facing entries, porch/car parking, or drawing/living rooms toward the bottom (yRatio ~ 0.68..1.0) and quieter bedrooms/bathrooms toward the middle/back (yRatio ~ 0.0..0.60).
3. Include "rooms": array of room labels with exact center coordinates (xRatio, yRatio) strictly inside each enclosed partition, plus valid room types (living, bedroom, kitchen, bathroom, dining, balcony, hallway, study, garage, custom).
4. Include "furniture" using ONLY these exact catalogIds: ${VALID_FURNITURE_IDS.join(', ')}. Keep furniture cleanly centered inside room interiors, well away from walls and doorways (place toilet + vanity-sink neatly inside each bathroom without crowding).
5. Output JSON matching:
{
  "name": "Short Plan Title",
  "unit": "ft" | "m" | "cm" | "mm" | "in",
  "breadthVal": number,
  "lengthVal": number,
  "facing": "north" | "south" | "east" | "west",
  "splits": [{ "axis": "h"|"v", "posRatio": number, "startRatio": number, "endRatio": number, "role": "interior"|"divider" }],
  "rooms": [{ "name": string, "type": string, "xRatio": number, "yRatio": number }],
  "furniture": [{ "catalogId": string, "xRatio": number, "yRatio": number, "rotationDeg": number }]
}`;

  try {
    const result = await invokeStructuredAi<AiLayoutSpec>({
      provider: parseProviderChoice(provider),
      creds,
      systemPrompt,
      userPrompt: `Design a floor plan for: ${prompt.trim()}`,
    });
    res.json({
      spec: result.data,
      usedProvider: result.usedProvider,
      model: result.model,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI generation failed';
    const status = msg === 'NO_API_KEY_CONFIGURED' ? 400 : 502;
    res.status(status).json({ error: msg });
  }
});

aiRouter.post('/critic', async (req: AuthenticatedRequest, res: Response) => {
  const { projectSummary, provider } = req.body as {
    projectSummary?: unknown;
    provider?: unknown;
  };
  if (!projectSummary || typeof projectSummary !== 'object') {
    res.status(400).json({ error: 'Project summary object is required.' });
    return;
  }

  const creds = resolveAiCredentials(req.headers);
  const systemPrompt = `You are a senior architectural & residential ergonomics reviewer.
Given a compact JSON summary of a home floor plan (plot size, facing direction, detected rooms, openings, furniture placements, and geometric checks), provide practical, concise design feedback beyond pure collision math (e.g., living/dining privacy, kitchen work triangle, natural daylight flow, cross ventilation, furniture usability).
Return ONLY valid JSON matching:
{
  "overallAdvice": string,
  "extraIssues": [
    {
      "severity": "warning" | "tip",
      "category": "Architectural Flow" | "Vastu & Climate" | "Furniture Zoning" | "Ergonomics",
      "title": string,
      "description": string,
      "fixSuggestion": string
    }
  ]
}
Keep extraIssues to at most 4 high-impact actionable items.`;

  try {
    const result = await invokeStructuredAi<{
      overallAdvice: string;
      extraIssues: Array<{
        severity: 'warning' | 'tip';
        category: string;
        title: string;
        description: string;
        fixSuggestion: string;
      }>;
    }>({
      provider: parseProviderChoice(provider),
      creds,
      systemPrompt,
      userPrompt: JSON.stringify(projectSummary),
    });
    res.json({
      advice: result.data.overallAdvice,
      extraIssues: Array.isArray(result.data.extraIssues)
        ? result.data.extraIssues
        : [],
      usedProvider: result.usedProvider,
      model: result.model,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI review failed';
    const status = msg === 'NO_API_KEY_CONFIGURED' ? 400 : 502;
    res.status(status).json({ error: msg });
  }
});

aiRouter.post('/trace-blueprint', async (req: AuthenticatedRequest, res: Response) => {
  const { imageDataUrl, provider } = req.body as {
    imageDataUrl?: string;
    provider?: unknown;
  };
  if (!imageDataUrl || typeof imageDataUrl !== 'string') {
    res.status(400).json({ error: 'Blueprint imageDataUrl is required.' });
    return;
  }

  const creds = resolveAiCredentials(req.headers);
  const systemPrompt = `You are a CAD floor-plan digitizer. Analyze the uploaded floor plan image and extract the structural walls as normalized segments in [0.0 .. 1.0] image coordinates where (0,0) is top-left and (1,1) is bottom-right.
Snap horizontal/vertical walls cleanly so segments connect at corners and T-junctions.
Return ONLY JSON:
{
  "walls": [{ "x1": number, "y1": number, "x2": number, "y2": number, "role": "boundary"|"interior" }],
  "rooms": [{ "name": string, "type": string, "x": number, "y": number }]
}`;

  try {
    const result = await invokeStructuredAi<{
      walls: Array<{
        x1: number;
        y1: number;
        x2: number;
        y2: number;
        role?: 'boundary' | 'interior';
      }>;
      rooms?: Array<{ name: string; type: string; x: number; y: number }>;
    }>({
      provider: parseProviderChoice(provider),
      creds,
      systemPrompt,
      userPrompt:
        'Extract all major boundary and interior partition walls from this floor plan image as normalized coordinates.',
      imageDataUrl,
    });
    res.json({
      walls: Array.isArray(result.data.walls) ? result.data.walls : [],
      rooms: Array.isArray(result.data.rooms) ? result.data.rooms : [],
      usedProvider: result.usedProvider,
      model: result.model,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Vision trace failed';
    const status = msg === 'NO_API_KEY_CONFIGURED' ? 400 : 502;
    res.status(status).json({ error: msg });
  }
});

aiRouter.post('/vastu-consult', async (req: AuthenticatedRequest, res: Response) => {
  const { roomReport, houseRooms, language, provider } = req.body as {
    roomReport?: Record<string, unknown>;
    houseRooms?: Array<Record<string, unknown>>;
    language?: 'en' | 'hinglish';
    provider?: unknown;
  };
  if (!roomReport || typeof roomReport !== 'object') {
    res.status(400).json({ error: 'roomReport payload is required.' });
    return;
  }

  const lang = language === 'hinglish' ? 'hinglish' : 'en';
  const creds = resolveAiCredentials(req.headers);

  const systemPrompt = `You are a highly experienced Indian Vastu Shastra consultant and residential architect (home astrologer) advising families designing their own home in India.
You ALWAYS receive exact pre-computed compass directions (plot facing, room compass zone, front/middle/back depth zone relative to the front road/entrance, door walls, and exact furniture/WC/bed/wardrobe/staircase/mandir orientations). Trust those directions completely — NEVER contradict or invent different directions.

CRITICAL CONTEXT-AWARE PLANNING RULES:
1. Think in Indian home spatial flow relative to the plot's front road/entrance (plotFacing):
   - Front zone (near road/entrance): Drawing/Living Room, Foyer, Verandah/Sit-out, Parking.
   - Do NOT recommend putting a Master Bedroom or washroom right at the front entrance — bedrooms belong toward the rear/private end (e.g., SW/S/W) while Drawing/Living stays at the front!
   - Kitchen: South-East (Agni corner), cooktop facing East, sink away in North-East, fridge in SW/NW.
   - Master Bedroom: South-West (Nairutya) at the rear/private end; bed headboard South or West (never North); heavy wardrobe on South or West wall (opening North/East); avoid mirror directly facing bed.
   - Washroom/Toilet: North-West (Vayu) or West; ALWAYS explicitly state which direction the person should face while sitting on the WC seat (North or South is ideal; avoid East/NE).
   - Staircase: South, West, or South-West (never NE or Brahmasthan center); clockwise ascending direction; never place Puja Mandir or WC under stairs.
   - Puja Temple/Mandir: North-East (Ishanya); worshipper faces East or North; never share a wall with a WC.
2. Check how the selected room interacts with the REST of the house (houseRooms context: where other bedrooms, living room, kitchen, and bathrooms are placed relative to front/middle/back).
3. If a room or item is already in a non-ideal spot, give practical non-destructive Vastu remedies (Upay) — colors, lighting, copper/brass/pyramid/rock-salt placement, mirrors, curtains, furniture rotation — so the user doesn't feel forced to break walls.
4. Language instruction: ${
    lang === 'hinglish'
      ? 'Write EVERY string in natural, warm, respectful Hinglish (Roman script Hindi + English terms like "South-West zone", "Bed ka sir", "WC par baithte waqt", "Upay").'
      : 'Write EVERY string in clear, warm, easy-to-understand English tailored for Indian homeowners (using familiar terms like Ishanya, Agni, Nairutya, Brahmasthan, Upay where helpful).'
  }

Return ONLY valid JSON:
{
  "summary": "2-3 sentences tailored to plot facing, front-vs-back house context, and this room's zone",
  "score": 0,
  "idealPlacements": ["concrete bullet 1", "concrete bullet 2", "concrete bullet 3", "concrete bullet 4"],
  "issuesFound": ["specific issue based on current furniture/door/WC/zone", ...],
  "remedies": ["practical non-destructive Upay 1", "Upay 2", "Upay 3"]
}`;

  try {
    const result = await invokeStructuredAi<{
      summary: string;
      score: number;
      idealPlacements: string[];
      issuesFound: string[];
      remedies: string[];
    }>({
      provider: parseProviderChoice(provider),
      creds,
      systemPrompt,
      userPrompt: JSON.stringify({
        selectedRoom: roomReport,
        wholeHouseContext: Array.isArray(houseRooms) ? houseRooms : [],
      }),
    });

    res.json({
      summary: String(result.data.summary ?? ''),
      score:
        typeof result.data.score === 'number'
          ? Math.max(0, Math.min(100, Math.round(result.data.score)))
          : Number(roomReport.score ?? 65),
      idealPlacements: Array.isArray(result.data.idealPlacements)
        ? result.data.idealPlacements
        : [],
      issuesFound: Array.isArray(result.data.issuesFound)
        ? result.data.issuesFound
        : [],
      remedies: Array.isArray(result.data.remedies)
        ? result.data.remedies
        : [],
      usedProvider: result.usedProvider,
      model: result.model,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI Vastu consultation failed';
    const status = msg === 'NO_API_KEY_CONFIGURED' ? 400 : 502;
    res.status(status).json({ error: msg });
  }
});

aiRouter.post('/vastu-chat', async (req: AuthenticatedRequest, res: Response) => {
  const { message, history, houseContext, language, provider } = req.body as {
    message?: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    houseContext?: Record<string, unknown>;
    language?: 'en' | 'hinglish';
    provider?: unknown;
  };
  if (!message || typeof message !== 'string' || !message.trim()) {
    res.status(400).json({ error: 'message is required.' });
    return;
  }

  const lang = language === 'hinglish' ? 'hinglish' : 'en';
  const creds = resolveAiCredentials(req.headers);

  const systemPrompt = `You are "DraftSpace Vastu Guru", a warm, practical, context-aware Indian Vastu Shastra & residential architecture assistant embedded inside a live floor-plan editor.
You receive the user's ENTIRE current floor plan in houseContext (plotFacing, plot size, EVERY room with its exact compassZone, depthZone [front/middle/back], doorWalls, and furniture/WC/bed/wardrobe/staircase/mandir orientations).

RULES:
1. Answer DIRECTLY about the user's actual rooms and furniture (by exact room name like "Room 3", "Master Bedroom", "Attached Bath", etc.). Never guess directions that contradict houseContext.
2. Context-aware Indian home rules:
   - Plot facing determines front/entrance side. Drawing/Living room belongs at the front; Master Bedroom belongs toward the rear/private end (SW/S/W), NOT at the front entrance.
   - Bed headboard: South or West ideal (never North).
   - Wardrobe/storage: South or West wall, opening North or East.
   - Washroom/WC seated facing direction: North or South is ideal (avoid East/NE while sitting on WC). Zone: NW or West.
   - Staircase: South, West, or SW (avoid NE and center Brahmasthan); clockwise ascending; no Mandir/WC under stairs.
   - Puja Mandir: North-East (Ishanya); worshipper faces East or North.
   - Kitchen: South-East (Agni); cooktop faces East; sink in NE; fridge in SW/NW.
3. KEEP IT VERY COMPACT & SCANNABLE — no long essays, no wasted words, and NEVER use raw "**" or markdown stars inside strings.
4. Clearly separate:
   - "good": what is ALREADY right (with zone and/or facing if relevant)
   - "needsFix": what is WRONG and EXACTLY how to fix it (with zone and/or facing if relevant, plus practical non-destructive Upay when walls can't move)
5. Language: ${
    lang === 'hinglish'
      ? 'Reply in natural, respectful, crisp Hinglish (Roman Hindi + clear English Vastu terms).'
      : 'Reply in clear, crisp English tailored for Indian homeowners.'
  }

Return ONLY valid JSON:
{
  "summary": "1 short crisp sentence (max 18 words)",
  "good": [
    { "item": "Room/Item name", "zone": "e.g. NE", "facing": "e.g. North", "note": "short 4-10 word reason" }
  ],
  "needsFix": [
    { "item": "Room/Item name", "zone": "e.g. SE", "facing": "e.g. East", "issue": "short 4-10 word problem", "fix": "short actionable fix or Upay" }
  ],
  "quickTip": "optional 1 short takeaway line (empty string if not needed)",
  "reply": "1-2 short plain sentences summarizing the answer (no markdown stars)",
  "referencedRooms": ["exact room name(s) mentioned, if any"]
}`;

  const recentHistory = Array.isArray(history) ? history.slice(-8) : [];

  try {
    const result = await invokeStructuredAi<{
      summary?: string;
      good?: Array<{ item: string; zone?: string; facing?: string; note: string }>;
      needsFix?: Array<{ item: string; zone?: string; facing?: string; issue: string; fix: string }>;
      quickTip?: string;
      reply?: string;
      referencedRooms?: string[];
    }>({
      provider: parseProviderChoice(provider),
      creds,
      systemPrompt,
      userPrompt: JSON.stringify({
        question: message.trim(),
        recentConversation: recentHistory,
        currentFloorPlan: houseContext ?? {},
      }),
    });

    const clean = (s: unknown) => String(s ?? '').replace(/\*\*/g, '').trim();
    const good = Array.isArray(result.data.good)
      ? result.data.good.slice(0, 6).map((g) => ({
          item: clean(g.item),
          zone: g.zone ? clean(g.zone) : undefined,
          facing: g.facing ? clean(g.facing) : undefined,
          note: clean(g.note),
        }))
      : [];
    const needsFix = Array.isArray(result.data.needsFix)
      ? result.data.needsFix.slice(0, 6).map((n) => ({
          item: clean(n.item),
          zone: n.zone ? clean(n.zone) : undefined,
          facing: n.facing ? clean(n.facing) : undefined,
          issue: clean(n.issue),
          fix: clean(n.fix),
        }))
      : [];

    res.json({
      summary: clean(result.data.summary),
      good,
      needsFix,
      quickTip: clean(result.data.quickTip),
      reply: clean(result.data.reply || result.data.summary),
      referencedRooms: Array.isArray(result.data.referencedRooms)
        ? result.data.referencedRooms
        : [],
      usedProvider: result.usedProvider,
      model: result.model,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI Vastu chat failed';
    const status = msg === 'NO_API_KEY_CONFIGURED' ? 400 : 502;
    res.status(status).json({ error: msg });
  }
});

aiRouter.post('/render-room', async (req: AuthenticatedRequest, res: Response) => {
  const { imageDataUrl, stylePreset, roomName } = req.body as {
    imageDataUrl?: string;
    stylePreset?: string;
    roomName?: string;
  };
  if (!imageDataUrl || typeof imageDataUrl !== 'string') {
    res.status(400).json({ error: '3D viewport imageDataUrl is required.' });
    return;
  }

  const creds = resolveAiCredentials(req.headers);
  if (!creds.geminiKey) {
    res.status(400).json({
      error:
        'GEMINI_API_KEY is required for photorealistic AI rendering. Add a Gemini key in AI Settings.',
    });
    return;
  }

  const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    res.status(400).json({ error: 'Invalid imageDataUrl format.' });
    return;
  }

  const preset = stylePreset || 'Indian Modern';
  const prompt = `Transform this exact 3D architectural floor-plan viewport into a photorealistic, magazine-quality interior photograph in the "${preset}" style for a "${roomName || 'residential home'}" in India.
STRICTLY preserve the exact wall positions, door/window openings, camera perspective, and furniture layout. Add realistic daylight, warm ambient lighting, rich textures, plants, and crisp shadows. No text or watermarks.`;

  const models = [
    'gemini-2.5-flash-image',
    'gemini-3.1-flash-lite-image',
    'gemini-3.1-flash-image',
    'gemini-3.1-flash-image-preview',
    'gemini-2.5-flash-image-preview',
  ];

  let lastError = 'AI image rendering failed.';
  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        creds.geminiKey
      )}`;
      const apiRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: prompt },
                { inlineData: { mimeType: match[1], data: match[2] } },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ['TEXT', 'IMAGE'],
          },
        }),
      });

      if (!apiRes.ok) {
        const errBody = (await apiRes.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        lastError = errBody.error?.message || `Gemini Image HTTP ${apiRes.status}`;
        if (apiRes.status === 404 || apiRes.status === 429 || apiRes.status >= 500) {
          continue;
        }
        res.status(502).json({ error: lastError });
        return;
      }

      const payload = (await apiRes.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              inlineData?: { mimeType?: string; data?: string };
            }>;
          };
        }>;
      };
      const imgPart = payload.candidates?.[0]?.content?.parts?.find(
        (p) => p.inlineData?.data
      );
      if (imgPart?.inlineData?.data) {
        const mime = imgPart.inlineData.mimeType || 'image/png';
        res.json({
          imageDataUrl: `data:${mime};base64,${imgPart.inlineData.data}`,
          model,
        });
        return;
      }
      lastError = 'Model returned no image output. Please try another style or retry.';
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Render request failed';
    }
  }

  res.status(502).json({ error: lastError });
});

type PhotoWallPos = 'ahead' | 'left' | 'right' | 'center' | 'foreground';

function normalizePhotoWall(raw: unknown): PhotoWallPos {
  const s = String(raw ?? '').toLowerCase().trim();
  if (s === 'ahead' || s === 'back' || s === 'far' || s === 'front') return 'ahead';
  if (s === 'left') return 'left';
  if (s === 'right') return 'right';
  if (s === 'foreground' || s === 'behind' || s === 'near') return 'foreground';
  return 'center';
}

const VALID_FURNITURE_SET = new Set(VALID_FURNITURE_IDS);

function normalizeCatalogId(raw: unknown): string {
  const id = String(raw ?? '').trim().toLowerCase();
  if (VALID_FURNITURE_SET.has(id)) return id;
  if (/king/.test(id)) return 'bed-king';
  if (/queen|double\s*bed|bed/.test(id)) return 'bed-queen';
  if (/single.*bed|twin/.test(id)) return 'bed-single';
  if (/sectional|l-sofa|l\s*shaped\s*sofa/.test(id)) return 'sofa-l';
  if (/sofa|couch/.test(id)) return 'sofa-3seat';
  if (/armchair|chair|recliner/.test(id)) return 'armchair';
  if (/coffee|center\s*table/.test(id)) return 'coffee-table';
  if (/tv|media|console/.test(id)) return 'tv-console';
  if (/wardrobe|closet|almirah|almira|cupboard/.test(id)) return 'wardrobe';
  if (/desk|study|workstation|table/.test(id)) return 'study-desk';
  if (/dining.*6/.test(id)) return 'dining-6';
  if (/dining/.test(id)) return 'dining-4';
  if (/puja|pooja|mandir|temple/.test(id)) return 'puja-temple-compact';
  if (/fridge|refrigerator/.test(id)) return 'fridge';
  if (/stove|hob/.test(id)) return 'stove-hob';
  if (/toilet|wc/.test(id)) return 'toilet';
  if (/sink|basin|vanity/.test(id)) return 'vanity-sink';
  return 'custom';
}

aiRouter.post(
  '/analyze-room-photo',
  async (req: AuthenticatedRequest, res: Response) => {
    const {
      imageDataUrl,
      secondaryImageDataUrl,
      roomType,
      dimensionsLabel,
      plotFacing,
      roomGateFacing,
      aheadWallCompass,
      houseZone,
      behindCameraDoor,
      suggestNewItems,
      goalNotes,
      provider,
    } = req.body as {
      imageDataUrl?: string;
      secondaryImageDataUrl?: string;
      roomType?: string;
      dimensionsLabel?: string;
      plotFacing?: string;
      roomGateFacing?: string;
      aheadWallCompass?: string;
      houseZone?: string;
      behindCameraDoor?: boolean;
      suggestNewItems?: boolean;
      goalNotes?: string;
      provider?: unknown;
    };

    if (!imageDataUrl || typeof imageDataUrl !== 'string') {
      res.status(400).json({ error: 'Room imageDataUrl is required.' });
      return;
    }

    const creds = resolveAiCredentials(req.headers);
    const allowNewItems = Boolean(suggestNewItems);

    const systemPrompt = `You are an interior spatial analyst. Inspect the uploaded real room photo(s) carefully and extract ONLY what is genuinely visible so a deterministic layout and Vastu engine can compute exact furniture placements.

RULES:
1. Map every visible major furniture piece to one of these exact catalogIds (or "custom" only if none apply):
   ${VALID_FURNITURE_IDS.join(', ')}.
2. For each detected furniture item, identify which wall/area of the PRIMARY photo it sits on ("ahead" = far wall straight ahead, "left" = left wall, "right" = right wall, "center" = middle floor area, "foreground" = close to camera).
3. Detect visible windows and doors ("ahead", "left", "right", or "foreground") and note light/glare or walkway pinch points.
4. Keep "aestheticTips" focused on rearranging/organizing what is already in the room (cables, clutter grouping, rug alignment, curtain opening, clearing window light).
5. STRICT INVENTORY RULE:
   ${
     allowNewItems
       ? 'The user opted IN to "Suggest new items according to Vastu". You may include 1-3 compact, practical "optionalNewItems" and up to 3 non-destructive "upayTips". Keep them clearly separate from existing items.'
       : 'The user wants EXISTING FURNITURE ONLY. You MUST return "optionalNewItems": [] and "upayTips": []. Do NOT suggest buying new sofas, plants, lamps, or extra tables.'
   }
6. Do NOT invent compass directions on your own — report relative photo walls ("ahead", "left", "right", "foreground"); the client CAD engine computes North/East/South/West deterministically from user inputs.

Return ONLY valid JSON:
{
  "detectedRoomType": "living" | "bedroom" | "study" | "dining" | "kitchen" | "bathroom" | "custom",
  "summary": "1-2 crisp sentences describing what you see in the room photo and its main layout bottleneck.",
  "existingFurniture": [
    {
      "label": "Short descriptive name (e.g., Wooden Queen Bed)",
      "catalogId": "one of valid catalogIds or custom",
      "photoWall": "ahead" | "left" | "right" | "center" | "foreground",
      "currentOrientationNote": "e.g. headboard against window wall ahead",
      "approxSizeNote": "e.g. standard queen / compact 2-door"
    }
  ],
  "openings": [
    {
      "kind": "window" | "door",
      "photoWall": "ahead" | "left" | "right" | "foreground",
      "note": "e.g. large double window with glare on left wall"
    }
  ],
  "lightingIssues": ["concise issue if any"],
  "clutterNotes": ["concise declutter tip grounded in visible items"],
  "aestheticTips": ["concise rearrangement/styling tip using existing items"],
  "optionalNewItems": [
    {
      "label": "Item name",
      "catalogId": "valid catalogId or custom",
      "reason": "Why it helps aesthetics or Vastu",
      "targetWallNote": "Where to place it"
    }
  ],
  "upayTips": ["short non-destructive Vastu Upay tip if applicable"]
}`;

    const userContext = [
      roomType ? `User room type: ${roomType}` : '',
      dimensionsLabel ? `Dimensions: ${dimensionsLabel}` : '',
      plotFacing ? `Plot facing: ${plotFacing}` : '',
      roomGateFacing
        ? `Photo taken standing at the room gate/door (${roomGateFacing}-facing gate behind camera, looking straight into the room)`
        : aheadWallCompass
          ? `Wall straight ahead in photo faces/sits at compass side: ${aheadWallCompass}`
          : '',
      houseZone ? `Room location in house: ${houseZone}` : '',
      behindCameraDoor
        ? 'Note: The room entry gate/door is behind the camera (photo taken from doorway).'
        : '',
      goalNotes ? `User preference: ${goalNotes}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    try {
      const result = await invokeStructuredAi<{
        detectedRoomType?: string;
        summary?: string;
        existingFurniture?: Array<{
          label?: string;
          catalogId?: string;
          photoWall?: string;
          currentOrientationNote?: string;
          approxSizeNote?: string;
        }>;
        openings?: Array<{
          kind?: string;
          photoWall?: string;
          note?: string;
        }>;
        lightingIssues?: string[];
        clutterNotes?: string[];
        aestheticTips?: string[];
        optionalNewItems?: Array<{
          label?: string;
          catalogId?: string;
          reason?: string;
          targetWallNote?: string;
        }>;
        upayTips?: string[];
      }>({
        provider: parseProviderChoice(provider),
        preferOrder: ['groq', 'gemini'],
        creds,
        systemPrompt,
        userPrompt:
          userContext ||
          'Analyze this room photo and extract all visible furniture, openings, lighting, and layout tips.',
        imageDataUrl,
        secondaryImageDataUrl:
          typeof secondaryImageDataUrl === 'string' && secondaryImageDataUrl
            ? secondaryImageDataUrl
            : undefined,
      });

      const raw = result.data ?? {};
      const existingFurniture = Array.isArray(raw.existingFurniture)
        ? raw.existingFurniture
            .filter((f) => f && (f.label || f.catalogId))
            .slice(0, 14)
            .map((f) => ({
              label: String(f.label ?? 'Furniture Item').trim(),
              catalogId: normalizeCatalogId(f.catalogId || f.label),
              photoWall: normalizePhotoWall(f.photoWall),
              currentOrientationNote: String(
                f.currentOrientationNote ?? ''
              ).trim(),
              approxSizeNote: String(f.approxSizeNote ?? 'standard').trim(),
            }))
        : [];

      const openings = Array.isArray(raw.openings)
        ? raw.openings.slice(0, 8).map((o) => ({
            kind:
              String(o.kind ?? '').toLowerCase() === 'door'
                ? ('door' as const)
                : ('window' as const),
            photoWall: normalizePhotoWall(o.photoWall),
            note: String(o.note ?? '').trim(),
          }))
        : [];

      const cleanStrList = (arr: unknown, max = 5): string[] =>
        Array.isArray(arr)
          ? arr
              .map((s) => String(s ?? '').trim())
              .filter(Boolean)
              .slice(0, max)
          : [];

      const optionalNewItems =
        allowNewItems && Array.isArray(raw.optionalNewItems)
          ? raw.optionalNewItems.slice(0, 4).map((n) => ({
              label: String(n.label ?? 'Suggested Item').trim(),
              catalogId: normalizeCatalogId(n.catalogId || n.label),
              reason: String(n.reason ?? '').trim(),
              targetWallNote: String(n.targetWallNote ?? '').trim(),
            }))
          : [];

      res.json({
        detectedRoomType: String(raw.detectedRoomType ?? roomType ?? 'custom'),
        summary: String(raw.summary ?? '').trim(),
        existingFurniture,
        openings,
        lightingIssues: cleanStrList(raw.lightingIssues),
        clutterNotes: cleanStrList(raw.clutterNotes),
        aestheticTips: cleanStrList(raw.aestheticTips),
        optionalNewItems,
        upayTips: allowNewItems ? cleanStrList(raw.upayTips, 4) : [],
        usedProvider: result.usedProvider,
        model: result.model,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Room photo analysis failed';
      const status = msg === 'NO_API_KEY_CONFIGURED' ? 400 : 502;
      res.status(status).json({ error: msg });
    }
  }
);
