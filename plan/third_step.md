# Step 3 (25% → 38%): Authentication System (Login, Sign Up & Project Dashboard)

## Objective
Implement real product authentication (Login, Sign Up, Persistent Session, One-Click Demo User) backed by our Express API + persistent data store, plus a clean Project Dashboard (`/dashboard`) where authenticated users manage their floor plans.

---

## 1. Backend API & Persistence (`server/`)

### 3.1 Storage Layer (`server/src/storage.ts`)
- [ ] Persistent JSON/SQLite database file at `server/data/db.json` (auto-created on startup with safe atomic writes).
- [ ] Seed a default Demo User (`demo@draftspace.app` / `demo1234`) with 2 pre-built sample floor plans (e.g. *East-Facing 30×40 ft Residence* and *L-Shaped Modern Studio*) so new evaluators or demo users immediately see a rich product!
- [ ] Schema:
  - `users`: `{ id, name, email, passwordHash, salt, createdAt }`
  - `sessions`: `{ token, userId, expiresAt }`
  - `projects`: `{ id, userId, name, config, walls, openings, rooms, furniture, updatedAt, createdAt }`

### 3.2 Authentication Endpoints (`server/src/routes/authRoutes.ts`)
- [ ] Password hashing using Node built-in `crypto.scryptSync` + 16-byte random salt + `crypto.timingSafeEqual`.
- [ ] `POST /api/auth/register` — validates name, email, password (min 6 chars), prevents duplicate emails, creates user + session token.
- [ ] `POST /api/auth/login` — verifies credentials, returns `{ token, user: { id, name, email } }`.
- [ ] `POST /api/auth/demo` — logs directly into the seeded demo account for frictionless testing.
- [ ] `GET /api/auth/me` — returns current authenticated user from `Authorization: Bearer <token>`.
- [ ] `POST /api/auth/logout` — invalidates session token.

### 3.3 Project CRUD Endpoints (`server/src/routes/projectRoutes.ts`)
- [ ] All routes protected by `requireAuth` middleware (verifies token and scopes queries strictly to `req.user.id`).
- [ ] `GET /api/projects` — list all projects belonging to the signed-in user (sorted by `updatedAt` desc).
- [ ] `POST /api/projects` — create a new project with initial `config` and generated boundary walls.
- [ ] `GET /api/projects/:id` — fetch full project JSON.
- [ ] `PUT /api/projects/:id` — save updated `config`, `walls`, `openings`, `rooms`, `furniture`.
- [ ] `POST /api/projects/:id/duplicate` — clone an existing project.
- [ ] `DELETE /api/projects/:id` — delete project.

---

## 2. Frontend Auth & Project Dashboard (`client/`)

### 3.4 Auth Store & Route Guards (`client/src/store/authStore.ts`)
- [ ] Persist auth token in `localStorage` (`draftspace_token`) and validate on app boot via `/api/auth/me`.
- [ ] Implement `<ProtectedRoute>` (redirects to `/login` if unauthenticated) and `<GuestOnlyRoute>` (redirects `/login` & `/signup` to `/dashboard` if already signed in).

### 3.5 Login & Sign-Up Pages (`LoginPage.tsx`, `SignupPage.tsx`)
- [ ] Split-screen studio layout:
  - **Left:** Clean card/form with Email, Password (with visibility toggle), inline error messages (e.g., invalid password, email already exists), Submit CTA (`Sign in to Studio` / `Create Account`), and a clearly labeled **"Continue with Demo Account"** button.
  - **Right:** Blueprint visual showcase showing real floor-plan metrics, facing compass badge, and clean architectural styling.
- [ ] Seamless switch links between `/login` and `/signup`, plus back-to-home link (`/`).

### 3.6 Project Hub / Dashboard (`DashboardPage.tsx`)
- [ ] Top bar: Logo, Search saved plans input, User menu (`name`, `email`, `Sign out`).
- [ ] Hero Action Banner: **"+ Create New Floor Plan"** primary button (opens the Step 4 Parametric Plot Wizard) + quick-start unit badges (`ft`, `cm`, `m`, `in`).
- [ ] Saved Projects Grid:
  - Live mini-SVG preview rendered straight from each project's `walls` & `facing`!
  - Displays Project Title, Plot Size (`30 × 40 ft`), Facing (`East Facing`), Wall count / Carpet Area, Last Edited time.
  - Card Actions: **Open in Studio**, **Duplicate**, **Rename**, **Delete** (with confirmation).

---

## Acceptance Criteria for Step 3
1. Registering a new user persists across server restarts and isolates their projects from other users.
2. Logging in with invalid credentials displays clear inline validation errors; valid login or "Demo Account" navigates straight to `/dashboard`.
3. Refreshing `/dashboard` or `/studio/:id` retains authentication cleanly without losing session.
4. Direct navigation to `/dashboard` while logged out redirects to `/login`.
