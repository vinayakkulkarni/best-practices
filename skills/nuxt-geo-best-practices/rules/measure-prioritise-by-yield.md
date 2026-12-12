---
title: Prioritise Remediation by Weighted Yield, Not by Lowest Score
impact: HIGH
impactDescription: Site-wide factor fixes outrank new pages by 2-10x on an averaged score; on a real 43-page audit, ten new pages were worth +1.5 points while one site-wide fix was worth +2.5
tags: measurement, prioritisation, audit, scoring, yield, roi
---

## Prioritise Remediation by Weighted Yield, Not by Lowest Score

Once an AEO audit gives you sixteen factor scores, the instinct is to attack the
lowest number. That is usually the wrong order, and the reason is arithmetic: a
factor's contribution is **weight × headroom**, not headroom alone. A 6%-weight factor
sitting at 44 and a 12%-weight factor sitting at 71 look very different on the
dashboard and are worth almost the same in points.

Compute yield explicitly before you touch anything:

```
yield(factor) = weight × (target − current) / totalWeight
```

Use a realistic `target` (90, not 100 — the last ten points are disproportionately
expensive and often gated on off-site signals you don't control).

**Incorrect (attack the lowest score first):**

```
definition-blocks   44  ← "worst score, start here"
content-extractability 53
citations           66
structured-data     71   ← ignored: "71 is fine"
```

**Correct (rank by weighted yield to a realistic target):**

```ts
// scripts/aeo-yield.ts — run this before planning any AEO sprint
type Factor = { name: string; weight: number; score: number };

const TOTAL_WEIGHT = 111; // sum of your audit tool's factor weights
const TARGET = 90; // realistic, not 100

const factors: Factor[] = audit.factors; // from the audit's JSON export

const yieldOf = (f: Factor) =>
  (f.weight * Math.max(0, TARGET - f.score)) / TOTAL_WEIGHT;

const plan = factors
  .filter((f) => f.score < TARGET)
  .map((f) => ({ ...f, gain: yieldOf(f) }))
  .sort((a, b) => b.gain - a.gain);
```

Ranked output from a real 43-page audit sitting at an aggregate of 80:

| Factor                 | Weight | Score | Yield to 90 |
| ---------------------- | -----: | ----: | ----------: |
| definition-blocks      |      6 |    44 |   **+2.49** |
| structured-data        |     12 |    71 |   **+2.05** |
| content-extractability |      6 |    53 |   **+2.00** |
| citations              |      8 |    66 |   **+1.73** |
| named-entities         |      6 |    71 |       +1.03 |
| eeat-signals           |      8 |    80 |       +0.72 |
| content-depth          |     10 |    84 |       +0.54 |

Top five combined: **+9.3 → aggregate 89.7**. Note that `structured-data` (weight 12,
score 71) outranks `citations` (weight 8, score 66) despite scoring _higher_ — that
inversion is exactly what ranking by raw score gets wrong.

### The aggregate is a MEAN over pages — new pages barely move it

This is the second arithmetic trap, and it is more expensive because it usually
consumes a content sprint. If the site score is the mean of per-page scores, adding
pages moves it by roughly `n × (pageScore − currentMean) / (totalPages + n)`.

On that same 43-page site at 80, with new pages scoring an excellent 88:

| Work                                  | Aggregate delta |
| ------------------------------------- | --------------: |
| 5 new pages @ 88                      |           +0.83 |
| **10 new pages @ 88**                 |       **+1.51** |
| 20 new pages @ 88                     |           +2.54 |
| **1 site-wide definition-blocks fix** |       **+2.49** |

**Ten blog posts were worth less than one site-wide fix.** Even two _perfect_ 100/100
pages would have moved the aggregate by under a point.

Write new pages to win specific queries and serve readers — that is a genuine reason.
Do not write them expecting the audit score to move.

### Identical scores across unrelated pages mean a shared-layout cause

Before scheduling per-page work, check the variance. When ten structurally different
pages — a pricing page, a blog post, a legal page — all report the _same_ score for a
factor, the cause is in the shared layout, not in any page's content:

```bash
# If this prints one repeated number, stop writing per-page content.
cnry technical-aeo my-site --format json \
  | jq -r '.pages[] | "\(.factors["content-extractability"])  \(.url)"' \
  | sort | uniq -c | sort -rn | head
```

A real example: `content-extractability` scored an identical 53 across the whole
corpus. Root cause was one shared layout emitting no `<main>` landmark plus a
boilerplate-heavy header/footer — on one page, 235 words of content in 69 KB of HTML,
about half of them chrome. One layout change lifted every page at once. Forty-three
separate content rewrites would not have fixed it.

### Two scores, two levers — never let one imply the other

A technical-AEO score and an answer-engine citation rate are independent. On the audit
above, technical AEO went **63 → 80** over two days while the citation rate stayed at
**0/10**. Reporting the rising number as progress toward citations would have been
false. On-page markup is necessary and not sufficient; see `measure-aeo-visibility`
for what actually gates citations.

Reference: sibling rule `measure-aeo-visibility` · [GEO Paper (arXiv:2311.09735)](https://arxiv.org/abs/2311.09735)
