---
title: Read Color Mode From @nuxtjs/color-mode Only
impact: HIGH
impactDescription: Prevents the light→dark→light theme flash that appears one to two seconds after hydration
tags: color-mode, dark-mode, ssr, hydration, fouc, vueuse, theming
---

## Read Color Mode From @nuxtjs/color-mode Only

Nuxt apps that use `@nuxtjs/color-mode` have exactly one source of truth for the theme: that module's cookie-backed `useColorMode()`.

VueUse ships a **different** `useDark()` / `useColorMode()` pair that keeps its own state in `localStorage` (`vueuse-color-scheme`) and resolves `system` through a `usePreferredDark()` media query. During hydration that media query can resolve `false` while the server already rendered `class="dark"`. The result is a visible flip:

```
server HTML:  <html class="dark">   ← correct, from the cookie
hydration:    <html class="">       ← VueUse's second state says light
settled:      <html class="dark">   ← module's state wins again
```

Users see a flash of the wrong theme roughly one to two seconds after first paint, usually only on a cold load, and never in `nuxt dev` with a warm cache. Running both libraries also means two `localStorage` keys drifting apart, so a preference change in one is invisible to the other.

**Incorrect (two sources of truth):**

```vue
<script setup lang="ts">
  // ❌ VueUse keeps a SECOND theme state and resolves `system` at hydration
  import { useDark } from '@vueuse/core';

  const isDark = useDark();
</script>

<template>
  <button @click="isDark = !isDark">Toggle</button>
</template>
```

```vue
<script setup lang="ts">
  // ❌ Also wrong — `useColorMode` here is VueUse's, not the module's
  import { useColorMode } from '@vueuse/core';

  const mode = useColorMode();
</script>
```

**Correct (read and write the module's state):**

```vue
<script setup lang="ts">
  // ✅ auto-imported from @nuxtjs/color-mode — cookie-backed, SSR-aware
  const colorMode = useColorMode();

  const isDark = computed(() => colorMode.value === 'dark');

  function toggle() {
    colorMode.preference = isDark.value ? 'light' : 'dark';
  }
</script>

<template>
  <button @click="toggle">{{ isDark ? 'Light' : 'Dark' }}</button>
</template>
```

```ts
// composables/use-is-dark.ts — one derived flag, used everywhere
export function useIsDark() {
  const colorMode = useColorMode();
  return computed(() => colorMode.value === 'dark');
}
```

Set `colorMode.preference` (not `colorMode.value`) to change the theme. `preference` is what persists in the cookie and survives the next SSR render; `value` is the resolved result for the current request.

**Guard it with a test so it cannot regress:**

```ts
// tests/unit/color-mode-source.test.ts
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(vue|ts|js)$/.test(path) ? [path] : [];
  });
}

const VUEUSE_COLOR_MODE =
  /import\s*\{[^}]*\b(useColorMode|useDark)\b[^}]*\}\s*from\s*['"]@vueuse\/core['"]/;

describe('color mode has one source', () => {
  it('never uses VueUse color-mode utilities', () => {
    const offenders = walk('app').flatMap((file) => {
      const source = readFileSync(file, 'utf8');
      const hits: string[] = [];
      if (/\buseDark\s*\(/.test(source)) hits.push('useDark()');
      if (VUEUSE_COLOR_MODE.test(source))
        hits.push('useColorMode from @vueuse/core');
      return hits.map((hit) => `${file}: ${hit}`);
    });

    expect(offenders).toEqual([]);
  });
});
```

A `useDark` import elsewhere in the app (other than for theme) is still worth a second look, but the load-bearing part is the guard above: it fails the moment someone reintroduces the second state.

**The flash can also come from the server side.** If the module's SSR class injection is missing, the first paint is unstyled-theme and hydration fixes it late. Make sure the color-mode inline script is rendered (the module does this) and that HTML routes are not cached by a cookie-blind layer — a CDN caching one HTML response for every visitor will serve dark HTML to a light-mode user, and the correction is delayed by JS. Never cache HTML that depends on a theme cookie.

Reference: [@nuxtjs/color-mode](https://color-mode.nuxtjs.org/) · [VueUse `useDark`](https://vueuse.org/core/useDark/) · [VueUse `useColorMode`](https://vueuse.org/core/useColorMode/)
