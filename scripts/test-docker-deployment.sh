#!/bin/sh
set -eu

ROOT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
DOCKER_DIR="${ROOT_DIR}/docker"
TMP_ROOT="${ROOT_DIR}/.tmp"

for tool in docker curl; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "$tool is required but was not found in PATH" >&2
    exit 1
  fi
done

# Compose gives shell variables priority over the test env file. Never mount installation data.
unset COMPOSE_FILE
unset POSTGRES_DATA_DIR RUSTFS_DATA_DIR DATABASE_URL POSTGRES_USER POSTGRES_DB RUSTFS_ACCESS_KEY
unset RUSTFS_SERVER_DOMAINS S3_BUCKET API_URL PORT BIND_ADDRESS SITE_URL
unset TRUST_PROXY POSTGRES_PASSWORD RUSTFS_SECRET_KEY JWT_SECRET BETTER_AUTH_SECRET

mkdir -p "${TMP_ROOT}"

PORT_SEED="$(date +%s)"
PROJECT_NAME="fleetctrl-smoke-${PORT_SEED}-$$"
DEFAULT_HTTP_PORT=$((20000 + PORT_SEED % 10000))
HTTP_PORT="${TEST_DOCKER_HTTP_PORT:-${DEFAULT_HTTP_PORT}}"
BASE_URL="${TEST_DOCKER_BASE_URL:-http://localhost:${HTTP_PORT}}"

RUN_DIR="$(mktemp -d "${TMP_ROOT}/${PROJECT_NAME}.XXXXXX")"
ENV_FILE="${RUN_DIR}/docker.env"
SETUP_HEADERS="${RUN_DIR}/setup.headers"
SETUP_BODY="${RUN_DIR}/setup.body"
SIGNIN_HEADERS="${RUN_DIR}/signin.headers"
SIGNIN_BODY="${RUN_DIR}/signin.body"
PROTECTED_HEADERS="${RUN_DIR}/protected.headers"
ANON_HEADERS="${RUN_DIR}/anon.headers"
PAGE_HEADERS="${RUN_DIR}/page.headers"
PAGE_BODY="${RUN_DIR}/page.body"
COOKIE_JAR="${RUN_DIR}/cookies.txt"
API_BODY="${RUN_DIR}/api.body"
UPLOAD_FILE="${RUN_DIR}/upload.bin"

ESC=$(printf '\033')
RESET="${ESC}[0m"
BOLD="${ESC}[1m"
DIM="${ESC}[2m"
CYAN="${ESC}[36m"
GREEN="${ESC}[32m"

STEP_DEPENDENCIES="[ ]"
STEP_BUILD="[ ]"
STEP_DEPLOY="[ ]"
STEP_SIGNIN_PAGE="[ ]"
STEP_ANON_REDIRECT="[ ]"
STEP_SETUP="[ ]"
STEP_SIGNIN="[ ]"
STEP_AUTH_PROTECTED="[ ]"
STEP_ADMIN_API="[ ]"
STEP_UPLOAD="[ ]"
STEP_PRESENCE="[ ]"
STEP_DEVICE_API="[ ]"

cleanup() {
  exit_code=$?

  if [ "$exit_code" -ne 0 ]; then
    echo "Docker deployment smoke test failed. Printing recent compose state..." >&2
    compose ps || true
    compose logs --tail=200 || true
  fi

  if [ "${KEEP_TEST_ENV:-false}" != "true" ]; then
    compose down -v --remove-orphans >/dev/null 2>&1 || true
    rm -rf "${RUN_DIR}"
  else
    echo "Keeping test environment because KEEP_TEST_ENV=true" >&2
    echo "Run dir: ${RUN_DIR}" >&2
  fi

  exit "$exit_code"
}
trap cleanup EXIT HUP INT TERM

compose() {
  docker compose \
    --project-name "${PROJECT_NAME}" \
    --env-file "${ENV_FILE}" \
    --project-directory "${DOCKER_DIR}" \
    "$@"
}

