---
title: Set Canonical URLs and og:url on Every Page
impact: HIGH
impactDescription: Prevents duplicate content penalties and ensures correct social sharing URLs
tags: seo, canonical, og-url, duplicate-content, useHead
---

## Set Canonical URLs and og:url on Every Page

Every public page must have a `<link rel="canonical">` tag and an `og:url` meta tag pointing to the authoritative URL. Without these, search engines may index duplicate URLs (with/without trailing slashes, query params, etc.) and social platforms may display wrong URLs.

**Incorrect (missing canonical):**

```vue
<script setup lang="ts">
  // ❌ WRONG — No canonical URL, no og:url
  useSeoMeta({
    title: 'About Us',
    description: 'Learn about our team.',
    ogTitle: 'About Us',
    // Missing: ogUrl, canonical link
  });
</script>
```

**Correct (canonical + og:url):**

```vue
<script setup lang="ts">
  // ✅ CORRECT — Both canonical link and og:url
  const config = useRuntimeConfig();
  const baseUrl = config.public.baseUrl || 'https://example.com';
  const canonicalUrl = `${baseUrl}/about`;

  useHead({
    link: [{ rel: 'canonical', href: canonicalUrl }],
  });

  useSeoMeta({
    title: 'About Us',
    description: 'Learn about our team.',
    ogUrl: canonicalUrl,
    ogTitle: 'About Us',
    ogDescription: 'Learn about our team.',
    // ... rest of meta
  });
</script>
```

**Best practice — use the `usePageSeo` composable:**

```vue
<script setup lang="ts">
  // ✅ BEST — usePageSeo handles canonical and og:url automatically
  usePageSeo({
    title: 'About Us',
    description: 'Learn about our team.',
    path: '/about',
  });
</script>
```

**Runtime config setup:**

```typescript
// nuxt.config.ts
export default defineNuxtConfig({
  runtimeConfig: {
    public: {
      baseUrl: process.env.NUXT_PUBLIC_BASE_URL || 'https://example.com',
    },
  },
});
```

**Key rules:**

- Canonical URL must be **absolute** (full URL with protocol and domain)
- Canonical URL should **not** include query parameters unless they change the page content
- Canonical URL should be **consistent** — pick either with or without trailing slash, never both
- `og:url` should match the canonical URL exactly
- The canonical must be present in the **server-rendered HTML** — Nuxt SSR via `useHead`/`usePageSeo` does this by default. Never inject it client-only: Google's guidance is that JavaScript shouldn't change the canonical, and a client-only tag may never be seen by the crawler.

### The canonical must resolve to a 200, not to a redirect

The canonical declares the URL you want indexed. If that URL itself redirects, you have told Google two contradictory things and Search Console reports one of:

| GSC status                                  | What it means                                                                |
| ------------------------------------------- | ---------------------------------------------------------------------------- |
| `Page with redirect`                        | The canonical target is a redirect — Google indexes neither URL cleanly      |
| `Alternate page with proper canonical tag`  | Expected for the non-canonical copy; a problem only when it is the canonical |
| `Duplicate without user-selected canonical` | Both `/x` and `/x/` return 200 and neither declares the other as canonical   |

Pick **one** trailing-slash form for the whole site, serve it with 200, and permanently redirect the other. `/x` and `/x/` both answering 200 without a canonical is the exact shape that produces `Duplicate without user-selected canonical`.

**Incorrect (both forms answer 200, canonical points at a redirect):**

```ts
// ❌ `/pricing/` and `/pricing` both render, and the canonical says `/pricing/`
useHead({ link: [{ rel: 'canonical', href: `${baseUrl}/pricing/` }] });
```

**Correct (normalise with a permanent redirect, then canonicalise the survivor):**

```ts
// server/middleware/trailing-slash.ts
import { defineEventHandler, getRequestURL, sendRedirect } from 'nuxt/server';

export default defineEventHandler((event) => {
  const url = getRequestURL(event);
  if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
    // 308 keeps the method and is permanent; pick 301 if you only serve GET
    return sendRedirect(
      event,
      url.pathname.replace(/\/+$/, '') + url.search,
      308,
    );
  }
});
```

```vue
<script setup lang="ts">
  // ✅ no trailing slash — this is the form that returns 200
  usePageSeo({
    title: 'Pricing',
    description: 'Plans and limits.',
    path: '/pricing',
  });
</script>
```

**Assert it — per page, against the deployed origin:**

```bash
for P in / /pricing /blog/example-post; do
  URL=$(curl -s "https://example.com$P" \
    | grep -oE '<link rel="canonical" href="[^"]+"' \
    | sed 's/.*href="//; s/"//')
  printf '%-40s %s\n' "$URL" "$(curl -s -o /dev/null -w '%{http_code} %{num_redirects}' "$URL")"
 done
# 200 0 = correct. `30x 1` = the canonical points at a redirect. `000` = it 404s.
```

```ts
// tests/e2e/canonical-is-final.test.ts
import { describe, expect, it } from 'vitest';

const PAGES = ['/', '/pricing', '/blog/example-post'];

describe('canonical URLs', () => {
  it.each(PAGES)('%s declares a canonical that returns 200', async (path) => {
    const html = await $fetch<string>(path);
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];

    expect(canonical, `no canonical on ${path}`).toBeTruthy();

    const response = await fetch(canonical!, { redirect: 'manual' });
    expect(response.status, `${canonical} is not a final 200`).toBe(200);
  });
});
```

Run this against the built server (or the deployed origin), not against a dev server that resolves both forms.

Reference: [Google Canonical URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls) · [Google — Page indexing report statuses](https://support.google.com/webmasters/answer/7440203)
