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