write_env_file() {
  cat > "${ENV_FILE}" <<EOF
SITE_URL=${BASE_URL}
PORT=${HTTP_PORT}
BIND_ADDRESS=${TEST_DOCKER_BIND_ADDRESS:-127.0.0.1}
BETTER_AUTH_SECRET=test-better-auth-secret-0123456789abcdef
JWT_SECRET=test-jwt-secret-0123456789abcdef
POSTGRES_PASSWORD=test-postgres-password
RUSTFS_SECRET_KEY=rustfs-secret-key
EOF
}

assert_http_code() {
  actual="$1"
  expected="$2"
  label="$3"

  if [ "${actual}" != "${expected}" ]; then
    echo "${label} returned HTTP ${actual}, expected ${expected}" >&2
    return 1
  fi
}

assert_contains() {
  file_path="$1"
  pattern="$2"
  label="$3"

  if ! grep -qi "${pattern}" "${file_path}"; then
    echo "${label} did not contain expected pattern: ${pattern}" >&2
    return 1
  fi
}

print_success_summary() {
  printf '\n'
  printf '%s+======================================================+%s\n' "${CYAN}${BOLD}" "${RESET}"
  printf '%s|           FleetCtrl Docker Smoke Test Passed         |%s\n' "${CYAN}${BOLD}" "${RESET}"
  printf '%s+======================================================+%s\n' "${CYAN}${BOLD}" "${RESET}"
  printf '%s  ____ _               _      ____ _        _        %s\n' "${GREEN}${BOLD}" "${RESET}"
  printf '%s / ___| |__   ___  ___| | __ / ___| |_ __ _| |_ _   _%s\n' "${GREEN}${BOLD}" "${RESET}"
  printf '%s| |   | ._ \\ / _ \\/ __| |/ /| |   | __/ _` | __| | | |%s\n' "${GREEN}${BOLD}" "${RESET}"
  printf '%s| |___| | | |  __/ (__|   < | |___| || (_| | |_| |_| |%s\n' "${GREEN}${BOLD}" "${RESET}"
  printf '%s \\____|_| |_|\\___|\\___|_|\\_\\ \\____|\\__\\__,_|\\__|\\__, |%s\n' "${GREEN}${BOLD}" "${RESET}"
  printf '%s                                                    |___/ %s\n' "${GREEN}${BOLD}" "${RESET}"
  printf '\n'
  printf '%sSummary%s\n' "${BOLD}" "${RESET}"
  printf '  %sProject:%s %s\n' "${DIM}" "${RESET}" "${PROJECT_NAME}"
  printf '  %sBase URL:%s %s\n' "${DIM}" "${RESET}" "${BASE_URL}"
  printf '  %sTest user:%s %s\n' "${DIM}" "${RESET}" "${TEST_EMAIL}"
  printf '\n'
  printf '%sChecklist%s\n' "${BOLD}" "${RESET}"
  printf '  %s %s FleetCtrl image built\n' "${GREEN}" "${STEP_BUILD}${RESET}"
  printf '  %s %s Postgres migrated, RustFS bucket created, API healthy\n' "${GREEN}" "${STEP_DEPENDENCIES}${RESET}"
  printf '  %s %s Dashboard and API on one HTTP port\n' "${GREEN}" "${STEP_DEPLOY}${RESET}"
  printf '  %s %s Public sign-in page reachable\n' "${GREEN}" "${STEP_SIGNIN_PAGE}${RESET}"
  printf '  %s %s Anonymous access redirected\n' "${GREEN}" "${STEP_ANON_REDIRECT}${RESET}"
  printf '  %s %s First administrator setup works\n' "${GREEN}" "${STEP_SETUP}${RESET}"
  printf '  %s %s Sign-in persists session cookie\n' "${GREEN}" "${STEP_SIGNIN}${RESET}"
  printf '  %s %s Authenticated protected access works\n' "${GREEN}" "${STEP_AUTH_PROTECTED}${RESET}"
  printf '  %s %s Admin API requires a session and serves data\n' "${GREEN}" "${STEP_ADMIN_API}${RESET}"
  printf '  %s %s File upload streams to RustFS with a server-side hash\n' "${GREEN}" "${STEP_UPLOAD}${RESET}"
  printf '  %s %s Presence stream (SSE) delivers events\n' "${GREEN}" "${STEP_PRESENCE}${RESET}"
  printf '  %s %s Device API matches the Windows client contract\n' "${GREEN}" "${STEP_DEVICE_API}${RESET}"
  printf '\n'
}

