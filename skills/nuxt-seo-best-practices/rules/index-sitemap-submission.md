---
title: Submit the Sitemap to Google and Bing, Then Read the Status Correctly
impact: HIGH
impactDescription: Bing does not reliably discover a sitemap on its own, and the two GSC "not indexed" statuses need opposite fixes
tags: sitemap, indexing, google-search-console, bing, indexnow, robots-txt, discovered-not-indexed
---

## Submit the Sitemap to Google and Bing, Then Read the Status Correctly

A sitemap that is generated but never submitted is a file. Generation, advertisement and submission are three separate steps, and only the last one puts URLs in a queue.

1. **Generate** `/sitemap.xml` (or a sitemap index).
2. **Advertise** it with a `Sitemap:` line in `robots.txt`.
3. **Submit** it — in Google Search Console **and** Bing Webmaster Tools.

Step 3 is the one that gets skipped for Bing. Bing does read `robots.txt` sitemap lines, but discovery is inconsistent and slow; Webmaster Tools submission is immediate and gives you the per-URL status that nothing else exposes. Add IndexNow on top if you publish often.

**Incorrect (sitemap exists, nothing submits it):**

```ts
// server/routes/sitemap.xml.ts — valid XML, never announced
export default defineEventHandler((event) => {
  setHeader(event, 'Content-Type', 'application/xml');
  return buildSitemap();
});
```

**Correct (advertise, submit, and push):**

```ts
// server/routes/robots.txt.ts
export default defineEventHandler(() => {
  const sitemap = 'https://example.com/sitemap.xml';
  return [
    'User-agent: *',
    'Allow: /',
    '',
    `Sitemap: ${sitemap}`, // ✅ advertised
  ].join('\n');
});
```

```bash
# ✅ 1. Submit in Google Search Console → Sitemaps (paste the full URL)
# ✅ 2. Submit in Bing Webmaster Tools → Sitemaps (separate action, separate queue)

# ✅ 3. IndexNow — instant push for a new or changed URL
curl -s -X POST https://api.indexnow.org/indexnow \
  -H 'Content-Type: application/json' \
  -d '{
    "host": "example.com",
    "key": "'"$INDEXNOW_KEY"'",
    "keyLocation": "https://example.com/'"$INDEXNOW_KEY"'.txt",
    "urlList": ["https://example.com/blog/new-post"]
  }'
```

IndexNow needs the key file served at `https://example.com/<key>.txt` containing the key. Bing, Yandex and several others consume it; Google does not (Google uses the sitemap and its own crawling).

`@nuxtjs/sitemap` can do steps 1 and 2 for you (`site.url` + the module's robots integration); submission is still a manual action per search engine.

### The two "not indexed" statuses have opposite fixes

Search Console shows both, and treating them as one problem wastes weeks:

| Status                               | What happened                                  | Fix                                                                  |
| ------------------------------------ | ---------------------------------------------- | -------------------------------------------------------------------- |
| `Discovered – currently not indexed` | Google knows the URL, has **never crawled** it | Crawl-priority problem: add internal links. The URL is an orphan.    |
| `Crawled – currently not indexed`    | Google crawled it and **chose not to index**   | Quality/authority decision: improve the page or the site's standing. |

- **`Discovered`** is the one you can fix today. A URL that appears only in the sitemap and nowhere in your site's link graph is deprioritised indefinitely. Link it from a real page (a footer or hub page, not a link farm) and the crawl follows.
- **`Crawled – currently not indexed`** is not a bug and Request Indexing does not force it. On a young domain with template-similar pages this is a normal, self-resolving decision. Re-submitting the same URL only re-queues an evaluation that reaches the same conclusion; spend the effort on the page's substance or on off-site authority instead.

Do not confuse either with a **`Soft 404`** — that is a page returning 200 with no content, usually a broken prerender (see `cf-d1-content-prerender`).

### Verify what the crawler actually receives

```bash
# 1. robots.txt advertises the sitemap
curl -s https://example.com/robots.txt | grep -i '^sitemap:'

# 2. the sitemap parses and its URL count matches your route count
curl -s https://example.com/sitemap.xml | xmllint --noout - && \
  curl -s https://example.com/sitemap.xml | grep -c '<loc>'

# 3. a sampled URL is 200 and canonical, not a redirect chain
curl -s -o /dev/null -w '%{http_code} %{num_redirects}\n' https://example.com/blog/first-post
```

A sitemap listing URLs that 404, redirect, or carry `noindex` teaches the search engine to trust the file less. Keep the generated list and the live routes in sync — assert it in a test that compares the sitemap entries against the built route list.

Reference: [Google — Build and submit a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) · [Bing Webmaster Guidelines — sitemaps](https://www.bing.com/webmasters/help/sitemaps-3b5cf6ed) · [IndexNow](https://www.indexnow.org/documentation) · [Google — Page indexing report](https://support.google.com/webmasters/answer/7440203)
