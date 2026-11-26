# TTU Transcript Services

A portal for submitting and tracking transcript-service requests. University staff, not this application, issue official academic records.

## Local development on Windows

### Requirements

- Node.js 24
- pnpm
- A Clerk development instance and its publishable/secret keys

### First-time setup

1. Open PowerShell in the repository root and install dependencies:

   ```powershell
   pnpm.cmd install
   ```

2. Copy `.env.example` to `.env` and replace the Clerk placeholder keys. To test checkout, add a Paystack **test** secret key as `PAYSTACK_SECRET_KEY`; never use a live key in local development. Set `FRONTEND_URL` to the address where Vite is running so Paystack can return applicants to their request. Local API and Vite development load this root `.env` ahead of inherited environment variables. Keep `.env` private and never commit it.

In Clerk's User & Authentication settings, use email address and password (username is not required), collect first and last name, and require email verification. Clerk owns the authentication form and password/session lifecycle; the portal reads the signed-in Clerk profile for the account name. The API independently requires a verified primary email before granting or retaining administrator access.

3. Start the API in one terminal:

   ```powershell
   pnpm.cmd --filter @workspace/api-server run dev
   ```

   Local development uses SQLite at `.local-storage/ttu-transcripts.sqlite`; the API creates and migrates this database automatically. No PostgreSQL server is needed locally.

   For PostgreSQL environments, reviewed migrations live in `lib/db/drizzle-postgres`. Generate a new migration after schema changes with `pnpm.cmd --filter @workspace/db run generate`, commit the generated SQL, and apply it with `DATABASE_URL=... pnpm.cmd --filter @workspace/db run migrate`. `drizzle-kit push` is for local SQLite development only; do not run it against production data.

4. Start the frontend in a second terminal:

   ```powershell
   pnpm.cmd --filter @workspace/ttu-transcripts run dev
   ```

5. Open `http://localhost:5173`. Vite forwards `/api` calls to the API on port 5000. Configure `localhost` as an allowed development origin in Clerk if sign-in is blocked.

Local uploads are saved under `.local-storage` at the repository root. They are private development data and are ignored by Git. When `LOCAL_OBJECT_STORAGE_DIR` is configured, the API uses this local storage instead of Replit's object-storage sidecar. `LOCAL_APP_ORIGIN` should match the local frontend URL so uploads use the same browser session. Without local storage configured, the deployed Google Cloud Storage/Replit path remains in use.

Set `TTU_ADMIN_EMAIL` in `.env` to the primary email of the one unified administrator's Clerk account. That account can configure services and prices and process requests in the staff queue. To transfer the role, an administrator can assign unified administrator access to another registered account; the previous administrator becomes an applicant. Legacy host accounts are downgraded to applicants when they next access the API and must be deliberately reassigned as administrator if appropriate. Services and prices are deliberately unavailable until configured through the admin interface.

Runtime access has two roles: applicant and administrator. There is exactly one administrator at a time; the database enforces this. The old `host` database enum value is retained only for compatibility with historical workflow events and is no longer an assignable access role.

For Paystack webhooks, configure the test dashboard to deliver events to `http://localhost:5000/api/payments/webhook` only when the API is reachable through a secure public test tunnel. Do not expose the local API without appropriate access controls. Payment success is confirmed server-to-server with Paystack; a browser redirect by itself never marks a request paid. The signed-in applicant callback and Paystack webhook both use the same idempotent verification path.

### Checks and builds

```powershell
pnpm.cmd run typecheck
pnpm.cmd run build
```

## Stack and source of truth

- Frontend: React, TypeScript, Vite, React Query, Wouter, and Clerk.
- Backend: Node.js, TypeScript, Express 5, and Clerk middleware.
- Database: PostgreSQL with Drizzle ORM in production; local development uses SQLite with the local schema in `lib/db/src/schema/sqlite.ts`.
- API: contract in `lib/api-spec/openapi.yaml`; Orval generates the React client and Zod types.
- File storage: private Google Cloud Storage on the deployed/Replit setup; local filesystem in local development.
- Workspace/package manager: pnpm workspaces.

## Where things live

- `artifacts/ttu-transcripts` — frontend.
- `artifacts/api-server` — Express API.
- `lib/db` — database schema and Drizzle config.
- `lib/api-spec` — OpenAPI contract and code generation.
- `lib/api-client-react` and `lib/api-zod` — generated API client and validation types.

If the OpenAPI contract changes, regenerate the client and schemas with:

```powershell
pnpm.cmd --filter @workspace/api-spec run codegen
```

## Important service boundary

This portal coordinates requests and their status; it does not create, store, or alter official academic records. Fees, turnaround estimates, and delivery regions must be set by an authorized administrator and must not be invented.

Applicants must provide a trimmed reason of at least 30 characters or upload a supporting letter. Identity documents and supporting letters are limited to 5 MB; completed transcript PDF uploads are limited to 20 MB. The quote displays service turnaround plus courier delivery time when applicable. The host queue supports status, delivery-method, and text filters and refreshes every 60 seconds.
