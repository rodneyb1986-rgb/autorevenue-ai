# Hayspear.com — Search Console Repair Package
**Prepared:** 2026-12-07  
**Source:** Google Search Console export, last 3 months (Web search)  
**Implementation scope:** AutoRevenue AI test branch only. This document is a proposed work package; it does not change Hayspear.com.

## 1. Measurement baseline

From the supplied export:
- 7,223 clicks
- 246,824 impressions
- 2.93% overall CTR (clicks / impressions)
- Device clicks: mobile 5,141; desktop 1,923; tablet 159
- Device CTR: mobile 3.35%; desktop 2.13%; tablet 5.38%
- Device average position: mobile 7.04; desktop 12.06; tablet 6.67

The report filter is Web search, last 3 months. The export contains 1,000 query rows and 1,000 page rows, so it is a top-rows export, not a complete site inventory.

### Trend comparison

| Window | Clicks | Impressions | CTR | Average position |
|---|---:|---:|---:|---:|
| First 20 days | 1,766 | 54,758 | 3.23% | 8.73 |
| Last 20 days | 1,846 | 74,717 | 2.47% | 9.03 |

The final 20-day window has more impressions and clicks, but a lower CTR. This supports testing search-result presentation; it does not by itself establish the cause of the CTR change.

## 2. Priority page opportunities

Metrics below are exact page rows from the export.

| Priority | URL | Clicks | Impressions | CTR | Avg. position |
|---|---|---:|---:|---:|---:|
| 1 | https://hayspear.com/skid-steer-4-spear-6-wide-frame-your-choice-of-spears/ | 7 | 5,830 | 0.12% | 8.81 |
| 2 | https://hayspear.com/bale-spears-gate-latches-catches/hay-balespears/ | 35 | 5,485 | 0.64% | 15.66 |
| 3 | https://hayspear.com/3-point-tractor-attachments-bale-spears-adapters/ | 31 | 5,355 | 0.58% | 11.13 |
| 4 | https://hayspear.com/flatbed-with-10-drop-12v-hydraulic-truck-unit-with-choice-of-spears/ | 140 | 7,364 | 1.90% | 9.61 |
| 5 | https://hayspear.com/easy-to-use-t-post-puller/ | 19 | 3,896 | 0.49% | 9.60 |

**Interpretation:** The skid-steer 4-spear page is the clearest first test: 5,830 impressions, 7 clicks, and 0.12% CTR at an average position of 8.81. The hay spear and three-point category pages also have substantial impressions and sub-1% CTR. The flatbed unit has the largest clicks among these five, so preserve its current relevance and treat any title change as a controlled test rather than a broad rewrite.

## 3. Query opportunities — keep query-to-page mapping unverified

| Query | Clicks | Impressions | CTR | Avg. position |
|---|---:|---:|---:|---:|
| hay spear | 29 | 2,509 | 1.16% | 4.92 |
| t post puller | 1 | 1,666 | 0.06% | 10.11 |
| grain auger | 8 | 1,124 | 0.71% | 8.79 |
| 3 point hay spear | 2 | 821 | 0.24% | 8.37 |
| skid steer hay spear | 1 | 735 | 0.14% | 7.87 |
| hay spear for tractor | 5 | 728 | 0.69% | 7.13 |
| hay spear for skid steer | 0 | 684 | 0.00% | 9.92 |

The CSV export contains separate query and page tables, not a query-by-page matrix. Therefore, do not assign these queries to specific URLs based on this export alone. In Search Console, filter each query and inspect its Pages tab before finalizing the mapping. The grain-auger query is a separate product family and should not be forced onto a hay-spear page.

## 4. Draft search listings — review before publishing

These are proposed title and meta-description drafts based on the live page content checked on 2026-12-07. Verify character display in BigCommerce and recheck the current page before publishing.

### 1) Skid steer 4-spear, 6-ft frame
**Current page title/H1:** SKID STEER 4 SPEAR, 6' WIDE FRAME- YOUR CHOICE OF SPEARS

**Proposed title:** Skid Steer 4-Spear Hay Bale Stacker | 6-ft Frame | Hayspear

**Proposed meta description:** Move large round or square bales with a 72-inch skid steer frame and four removable spears. Choose 33-, 39- or 48-inch spears; optional removable topper.

**Verified page details:** 72-inch frame; four removable spears; 33-, 39- or 48-inch spear options; spears rated 3,000 lb at 30-inch load center; optional adjustable/removable topper; newer Bobcat-compatible loaders. Do not imply universal fitment for every machine.

### 2) Hay bale spears category
**Current page H1:** HAY BALESPEARS

**Proposed title:** Hay Bale Spears & Replacement Tines | Hayspear

