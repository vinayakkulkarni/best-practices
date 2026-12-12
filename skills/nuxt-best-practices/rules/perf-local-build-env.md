---
title: Export the CI Build Env Before a Local wrangler deploy
impact: HIGH
impactDescription: Building locally reads .env and bakes dev URLs into the client bundle, so the deployed site calls localhost
tags: deployment, cloudflare, wrangler, build, environment, runtime-config, ci
---

## Export the CI Build Env Before a Local `wrangler deploy`

Deploying from CI and deploying from your laptop are **not** the same build, even when the command is identical. CI injects its environment into the job; a local shell reads whatever `.env` contains.

For a Nuxt app that difference is fatal, because `runtimeConfig.public` values are inlined into the client bundle **at build time**. If `.env` says `NUXT_PUBLIC_API_BASE=http://localhost:3000`, that URL is now part of a hashed JS chunk in the Worker. Every browser that loads the site calls your laptop.

The deploy succeeds, the Worker is healthy, and the failure only shows up as "sign-in does nothing" on the live URL. Nothing in the build log mentions it.

**Incorrect (build from a dev-configured shell):**

```bash
# .env — dev values, correct for `nuxt dev`, wrong for a deploy
# NUXT_PUBLIC_API_BASE=http://localhost:3000
# NUXT_PUBLIC_APP_ENV=development

pnpm build          # ❌ bakes localhost into .output/public/_nuxt/*
wrangler deploy     # ❌ ships a Worker that calls the developer's machine
```

**Correct (replicate the CI job's build env, then verify the output):**

```bash
# 1. Read the env block of the CI deploy job and export the same values
export NUXT_APP_ENV=production
export NUXT_PUBLIC_SITE_URL=https://example.com
export NUXT_PUBLIC_API_BASE=https://example.com/api

# 2. Build, with the production env already in place
pnpm build

# 3. Prove no dev host leaked into the client bundle — must print nothing
grep -rl 'localhost' .output/public/_nuxt/ && echo 'LEAK: dev host in client bundle' && exit 1

# 4. Only then deploy
wrangler deploy
```

**The `.output` grep is the real gate.** Checking the build exit code proves the build compiled; it says nothing about what values were compiled in. Grep for every dev-only host you have:

```bash
for HOST in localhost 127.0.0.1 '0.0.0.0' 'http://'; do
  grep -rl "$HOST" .output/public/_nuxt/ && echo "LEAK: $HOST"
done
```

The `http://` check is there because a production origin that lost its scheme story (`example.com` vs `https://example.com`) still produces a wrong absolute URL at runtime.

**Which values are build-time and which are runtime:**

| Mechanism                                          | When it is fixed                       |
| -------------------------------------------------- | -------------------------------------- |
| `runtimeConfig.public.*` defaults in `nuxt.config` | build time — inlined into client JS    |
| `NUXT_PUBLIC_*` present at build                   | build time — same mechanism            |
| `NUXT_*` (private) at runtime on Workers           | runtime — read from the binding / vars |
| `import.meta.env.*`                                | build time — replaced statically       |

So: anything public that the bundle embeds must be correct **when you build**, not when you deploy. Private config can be supplied per environment, public config cannot.

**Where to fix it permanently:** make the deploy path single-entry. A `scripts/deploy.sh` that exports the production env, builds, greps, and only then calls `wrangler deploy` removes the possibility of a hand-assembled build. If CI is the only deployer, the local path should refuse to run without `NUXT_APP_ENV=production`.

Reference: [Nuxt runtime config (build-time inlining)](https://nuxt.com/docs/guide/going-further/runtime-config) · [Nuxt environment variables](https://nuxt.com/docs/guide/going-further/environment-variables) · [Wrangler deploy](https://developers.cloudflare.com/workers/wrangler/commands/#deploy)
