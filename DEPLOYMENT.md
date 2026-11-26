# NetMind AI Production Runbook

## Required server configuration

Set these in the deployment platform's secret/configuration manager, not in source control:

- `NODE_ENV=production`
- `TELEGRAM_BOT_TOKEN` — required for production Mini App initData verification.
- `ENCRYPTION_SECRET` — required; at least 16 characters and stable across restarts.
- `PORT` — optional; defaults to `3000`.
- `SERVER_HOST` — optional; defaults to `0.0.0.0`. Set `SERVER_HOST=127.0.0.1` when the application is behind a reverse proxy running on the same host.
- `TRUST_PROXY_HOPS` — defaults to `1` in production. Set it to the exact trusted reverse-proxy count (`0` through `5`).

Optional integrations:

- `TELEGRAM_WEBHOOK_SECRET` — required for webhook requests to be accepted.
- `TELEGRAM_MINI_APP_URL` — public HTTPS URL shown by the bot's Mini App button.
- `GEMINI_API_KEY` — needed for real Gemini assistant responses.
- `MIKROTIK_TLS_CA` — trusted CA PEM when routers use private/self-signed certificates.
- `MIKROTIK_ALLOW_PLAINTEXT` — leave unset/false; only explicitly enable for an approved compatibility case.
- `MIKROTIK_ALLOWED_CIDRS` — optional, trusted server-operator allowlist for specific private IPv4 subnets or IPv6 ULA ranges. Private destinations are denied when this is missing or empty. For example, set `MIKROTIK_ALLOWED_CIDRS=192.168.10.0/24` to permit router addresses in that subnet.
- `MIKROTIK_ALLOWED_PORTS` — optional, trusted server-operator comma-separated destination-port allowlist. When unset or empty, only RouterOS API ports `8728` and `8729` are allowed. Setting it replaces that list; include `8728,8729` if those defaults should remain permitted.
- `TELEGRAM_WEBHOOK_URL` — operator-side value for webhook registration; the server does not read it.

MikroTik destination controls are server-side policy, not frontend settings. The destination policy permits global unicast addresses and requires an explicit matching `MIKROTIK_ALLOWED_CIDRS` entry for private IPv4 or IPv6 ULA addresses. It always blocks loopback, link-local, unspecified, multicast, broadcast, cloud metadata, and other reserved or special-purpose ranges, even if a broad or malformed allowlist is supplied. Allowlist entries must be valid subnets wholly inside RFC1918 IPv4 or IPv6 ULA space; they cannot authorize those prohibited ranges. Custom destination ports require explicit operator configuration through `MIKROTIK_ALLOWED_PORTS`; user-provided router settings cannot expand either policy.

Frontend build-time setting:

- `VITE_APP_MODE=real` enables same-origin backend calls. Unset or any value other than `real` selects mock mode.

## Build and start

From the project directory on Windows:

```powershell
& $env:ComSpec /d /c 'npm run build'
& $env:ComSpec /d /c 'npm start'
```

The production server serves the generated `dist/` directory and the API from the same origin. Ensure the build environment has `VITE_APP_MODE=real` if production API integration is intended.

## HTTPS and reverse proxy

- Publish the application only through a public HTTPS endpoint. Telegram Mini Apps and webhook delivery require HTTPS.
- Terminate TLS at a maintained reverse proxy/load balancer and forward requests to the application port.
- Configure `TRUST_PROXY_HOPS` to the exact number of trusted proxy hops. The production default is one; keep the application port firewalled from untrusted direct access when trusting a proxy.
- Preserve the original host and HTTPS scheme through proxy configuration. Do not rely on arbitrary client-supplied forwarded headers.
- Keep the API, frontend, and `/api/*` requests on the same public origin.
- Restrict access to server-side secrets and keep `ENCRYPTION_SECRET` backed up securely.

## Telegram webhook registration

The application does not register its webhook automatically. After the HTTPS deployment is reachable, register it through a secured operator environment. The following is a placeholder-only command; do not paste real credentials into source files or shared shell history:

```cmd
curl.exe --fail-with-body --silent --show-error ^
  -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" ^
  -H "Content-Type: application/json" ^
  -d "{\"url\":\"https://<PUBLIC_HOST>/api/telegram/webhook\",\"secret_token\":\"<TELEGRAM_WEBHOOK_SECRET>\",\"allowed_updates\":[\"message\",\"callback_query\"]}"
```

Supply the token and webhook secret from a protected secret manager in the actual deployment procedure. Never include either value in logs or reports.

To check registration without echoing the bot token, enter it as a secure prompt in PowerShell, call `getWebhookInfo`, and print only non-secret status fields:

```powershell
$secureToken = Read-Host 'Telegram bot token' -AsSecureString
$tokenPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
try {
  $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPointer)
  $info = Invoke-RestMethod -Method Get -Uri "https://api.telegram.org/bot$token/getWebhookInfo"
  [pscustomobject]@{
    ApiOk = $info.ok
    WebhookConfigured = [bool]$info.result.url
    PendingUpdates = $info.result.pending_update_count
    LastErrorDate = $info.result.last_error_date
  }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPointer)
  Remove-Variable token -ErrorAction SilentlyContinue
  Remove-Variable secureToken -ErrorAction SilentlyContinue
  Remove-Variable info -ErrorAction SilentlyContinue
}
```

This performs an external Telegram API request and is a future operator action; it has not been run as part of this runbook's preparation.

## Health check

After deployment, verify the public HTTPS endpoint:

```cmd
curl.exe --fail-with-body --silent --show-error "https://<PUBLIC_HOST>/api/health"
```

The endpoint reports service status and integration-configured booleans. It does not validate Mini App initData, test Gemini, or prove webhook delivery.

## Future controlled MikroTik connection test

Only after Telegram authentication and deployment are verified:

1. Configure the router's API-SSL listener and a narrowly privileged read-only account.
2. Confirm network reachability from the application host to `<ROUTER_HOST>:8729`.
3. If the router certificate is privately signed, provide its trusted CA through `MIKROTIK_TLS_CA`; do not disable certificate verification.
4. Keep `MIKROTIK_ALLOW_PLAINTEXT` unset/false.
5. In the authenticated Mini App, use the existing network form with `<ROUTER_HOST>`, port `8729`, TLS enabled, and credentials entered only in the UI.
6. Validate with the application's connection-test action, review only sanitized results, and do not capture passwords, initData, or secret headers.

No live router test is implied by these instructions.