write_env_file
# Exercise the same automatic override discovery as docker compose up in a checkout.
if ! compose config --images | grep -Fxq 'fleetctrl-hub:local'; then
  echo "Expected the local FleetCtrl image in a source checkout" >&2
  exit 1
fi
echo "Building FleetCtrl..."
compose build fleetctrl
STEP_BUILD="[x]"

echo "Starting FleetCtrl, Postgres and RustFS..."
compose up -d --no-build --wait --wait-timeout 180
STEP_DEPENDENCIES="[x]"
STEP_DEPLOY="[x]"

echo "Checking public sign-in page..."
page_code="$(curl -sS -D "${PAGE_HEADERS}" -o "${PAGE_BODY}" -w '%{http_code}' "${BASE_URL}/sign-in")"
assert_http_code "${page_code}" "200" "Sign-in page"
assert_contains "${PAGE_HEADERS}" "content-type: text/html" "Sign-in response headers"
STEP_SIGNIN_PAGE="[x]"

echo "Checking anonymous access redirects away from protected routes..."
anon_code="$(curl -sS -D "${ANON_HEADERS}" -o /dev/null -w '%{http_code}' "${BASE_URL}/")"
if [ "${anon_code}" != "302" ] && [ "${anon_code}" != "303" ] && [ "${anon_code}" != "307" ]; then
  echo "Anonymous access to / should redirect, got HTTP ${anon_code}" >&2
  exit 1
fi
assert_contains "${ANON_HEADERS}" "${BASE_URL}/sign-in" "Anonymous protected route redirect"
STEP_ANON_REDIRECT="[x]"

TEST_EMAIL="docker-smoke-${PROJECT_NAME}@example.com"
TEST_PASSWORD='smoke-test-password'

echo "Setting up the first administrator..."
setup_code="$(curl -sS \
  -D "${SETUP_HEADERS}" \
  -o "${SETUP_BODY}" \
  -H "Content-Type: application/json" \
  -H "Origin: ${BASE_URL}" \
  --data "{\"name\":\"Docker Smoke\",\"email\":\"${TEST_EMAIL}\",\"password\":\"${TEST_PASSWORD}\"}" \
  -w '%{http_code}' \
  "${BASE_URL}/api/access/setup")"
assert_http_code "${setup_code}" "201" "Administrator setup"
assert_contains "${SETUP_BODY}" "\"id\"" "Administrator setup response"
curl -fsS -o "${API_BODY}" "${BASE_URL}/api/access/setup"
assert_contains "${API_BODY}" '"available":false' "Setup is closed"
STEP_SETUP="[x]"

echo "Signing in with the created user..."
signin_code="$(curl -sS \
  -c "${COOKIE_JAR}" \
  -D "${SIGNIN_HEADERS}" \
  -o "${SIGNIN_BODY}" \
  -H "Content-Type: application/json" \
  -H "Origin: ${BASE_URL}" \
  --data "{\"email\":\"${TEST_EMAIL}\",\"password\":\"${TEST_PASSWORD}\"}" \
  -w '%{http_code}' \
  "${BASE_URL}/auth/sign-in/email")"
assert_http_code "${signin_code}" "200" "Sign-in request"
assert_contains "${SIGNIN_BODY}" "\"user\"" "Sign-in response"

if ! grep -Fq 'better-auth.session_token' "${COOKIE_JAR}"; then
  echo "Sign-in response did not persist a Better Auth session cookie" >&2
  exit 1
