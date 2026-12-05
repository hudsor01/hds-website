---
title: 'Google Search Console for Small Business Owners'
slug: google-search-console-for-small-business
excerpt: >-
  Set up Google Search Console the right way, read the Page indexing report
  without panicking and find the searches you're one push away from winning.
targetKeyword: google search console
pillar: 3
tags:
  - seo
  - small-business
author: richard-hudson
publishedAt: '2027-01-12'
updatedAt: '2027-01-12'
published: true
featured: false
featureImage: ''
readingTime: 0
---

Most owners I talk to have never opened Google Search Console. A few have, saw a red chart full of "not indexed" pages, assumed the site was broken and closed the tab. Both reactions cost money. Google Search Console is the only place Google tells you directly what it thinks of your website: which pages it indexed, which it skipped and which searches put you in front of customers. It's free. It takes about twenty minutes to set up. Then it pays you back every month you actually look at it.

A dashboard is only useful if you know which numbers to ignore. Search Console has plenty of those.

One distinction before we start. Google Analytics 4 tells you what people do after they land on your site. Search Console tells you what happened before the click, inside Google's search results. If you want the behavior side, read my [GA4 guide for small business](/blog/google-analytics-4-for-small-business). This post is all about search.

## Domain Property vs URL Prefix: Pick Domain

When you add a site, Search Console asks you to choose a property type. This is the one decision people get wrong most often.

A **URL prefix** property tracks exactly the address you type. If you enter `https://www.example.com`, it won't include `https://example.com` or the old `http://` version.

A **Domain** property covers everything under your domain: every protocol, every subdomain, with or without www. One property, one complete picture.

Pick Domain. The catch is verification: it requires a DNS record, which means logging into wherever your domain's DNS lives, like GoDaddy, Cloudflare or your web host. No login? Sort that out first. My post on [who owns your website and domain](/blog/who-owns-your-website-and-domain) walks through why that login needs to be in your name.

## Verifying With a DNS TXT Record

1. Go to Search Console, click **Add property** and choose **Domain**.
2. Type your bare domain, like `example.com`. No https, no www.
3. Google gives you a TXT record that starts with `google-site-verification=`. Copy the whole thing.
4. In your DNS provider, add a new TXT record. Host or name is usually `@` (meaning the root domain). Paste Google's value.
5. Save, wait a few minutes, then click **Verify** in Search Console.

If it fails, wait an hour and try again. DNS changes take time to spread. Still failing? Check for a typo or a stray space.

Two things I tell every client. First, leave that TXT record in place forever. Google rechecks it. Delete it and you can quietly lose your verified status. Second, the business owner should be a verified **Owner** in Search Console. The agency or the nephew who built the site can be added under Settings, then Users and permissions. They come and go. You stay.

## Submit Your Sitemap

A sitemap is a file that lists the pages you want Google to know about. Most modern platforms and frameworks generate one automatically, usually at `/sitemap.xml`. Type that address into your browser. If you see a list of URLs, you have one.

In Search Console, open **Sitemaps** in the left menu, enter the sitemap address and click Submit. You want the status to read **Success**. "Couldn't fetch" usually means the address is wrong or something is blocking Google from reaching it.

A sitemap doesn't force Google to index anything. It's a hint, not an order. But new pages get discovered faster. It also gives you a baseline: the pages in your sitemap are the ones to watch in the indexing report.

## Reading the Page Indexing Report Without Panicking

Open **Pages** under Indexing. You'll see two numbers: indexed and not indexed. On almost every healthy site, the "not indexed" number is bigger than owners expect. That alone isn't a problem.

Scroll to the table titled "Why pages aren't indexed." Each row is a reason with a count of URLs. Here's what the common ones mean.

### Crawled - currently not indexed

Google crawled the page and chose not to index it, for now. Sometimes that's fine: thin tag pages, archive pages, old test pages. If it's a real service page you need to rank, treat it as a quality signal. The page probably repeats another page, says too little or doesn't answer a clear question. Fix the content, then request indexing.

### Discovered - currently not indexed

Google knows the URL exists but hasn't crawled it yet. On a new site this is common and usually clears up on its own. If an important page sits here for weeks, make sure it's in your sitemap and linked from other pages on your site. A page nothing links to looks unimportant.

### Excluded by 'noindex' tag

Someone told Google not to index this page, on purpose or by accident. Thank-you pages, login pages and admin screens belong here. Your homepage does not. If a page you need shows up here, it's usually a leftover setting from the build.

### Page with redirect

These URLs redirect somewhere else, so Google indexes the destination instead. After a redesign this count goes up. That's normal. If you've moved platforms recently, my [website migration checklist](/blog/website-migration-checklist) covers how to set up redirects so this row stays boring.

