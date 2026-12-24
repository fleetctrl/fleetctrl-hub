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

## Dashboard access

On a new Hub, open the dashboard and fill in **Set up FleetCtrl Hub**. Choose **Create administrator**
to create the first account and sign in. Restrict access to the Hub until you finish setup.
Anyone who can reach an empty Hub can create its first administrator.

Once any user exists, the dashboard shows the regular sign-in form. Public signup is disabled.
Only administrators can add users or issue invitations.

| Role | Access |
| --- | --- |
| User | View computers, basic inventory and connection status. Edit personal profile, password and sign-in security. |
| Administrator | Full fleet management, enrollment approval, enrollment keys and user management. |

Under **Management → Users**, choose **Create user** to set a name, email, password and role,
or **Invite user** to let someone choose their own name and password. Copy the invitation link
when it appears and share it privately with the intended recipient. Anyone with the link can claim
that account. Hub does not send email. Links are single-use, expire after seven days and can be
revoked from **Pending invitations**. To replace a lost link, revoke it and create another.

Administrators can change other users' roles and remove their accounts. Changing a role ends the
user's sessions. Demotion or removal also revokes invitations they issued. An administrator cannot
demote or remove their own account.

### Two-factor authentication and passkeys

Every user can protect their own account under **Account**.

- **Two-factor authentication** asks for a code from an authenticator app after the password.
  Save the ten backup codes shown during setup. Each one replaces a code once.
- **Passkeys** sign in with a fingerprint, face, device PIN or security key. They replace both the
  password and the code, so Hub accepts only passkeys that verify the user. The password keeps working.

Passkeys need HTTPS (or `localhost`) and belong to the host name in `SITE_URL`. After changing
that host name, users must sign in with their password and add new passkeys. Authenticator secrets
are encrypted with `BETTER_AUTH_SECRET`. Changing it makes existing authenticators and backup codes unusable.

If a user loses access, an administrator can choose **Reset sign-in security** on the Users page.
This turns off two-factor authentication, removes passkeys and signs the user out. If the only
administrator is locked out, run this against the Hub database and sign in with the password:

```sql
UPDATE "user" SET two_factor_enabled = false WHERE email = 'admin@example.com';
```

When upgrading, migration `0002_user_roles` keeps existing `admin` and `administrator` roles as
administrators. If there are none, the oldest account becomes the administrator. All remaining
accounts receive the User role. Review the Users page after upgrading.

## Computer power controls

See [Windows client updates](docs/client-updates.md) for signing, pilot groups and staged rollout.

Administrators can restart or shut down an online PC from Fleet. See the [Windows client patch and rollout instructions](docs/power-actions.md).
They can [synchronize a PC immediately](docs/device-events.md) and [wake an offline PC](docs/wake-on-lan.md) through another PC on the same network.

## Device enrollment

See [Enrolling Windows computers](docs/enrollment.md) for key-based setup, browser approval,
the HTTP contract and the changes required in the Windows client.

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
fields marked in `.env`. Keep the Hub private until you have created the first administrator.

```bash
docker compose up -d
docker compose ps
```

With the defaults, open [http://localhost:3000](http://localhost:3000) and
[create the first administrator](#dashboard-access). For HTTPS, put your own reverse proxy
in front of the HTTP port and use the public HTTPS origin in `SITE_URL`.

See the [deployment guide](docker/README.md) for proxy settings, local builds, updates, backups and recovery.
**Existing installations** must keep their original `API_URL`, `JWT_SECRET`, database and file volumes.

## Railpack deployment

Platforms such as Coolify and Dokploy can build the Hub from this repository with Railpack. Provide PostgreSQL
and S3 storage separately. See [Deploying with Railpack](docs/railpack.md).
