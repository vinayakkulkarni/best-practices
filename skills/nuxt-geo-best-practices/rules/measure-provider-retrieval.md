---
title: Verify Your Measurement Engine Can Actually Cite Before Believing a Zero
impact: CRITICAL
impactDescription: A non-retrieval model cannot cite any URL, so it reports 0% forever; one production site read as 0/10 "invisible" for weeks and scored 4/10 the moment a retrieval-capable engine was added, with zero content change
tags: measurement, aeo, providers, retrieval, grounding, verification, false-negative
---

## Verify Your Measurement Engine Can Actually Cite Before Believing a Zero

A citation rate of zero is a claim about **two** things: your content, and the
instrument measuring it. Check the instrument first — it is cheaper, and it is wrong
surprisingly often.

Answer engines split into two classes, and only one can ever cite you:

| Engine class           | Behaviour                                               | Can cite your URL? |
| ---------------------- | ------------------------------------------------------- | ------------------ |
| **Retrieval-grounded** | Runs a live search, reads pages, attributes claims      | **Yes**            |
| **Parametric only**    | Answers from training weights; no fetch at request time | **No — ever**      |

Point an AEO tool at a local Llama/Ollama endpoint, a raw `gpt-*` chat completion, or
any gateway without a search tool, and every query returns "not cited" regardless of
how good your site is. That is not a content signal. It is a broken instrument.

**Incorrect (reading a structural zero as a content failure):**

```bash
# ❌ Only a parametric model configured
cnry run my-site --wait
# queries: 10 | cited: 0 | mentioned: 0
# Conclusion: "our content isn't good enough"   <- UNSUPPORTED
# The engine has no fetch step. 0 is the only value it can return.
```

**Correct (prove the instrument can produce a non-zero, then read the result):**

```bash
# ✅ 1. Confirm at least one configured engine does live retrieval
cnry settings --format json \
  | jq '.providers[] | select(.configured) | {name, retrieval: .supportsGrounding}'

# ✅ 2. Inspect the shape of the grounding sources on a real sweep
cnry sources my-site --format json | jq '.sources[0].groundingSources[]'
```

### The diagnostic tell: bare roots vs real article URLs

You do not need vendor docs to tell the classes apart — the grounding payload gives it
away:

```jsonc
// ❌ PARAMETRIC — these are domains the model TYPED, scraped back out of its prose.
// Tells: http:// not https://, bare root with no path, title === domain.
{ "uri": "http://mapbox.com", "title": "mapbox.com" }

// ✅ RETRIEVAL — a page that was actually fetched.
// Tells: https://, deep path, real <title> text.
{
  "uri": "https://example.com/blog/maps-api-pricing-2026",
  "title": "Maps API pricing, explained in 2026 — Example blog"
}
```

A stronger confirmation: dump the "cited domains" and the answer prose side by side.
If the domain list is exactly the domains named in the text, **in the same order**, the
tool is parsing domains out of prose, not reporting retrieval.

**Measured:** on a 43-page production site, the same ten queries in the same sweep gave
`local` (parametric) **0/10 cited** and `perplexity` (retrieval) **4/10 cited**, with
real article URLs. The site had been citable the whole time; nothing could see it.
Upgrading the parametric model does not help — a larger, newer model produces better
prose that still cannot fetch your page, and if your brand is not in its training data
it will be _more_ confidently unaware of you, not less.

### Cited ≠ mentioned — and they have different levers

Once a retrieval engine is in place, do not collapse the two signals. They are produced
at different stages:

| Signal       | Produced at      | Driven by                                         | Engineerable on-page? |
| ------------ | ---------------- | ------------------------------------------------- | --------------------- |
| **Citation** | attribution step | content structure, freshness, extractability      | **Yes**               |
| **Mention**  | generation step  | the model's prior — who it already thinks matters | **Barely**            |

Industry measurement puts roughly **60%+ of AI citations in the "ghost citation"
state** — your page is the source, your brand is never named in the readable answer.
Being both cited and named in the same answer is the uncommon case.

Two consequences worth planning around:

- **Query shape moves mention rate far more than page quality.** Comparative queries
  ("best X", "X vs Y", "recommend an X") produce roughly 2x the brand-mention rate of
  informational ones ("what is X", "how does X work"). If mentions matter to you, track
  and target comparative phrasings.
- **Mentions come mostly from third-party pages.** Most brand mentions are seeded by
  pages you do not own. More owned content raises citations; it does not move mentions.
  That work is off-site — see `content-citations` and your own off-site authority plan.

A useful ladder when reporting progress: **cited < mentioned < recommended.**

### Cost is the real constraint on cadence, so state it in the plan

Retrieval engines bill per request. Compute the monthly cost before choosing a schedule
— `queries × engines × sweeps/month` — and reconcile it against the ≥5-sweeps/month
floor in `measure-aeo-visibility`. For a 10-query basket on one cheap retrieval engine,
daily sweeps land around a couple of dollars a month; a flagship reasoning model on the
same cadence can be 3-5x that for a signal that is usually no more decision-useful.

Start with **one** retrieval engine, establish the baseline, then add engines
deliberately — citation overlap between engines is low, so each additional engine is
genuinely new information rather than confirmation. Measure the overlap on your own
query basket before you pay for a third.

Reference: sibling rules `measure-aeo-visibility`, `measure-prioritise-by-yield` · [GEO Paper (arXiv:2311.09735)](https://arxiv.org/abs/2311.09735)