fi
if compose logs fleetctrl | grep -q "Rate limiting skipped"; then
  echo "Better Auth could not determine the client IP" >&2
  exit 1
fi
curl -fsS -b "${COOKIE_JAR}" -o "${API_BODY}" "${BASE_URL}/api/admin/users"
assert_contains "${API_BODY}" '"role":"administrator"' "First user role"
STEP_SIGNIN="[x]"

echo "Checking authenticated access to protected routes..."
protected_code="$(curl -sS \
  -b "${COOKIE_JAR}" \
  -D "${PROTECTED_HEADERS}" \
  -o /dev/null \
  -H "Origin: ${BASE_URL}" \
  -w '%{http_code}' \
  "${BASE_URL}/dashboard")"
assert_http_code "${protected_code}" "200" "Authenticated protected request"
STEP_AUTH_PROTECTED="[x]"

echo "Checking the admin API..."
anon_api_code="$(curl -sS -o /dev/null -w '%{http_code}' "${BASE_URL}/api/admin/computers/all")"
assert_http_code "${anon_api_code}" "401" "Admin API without a session"
admin_code="$(curl -sS -b "${COOKIE_JAR}" -o "${API_BODY}" -w '%{http_code}' "${BASE_URL}/api/admin/computers/all")"
assert_http_code "${admin_code}" "200" "Admin API with a session"
assert_contains "${API_BODY}" "^\\[" "Computer list"
STEP_ADMIN_API="[x]"

echo "Uploading a file through the admin API..."
head -c 3145728 /dev/urandom > "${UPLOAD_FILE}"
upload_code="$(curl -sS -b "${COOKIE_JAR}" -o "${API_BODY}" -w '%{http_code}' \
  -X PUT -H "Content-Type: application/octet-stream" -H "X-File-Name: smoke.msi" \
  --data-binary "@${UPLOAD_FILE}" "${BASE_URL}/api/admin/files")"
assert_http_code "${upload_code}" "201" "File upload"
if command -v sha256sum >/dev/null 2>&1; then
  expected_sha=$(sha256sum "${UPLOAD_FILE}")
else
  expected_sha=$(shasum -a 256 "${UPLOAD_FILE}")
fi
expected_sha=${expected_sha%% *}
assert_contains "${API_BODY}" "${expected_sha}" "Upload response (server-computed SHA-256)"
assert_contains "${API_BODY}" "application/x-msi" "Upload response (MSI content type)"
STEP_UPLOAD="[x]"

echo "Checking the presence stream..."
curl -sS -N -b "${COOKIE_JAR}" --max-time 3 -o "${API_BODY}" "${BASE_URL}/api/admin/computers/presence" || true
assert_contains "${API_BODY}" ": connected" "Presence stream"
STEP_PRESENCE="[x]"

echo "Checking the device API..."
health_code="$(curl -sS -o "${API_BODY}" -w '%{http_code}' "${BASE_URL}/api/health")"
assert_http_code "${health_code}" "200" "Device API health"
assert_contains "${API_BODY}" '"status":"ok"' "Device API health"
version_code="$(curl -sS -o "${API_BODY}" -w '%{http_code}' "${BASE_URL}/api/client/version")"
assert_http_code "${version_code}" "200" "Client version"
enrolled_code="$(curl -sS -o "${API_BODY}" -w '%{http_code}' "${BASE_URL}/api/devices/unknown-device/is-enrolled")"
assert_http_code "${enrolled_code}" "404" "is-enrolled for an unknown device"
assert_contains "${API_BODY}" '"is_enrolled":false' "is-enrolled for an unknown device"
tasks_code="$(curl -sS -o "${API_BODY}" -w '%{http_code}' "${BASE_URL}/api/tasks")"
assert_http_code "${tasks_code}" "401" "Protected device route without DPoP"
assert_contains "${API_BODY}" "Missing DPoP header" "Protected device route without DPoP"
STEP_DEVICE_API="[x]"

print_success_summary
