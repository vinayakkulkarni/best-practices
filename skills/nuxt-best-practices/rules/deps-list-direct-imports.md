---
title: List Every Package You Import, Even When It Arrives Transitively
impact: HIGH
impactDescription: Importing a hoisted transitive package works locally and breaks on the next dependency change or on a stricter install
tags: dependencies, imports, nitropack, hoisting, package-json, ci
---

## List Every Package You Import, Even When It Arrives Transitively

If a file imports a package, that package belongs in the `package.json` that owns the file. "It is already installed because Nuxt depends on it" is not a dependency declaration — it is a coincidence of today's hoisting layout.

Three things break the coincidence:

1. **Stricter installs.** `pnpm install --frozen-lockfile` in CI, a workspace split, or a move to strict node-modules resolution removes access to undeclared packages. `Cannot find module 'nitropack/runtime'` appears with no code change.
2. **Version drift.** Nuxt can bump its own copy of a build-time package at any time. Your import silently starts resolving a different version than the one you tested.
3. **Unlisted-dependency checks.** Lint rules and dependency analysers (`n/no-extraneous-import`, `knip`) fail the build or report noise you then have to suppress — which is the wrong fix.

**Incorrect (borrowing Nuxt's install):**

```ts
// server/utils/error.ts
// ❌ works only because `nitropack` is hoisted out of nuxt's own dependencies
import { defineNitroPlugin } from 'nitropack/runtime';

export default defineNitroPlugin(() => {});
```

```jsonc
// package.json — nothing declares nitropack, yet server code imports it
{
  "dependencies": {
    "nuxt": "^4.6.0",
  },
}
```

**Correct (declare what you import):**

```ts
// server/plugins/runtime.ts
// ✅ Nuxt 4.6+ re-exports the server helpers from `nuxt/server`
import { defineNitroPlugin } from 'nuxt/server';
```

```bash
# and if you genuinely need the Nitro package itself, own it
pnpm add nitropack
```

```jsonc
{
  "dependencies": {
    "nuxt": "^4.6.0",
    "nitropack": "^2.14.0", // ✅ declared because server code imports it directly
  },
}
```

**Where this bites hardest in a Nuxt app:**

| Import                            | Belongs in     | Note                                                                  |
| --------------------------------- | -------------- | --------------------------------------------------------------------- |
| `from 'nuxt/server'`              | `nuxt`         | 4.6+ — prefer this over reaching into Nitro                           |
| `from 'nitropack/runtime'`        | `nitropack`    | legacy path; becomes explicit imports under `compatibilityVersion: 5` |
| `from 'h3'`                       | `h3`           | only when you use h3 APIs Nuxt does not re-export                     |
| `from 'ofetch'`                   | `ofetch`       | same                                                                  |
| `from '@vueuse/core'` (in `app/`) | `@vueuse/core` | never rely on a module installing it for you                          |

A quick audit that lists every bare import with no matching declaration:

```bash
# every distinct bare specifier imported from app/ and server/
grep -rhoE "from '[^./][^']*'" app server | sed "s/from '//; s/'//" | sort -u
```

Cross-check that list against `dependencies` + `devDependencies`. Anything present in the first list and absent from the second is an undeclared dependency.

Reference: [pnpm symlinked node_modules structure](https://pnpm.io/symlinked-node-modules-structure) · [eslint-plugin-n `no-extraneous-import`](https://github.com/eslint-community/eslint-plugin-n/blob/master/docs/rules/no-extraneous-import.md) · [Knip](https://knip.dev/) · [Nuxt 4.6 upgrade guide](https://nuxt.com/docs/4.x/getting-started/upgrade)
