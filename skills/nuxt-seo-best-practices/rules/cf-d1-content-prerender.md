---
title: Prerender Content Pages When @nuxt/content Runs on D1
impact: CRITICAL
impactDescription: A runtime D1 dump import can stop partway and leave most pages 404, and Pages serves a 200 soft-404 unless a 404.html is prerendered
tags: cloudflare, d1, nuxt-content, prerender, 404, pages, soft-404, deployment
---

## Prerender Content Pages When @nuxt/content Runs on D1

`@nuxt/content` v3 does not read markdown at request time. It parses every collection at build time into a SQLite **dump**, then **restores that dump into the target database on the first query** — the docs call it "restoring dump on cold start".

On a Cloudflare Pages/Workers deployment with `database.type: 'd1'`, "cold start" is a request-time operation inside the Pages Function, subject to the platform's CPU and time limits and to D1's import path. When that restore stops partway, the module's integrity check considers the database initialised and serves whatever made it in.

The symptom is not an error page. It is a site where some content pages render and the rest 404:

```
/blog/first-post     200
/blog/second-post    200
...
/blog/twelfth-post   404   ← dump import stopped here, no error in the logs
```

Seen in production at **11 of 33 pages present**. Every local build was green: the restore completes locally because nothing interrupts it.

**Incorrect (content resolved at request time on Pages):**

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  content: {
    database: { type: 'd1', binding: 'DB' }, // runtime dump restore
  },
  // no prerender config — every content URL is a Function invocation
});
```

**Correct (remove content from the request path, and give Pages a real 404):**

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  content: {
    database: { type: 'd1', binding: 'DB' },
  },
  nitro: {
    prerender: {
      // Pages matches /about from /about.html and redirects the .html form,
      // so flat files are safe and avoid the trailing-slash canonical problem
      autoSubfolderIndex: false,
      crawlLinks: true,
      failOnError: true,
      routes: [
        '/',
        // ✅ Pages falls back to the root index.html (HTTP 200) for unmatched
        // paths unless a 404.html exists — prerender one or every bad URL
        // is a soft 404 that Google reports as "Soft 404"
        '/404.html',
      ],
    },
  },
});
```

Prerendering also makes the D1 binding unnecessary at request time for those routes: the HTML is generated during the build, so a partial runtime import can no longer take pages down.

**Do not rely on `crawlLinks` alone.** It follows `<a href>` from `/`, so a page reachable only from the sitemap or from an external link is never prerendered. Derive the list from the collection (or from your sitemap route) in a build hook, and add it to `prerender.routes`:

```ts
// modules/prerender-content.ts
import { defineNuxtModule } from '@nuxt/kit';

export default defineNuxtModule({
  setup(_options, nuxt) {
    nuxt.hook('nitro:config', (config) => {
      config.prerender ??= {};
      config.prerender.routes ??= [];
    });
  },
});
```

Whatever builds the list, assert the count after the build — silently missing routes are the exact failure this rule prevents:

```bash
# number of prerendered content pages must equal the number of source documents
ls .output/public/blog/*.html | wc -l
```

**Verify on the deployed origin, not locally:**

```bash
# 1. every advertised URL returns 200 with a real body
curl -s https://example.com/sitemap.xml \
  | grep -oE '<loc>[^<]+' | sed 's/<loc>//' \
  | while read -r URL; do
      printf '%-50s %s\n' "$URL" "$(curl -s -o /dev/null -w '%{http_code}' "$URL")"
    done

# 2. an unknown path returns 404, not a 200 shell
curl -s -o /dev/null -w '%{http_code}\n' https://example.com/blog/does-not-exist
# 404 = correct; 200 = soft 404, your /404.html was not prerendered

# 3. the body is not an empty app shell
curl -s https://example.com/blog/first-post | grep -c '<h1'
```

Reference: [@nuxt/content — Database (dump generation and cold-start restore)](https://content.nuxt.com/docs/advanced/database) · [Cloudflare Pages — Not Found behaviour and SPA fallback](https://developers.cloudflare.com/pages/configuration/serving-pages/#not-found-behavior) · [Nitro prerender options](https://nitro.build/config#prerender)
