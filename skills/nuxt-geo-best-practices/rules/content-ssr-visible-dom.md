---
title: Ship Content to the Rendered DOM, Not Only to JSON-LD
impact: CRITICAL
impactDescription: Audit engines score the rendered DOM — content hidden behind accordions appears once (inside the schema) and scores as absent; fixing this moved a production FAQ factor from 39 to 74 in a single deploy
tags: ssr, dom, faq, accordion, schema, extractability, vue, verification
---

## Ship Content to the Rendered DOM, Not Only to JSON-LD

You can have flawless `FAQPage` JSON-LD, valid `HowTo` steps, and a perfect schema
validator run — and still score **fail** on FAQ content, definition blocks, and
extractability. The schema is not the content. **AEO audit engines score the rendered
DOM**, and JSON-LD is a `<script>` tag, not rendered text.

The trap is that the most common Vue accordion patterns remove the answer from the
server-rendered HTML entirely. `v-if` unmounts the node. Headless-UI collapsibles
(reka-ui, radix-vue, Headless UI) do not render panel content until opened. So the
answer text ships **exactly once** in the HTML — inside your JSON-LD — and an
extractor sees a page of questions with no answers.

**Incorrect (schema is perfect, visible DOM is empty):**

```vue
<script setup lang="ts">
  import { FAQS } from '~/constants/faqs';

  const open = ref<string | null>(null);
  const isOpen = (id: string) => open.value === id;

  // Schema is correct — and it is the ONLY place the answers exist.
  usePageGeo({ title: 'Pricing', faqs: FAQS });
</script>

<template>
  <section>
    <div v-for="faq in FAQS" :key="faq.id">
      <!-- ❌ A <span>, not a heading — no document outline for extractors -->
      <span class="font-bold" @click="open = faq.id">{{ faq.question }}</span>

      <!-- ❌ v-if unmounts the answer: it is NOT in the SSR HTML at all -->
      <p v-if="isOpen(faq.id)">{{ faq.answer }}</p>
    </div>
  </section>
</template>
```

**Correct (answers always in the DOM; `<details>` gives collapse for free):**

```vue
<script setup lang="ts">
  import { FAQS } from '~/constants/faqs';

  usePageGeo({ title: 'Pricing', faqs: FAQS });
</script>

<template>
  <section>
    <h2>Frequently asked questions</h2>

    <details v-for="faq in FAQS" :key="faq.id" class="border-b">
      <!-- ✅ Real heading -> document outline; visible without JS -->
      <summary>
        <h3>{{ faq.question }}</h3>
      </summary>

      <!-- ✅ Always server-rendered. `details` collapses via CSS, not by unmounting. -->
      <p>{{ faq.answer }}</p>
    </details>
  </section>
</template>
```

`<details>`/`<summary>` is the pattern to reach for: it collapses natively, needs no
JS, stays accessible, and — critically — keeps the answer in the HTML. If your design
system requires a JS collapsible, ensure it renders panel content and hides it with
CSS (`hidden` attribute, `max-height`, `visibility`) rather than unmounting it.

### Verify the way the auditor sees it — strip the schema first

Grepping raw HTML for the answer text will find it **inside the JSON-LD** and give you
a false pass. Remove `<script>` blocks before you check:

```bash
# ✅ Does the answer survive with JSON-LD stripped out?
curl -s https://your-site.com/pricing \
  | perl -0pe 's/<script.*?<\/script>//gs' \
  | grep -c "your answer sentence"
# 0 = the audit engine sees NO answer, regardless of how good your schema is

# How many times does it appear in the full HTML vs the stripped HTML?
# full=1, stripped=0  -> schema-only. This is the failure mode.
# full=2, stripped=1  -> correct: schema + visible DOM.
```

### The same failure with a different cause: a component that renders nothing

A component that silently renders nothing produces an identical symptom — perfect
schema, empty DOM — and does it without any error, with a green build. In Nuxt, the
usual cause is a registration-name mismatch. `@nuxt/content` claims
`app/components/content/` with `pathPrefix: false`, so a file there registers
**unprefixed**: `content/Faq.vue` is `<Faq />`, **not** `<ContentFaq />`. An unknown tag
renders as an empty node, and neither `nuxt build` nor `vue-tsc` complains.

```bash
# Ground truth for what a component is actually called:
grep -i "faq" .nuxt/components.d.ts
```

Guard it in CI so it cannot recur — walk each page's template, extract component tags,
and fail on any tag absent from `.nuxt/components.d.ts`. Mutation-test the guard by
deliberately inserting the wrong name and confirming it fails.

### Applies to every content factor, not just FAQ

Anything an audit engine reads as content must exist in the rendered DOM. If it lives
behind a tab, an accordion, a modal, a `v-if`, or a client-only wrapper, it scores as
absent:

| Factor              | Commonly hidden behind                           |
| ------------------- | ------------------------------------------------ |
| FAQ content         | accordion / collapsible                          |
| Definition blocks   | "read more" toggles, tabbed glossaries           |
| HowTo steps         | stepper components that mount one step at a time |
| Citations / sources | `<ClientOnly>` reference lists                   |
| Content depth       | tabbed sections rendering only the active tab    |

**Measured impact:** on a production 43-page Nuxt site, FAQ answers were hidden behind
`v-if` and a reka-ui `CollapsibleContent`. Schema validated clean the whole time. Moving
the answers into the server-rendered DOM took the FAQ-content factor from **39 (fail) to
74 (pass)** in one deploy, with no change to the JSON-LD.

Reference: [GEO Paper (arXiv:2311.09735)](https://arxiv.org/abs/2311.09735) · sibling rules `entity-faq-howto-schema`, `content-definition-blocks`, `content-self-contained-chunks` · [MDN `<details>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/details)
