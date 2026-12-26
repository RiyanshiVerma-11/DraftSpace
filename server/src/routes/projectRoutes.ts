import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../auth.js';
import {
  createProject,
  deleteProject,
  getProjectById,
  getProjectByShareId,
  getProjectsByUser,
  updateProject,
} from '../storage.js';

export const projectRouter = Router();

// Public read-only client viewer endpoint (no auth required)
projectRouter.get('/public/:shareId', (req, res: Response) => {
  const project = getProjectByShareId(String(req.params.shareId));
  if (!project) {
    res.status(404).json({ error: 'Shared floor plan link not found or revoked.' });
    return;
  }
  const { userId: _omitUser, ...publicProject } = project;
  void _omitUser;
  res.json({ project: publicProject });
});

projectRouter.use(requireAuth);

projectRouter.get('/', (req: AuthenticatedRequest, res: Response) => {
  const projects = getProjectsByUser(req.user!.id);
  res.json({ projects });
});

projectRouter.post('/', (req: AuthenticatedRequest, res: Response) => {
  const {
    name,
    config,
    walls,
    openings,
    rooms,
    furniture,
    pillars,
    underlay,
    mepItems,
    mepRuns,
    floors,
    activeFloorIndex,
  } = req.body as {
    name?: string;
    config?: Record<string, unknown>;
    walls?: unknown[];
    openings?: unknown[];
    rooms?: unknown[];
    furniture?: unknown[];
    pillars?: unknown[];
    underlay?: unknown;
    mepItems?: unknown[];
    mepRuns?: unknown[];
    floors?: unknown[];
    activeFloorIndex?: number;
  };

  if (!config || typeof config !== 'object') {
    res.status(400).json({ error: 'Project configuration is required.' });
    return;
  }

  const now = new Date().toISOString();
  const project = createProject({
    id: `proj-${crypto.randomUUID()}`,
    userId: req.user!.id,
    name: name?.trim() || 'Untitled Floor Plan',
    config,
    walls: Array.isArray(walls) ? walls : [],
    openings: Array.isArray(openings) ? openings : [],
    rooms: Array.isArray(rooms) ? rooms : [],
    furniture: Array.isArray(furniture) ? furniture : [],
    pillars: Array.isArray(pillars) ? pillars : [],
    mepItems: Array.isArray(mepItems) ? mepItems : [],
    mepRuns: Array.isArray(mepRuns) ? mepRuns : [],
    ...(underlay !== undefined ? { underlay } : {}),
    ...(Array.isArray(floors) ? { floors } : {}),
    ...(activeFloorIndex !== undefined ? { activeFloorIndex } : {}),
    createdAt: now,
    updatedAt: now,
  });

  res.status(201).json({ project });
});

projectRouter.get('/:id', (req: AuthenticatedRequest, res: Response) => {
  const project = getProjectById(String(req.params.id), req.user!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  res.json({ project });
});

projectRouter.put('/:id', (req: AuthenticatedRequest, res: Response) => {
  const {
    name,
    config,
    walls,
    openings,
    rooms,
    furniture,
    pillars,
    underlay,
    mepItems,
    mepRuns,
    floors,
    activeFloorIndex,
  } = req.body as {
    name?: string;
    config?: Record<string, unknown>;
    walls?: unknown[];
    openings?: unknown[];
    rooms?: unknown[];
    furniture?: unknown[];
    pillars?: unknown[];
    underlay?: unknown;
    mepItems?: unknown[];
    mepRuns?: unknown[];
    floors?: unknown[];
    activeFloorIndex?: number;
  };

  const updated = updateProject(String(req.params.id), req.user!.id, {
    ...(name !== undefined ? { name: name.trim() || 'Untitled Floor Plan' } : {}),
    ...(config !== undefined ? { config } : {}),
    ...(walls !== undefined ? { walls } : {}),
    ...(openings !== undefined ? { openings } : {}),
    ...(rooms !== undefined ? { rooms } : {}),
    ...(furniture !== undefined ? { furniture } : {}),
    ...(pillars !== undefined ? { pillars } : {}),
    ...(underlay !== undefined ? { underlay } : {}),
    ...(mepItems !== undefined ? { mepItems } : {}),
    ...(mepRuns !== undefined ? { mepRuns } : {}),
    ...(floors !== undefined ? { floors } : {}),
    ...(activeFloorIndex !== undefined ? { activeFloorIndex } : {}),
  });

  if (!updated) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  res.json({ project: updated });
});

projectRouter.post('/:id/duplicate', (req: AuthenticatedRequest, res: Response) => {
  const source = getProjectById(String(req.params.id), req.user!.id);
  if (!source) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const now = new Date().toISOString();
  const copy = createProject({
    ...structuredClone(source),
    id: `proj-${crypto.randomUUID()}`,
    name: `${source.name} (Copy)`,
    createdAt: now,
    updatedAt: now,
  });
  res.status(201).json({ project: copy });
});

projectRouter.post('/:id/share', (req: AuthenticatedRequest, res: Response) => {
  const source = getProjectById(String(req.params.id), req.user!.id);
  if (!source) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const shareId = source.shareId || crypto.randomBytes(6).toString('hex');
  const updated = updateProject(source.id, req.user!.id, { shareId });
  res.json({ shareId: updated?.shareId ?? shareId });
});

projectRouter.delete('/:id/share', (req: AuthenticatedRequest, res: Response) => {
  const source = getProjectById(String(req.params.id), req.user!.id);
  if (!source) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  updateProject(source.id, req.user!.id, { shareId: null });
  res.json({ ok: true });
});

projectRouter.delete('/:id', (req: AuthenticatedRequest, res: Response) => {
  const ok = deleteProject(String(req.params.id), req.user!.id);
  if (!ok) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  res.json({ ok: true });
});
