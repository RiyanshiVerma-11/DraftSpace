import { describe, expect, it, beforeEach, afterAll } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createApp } from '../index.js';
import { resetDbForTesting } from '../storage.js';

const app = createApp();
const server = app.listen(0);
const { port } = server.address() as AddressInfo;
const baseUrl = `http://127.0.0.1:${port}/api`;

beforeEach(() => {
  resetDbForTesting();
});

afterAll(() => {
  server.close();
});

describe('Auth & Project API', () => {
  it('supports demo login and fetching seeded projects', async () => {
    const demoRes = await fetch(`${baseUrl}/auth/demo`, { method: 'POST' });
    expect(demoRes.status).toBe(200);
    const demoBody = (await demoRes.json()) as {
      token: string;
      user: { email: string };
    };
    expect(demoBody.user.email).toBe('demo@draftspace.app');

    const projRes = await fetch(`${baseUrl}/projects`, {
      headers: { Authorization: `Bearer ${demoBody.token}` },
    });
    expect(projRes.status).toBe(200);
    const projBody = (await projRes.json()) as { projects: unknown[] };
    expect(projBody.projects.length).toBeGreaterThanOrEqual(2);
  });

  it('registers user, isolates projects, and supports full CRUD', async () => {
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Architect',
        email: 'architect@test.dev',
        password: 'password123',
      }),
    });
    expect(regRes.status).toBe(201);
    const { token } = (await regRes.json()) as { token: string };

    // Should reject unauthenticated access
    const unauthRes = await fetch(`${baseUrl}/projects`);
    expect(unauthRes.status).toBe(401);

    // Create project
    const createRes = await fetch(`${baseUrl}/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: 'My 30x40 Plan',
        config: {
          unit: 'ft',
          breadthMm: 9144,
          lengthMm: 12192,
          facing: 'east',
          orientationMode: 'front-bottom',
          showSunlight: true,
          plotShape: 'rectangle',
          lShapeCutout: { widthMm: 3048, depthMm: 3048, corner: 'tr' },
          boundaryWallWidthMm: 228.6,
          innerWallWidthMm: 114.3,
          defaultWallHeightMm: 3048,
        },
        walls: [],
      }),
    });
    expect(createRes.status).toBe(201);
    const { project } = (await createRes.json()) as {
      project: { id: string; name: string };
    };
    expect(project.name).toBe('My 30x40 Plan');

    // Update project
    const updateRes = await fetch(`${baseUrl}/projects/${project.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name: 'Updated Plan' }),
    });
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as { project: { name: string } };
    expect(updated.project.name).toBe('Updated Plan');

    // Create public share link and fetch without auth
    const shareRes = await fetch(`${baseUrl}/projects/${project.id}/share`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(shareRes.status).toBe(200);
    const { shareId } = (await shareRes.json()) as { shareId: string };
    expect(shareId).toBeTruthy();

    const publicRes = await fetch(`${baseUrl}/projects/public/${shareId}`);
    expect(publicRes.status).toBe(200);
    const publicBody = (await publicRes.json()) as {
      project: { name: string; userId?: string };
    };
    expect(publicBody.project.name).toBe('Updated Plan');
    expect(publicBody.project.userId).toBeUndefined();

    // Revoke share link
    const revokeRes = await fetch(`${baseUrl}/projects/${project.id}/share`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(revokeRes.status).toBe(200);
    const goneRes = await fetch(`${baseUrl}/projects/public/${shareId}`);
    expect(goneRes.status).toBe(404);

    // Delete project
    const delRes = await fetch(`${baseUrl}/projects/${project.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(delRes.status).toBe(200);
  });

  it('exposes /api/ai/status without leaking secrets and enforces auth', async () => {
    const unauth = await fetch(`${baseUrl}/ai/status`);
    expect(unauth.status).toBe(401);

    const demoRes = await fetch(`${baseUrl}/auth/demo`, { method: 'POST' });
    const { token } = (await demoRes.json()) as { token: string };

    const hdrStatus = await fetch(`${baseUrl}/ai/status`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Gemini-Api-Key': 'test-gemini-key-placeholder-1234',
        'X-Groq-Api-Key': 'test-groq-key-placeholder-1234',
      },
    });
    expect(hdrStatus.status).toBe(200);
    const raw = await hdrStatus.text();
    expect(raw).not.toContain('test-gemini-key-placeholder-1234');
    expect(raw).not.toContain('test-groq-key-placeholder-1234');
    const parsed = JSON.parse(raw) as {
      geminiConfigured: boolean;
      groqConfigured: boolean;
      geminiSource: string;
      groqSource: string;
    };
    expect(parsed.geminiConfigured).toBe(true);
    expect(parsed.groqConfigured).toBe(true);
    expect(parsed.geminiSource).toBe('header');
    expect(parsed.groqSource).toBe('header');

    const emptyGen = await fetch(`${baseUrl}/ai/generate-plan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ prompt: '30x40 ft 2BHK' }),
    });
    // Without .env keys set in test env, returns 400 NO_API_KEY_CONFIGURED cleanly
    expect([400, 200, 502]).toContain(emptyGen.status);

    const missingPhoto = await fetch(`${baseUrl}/ai/analyze-room-photo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ roomType: 'bedroom' }),
    });
    expect(missingPhoto.status).toBe(400);
  });
});
