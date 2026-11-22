#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${OSEE_BASE_URL:-http://localhost:8089}"
AUTH_HEADER="Authorization: Basic 3333"
BAZEL_CHECK_ZIP="/tmp/bazel_check.zip"
ERR_FILE=""

cleanup() {
  rm -f "${BAZEL_CHECK_ZIP}" "${ERR_FILE}"
}
trap cleanup EXIT

wait_for_osee() {
  local max_attempts=60
  local delay_secs=2
  local attempt=1

  echo "Waiting for OSEE server at ${BASE_URL}/health/http/headers..."
  while (( attempt <= max_attempts )); do
    if curl -fsSL --max-time 5 "${BASE_URL}/health/http/headers" >/dev/null 2>&1; then
      echo "OSEE server HTTP endpoint is ready (attempt ${attempt}/${max_attempts})."
      return 0
    fi
    sleep "${delay_secs}"
    attempt=$((attempt + 1))
  done

  echo "ERROR: OSEE server did not become ready at ${BASE_URL}/health/http/headers after $((max_attempts * delay_secs))s." >&2
  return 1
}

# Retry while OSGi JAX-RS bundles finish mounting after HTTP startup (000/404/502/503/504).
curl_osee() {
  local step_name="$1"
  local output_file="$2"
  shift 2

  local max_attempts=15
  local delay_secs=2
  local attempt=1
  local http_code=""
  local rc=0

  ERR_FILE="$(mktemp)"

  while (( attempt <= max_attempts )); do
    rc=0
    http_code="$(curl -fsSL --retry 3 --retry-delay 2 --write-out '%{http_code}' -o "${output_file}" "$@" 2>"${ERR_FILE}")" || rc=$?
    http_code="${http_code:-000}"

    if (( rc == 0 )); then
      rm -f "${ERR_FILE}"
      ERR_FILE=""
      echo "OK: ${step_name} (HTTP ${http_code})"
      return 0
    fi

    case "${http_code}" in
      000|404|502|503|504)
        if (( attempt < max_attempts )); then
          echo "Waiting for ${step_name} (HTTP ${http_code}, curl exit ${rc}, attempt ${attempt}/${max_attempts})..." >&2
          sleep "${delay_secs}"
          attempt=$((attempt + 1))
          continue
        fi
        ;;
    esac

    echo "ERROR: ${step_name} failed (HTTP ${http_code}, curl exit ${rc}):" >&2
    cat "${ERR_FILE}" >&2
    rm -f "${ERR_FILE}"
    ERR_FILE=""
    return 1
  done

  rm -f "${ERR_FILE}"
  ERR_FILE=""
  return 1
}

wait_for_osee

curl_osee "initialize ORCS datastore" /dev/null \
  --request POST "${BASE_URL}/orcs/datastore/initialize" \
  --header "${AUTH_HEADER}" \
  --header 'Content-Type: application/json' \
  --data-raw '{
	"id": "11",
	"name": "OSEE",
	"userId": "11",
	"active": true,
	"email": "osee@gmail.com",
	"loginIds": ["11"]
}'

curl_osee "initialize ORCS synonyms" /dev/null \
  --request POST "${BASE_URL}/orcs/datastore/synonyms" \
  --header "${AUTH_HEADER}"

curl_osee "initialize ATS config" /dev/null \
  --request PUT "${BASE_URL}/ats/config/init/ats" \
  --header "${AUTH_HEADER}"

curl_osee "initialize ATS demo data" /dev/null \
  --request PUT "${BASE_URL}/ats/config/init/demo" \
  --header "${AUTH_HEADER}"

curl_osee "clear ATS cache" /dev/null \
  --request GET "${BASE_URL}/ats/config/clearcache" \
  --header "${AUTH_HEADER}"

curl_osee "verify ORCS Bazel applicability zip" "${BAZEL_CHECK_ZIP}" \
  --request GET "${BASE_URL}/orcs/branch/8/applic/bazel" \
  --header "${AUTH_HEADER}"

if [[ ! -s "${BAZEL_CHECK_ZIP}" ]]; then
  echo "ERROR: ${BASE_URL}/orcs/branch/8/applic/bazel returned an empty file." >&2
  exit 1
fi

echo "Verified non-empty Bazel applicability archive (${BAZEL_CHECK_ZIP})."
