---
title: Enforce Title and Description Length Budgets in Code, Not by Eye
impact: MEDIUM
impactDescription: Over-length titles and descriptions truncate mid-sentence in SERPs and score against snippet-eligibility in AEO audits; a production sweep found 5 descriptions over 160 chars and 2 titles over 70 that had passed every review
tags: meta, title, description, length, serp, truncation, snippet, validation
---

## Enforce Title and Description Length Budgets in Code, Not by Eye

Every `<title>` and `<meta name="description">` has a rendering budget. Exceed it and
the search engine truncates mid-sentence — your call to action, your differentiator, or
your brand name silently disappears from the result. AEO audit engines also read these
lengths directly into a snippet-eligibility factor.

The reason this needs to be automated rather than reviewed is that it drifts in two
ways nobody catches by reading a diff:

1. **Dynamic titles.** `${post.title} — ${siteName}` is fine for most posts and blows
   the budget for the long ones. The template looks correct; only certain data breaks it.
2. **Suffixes added later.** Someone appends a brand suffix in `titleTemplate` months
   after the pages were written, and every borderline title crosses the line at once.

**Incorrect (budget exists only in a reviewer's head):**

```vue
<script setup lang="ts">
  // ❌ Renders 79 chars for this particular post — truncates in Google
  usePageSeo({
    title: `${post.title} — Example blog`,
    // ❌ 208 chars. Every debugger reports "Found", the SERP shows ~160.
    description: post.excerpt,
  });
</script>
```

**Correct (budget encoded, enforced in tests):**

```ts
// shared/constants/seo.ts
export const SEO_LIMITS = {
  /** Google truncates around 580px; ~60 chars is safe, 70 is the hard ceiling. */
  title: { ideal: 60, max: 70 },
  /** ~160 chars desktop; mobile clips earlier. */
  description: { ideal: 150, max: 160 },
} as const;
```

```ts
// app/composables/use-page-seo.ts
import { SEO_LIMITS } from '#shared/constants/seo';

export function usePageSeo(options: PageSeoOptions) {
  if (import.meta.dev) {
    if (options.title.length > SEO_LIMITS.title.max) {
      console.warn(
        `[seo] title ${options.title.length}/${SEO_LIMITS.title.max}: "${options.title}"`,
      );
    }
    if (options.description.length > SEO_LIMITS.description.max) {
      console.warn(
        `[seo] description ${options.description.length}/${SEO_LIMITS.description.max}`,
      );
    }
  }

  useSeoMeta({ title: options.title, description: options.description });
}
```

A dev-only warning catches it while you work. A test catches it before it ships:

```ts
// tests/unit/seo-length-budgets.test.ts
import { describe, expect, it } from 'vitest';
import { SEO_LIMITS } from '#shared/constants/seo';
import { STATIC_PAGE_SEO } from '~/constants/page-seo';

describe('SEO length budgets', () => {
  it.each(Object.entries(STATIC_PAGE_SEO))('%s fits budget', (_route, seo) => {
    expect(seo.title.length).toBeLessThanOrEqual(SEO_LIMITS.title.max);
    expect(seo.description.length).toBeLessThanOrEqual(
      SEO_LIMITS.description.max,
    );
  });
});
```

For **dynamic** titles, assert the composed worst case rather than the template — take
your longest real record and run it through the same formatter the page uses.

### Budgets

| Field              | Ideal | Hard max | What happens past it                                   |
| ------------------ | ----: | -------: | ------------------------------------------------------ |
| `<title>`          |    60 |       70 | Google rewrites or ellipsizes mid-word                 |
| `meta description` |   150 |      160 | Clipped; a trailing CTA is lost                        |
| `og:title`         |    60 |       60 | See `meta-social-tags` — cards clip earlier than SERPs |
| `og:description`   |   110 |      155 | ~65 chars visible on some mobile cards                 |

Social budgets are **tighter** than SERP budgets, which is exactly why `ogTitle` and
`ogDescription` are separate fields — tune each per surface instead of reusing one
string everywhere.

### Verify against production, all pages at once

```bash
# Spot-checking one page will miss the long-data cases. Loop the sitemap.
curl -s https://your-site.com/sitemap.xml \
  | grep -oE '<loc>[^<]+' | sed 's/<loc>//' \
  | while read -r URL; do
      HTML=$(curl -s "$URL")
      T=$(printf '%s' "$HTML" | grep -oE '<title[^>]*>[^<]+' | sed 's/<title[^>]*>//')
      D=$(printf '%s' "$HTML" \
          | grep -oE '<meta name="description" content="[^"]*' \
          | sed 's/.*content="//')
      [ "${#T}" -gt 70 ]  && echo "TITLE ${#T}  $URL"
      [ "${#D}" -gt 160 ] && echo "DESC  ${#D}  $URL"
    done
```

**Measured:** a production sweep across a 43-page Nuxt site found **5 descriptions over
160 characters and 2 titles over 70** — including two blog titles at 79 and 75 chars
caused by a `— {siteName}` suffix added long after the posts were written. All had
passed code review. The loop above found every one in a single pass.

### Shorter is a real trade-off, not just compliance

Cutting to fit is not only about truncation. A title that spends 19 characters on a
brand suffix has 19 fewer characters describing what the page answers — and the
descriptive part is what both a human scanning results and a retrieval system matching
intent actually use. Prefer `titleTemplate` for the suffix so you can drop it on pages
where the descriptive part needs the room.

Reference: sibling rules `meta-use-page-seo`, `meta-social-tags` · sibling skill `nuxt-geo-best-practices` rule `entity-title-schema-parity` (the `<title>` must also match your schema `name`) · [Google title link best practices](https://developers.google.com/search/docs/appearance/title-link) · [Google snippet control](https://developers.google.com/search/docs/appearance/snippet)