**Proposed meta description:** Shop Pro-Link and SHW hay bale spears in 33-, 39- and 48-inch lengths, with cross-bolt or tapered sleeve-and-nut options. Compare spear styles and ratings.

**Verified page details:** Pro-Link and SHW products; Pro-Link 1-5/8-inch diameter; cross-bolt and tapered sleeve/nut configurations; 33-, 39- and 48-inch lengths; 3,000 lb rating at 30-inch load center stated for the 1-5/8-inch Pro-Link spears.

### 3) Three-point tractor attachments category
**Current page H1:** 3 POINT ADAPTERS & SPEARS / 3 POINT BALE SPEARS AND ADAPTERS

**Proposed title:** 3-Point Hay Bale Spears & Tractor Adapters | Hayspear

**Proposed meta description:** Shop 3-point hay bale movers for pin-on and quick-hitch tractors, with 1-, 2-, 3- and 4-spear options. Custom builds and Category 1, 2, 3 and 3N adapters available.

**Verified page details:** Pin-on and quick-coupler quick-hitch options; 1–4 spear units; 33-, 39- and 48-inch cross-bolt spears; spears rated 3,000 lb at 30-inch load center; skid-steer-to-three-point adapters in Categories 1, 2, 3 and 3N.

### 4) Flatbed 12V hydraulic truck unit
**Current page H1:** FLATBED WITH 10" DROP, 12V HYDRAULIC TRUCK UNIT WITH CHOICE OF SPEARS

**Proposed title:** 12V Hydraulic Flatbed Hay Bale Mover | Hayspear

**Proposed meta description:** Load hay bales from a flatbed pickup with a 12V hydraulic dual-spear unit, 10-inch drop and adjustable gooseneck hitch. Includes wired remote and battery cables.

**Verified page details:** 12V hydraulic pump; two removable 48-inch forged tapered spears, 1-5/8-inch diameter; 3,000 lb rating at 30-inch load center; 10-inch drop; adjustable gooseneck hitch for a 2-5/16-inch ball; wired remote and battery cables included. The ball is not included. Preserve these qualifications in product copy.

### 5) T-post puller
**Current page H1:** EASY TO USE T-POST PULLER

**Proposed title:** Heavy-Duty T-Post Puller Tool | Made in USA | Hayspear

**Proposed meta description:** Remove fence T-posts with a 3/8-inch Grade 50 steel puller. The 6-by-4.5-inch tool holds a chain hook to help prevent chain slippage. Made in Lamar, Missouri.

**Verified page details:** 3/8-inch Grade 50 plate; 6-inch high by 4.5-inch wide; chain hole/hook use; powder-coat finish; page states made in Lamar, Missouri. No customer reviews were shown on the inspected product page, so do not add review claims.

## 5. Safe implementation sequence

1. In Search Console, inspect the Pages tab for each listed query to establish actual query-to-URL mapping.
2. Record the current BigCommerce page title and meta description for all five URLs.
3. Verify canonical URL, indexability, HTTP status and page content for each URL.
4. Approve one change at a time. Start with the skid-steer 4-spear page; keep its URL unchanged.
5. Preserve product facts, compatibility caveats, options, ratings and warranty/usage qualifications.
6. For the four remaining pages, use a controlled sequence and retain a before/after record.
7. Recheck Search Console after sufficient data accumulates; compare the same query/page, search type and comparable date windows. CTR and average position are influenced by query mix and seasonality.

## 6. Acceptance checks

- [ ] Query-to-page mapping verified in Search Console.
- [ ] Current title and meta description captured before edits.
- [ ] Draft title/description reviewed against live product facts.
- [ ] No URL, canonical, pricing, product options, compatibility, schema or shipping changes included in this package.
- [ ] Each approved edit saved with timestamp and approver.
- [ ] Post-change page source and rendered snippet checked.
- [ ] Search Console performance monitored without promising a ranking or sales increase.

## 7. Source URLs

- Search Console export supplied by the site owner: Chart.csv, Queries.csv, Pages.csv, Countries.csv, Devices.csv, Search appearance.csv, Filters.csv.
- https://hayspear.com/skid-steer-4-spear-6-wide-frame-your-choice-of-spears/
- https://hayspear.com/bale-spears-gate-latches-catches/hay-balespears/
- https://hayspear.com/3-point-tractor-attachments-bale-spears-adapters/
- https://hayspear.com/flatbed-with-10-drop-12v-hydraulic-truck-unit-with-choice-of-spears/
- https://hayspear.com/easy-to-use-t-post-puller/

**Boundary:** This package is advisory. No Hayspear storefront or production configuration has been changed.
