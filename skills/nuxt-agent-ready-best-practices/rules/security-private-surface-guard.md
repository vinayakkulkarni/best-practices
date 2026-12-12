---
title: Fail the Build on a Private Name in llms.txt, JSON-LD or the Sitemap
impact: HIGH
impactDescription: Public discovery files are read by crawlers and agents, so one internal host or unreleased product name publishes it permanently; hash the names so the guard itself does not leak them
tags: security, llms-txt, sitemap, json-ld, testing, leakage, agent-readiness
---

## Fail the Build on a Private Name in llms.txt, JSON-LD or the Sitemap

Agent-readiness adds new public surfaces: `llms.txt`, `llms-full.txt`, `/.well-known/api-catalog`, an agent-skills index, schema JSON-LD, the sitemap. Every one of them is generated from application data, and every one of them is fetched by crawlers and agents — often cached and archived.

That makes them the easiest place to publish something that should stay internal. The usual path is mundane: a helper that summarises "supported hosts" or "available repositories" starts including a staging host, an internal repo name, or the codename of an unreleased product. Nothing in the build complains, the file is public within one deploy, and there is no unpublish button once it is indexed.

**Incorrect (a generator that prints whatever it is given):**

```ts
// server/routes/llms.txt.ts
export default defineEventHandler(() => {
  // ❌ every configured host lands in a public file
  return ['# Example', '', ...env.PUBLIC_HOSTS.map((host) => `- ${host}`)].join(
    '\n',
  );
});
```

**Correct (a guard that fails the build, and does not leak the list):**

```ts
// tests/unit/private-surface-guard.test.ts
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

/**
 * SHA-256 of each forbidden identifier, lowercased.
 * Storing hashes (not the strings) keeps the public test file from publishing
 * the very names it protects. Generate one with:
 *
 *   printf '%s' 'internal.example.com' | shasum -a 256 | cut -d' ' -f1
 */
const FORBIDDEN_SHA256 = [
  '5f2b8c1d9e0a4f3c7b6d8e2a1c9f0b3d4e5a6c7b8d9e0f1a2b3c4d5e6f7a8b9c',
];

const hash = (value: string) =>
  createHash('sha256').update(value.trim().toLowerCase()).digest('hex');

/** Every public surface a crawler or agent reads. */
const SURFACES = [
  '/llms.txt',
  '/llms-full.txt',
  '/sitemap.xml',
  '/.well-known/api-catalog',
  '/.well-known/agent-skills/index.json',
  '/',
];

describe('public discovery surfaces', () => {
  it.each(SURFACES)('%s leaks no private identifier', async (path) => {
    const body = (await $fetch<string>(path)).toLowerCase();
    // hosts and repo names survive this split; prose punctuation does not
    const tokens = body.split(/[^a-z0-9._\-/]+/).filter(Boolean);
    const hashed = new Set(tokens.map(hash));
    const leaked = FORBIDDEN_SHA256.filter((digest) => hashed.has(digest));

    expect(
      leaked,
      `${path} leaks ${leaked.length} private identifier(s)`,
    ).toEqual([]);
  });
});
```

The test never contains the private strings, so adding a name to the guard does not itself publish it. A 404 from `$fetch` inside `it.each` is a test failure worth fixing, not suppressing — it means the surface you think you serve is not being served.

**Where these leaks actually come from:**

| Surface                      | Typical source of the leak                                     |
| ---------------------------- | -------------------------------------------------------------- |
| `llms-full.txt`              | aggregation of every page, including internal docs or previews |
| `api-catalog` / skills index | generated from a config map of services and hosts              |
| JSON-LD `Organization`       | `sameAs` list, contact details, internal tooling URLs          |
| sitemap                      | crawl that reaches a preview or staging host                   |
| markdown negotiation         | a fallback that renders an internal admin page as markdown     |

**Two habits that remove most of the risk:**

1. **Allowlist, never blocklist, at generation time.** Emit discovery entries from an explicit list of public resources. A `filter((x) => !x.includes('internal'))` is a blocklist, and it fails open the day someone names a host `int-01`.
2. **Test the deployed response, not the generator.** The same rule as `ai-verify-deployed-robots` — your handler is not the edge. Add the guard to the post-deploy check so a CDN injection or a stale cache cannot publish something the repo never had.

Reference: [WorkOS AUTH.md](https://github.com/workos/auth.md) · [Node.js `crypto.createHash`](https://nodejs.org/api/crypto.html#cryptocreatehashalgorithm-options) · sibling rules `discovery-api-catalog`, `discovery-agent-skills-index`
