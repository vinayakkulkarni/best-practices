---
title: Pin Prereleases Exactly — a Caret Installs a Second Copy
impact: HIGH
impactDescription: A caret range on a prerelease can resolve branch builds and duplicate the framework, breaking SSR only in production
tags: dependencies, semver, prerelease, pinning, vue, pnpm, overrides
---

## Pin Prereleases Exactly — a Caret Installs a Second Copy

A caret on a stable version means "same major". A caret on a **prerelease** means something much wider and much less predictable.

Semver orders prereleases by dot-separated identifiers, so `3.6.0-rc.8 < 3.6.0-rc.9 < 3.6.0`. Package publishers also ship per-commit branch builds, and those are _higher_ than the release they were cut from: `1.0.0-rc.4-3f2a91c > 1.0.0-rc.4`. A range like `^1.0.0-rc.4` is therefore satisfied by `1.0.0-rc.4-<hash>` — a build nobody asked for, from a branch nobody is tracking.

Two consequences follow, and they compound:

1. **You get an unreleased build.** Not the tag you reviewed.
2. **The duplicate-copy bug appears.** Your prerelease cannot satisfy the stable caret range that a sibling package (Nuxt included) declares for the same library, so the resolver installs both. For Vue that means two runtimes, and SSR starts throwing `NUXT_E1001` on some isolates only.

**Incorrect (caret on a prerelease):**

```jsonc
// package.json
{
  "dependencies": {
    "vue": "^3.6.0-rc.8", // ❌ resolves rc.9, branch builds, or both copies
    "drizzle-orm": "^1.0.0-rc.4", // ❌ resolves 1.0.0-rc.4-<sha> branch builds
    "drizzle-kit": "^1.0.0-rc.4",
  },
}
```

**Correct (exact pin for every prerelease):**

```jsonc
// package.json
{
  "dependencies": {
    "vue": "3.6.0-rc.8", // ✅ exact — no drift, no branch builds
    "drizzle-orm": "1.0.0-rc.4",
    "drizzle-kit": "1.0.0-rc.4",
  },
}
```

The same rule applies to `pnpm-workspace.yaml` catalogs, `overrides` and `peerDependencies` — a caret in a catalog is still a caret:

```yaml
# pnpm-workspace.yaml
catalog:
  vue: 3.6.0-rc.8 # ✅ exact
  # vue: ^3.6.0-rc.8 ❌
```

**Detect it before it ships:**

```bash
# 1. Any range operator sitting directly before a prerelease is a bug
grep -nE '[\^~>][[:space:]]*"?[0-9]+\.[0-9]+\.[0-9]+-' \
  package.json packages/*/package.json pnpm-workspace.yaml

# 2. And the graph must still hold exactly one copy of the framework
pnpm why vue
```

Keep it mechanical instead of by eye — a small check in CI:

```ts
// tests/unit/no-caret-on-prerelease.test.ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const MANIFESTS = ['package.json', 'pnpm-workspace.yaml'];
// a range operator directly before a prerelease version
const BAD = /[\^~>]\s*['"]?\d+\.\d+\.\d+-[0-9A-Za-z]/;

describe('prerelease pins', () => {
  it.each(MANIFESTS)('%s uses exact prerelease versions', (file) => {
    const lines = readFileSync(file, 'utf8').split('\n');
    const offenders = lines.filter((line) => BAD.test(line));
    expect(offenders).toEqual([]);
  });
});
```

When you bump, bump the app and the framework's own copy together, then re-run the single-copy assertion from `deps-single-framework-copy`.

Reference: [Semantic Versioning 2.0.0 §11 (precedence)](https://semver.org/#spec-item-11) · [pnpm catalogs](https://pnpm.io/catalogs) · [npm semver ranges](https://docs.npmjs.com/cli/v10/configuring-npm/package-json#dependencies)
