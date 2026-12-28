import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
}

export interface StoredSession {
  token: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export interface StoredProject {
  id: string;
  userId: string;
  shareId?: string | null;
  name: string;
  config: Record<string, unknown>;
  walls: unknown[];
  openings: unknown[];
  rooms: unknown[];
  furniture: unknown[];
  pillars?: unknown[];
  underlay?: unknown;
  mepItems?: unknown[];
  mepRuns?: unknown[];
  floors?: unknown[];
  activeFloorIndex?: number;
  createdAt: string;
  updatedAt: string;
}

interface DatabaseSchema {
  users: StoredUser[];
  sessions: StoredSession[];
  projects: StoredProject[];
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR?.trim()
  ? path.resolve(process.env.DATA_DIR.trim())
  : path.resolve(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

let dbCache: DatabaseSchema | null = null;
let inMemoryOnly = false;

function buildSeedDatabase(): DatabaseSchema {
  const demoUserId = 'user-demo-draftspace';
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = crypto.scryptSync('demo1234', salt, 64).toString('hex');
  const now = new Date().toISOString();

  // Sample 1: East-Facing 30x40 ft Residence (in mm)
  const ft = 304.8;
  const W = 30 * ft;
  const H = 40 * ft;
  const bw = 0.75 * ft; // 9 in
  const iw = 0.38 * ft; // 4.5 in

  const sample1: StoredProject = {
    id: 'proj-demo-east-30x40',
    userId: demoUserId,
    name: 'East-Facing 30×40 Residence',
    config: {
      unit: 'ft',
      useFeetInches: false,
      breadthMm: W,
      lengthMm: H,
      facing: 'east',
      orientationMode: 'front-bottom',
      showSunlight: true,
      plotShape: 'rectangle',
      lShapeCutout: { widthMm: 12 * ft, depthMm: 14 * ft, corner: 'tr' },
      boundaryWallWidthMm: bw,
      innerWallWidthMm: iw,
      defaultWallHeightMm: 10 * ft,
    },
    walls: [
      {
        id: 'bw-1',
        start: { x: 0, y: 0 },
        end: { x: W, y: 0 },
        thicknessMm: bw,
        heightMm: 10 * ft,
        role: 'boundary',
        alignment: 'right',
      },
      {
        id: 'bw-2',
        start: { x: W, y: 0 },
        end: { x: W, y: H },
        thicknessMm: bw,
        heightMm: 10 * ft,
        role: 'boundary',
        alignment: 'right',
      },
      {
        id: 'bw-3',
        start: { x: W, y: H },
        end: { x: 0, y: H },
        thicknessMm: bw,
        heightMm: 10 * ft,
        role: 'boundary',
        alignment: 'right',
      },
      {
        id: 'bw-4',
        start: { x: 0, y: H },
        end: { x: 0, y: 0 },
        thicknessMm: bw,
        heightMm: 10 * ft,
        role: 'boundary',
        alignment: 'right',
      },
      // Interior bedroom/kitchen partitions
      {
        id: 'iw-1',
        start: { x: bw, y: 15 * ft },
        end: { x: W - bw, y: 15 * ft },
        thicknessMm: iw,
        heightMm: 10 * ft,
        role: 'interior',
        alignment: 'center',
      },
      {
        id: 'iw-2',
        start: { x: 15 * ft, y: bw },
        end: { x: 15 * ft, y: 15 * ft },
        thicknessMm: iw,
        heightMm: 10 * ft,
        role: 'interior',
        alignment: 'center',
      },
    ],
    openings: [
      {
        id: 'open-main-door',
        wallId: 'bw-3',
        type: 'door-main',
        offsetRatio: 0.5,
        widthMm: 4 * ft,
        heightMm: 7 * ft,
        sillHeightMm: 0,
        swingDirection: 'right',
        hingeSide: 'start',
      },
      {
        id: 'open-living-win',
        wallId: 'bw-2',
        type: 'window-wide',
        offsetRatio: 0.72,
        widthMm: 6 * ft,
        heightMm: 4.5 * ft,
        sillHeightMm: 3 * ft,
        swingDirection: 'left',
        hingeSide: 'start',
      },
    ],
    rooms: [],
    furniture: [],
    createdAt: now,
    updatedAt: now,
  };

  // Sample 2: L-Shaped 900x1200 cm Courtyard Studio
  const sample2: StoredProject = {
    id: 'proj-demo-lshape-cm',
    userId: demoUserId,
    name: 'L-Shaped Courtyard Studio',
    config: {
      unit: 'cm',
      useFeetInches: false,
      breadthMm: 9000,
      lengthMm: 12000,
      facing: 'north',
      orientationMode: 'front-bottom',
      showSunlight: true,
      plotShape: 'l-shape',
      lShapeCutout: { widthMm: 3500, depthMm: 4500, corner: 'tr' },
      boundaryWallWidthMm: 230,
      innerWallWidthMm: 115,
      defaultWallHeightMm: 3000,
    },
    walls: [
      {
        id: 'lb-1',
        start: { x: 0, y: 0 },
        end: { x: 5500, y: 0 },
        thicknessMm: 230,
        heightMm: 3000,
        role: 'boundary',
        alignment: 'right',
      },
      {
        id: 'lb-2',
        start: { x: 5500, y: 0 },
        end: { x: 5500, y: 4500 },
        thicknessMm: 230,
        heightMm: 3000,
        role: 'boundary',
        alignment: 'right',
      },
      {
        id: 'lb-3',
        start: { x: 5500, y: 4500 },
        end: { x: 9000, y: 4500 },
        thicknessMm: 230,
        heightMm: 3000,
        role: 'boundary',
        alignment: 'right',
      },
      {
        id: 'lb-4',
        start: { x: 9000, y: 4500 },
        end: { x: 9000, y: 12000 },
        thicknessMm: 230,
        heightMm: 3000,
        role: 'boundary',
        alignment: 'right',
      },
      {
        id: 'lb-5',
        start: { x: 9000, y: 12000 },
        end: { x: 0, y: 12000 },
        thicknessMm: 230,
        heightMm: 3000,
        role: 'boundary',
        alignment: 'right',
      },
      {
        id: 'lb-6',
        start: { x: 0, y: 12000 },
        end: { x: 0, y: 0 },
        thicknessMm: 230,
        heightMm: 3000,
        role: 'boundary',
        alignment: 'right',
      },
    ],
    openings: [],
    rooms: [],
    furniture: [],
    createdAt: now,
    updatedAt: now,
  };

  return {
    users: [
      {
        id: demoUserId,
        name: 'Aarav Designer (Demo)',
        email: 'demo@draftspace.app',
        passwordHash,
        salt,
        createdAt: now,
      },
    ],
    sessions: [],
    projects: [sample1, sample2],
  };
}

function loadDb(): DatabaseSchema {
  if (dbCache) return dbCache;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    const seed = buildSeedDatabase();
    saveDb(seed);
    return seed;
  }
  const raw = fs.readFileSync(DB_PATH, 'utf-8');
  dbCache = JSON.parse(raw) as DatabaseSchema;
  return dbCache;
}

function saveDb(db: DatabaseSchema): void {
  dbCache = db;
  if (inMemoryOnly || process.env.NODE_ENV === 'test' || process.env.VITEST === 'true') {
    return;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function resetDbForTesting(): void {
  inMemoryOnly = true;
  dbCache = buildSeedDatabase();
}

export function getUserByEmail(email: string): StoredUser | undefined {
  const normalized = email.trim().toLowerCase();
  return loadDb().users.find((u) => u.email.toLowerCase() === normalized);
}

export function getUserById(id: string): StoredUser | undefined {
  return loadDb().users.find((u) => u.id === id);
}

export function createUser(user: StoredUser): StoredUser {
  const db = loadDb();
  db.users.push(user);
  saveDb(db);
  return user;
}

export function createSession(session: StoredSession): StoredSession {
  const db = loadDb();
  db.sessions.push(session);
  saveDb(db);
  return session;
}

export function getSessionByToken(token: string): StoredSession | undefined {
  const db = loadDb();
  const session = db.sessions.find((s) => s.token === token);
  if (!session) return undefined;
  if (new Date(session.expiresAt).getTime() < Date.now()) {
    deleteSession(token);
    return undefined;
  }
  return session;
}

export function deleteSession(token: string): void {
  const db = loadDb();
  db.sessions = db.sessions.filter((s) => s.token !== token);
  saveDb(db);
}

export function getProjectsByUser(userId: string): StoredProject[] {
  return loadDb()
    .projects.filter((p) => p.userId === userId)
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
}

export function getProjectById(
  id: string,
  userId: string
): StoredProject | undefined {
  return loadDb().projects.find((p) => p.id === id && p.userId === userId);
}

export function getProjectByShareId(shareId: string): StoredProject | undefined {
  return loadDb().projects.find((p) => p.shareId === shareId);
}

export function createProject(project: StoredProject): StoredProject {
  const db = loadDb();
  db.projects.push(project);
  saveDb(db);
  return project;
}

export function updateProject(
  id: string,
  userId: string,
  patch: Partial<
    Pick<
      StoredProject,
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
      | 'shareId'
    >
  >
): StoredProject | undefined {
  const db = loadDb();
  const idx = db.projects.findIndex((p) => p.id === id && p.userId === userId);
  if (idx === -1) return undefined;

  const updated: StoredProject = {
    ...db.projects[idx],
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  db.projects[idx] = updated;
  saveDb(db);
  return updated;
}

export function deleteProject(id: string, userId: string): boolean {
  const db = loadDb();
  const prevLen = db.projects.length;
  db.projects = db.projects.filter((p) => !(p.id === id && p.userId === userId));
  if (db.projects.length === prevLen) return false;
  saveDb(db);
  return true;
}
