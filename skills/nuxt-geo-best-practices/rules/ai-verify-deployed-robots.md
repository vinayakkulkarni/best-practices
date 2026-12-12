---
title: Diff the Deployed robots.txt Against Your Source — Your CDN May Be Overriding It
impact: CRITICAL
impactDescription: A CDN-managed robots.txt block can prepend Disallow:/ for every AI crawler above your allowlist; first-match-wins makes your rules dead on arrival while the repo looks correct
tags: robots, ai-crawlers, cloudflare, cdn, verification, deployment, false-positive
---

## Diff the Deployed robots.txt Against Your Source — Your CDN May Be Overriding It

`ai-robots-allowlist` tells you what to put in `robots.txt`. This rule covers the
failure mode where that file is perfect in your repo, passes every unit test, and is
**not what the crawler receives**.

CDN and edge platforms increasingly ship AI-bot controls that inject their own
`robots.txt` content. Cloudflare's AI Crawl Control has a **Managed robots.txt**
setting that _prepends_ a block to whatever your origin serves. Because the Robots
Exclusion Protocol resolves on **first matching group**, an injected
`User-agent: GPTBot / Disallow: /` above your `Allow: /` silently wins. Your rules are
never evaluated.

Nothing in your codebase reflects this. CI is green. The file in git is correct.

**Incorrect (trusting the source file):**

```ts
// server/routes/robots.txt.ts — this is correct, and it is not enough
export default defineEventHandler(() => {
  return [
    'User-agent: GPTBot',
    'Allow: /',
    '',
    'User-agent: ClaudeBot',
    'Allow: /',
  ].join('\n');
});
```

```bash
# ❌ Verifying against localhost proves nothing about the edge
curl -s http://localhost:3000/robots.txt | grep -A1 GPTBot
```

**Correct (diff production against source, and assert per-bot):**

```bash
# ✅ 1. What does the world actually receive?
curl -s https://your-site.com/robots.txt > /tmp/deployed-robots.txt
diff <(curl -s http://localhost:3000/robots.txt) /tmp/deployed-robots.txt
# Any injected block appears here — usually ABOVE your own rules.

# ✅ 2. Assert the EFFECTIVE directive per bot (first match wins!)
for BOT in GPTBot ClaudeBot PerplexityBot Google-Extended CCBot; do
  printf '%-18s ' "$BOT"
  # Print the first Allow/Disallow following the FIRST group naming this bot
  awk -v bot="$BOT" '
    $0 ~ "^User-agent: *" bot "$" { hit=1; next }
    hit && /^(Allow|Disallow):/   { print; exit }
  ' /tmp/deployed-robots.txt
done
```

Expected output when the allowlist is genuinely live:

```
GPTBot             Allow: /
ClaudeBot          Allow: /
PerplexityBot      Allow: /
Google-Extended    Allow: /
CCBot              Allow: /
```

If any line reads `Disallow: /`, something upstream of your origin is answering, and
no amount of GEO work on the site will be seen.

### Where to look when they disagree

- **Cloudflare** — AI Crawl Control → **AI → Signals → "Managed robots.txt"**. Note
  this is a _different_ control from the crawler toggles under Security; those can
  already be off while Signals is still injecting. It is a dashboard toggle: the
  zone-settings API returns `9109 Unauthorized` for it, `/ai-audit/robots` returns
  `10000`, and the OpenAPI surface exposes **no write endpoint** — so this cannot be
  fixed in Terraform or a deploy script.
- **Vercel / Netlify** — a `robots.txt` in `public/` or a redirect/rewrite rule
  shadowing your dynamic route.
- **Reverse proxies** — nginx `location = /robots.txt` blocks serving a static file.
- **Security modules** — some Nuxt/Nitro security middleware emit their own robots
  directives.

**Measured:** on a production Nuxt site, the repo allowlisted GPTBot, ClaudeBot,
Google-Extended and CCBot correctly, while Cloudflare prepended `Disallow: /` for all
four. The audit's AI-crawler-access factor sat at 58/100 and the cause was invisible
from the codebase. Turning the managed setting off took that factor to **100** and the
aggregate score from 78 to 80 — with no code change at all.

### Make the diff a deploy gate

This drifts silently — someone enables a dashboard feature months later and no PR
records it. Assert it after every deploy:

```bash
# scripts/verify-robots.sh — exit non-zero if any AI bot is blocked at the edge
set -euo pipefail
ROBOTS=$(curl -fsS "https://your-site.com/robots.txt")
FAIL=0
for BOT in GPTBot ClaudeBot PerplexityBot Google-Extended; do
  EFFECTIVE=$(printf '%s\n' "$ROBOTS" | awk -v bot="$BOT" '
    $0 ~ "^User-agent: *" bot "$" { hit=1; next }
    hit && /^(Allow|Disallow):/   { print; exit }')
  if [ "$EFFECTIVE" = "Disallow: /" ]; then
    echo "BLOCKED at edge: $BOT"; FAIL=1
  fi
done
exit "$FAIL"
```

The general principle applies beyond robots: **for anything an external crawler
consumes — `robots.txt`, `llms.txt`, sitemaps, `.well-known/*`, `Link` headers — the
production response is the only source of truth.** Local tests verify your handler;
they cannot verify your edge.

Reference: sibling rules `ai-robots-allowlist`, `ai-llms-txt` · [Robots Exclusion Protocol RFC 9309 §2.2.1 (group matching)](https://www.rfc-editor.org/rfc/rfc9309.html#section-2.2.1) · [Cloudflare AI Crawl Control](https://developers.cloudflare.com/ai-crawl-control/)
