---
title: Keep API and Machine Hosts Out of the Index With a Header
impact: HIGH
impactDescription: robots.txt Disallow hides nothing that Google already knows; a noindex header on the response is the only reliable removal signal
tags: indexing, noindex, x-robots-tag, robots-txt, api-hosts, mcp, route-rules
---

## Keep API and Machine Hosts Out of the Index With a Header

A Nuxt deployment usually serves more than the marketing site: API routes, an MCP endpoint, a console, sometimes a whole second hostname for machine traffic. None of it belongs in search results.

`robots.txt` **is not a removal mechanism**. A `Disallow` line stops a compliant crawler from _fetching_ the URL. It does not remove a URL that is already indexed, and it does not stop other pages from linking to it — Google can still list a URL it learned about elsewhere, with no description, forever.

The reliable signal is on the response itself: `X-Robots-Tag`.

**Incorrect (robots.txt only, and only on the marketing host):**

```txt
# public/robots.txt
User-agent: *
Disallow: /api/
Disallow: /mcp/
```

```txt
# ❌ api.example.com has its own robots.txt that nobody wrote; the routes
# return 200 JSON and Google indexes the ones it has links to.
```

**Correct (noindex every machine response, and redirect retired hosts):**

```ts
// nuxt.config.ts — same-origin machine routes
export default defineNuxtConfig({
  routeRules: {
    '/api/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/mcp/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/.well-known/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
  },
});
```

```ts
// server/middleware/machine-hosts.ts — separate hostnames need a host check
import {
  defineEventHandler,
  getRequestURL,
  sendRedirect,
  setHeader,
} from 'nuxt/server';

const MACHINE_HOSTS = new Set([
  'api.example.com',
  'mcp.example.com',
  'console.example.com',
]);
const RETIRED_HOSTS = new Map([['old.example.com', 'https://example.com']]);

export default defineEventHandler((event) => {
  const url = getRequestURL(event);

  const retired = RETIRED_HOSTS.get(url.hostname);
  if (retired) {
    // ✅ 301, not a soft "we moved" page: the old URLs consolidate to the new host
    return sendRedirect(event, `${retired}${url.pathname}${url.search}`, 301);
  }

  if (MACHINE_HOSTS.has(url.hostname)) {
    setHeader(event, 'X-Robots-Tag', 'noindex, nofollow');
  }
});
```

`nofollow` matters for console and API hosts: a JSON response containing user-supplied URLs would otherwise pass link equity to arbitrary sites.

**Rules of thumb:**

| Surface                       | Signal                                                                  |
| ----------------------------- | ----------------------------------------------------------------------- |
| `/api/**`, `/mcp/**`          | `X-Robots-Tag: noindex` on every response                               |
| Separate `api.` / `mcp.` host | `X-Robots-Tag: noindex` set by hostname, plus `robots.txt: Disallow: /` |
| Staging / preview deployments | `X-Robots-Tag: noindex` — preview URLs are public and get discovered    |
| Retired hostname              | 301 to the equivalent path on the new host                              |
| A page you want removed       | `noindex` header (or meta tag); request removal in Search Console       |

**Verify on production — the header, not the file:**

```bash
# every machine route must answer with the header
for P in /api/health /mcp /.well-known/api-catalog; do
  printf '%-26s %s\n' "$P" \
    "$(curl -sI "https://example.com$P" | tr -d '\r' | grep -i '^x-robots-tag:' || echo 'MISSING')"
done

# a retired host must redirect, not serve 200
curl -sI https://old.example.com/pricing | head -n 1
# HTTP/2 301  ✅
```

Remember that a `noindex` takes effect on the **next** crawl. Removing a page from an index is Google's operation and is measured in days to weeks; the header is what makes it possible at all.

Reference: [Google — robots.txt is not a removal tool](https://developers.google.com/search/docs/crawling-indexing/robots/intro) · [Google — `X-Robots-Tag` and `noindex`](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag) · [Nitro route rules](https://nitro.build/guide/routing#route-rules)