### Duplicate without user-selected canonical

Google found pages it considers the same and picked one to index, because you didn't say which is the original. Often these are URL variants with tracking parameters. Usually harmless. If Google picked the wrong version of an important page, set a canonical tag pointing to the version you want.

### What I actually check

I don't try to get the "not indexed" number to zero. I check one thing: are the pages that make money indexed? Your homepage, service pages, location pages and contact page. If those are in, the rest is housekeeping.

## The Validate Fix Button Will Fail. That's Fine.

Click into any reason in the indexing table and you'll find a **Validate fix** button. It tells Google you've fixed the problem and asks it to recheck every URL in that group.

Here's what trips people up. Validation checks the whole group, not one page. If you click it on "Page with redirect" or "Excluded by 'noindex' tag," it will fail, because those URLs are still redirecting or still noindexed. They're supposed to be. A failed validation on an intentional group means nothing.

Use it only when your change should clear every URL in the group, like removing a noindex tag you accidentally put on your whole blog. Then come back in a couple of weeks. Validation is slow.

## URL Inspection and Request Indexing

Paste any URL from your site into the search bar at the top of Search Console. That's the URL Inspection tool. It tells you whether the page is indexed, when Google last crawled it and which canonical it chose.

Click **Test live URL** to see the page as Googlebot sees it right now. That's how I catch a page that looks fine in a browser but returns an error to Google.

If the page isn't indexed, or you've just made a big update, click **Request indexing**. Google will put it in a priority crawl queue.

There's a catch. You get a small daily quota of requests per property. Google doesn't publish an exact number and it isn't meant for bulk work. So prioritize:

- A new service page or location page you just launched.
- A page you rewrote because it was stuck in "Crawled - currently not indexed."
- Your homepage after a major change.

Don't burn requests on tag pages or typo fixes. Your sitemap handles the long tail.

## The Performance Report: Where the Money Is

This is the report I open first every month. Go to **Performance**, then Search results. Turn on all four metrics at the top:

- **Clicks**: how many times someone clicked through to your site from Google.
- **Impressions**: how many times your site appeared in results someone saw.
- **CTR**: clicks divided by impressions. Low CTR on a high-impression query usually means your title and description aren't earning the click.
- **Average position**: where you ranked on average for that query. Lower is better. Position 1 is the top.

Below the chart, the **Queries** tab shows the actual searches that triggered your site. The **Pages** tab shows which URLs earned those impressions. Search Console keeps about 16 months of data, so widen the date range to see seasonal swings. A Fort Worth HVAC company's July looks nothing like its January.

Click a query, then switch to the Pages tab. That shows which page Google ranks for that search. Sometimes it's not the one you'd expect.

## Striking Distance: Positions 5 to 20

This is the highest-return thing you can do with Google Search Console. It takes about thirty minutes a month.

Filter the Queries tab to show average position between 5 and 20. Sort by impressions. These are searches where Google already thinks you're relevant but you sit low on page one or on page two. Those spots get a fraction of the clicks the top three get.

Say a Plano plumber sees "tankless water heater installation plano" at average position 11 with a steady stream of impressions. Google is already testing them for that search. The page that's ranking is probably a general services page with one line about tankless heaters. A dedicated page with real detail about that job in Plano is a far smaller lift than ranking for a search where Google doesn't know you exist.

For each striking-distance query:

1. Find the page that's ranking for it.
2. Check whether the exact phrase appears in the title, an H2 heading and the opening paragraph.
3. Add a real answer to the question behind the search. Price factors, timelines, what's included, the area you serve.
4. Rewrite the title and meta description to match what the searcher wants. My free [meta tag generator](/tools/meta-tag-generator) helps you preview length.
5. Request indexing for that page, then check back in four to six weeks.

This is the same thinking I used in forecasting work: put effort where the probability of a win is already high. If you want to go deeper on finding these terms, my post on [local keyword research](/blog/local-keyword-research-for-service-businesses) picks up from here.

## A Monthly Routine That Takes 30 Minutes

You don't need to live in this tool. Once a month, check four things:

- **Pages report**: are your money pages still indexed? Any new reason with a sudden jump?
- **Performance, last 3 months vs the previous period**: are clicks and impressions trending up or down?
- **Striking distance**: pick one or two queries in positions 5 to 20 and improve the ranking page.
- **Email alerts**: Google sends messages for real problems, like a spike in errors or a manual action. Make sure they go to an inbox someone reads.

If your Search Console is showing problems you can't explain, or your service pages won't index no matter what you try, [reach out to me](/contact). I'll tell you which items actually matter. And if you'd rather have someone own the whole search side for you, that's what my [local SEO service](/services/local-seo) is built for.
