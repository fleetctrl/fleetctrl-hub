# FleetCtrl Hub

FleetCtrl Hub is a modern device management (MDM/Fleet Management) platform that enables centralized management of computers, groups, applications, and releases.

## Technologies

The project is built on the following technologies:

- **Frontend:** [Next.js](https://nextjs.org/) (App Router), [TanStack Query](https://tanstack.com/query)
- **API:** [Hono](https://hono.dev/) on Node.js: the device API, authentication and the dashboard's admin API
- **Database:** [PostgreSQL](https://www.postgresql.org/) with [Drizzle ORM](https://orm.drizzle.team/)
- **File storage:** [RustFS](https://rustfs.com/) (S3-compatible)
- **Authentication:** [Better Auth](https://better-auth.com/)
- **Styling:** [Tailwind CSS](https://tailwindcss.com/) & [Radix UI](https://www.radix-ui.com/)
- **Validation:** [Zod](https://zod.dev/)

## Getting Started

### Requirements

- **Node.js**: version 22 or newer
- **pnpm**: recommended package manager (version 10+)
- **Docker**: for the local Postgres and RustFS

### Installation

1. Clone the repository and install dependencies:
   ```bash
   git clone <repository-url>
   cd fleetctrl-hub
   pnpm install
   ```

2. Start Postgres (port 5433) and RustFS (port 9100):
   ```bash
   docker compose -f docker/docker-compose.dev.yml up -d
   ```

3. Create `.env.local` (read by both the API and Next.js) and fill in `JWT_SECRET` and `BETTER_AUTH_SECRET`
   (`openssl rand -hex 32`); the other defaults match the dev compose file:
   ```bash
   cp .env.example .env.local
   ```

4. Apply the database migrations:
   ```bash
   pnpm db:migrate
   ```

### Running Development

Run the API and the dashboard:

```bash
pnpm dev:api   # API on http://localhost:3001
pnpm dev       # dashboard on http://localhost:3000
```

Open [http://localhost:3000](http://localhost:3000). Next.js forwards `/api/*` and `/auth/*` to the API, so the
browser stays on one origin as it does in production. A device can use `http://localhost:3000/api`
as its server URL.

Other commands:

- `pnpm test`: unit, feature and device-contract tests on an in-memory Postgres (PGlite). With
  `TEST_DATABASE_URL=postgres://...` set, the concurrency tests also run against a real Postgres.
- `pnpm db:generate`: generate a SQL migration in `drizzle/` after changing a `schema.ts`.
- `pnpm lint`: includes the `feature-boundaries` rule; see `CLAUDE.md` for the code organization.

## Docker deployment

FleetCtrl runs the dashboard, Hono API and background jobs in one Node.js process. Compose also starts
PostgreSQL and RustFS on the private network. Only the application's HTTP port is published.

From a Git checkout, use the [local build instructions](docker/README.md#building-locally)
to run the code on your branch.

For a **new installation**, download the two files from the same release as your image or use the files from the default branch below.

```bash
mkdir fleetctrl && cd fleetctrl
curl -fsSLO https://raw.githubusercontent.com/fleetctrl/fleetctrl-hub/main/docker/docker-compose.yml
curl -fsSLO https://raw.githubusercontent.com/fleetctrl/fleetctrl-hub/main/docker/.env.example
cp .env.example .env
chmod 600 .env
nano .env
```

Set `SITE_URL` to the public origin. Run `openssl rand -hex 32` separately for each signing secret
and `openssl rand -hex 24` separately for each storage password. Paste the four outputs into the
fields marked in `.env`. Keep registration private until you have created the first administrator.

```bash
docker compose up -d
docker compose ps
```

Open [http://localhost:3000](http://localhost:3000) with the defaults. After signing up, set
`ALLOW_REGISTRATION=false` and run `docker compose up -d` again. For HTTPS, put your own reverse
proxy in front of the HTTP port and use the public HTTPS origin in `SITE_URL`.

See the [deployment guide](docker/README.md) for proxy settings, local builds, updates, backups and recovery.
**Existing installations** must keep their original `API_URL`, `JWT_SECRET`, database and file volumes.
