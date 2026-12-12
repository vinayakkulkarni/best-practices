---
title: Fan Out Analytics Through One Typed track() Call
impact: HIGH
impactDescription: Keeps every tracker in sync, keeps event names typo-proof, and stops automation traffic from polluting the numbers
tags: analytics, plausible, openpanel, tracking, runtime-config, automation, testing
---

## Fan Out Analytics Through One Typed `track()` Call

Most sites end up with several analytics destinations — a pageview tool, a product-events tool, and sometimes a third for campaigns. Calling each vendor's global directly from components produces three problems that are expensive to unpick later:

- **Name drift.** `signup`, `Signup` and `user_signup` all mean the same thing, so no report reconciles.
- **Silent gaps.** A new event is wired to one vendor and forgotten in the others.
- **No single place to respect opt-outs, consent, or automation traffic.**

The fix is one typed composable that every call site uses, and adapters underneath it.

**Incorrect (vendor globals scattered through the app):**

```vue
<script setup lang="ts">
  // ❌ three different APIs, three chances to typo an event name
  window.plausible?.('Signup');
  window.openpanel?.track('signup', { plan: 'pro' });
  window.posthog?.capture('user_signup', { plan: 'pro' });
</script>
```

**Correct (one call, typed, fanning out):**

```ts
// app/composables/use-analytics.ts
export type AnalyticsEvent =
  | 'pricing_view'
  | 'signup'
  | 'checkout_start'
  | 'checkout_complete';

export type EventProps = Record<string, string | number | boolean>;

interface Adapter {
  track: (event: AnalyticsEvent, props: EventProps) => void;
}

/** Build the fan-out from injected sinks so it is testable without a browser. */
export function createAnalytics(adapters: Adapter[], isAutomation = false) {
  return {
    track(event: AnalyticsEvent, props: EventProps = {}) {
      if (isAutomation) return; // headless QA, crawlers, screenshot bots
      for (const adapter of adapters) adapter.track(event, props);
    },
  };
}

export function useAnalytics() {
  const config = useRuntimeConfig();
  const isAutomation = import.meta.client && navigator.webdriver === true;

  const adapters: Adapter[] = [
    {
      track: (event, props) => {
        // queue stub installed by the vendor's snippet owns `window.plausible`
        window.plausible?.(event, { props });
      },
    },
    {
      track: (event, props) => {
        window.openpanel?.track(event, props);
      },
    },
  ];

  return createAnalytics(adapters, isAutomation);
}
```

```vue
<script setup lang="ts">
  // ✅ one import, one event vocabulary, every destination
  const { track } = useAnalytics();

  track('pricing_view', { plan: 'pro' });
</script>
```

### IDs live in runtime config, never in source

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  runtimeConfig: {
    public: {
      analytics: {
        plausible: { domain: '', scriptId: '' }, // NUXT_PUBLIC_ANALYTICS_PLAUSIBLE_*
        openpanel: { clientId: '' },
      },
    },
  },
});
```

A tracker ID hardcoded in a component cannot be changed per environment, and it leaks into every preview deployment. Read it from `runtimeConfig.public` so staging and production send to different projects (or nowhere).

### Three traps that look like "analytics is broken"

1. **Plausible's current `pa-*.js` needs the official snippet, not just the script tag.** A helper module that only appends `<script src="…/pa-XXXX.js">` never boots it, because the script expects the queue function and `plausible.init()` to exist first:

   ```html
   <!-- ✅ the snippet that actually boots the script -->
   <script>
     window.plausible =
       window.plausible ||
       function () {
         (plausible.q = plausible.q || []).push(arguments);
       };
     plausible.init =
       plausible.init ||
       function (opts) {
         plausible.o = opts || {};
       };
     plausible.init();
   </script>
   <script async src="https://analytics.example.com/js/pa-XXXX.js"></script>
   ```

   If the queue stub is missing, calls throw or vanish and the network tab shows no beacon at all.

2. **Self-hosted OpenPanel rejects unknown origins.** The project's allowed-origins setting must list the **exact** origin (`https://analytics.example.com`, not `example.com` and not a wildcard). A missing origin returns a 401 on every beacon — including from `http://localhost:3000`, which is expected and not a bug.

3. **A 2xx from the beacon endpoint is not proof of ingestion.** A bot-guard or a proxy can accept the request and discard the payload. Confirm the event in the vendor's own UI (or its events table) after one manual interaction; only then trust the dashboard.

### Test that one call reaches every handle

```ts
// tests/unit/analytics-fanout.test.ts
import { describe, expect, it, vi } from 'vitest';
import { createAnalytics } from '~/composables/use-analytics';

describe('analytics fan-out', () => {
  it('delivers one track() to every adapter', () => {
    const a = { track: vi.fn() };
    const b = { track: vi.fn() };
    const c = { track: vi.fn() };

    createAnalytics([a, b, c]).track('signup', { plan: 'pro' });

    for (const adapter of [a, b, c]) {
      expect(adapter.track).toHaveBeenCalledOnce();
      expect(adapter.track).toHaveBeenCalledWith('signup', { plan: 'pro' });
    }
  });

  it('sends nothing from an automation browser', () => {
    const adapter = { track: vi.fn() };

    createAnalytics([adapter], true).track('signup');

    expect(adapter.track).not.toHaveBeenCalled();
  });
});
```

The second test is the one that keeps your data honest: automated QA runs and headless crawlers otherwise inflate every funnel step, and there is no way to subtract them later.

Reference: [Plausible script docs](https://plausible.io/docs/plausible-script) · [OpenPanel SDK docs](https://openpanel.dev/docs) · [MDN `navigator.webdriver`](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/webdriver)
