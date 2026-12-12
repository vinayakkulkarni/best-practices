---
title: Import Server Helpers Explicitly Under compatibilityVersion 5
impact: HIGH
impactDescription: Nitro server auto-imports are off in Nuxt 4.6+ when compatibilityVersion is 5, so unimported h3 helpers fail the build
tags: imports, nitro, compatibility-version, nuxt-5, server, modules, h3
---

## Import Server Helpers Explicitly Under compatibilityVersion 5

`future.compatibilityVersion: 5` is how you test Nuxt 5 defaults on a Nuxt 4 app. It is not one switch — it flips a group of them at once. One of those defaults is **Nitro server auto-imports off**.

With the flag on, `defineEventHandler`, `getQuery`, `readBody`, `createError` and every other h3/Nitro helper must be imported. So must everything in subdirectories of `server/utils/`. The auto-import compatibility layer that made them ambient is disabled.

**Incorrect (relies on the ambient layer):**

```ts
// server/api/track.ts
export default defineEventHandler(async (event) => {
  // ❌ defineEventHandler is not defined; getQuery is not defined
  const { id } = getQuery(event);
  return { id };
});
```

```ts
// server/utils/db.ts
export function getDb() {
  /* ... */
}
```

```ts
// server/api/users.ts
export default defineEventHandler(() => {
  return getDb(); // ❌ server/utils subdirectories are not auto-imported either
});
```

**Correct (explicit imports from `nuxt/server`):**

```ts
// server/api/track.ts
import { defineEventHandler, getQuery } from 'nuxt/server';

export default defineEventHandler((event) => {
  const { id } = getQuery(event);
  return { id };
});
```

```ts
// server/api/users.ts
import { defineEventHandler } from 'nuxt/server';
import { getDb } from '../utils/db';

export default defineEventHandler(() => getDb());
```

Nuxt 4.6 ships `nuxt/server` as the stable entry point for these helpers, so the same file works on 4.6 and on 5.x without a rewrite.

**When a module has not migrated yet:**

Modules that still import from `#imports` in their server runtime cannot build with the flag on — `#imports` is simply not generated when Nitro auto-imports are off, so the module's own `defineNitroPlugin` call fails to resolve. The escape hatch is to re-enable the layer, explicitly, with the module and version recorded next to it:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  future: {
    compatibilityVersion: 5,
  },
  experimental: {
    // @nuxt/content 3.16.x imports defineNitroPlugin from #imports in its
    // server runtime; remove when it ships explicit `nuxt/server` imports.
    nitroAutoImports: true,
  },
});
```

Treat `experimental.nitroAutoImports: true` as a dated workaround, not a setting. Leave the comment, and delete both the comment and the flag when the module ships the explicit imports.

**Migration order that keeps the diff readable:**

1. Turn the flag on.
2. `pnpm build` and fix the "is not defined" / "Cannot resolve #imports" errors file by file — the compiler gives you the exact list.
3. Add `experimental.nitroAutoImports: true` **only** if the remaining failures are all inside a third-party module.
4. Re-run the build with the flag removed once that module releases.

Reference: [Nuxt upgrade guide — Testing Nuxt 5](https://nuxt.com/docs/4.x/getting-started/upgrade#testing-nuxt-5) · [Nuxt 4.6 release notes (`nuxt/server`)](https://nuxt.com/blog/v4-6) · [nuxt/nuxt#34142 (`nitroAutoImports` defaults to false)](https://github.com/nuxt/nuxt/issues/34142)
