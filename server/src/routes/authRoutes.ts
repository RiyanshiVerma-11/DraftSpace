import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import {
  generateSessionToken,
  hashPassword,
  requireAuth,
  verifyPassword,
  type AuthenticatedRequest,
} from '../auth.js';
import {
  createSession,
  createUser,
  deleteSession,
  getUserByEmail,
} from '../storage.js';

export const authRouter = Router();

function makeExpiry(): string {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return d.toISOString();
}

authRouter.post('/register', (req: Request, res: Response) => {
  const { name, email, password } = req.body as {
    name?: string;
    email?: string;
    password?: string;
  };

  if (!name || name.trim().length < 2) {
    res.status(400).json({ error: 'Name must be at least 2 characters.' });
    return;
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (!password || password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (getUserByEmail(normalizedEmail)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const { hash, salt } = hashPassword(password);
  const user = createUser({
    id: `user-${crypto.randomUUID()}`,
    name: name.trim(),
    email: normalizedEmail,
    passwordHash: hash,
    salt,
    createdAt: new Date().toISOString(),
  });

  const token = generateSessionToken();
  createSession({
    token,
    userId: user.id,
    createdAt: new Date().toISOString(),
    expiresAt: makeExpiry(),
  });

  res.status(201).json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
    },
  });
});

authRouter.post('/login', (req: Request, res: Response) => {
  const { email, password } = req.body as {
    email?: string;
    password?: string;
  };

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const user = getUserByEmail(email);
  if (!user || !verifyPassword(password, user.salt, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = generateSessionToken();
  createSession({
    token,
    userId: user.id,
    createdAt: new Date().toISOString(),
    expiresAt: makeExpiry(),
  });

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
    },
  });
});

authRouter.post('/demo', (_req: Request, res: Response) => {
  const demoUser = getUserByEmail('demo@draftspace.app');
  if (!demoUser) {
    res.status(500).json({ error: 'Demo account unavailable.' });
    return;
  }

  const token = generateSessionToken();
  createSession({
    token,
    userId: demoUser.id,
    createdAt: new Date().toISOString(),
    expiresAt: makeExpiry(),
  });

  res.json({
    token,
    user: {
      id: demoUser.id,
      name: demoUser.name,
      email: demoUser.email,
      createdAt: demoUser.createdAt,
    },
  });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: req.user });
});

authRouter.post('/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (req.token) deleteSession(req.token);
  res.json({ ok: true });
});
