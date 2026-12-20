# FleetCtrl deployment

Use Docker Compose v2. For a fresh installation, follow the [quick start](../README.md#docker-deployment).
Run the commands below from the directory containing `docker-compose.yml` and your private `.env`.
If Docker reports permission denied on its socket, use `sudo docker compose up -d` where authorized.
If you just joined the Docker group, sign out and back in to activate membership.

## Services and networking

| Service | Purpose |
| --- | --- |
| `fleetctrl` | One Node.js process serves Next.js, Hono and Better Auth on HTTP port 3000 and runs background jobs. |
| `postgres` | PostgreSQL 17 stores application state in `postgres_data`. |
| `rustfs` | Private S3 storage for installers, scripts and client updates in `rustfs-data`. |

On startup FleetCtrl applies pending Drizzle migrations and ensures the S3 bucket exists before listening.
Check readiness with `docker compose ps`, `docker compose logs fleetctrl` and `curl -fsS http://localhost:3000/api/health`.
The last command should return `{"status":"ok"}`. Adjust the host port if you changed `PORT`.

### HTTPS

Terminate TLS at your own reverse proxy. For a proxy on the same host set these values in `.env` and recreate
the app with `docker compose up -d`.

```dotenv
SITE_URL=https://fleetctrl.example.com
BIND_ADDRESS=127.0.0.1
PORT=3000
TRUST_PROXY=true
```

Forward the entire origin to `http://127.0.0.1:3000`. Preserve the host, path, query and authentication
headers including `Authorization` and `DPoP`. Forward the original scheme. Allow large uploads, long timeouts
and unbuffered event streams. A proxy in a different container needs a reachable address or a shared network.
For per-client sign-in limits, configure the proxy to overwrite `X-Forwarded-For` with the client IP.
Only enable `TRUST_PROXY` when clients cannot reach the application directly. Otherwise leave it disabled
to use the connecting IP address.

The app handles `/api/*` (devices and admin API), `/auth/*` (Better Auth) and all dashboard routes.
The default device URL is `SITE_URL` plus `/api`. Never strip this prefix at the proxy.
Keep the original public URL, `API_URL` and `JWT_SECRET` on upgrades so enrolled clients continue to authenticate.

## Updates

The pull commands below apply to standalone installations using the published image.
For a source checkout, use [local builds](#building-locally).

Back up first. Review changes in the release's Compose file and example settings. Keep your existing `.env`
and Compose project name so the same volumes are mounted.

```bash
docker compose pull
docker compose up -d --wait
```

When moving from the previous split v3 deployment, prepare external HTTPS first. Stop the old stack with
`docker compose down` **without** `-v` before replacing its Compose file. Keep a copy of that file.
Use the same database, bucket, volume names and secrets. Set the new HTTP `PORT` and point your proxy at it.
Remove obsolete proxy and `NEXT_PUBLIC_*` settings once you have verified the new deployment.

## Backup and restore

For the bundled services, take a cold backup. Stop all three services before copying either data volume.
These commands use the PostgreSQL image's tar utility to preserve numeric file ownership. Run in Bash
and keep the backup directory private because it contains credentials.

```bash
set -e
umask 077
backup="../fleetctrl-backup-$(date +%Y%m%d-%H%M%S)"
mkdir "$backup"
cp .env docker-compose.yml "$backup/"
docker compose stop
for service in postgres rustfs; do
  dir=/data
  if [ "$service" = postgres ]; then dir=/var/lib/postgresql/data; fi
  docker run --rm --volumes-from "$(docker compose ps -aq "$service"):ro" postgres:17.9 \
    tar -C "$dir" -cf - . > "$backup/$service.tar"
  tar -tf "$backup/$service.tar" >/dev/null
done
docker compose up -d --wait
```

If copying fails, fix the failure or restart the services with `docker compose up -d`. Store the backup
off the server. Retain the matching image versions. For an external database use its own backup procedure.

To restore, use an **empty deployment** on a clean host with the same PostgreSQL major version.
Copy the saved `.env` and Compose file into the deployment directory. Check that the volume names and
any bind mount paths point to empty locations. Set `backup` to the saved directory.

```bash
set -e
docker compose create postgres rustfs
for service in postgres rustfs; do
  dir=/data
  if [ "$service" = postgres ]; then dir=/var/lib/postgresql/data; fi
  docker run --rm -i --volumes-from "$(docker compose ps -aq "$service")" postgres:17.9 \
    tar -C "$dir" -xf - < "$backup/$service.tar"
done
docker compose up -d --wait
```

Verify login, device check-ins and a file download before switching traffic.

## Building locally

Inside a repository checkout, Compose loads `docker-compose.override.yml` automatically.
It builds `fleetctrl-hub:local` from the checked-out source on startup, using cached layers
when possible. This keeps the application and its settings on the same version even when
the published `latest` image still requires Convex.

From the repository's `docker/` directory, configure `.env` as above and run

```bash
docker compose up -d --wait
curl -fsS http://localhost:3000/api/health
```

If an older image reports missing `NEXT_PUBLIC_CONVEX_*` settings, keep your current `.env`
and volumes. With PostgreSQL and RustFS already healthy, run
`docker compose up -d --no-deps --wait fleetctrl` to replace only the application.
An explicit `-f docker-compose.yml` skips the override and selects the published image.

For development with hot reload see the [development instructions](../README.md#running-development).
From the repository root, `pnpm test:docker-build` builds the image and
`pnpm test:docker-deployment` checks a fresh HTTP deployment.
