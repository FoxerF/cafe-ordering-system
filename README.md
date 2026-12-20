# Café Ordering System

A full-stack web application for browsing a café menu, building a cart, placing a preorder for pickup, and managing menu items and orders from an administrator panel.

## Technology

- Frontend: React, TypeScript, Vite
- Backend: Node.js, Express, TypeScript
- Database: SQLite
- ORM: Prisma 7 with the better-sqlite3 adapter
- Administrator authentication: JWT

## Requirements

- Node.js compatible with the project's Vite 8 dependencies
- npm

## Setup

### Backend

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Edit `backend/.env` and set `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`. Use a strong private JWT secret and a unique administrator password. Never commit `.env`.

Apply database migrations, create/update the administrator account, and start the API:

```powershell
npx prisma migrate deploy
npm run seed
npm run dev
```

The API listens on `http://localhost:3000`. Health check: `http://localhost:3000/api/health`.

### Frontend

Open a second terminal from the repository root:

```powershell
cd frontend
npm install
npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`). The API URL defaults to `http://localhost:3000/api`; set `VITE_API_URL` in `frontend/.env` to override it.

## Useful commands

Backend commands (from `backend/`):

```powershell
npm run dev
npm run build
npm run seed
npm test
npm run test:coverage
```

`npm test` automatically applies the committed migrations to the separate `backend/test.db` test database. It does not use or clear `backend/dev.db`.

Frontend commands (from `frontend/`):

```powershell
npm run dev
npm run build
npm run lint
```

## Main workflows

- Customers browse products, manage a cart (saved in browser local storage), choose a pickup slot, place an order, and view its status and pickup code.
- Administrators sign in to manage categories, products, pickup slots, and orders.

## Security notes

- New order numbers include a 128-bit random component. Existing order numbers are not rewritten.
- Public order lookup is limited to 30 requests per minute per IP.
- Administrator login is limited to five failed attempts per 15 minutes per IP; successful attempts do not consume the failure allowance.
- Rate-limit state is in memory and resets when the server restarts. Multi-instance deployments need a shared rate-limit store and an appropriately configured trusted proxy.
- The cart stored in local storage is user-controlled convenience data. The server remains authoritative for product availability and order prices.
- Keep `.env` private and never commit real credentials or database files.

## Current limitations

- Rate limiting uses an in-memory store suitable for this single-instance MVP, not a multi-instance production deployment.
- Order status is loaded when the order page opens and can be refreshed manually.
