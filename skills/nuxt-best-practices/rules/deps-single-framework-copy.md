---
title: Keep One Copy of the Vue Runtime
impact: CRITICAL
impactDescription: Two copies of vue make SSR throw NUXT_E1001 on some isolates only, so pages fail intermittently and never reproduce locally
tags: dependencies, vue, pnpm, ssr, dedupe, lockfile, nuxt-e1001
---

## Keep One Copy of the Vue Runtime

`vue`, `@vue/runtime-core`, `@vue/runtime-dom`, `@vue/server-renderer`, `@vue/shared` and `@vue/reactivity` must resolve to **one** version across the whole dependency graph.

When two copies exist, the Nuxt app instance is created by one copy and read by the other. `tryUseNuxtApp()` asks a different module instance for the current app, `hasInjectionContext()` returns `false`, and every composable that needs the Nuxt instance throws:

```
NUXT_E1001 · Composable called outside Nuxt context.
```

The error is misleading: the composable _is_ inside `setup()`. The real cause is a duplicated runtime.

**Why it is so hard to catch:** the duplication is per-bundle, not per-request. A Worker isolate that happened to evaluate the two copies in one order fails; the next isolate succeeds. You get flapping 500s and a prerender that dies on "every page" while dev is perfectly green.

**Incorrect (bump the app's vue and leave Nuxt's copy alone):**

```jsonc
// package.json — a dependency bot bumps only the direct dependency
{
  "dependencies": {
    "nuxt": "^4.5.2" // resolves vue@3.5.40 internally
    // pinned separately by a caret on a prerelease, a transitive peer,
    // or a stale lockfile entry:
    "vue": "^3.6.0-rc.8" // ❌ second copy of the runtime
  }
}
```

`pnpm why vue` is the first command to run — it prints every chain that pulls a copy in:

```bash
pnpm why vue
# vue 3.6.0-rc.8
# └── my-app
# vue 3.5.40
# └─┬ nuxt 4.5.2
#   └── @nuxt/vite-builder
```

**Correct (one version, verified in CI):**

```bash
# 1. Move to the latest stable of every @vue/* package at once
pnpm up vue @vue/runtime-core @vue/runtime-dom @vue/server-renderer @vue/shared @vue/reactivity

# 2. Collapse whatever the resolver still holds twice
pnpm dedupe

# 3. Prove it
pnpm why vue   # a single version line, no second chain
```

If a transitive dependency pins an older Vue and cannot be upgraded, force one copy with a pnpm override — and keep the reason next to it:

```yaml
# pnpm-workspace.yaml
overrides:
  # some-lib@2 peers vue <3.6 and held a second copy; revisit on its next major
  vue: 3.6.0
```

**Add a lockfile assertion so it cannot come back silently:**

```ts
// tests/unit/single-vue-copy.test.ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const RUNTIME = [
  'vue',
  '@vue/runtime-core',
  '@vue/runtime-dom',
  '@vue/server-renderer',
  '@vue/shared',
  '@vue/reactivity',
  '@vue/compiler-sfc',
];

describe('one Vue runtime copy', () => {
  it.each(RUNTIME)('%s resolves to one version', (name) => {
    const lockfile = readFileSync('pnpm-lock.yaml', 'utf8');
    const escaped = name.replace(/[/@.]/g, (c) => `\\${c}`);
    // matches both `packages:` and `snapshots:` keys, quoted or not
    const pattern = new RegExp(`^  '?${escaped}@([^:'\\n]+)'?:`, 'gm');
    const versions = new Set([...lockfile.matchAll(pattern)].map((m) => m[1]));

    expect(
      [...versions],
      `${name} resolved to ${versions.size} versions`,
    ).toHaveLength(1);
  });
});
```

A duplicate also shows up as duplicated state across renders — a value that should persist across a re-render does not, and the behaviour differs per request. That symptom and this error code are the same underlying bug; check the lockfile before you debug the composable.

Reference: [NUXT_E1001 (composable called outside Nuxt context)](https://nuxt.com/docs/4.x/errors/e1001) · [pnpm why](https://pnpm.io/cli/why) · [pnpm dedupe](https://pnpm.io/cli/dedupe) · [nuxt/nuxt#36548](https://github.com/nuxt/nuxt/issues/36548)
