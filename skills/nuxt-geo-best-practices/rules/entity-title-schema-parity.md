---
title: Keep <title>, og:title and Schema name in Exact Parity
impact: HIGH
impactDescription: Entity-consistency scoring compares the rendered <title> against schema name; a decorative title suffix desynchronised 11 of 15 pages and dropped the factor from 69 to 58 in one deploy
tags: entity, consistency, title, schema, og-title, parity, regression, verification
---

## Keep `<title>`, `og:title` and Schema `name` in Exact Parity

Entity-consistency scoring asks a simple question: **does this page agree with itself
about what it is called?** Audit engines compare the rendered `<title>`, `og:title`,
and the `name` / `headline` in your JSON-LD. Any mismatch reads as a weak entity
signal, because a retrieval system cannot tell which string is the canonical name.

The failure is almost always structural rather than careless. Sites split
responsibilities across two composables — `usePageSeo` owns `<title>` and OG tags,
`usePageGeo` owns JSON-LD — and each page passes a `title` to both. Nothing enforces
that the two arguments match, so they drift the moment anyone adds a suffix.

**Incorrect (two sources of truth for one name):**

```vue
<script setup lang="ts">
  // ❌ usePageSeo renders: "Maps API pricing — Example blog"
  usePageSeo({
    title: `${post.title} — Example blog`, // decorative suffix
    description: post.description,
  });

  // ❌ usePageGeo emits schema name: "Maps API pricing"
  usePageGeo({
    title: post.title, // no suffix — silently disagrees
    type: 'Article',
  });
</script>
```

The suffix is invisible in review, ships on every page at once, and only surfaces as a
site-wide score drop.

**Correct (derive both from one value):**

```ts
// app/composables/use-page-identity.ts
import type { PageIdentity } from '~/types/seo';

/**
 * Single source of truth for a page's name.
 * Whatever renders as <title> is exactly what schema advertises as `name`.
 */
export function usePageIdentity(identity: PageIdentity) {
  const { title, description, type = 'WebPage', dateModified } = identity;

  usePageSeo({ title, description }); // <title> + og:title
  usePageGeo({ title, description, type, dateModified }); // schema name/headline

  return { title };
}
```

```vue
<script setup lang="ts">
  // ✅ One call, one title, no drift possible
  usePageIdentity({
    title: post.title,
    description: post.description,
    type: 'Article',
    dateModified: post.updatedAt,
  });
</script>
```

If you cannot consolidate the composables, at minimum make the suffix a property of the
shared helper (`titleTemplate` in `useHead`) so it is applied in one place — never
inline at the call site of one composable but not the other.

### Guard it in CI — this regresses silently

A parity bug ships across every page simultaneously and passes lint, typecheck, and
tests. Assert it:

```ts
// tests/unit/title-schema-parity.test.ts
// Requires a built server — run inside @nuxt/test-utils `setup()` so `$fetch`
// resolves against the Nitro/prerendered output instead of a mock.
import { describe, expect, it } from 'vitest';

const PAGES = ['/', '/pricing', '/geocoding', '/blog/example-post'];

describe('entity consistency', () => {
  it.each(PAGES)('<title> matches schema name on %s', async (path) => {
    const html = await $fetch<string>(path);

    const title = html.match(/<title[^>]*>([^<]+)<\/title>/)?.[1]?.trim();
    const ld = html.match(
      /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/,
    )?.[1];
    const schemaName = JSON.parse(ld ?? '{}').name;

    expect(schemaName).toBe(title); // exact, not "includes"
  });
});
```

**Mutation-test the guard**: add a suffix to one composable, confirm the test fails
with a readable diff, then revert. A parity test that cannot fail is worse than none.

### Verify against production, per page

```bash
for P in / /pricing /blog/example-post; do
  HTML=$(curl -s "https://your-site.com$P")
  T=$(printf '%s' "$HTML" | grep -oE '<title[^>]*>[^<]+' | sed 's/<title[^>]*>//')
  N=$(printf '%s' "$HTML" \
      | perl -0ne 'print $1 if /application\/ld\+json[^>]*>(.*?)<\/script>/s' \
      | python3 -c 'import json,sys; print(json.load(sys.stdin).get("name",""))' 2>/dev/null)
  [ "$T" = "$N" ] && echo "OK   $P" || echo "DRIFT $P: title=$T schema=$N"
done
```

### Adding `name` to schema is a commitment, not a freebie

**Measured:** a production site added `name: options.title` to its page-entity builder
as an "entity clarity" improvement. That gave the auditor a `<title>`-vs-schema-name
comparison it had never been able to make before — and the two disagreed on **11 of 15
pages** because of a blog-title suffix. Entity consistency fell **69 → 58**, and pages
passing the factor dropped from 33 to 2. The schema addition was correct; shipping it
without auditing parity first was not.

Before adding any identity field to schema (`name`, `headline`, `alternateName`,
`address`, `email`), check that the value it advertises **already agrees with the
visible page**. Two rules of thumb:

- Anything you declare in `Organization` schema (email, postal address, phone) should
  also be **visible somewhere on the site** — commonly the footer or a contact page.
  Declaring a contact detail that appears nowhere in the DOM is an inconsistency, not
  an enrichment.
- Prefer fixing the underlying disagreement over dropping the schema field. The field
  is what makes you legible; the drift is the actual bug.

Reference: sibling rules `page-use-page-geo`, `entity-organization-schema` · sibling skill `nuxt-seo-best-practices` rule `meta-use-page-seo` · [schema.org/name](https://schema.org/name)
