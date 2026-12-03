# Sanchalak Team API (v1)

The contract between the open-source CLI (`sanchalak team …`, in this repository) and the hosted Team service. The client is MIT so anyone can read exactly what is sent; this page is the list.

Status: **draft, for the Team MVP**. Records and endpoints for policy, routing, lessons and Model Watch come later.

## What is sent, and what never is

Only the records below, field by field. The server rejects any field not listed here (`422`), so nothing extra can be stored by mistake.

**Never sent:**
- prompts or task text;
- diffs or file contents, and file paths;
- worker output (stdout, stderr, reports);
- API keys and environment variables;
- the repository's name or remote URL (a salted hash identifies the project).

`sanchalak team sync --dry-run` prints exactly the JSON that would be sent.

## Connection

- **Base URL:** `SANCHALAK_TEAM_URL`, or `sanchalak team login --url <url>`. It is saved in the team config, and only `https://` is accepted (`http://127.0.0.1` and `http://localhost` too, for testing).
- **Auth:** `Authorization: Bearer <device token>`.
  - The token comes from the device flow below.
  - It's saved as `SANCHALAK_TEAM_TOKEN` in `secrets.env` (mode 0600), so like every key it's kept out of workers' environments.
- **JSON:** UTF-8 in both directions.
- **Errors:** `{ "error": "<code>", "message": "<text>" }`, with:
  - `401` (bad or revoked token);
  - `422` (schema: `fields` lists the offending ones);
  - `429` (`Retry-After` header, seconds);
  - `5xx`, which the client retries later.

## Device flow (sign in), after RFC 8628

1. `POST /v1/device/code`, body `{ "client": "sanchalak-cli", "version": "<cli version>", "name": "<hostname>" }` (each optional, at most 100 characters; `name` becomes the device's name, shown on the approval page and the Devices page), answers `200`:
   ```json
   { "device_code": "…", "user_code": "ABCD-EFGH", "verification_uri": "https://…/device", "verification_uri_complete": "https://…/device?code=ABCD-EFGH", "interval": 5, "expires_in": 900 }
   ```
2. The CLI prints the code and the link, then polls `POST /v1/device/token` with `{ "device_code": "…" }` every `interval` seconds:
   - **`200`, approved:**
     ```json
     { "access_token": "…", "device_id": "dev_…", "org": { "id": "org_…", "name": "Acme" }, "plan": "team" }
     ```
   - **`400`** with `error`:
     - `authorization_pending`: keep polling;
     - `slow_down`: add 5 s to the interval;
     - `expired_token` or `access_denied`: stop and say so.

## `GET /v1/me`

`200`:
```json
{ "org": { "id": "org_…", "name": "Acme", "plan": "team", "trial_ends": "2027-01-01" | null }, "device": { "id": "dev_…", "name": "<hostname>" }, "user": { "email": "…" } }
```

## `POST /v1/ingest`

Body:
```json
{ "schema": 1, "device_id": "dev_…", "records": [ … at most 500 … ] }
```

Answer `200`:
```json
{ "accepted": 12, "duplicates": 3 }
```

**Idempotent:** a record whose `(type, id)` the server already has is counted as a duplicate and not stored again, so sending a batch twice is safe.

### Record: `run`

| Field | Type | Notes |
|---|---|---|
| `type` | `"run"` | |
| `id` | string | the run's folder name (e.g. `20261203-170306-build-J1`) |
| `project` | string | `sha256(salt + normalised git remote URL)`, hex, first 32 characters; the salt is per device, from the team config |
| `ts` | string | ISO 8601 start time |
| `role` | string | `build`, `fix`, `test`, `docs`, `review`, `ask` |
| `outcome` | string | `done`, `partial`, `failed`, `verify-failed`, `out-of-scope`, `blocked`, `waiting`, `answered`, `cancelled` |
| `task` | string or null | the plan task id (`T3`), never its text |
| `timings` | object | seconds per phase, keys from the run summary's `timings` (`context`, `base`, `guard`, `verify`, `checks`, `repro`, `isolate`, `review`) |
| `verify` | string or null | `PASS`, `FAIL`, `SKIPPED` |
| `gates` | object | gate name → `"pass"` / `"fail"` / `"skip"` (`scope`, `acceptance`, `repro`, `review`) |
| `files_changed` | integer | a count, never paths |
| `attempts` | integer | |
| `escalations` | integer | |

### Record: `attempt`

| Field | Type | Notes |
|---|---|---|
| `type` | `"attempt"` | |
| `id` | string | `<run id>:<n>` (n from 1, in order) |
| `run` | string | the run id |
| `provider` | string | the provider's name in the user's config |
| `model` | string or null | |
| `ok` | boolean | |
| `reason` | string | a short code: `ok`, `quota`, `timeout`, `auth`, `exit`, `empty`, `checks`, `other` (never the raw message) |
| `tokens_in`, `tokens_out`, `cache_read`, `cache_write` | integer or null | |
| `cost` | number or null | USD |
| `seconds` | number | |
| `edit_chars_saved` | integer or null | |

### Record: `saving`

| Field | Type | Notes |
|---|---|---|
| `type` | `"saving"` | |
| `id` | string | `sha256(ts + source + tokens + project)`, first 32 hex characters |
| `ts` | string | ISO 8601 |
| `source` | string | `diff`, `report`, `review-diff`, `free-model`, `edit-blocks` |
| `tokens` | integer | estimated tokens kept out of the controller's context |
| `project` | string or null | as in `run` |

## `DELETE /v1/devices/me`

"Forget this device": the server deletes the device and every record it sent, then revokes the token. Answers `202`. The client then removes its token and outbox.
