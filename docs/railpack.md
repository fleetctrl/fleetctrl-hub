# Deploying with Railpack

[`railpack.json`](../railpack.json) lets platforms that build with [Railpack](https://railpack.com) run
FleetCtrl from the Git repository without the [`Dockerfile`](../Dockerfile). It builds the dashboard and
the API on Node.js 22. On startup it applies pending migrations, then serves everything from one process.
Without this file Railpack would start only the Next.js dashboard.

Railpack builds the application only. Provide PostgreSQL and S3-compatible storage as separate services
with persistent volumes. The versions used by [Docker Compose](../docker/docker-compose.yml) are PostgreSQL 17 and RustFS.

## Platform settings

Select Railpack as the builder and use the repository root as the base directory. Leave the platform's
build and start command fields empty because they override `railpack.json`.

| Platform | Builder |
| --- | --- |
| Coolify | Choose **Railpack** in **Build pack**. |
| Dokploy | Choose the **Railpack** build type. |
| Railway | Railway [documents](https://docs.railway.com/reference/config-as-code) that it always builds with a `Dockerfile` if it finds one. The log then says `Using detected Dockerfile!`. That image runs the same application with the same variables. |

- Route HTTP traffic to the application port. It listens on `PORT`, 3000 by default.
- Set the health check path to `/api/health`.
- Forward the whole origin without stripping `/api`. Allow large uploads, long timeouts and unbuffered
  event streams as described in the [deployment guide](../docker/README.md#https).

## Environment variables

Set these at runtime. The build does not need them. Copy [`railpack.env.example`](../railpack.env.example)
into the platform's environment settings and fill it in.

| Variable | Value |
| --- | --- |
| `SITE_URL` | Public origin without a trailing slash, such as `https://fleetctrl.example.com` |
| `API_URL` | `SITE_URL` plus `/api`. Compose derives it, Railpack does not. Devices cannot authenticate without it. |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Output of `openssl rand -hex 32` |
| `BETTER_AUTH_SECRET` | A separate output of `openssl rand -hex 32` |
| `S3_ENDPOINT` | Storage URL reachable from the application, such as `http://rustfs:9000` |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Storage credentials |
| `S3_BUCKET` | Optional, `fleetctrl-files` by default. Created on startup if missing. |
| `S3_REGION` | Optional, `us-east-1` by default |
| `ALLOW_REGISTRATION` | Optional. Set to `false` after [creating the first administrator](../README.md#dashboard-access). |
| `TRUST_PROXY` | Optional. Set to `true` only if the platform's proxy is the sole entry point and overwrites `X-Forwarded-For`. |

When moving an existing installation keep its `API_URL`, `JWT_SECRET`, database and bucket.
Changing the URL or the secret breaks authentication for enrolled devices.

## Building locally

Install the [Railpack CLI](https://railpack.com/installation) and Docker with Buildx, then run from the
repository root:

```bash
railpack prepare . --plan-out .tmp/railpack-plan.json
docker buildx build --load -t fleetctrl-hub:railpack \
  --build-arg BUILDKIT_SYNTAX=ghcr.io/railwayapp/railpack-frontend \
  -f .tmp/railpack-plan.json .
```

Use the same version of the CLI and the frontend image.
`railpack plan .` prints the resolved plan without Docker.
