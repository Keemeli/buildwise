# Dospara fixtures

Saved on **2026-12-16** from the public catalogue of `https://www.dospara.co.jp`
(Japan). Each `*_page_*.html` is the page's real
`div.container.search-results.tx-main-search` listing container, with tracking
`<script>` tags removed and wrapped in a minimal UTF-8 document. Product names,
URLs, IC product IDs, prices and result totals are unchanged.

Sources used:

- `https://www.dospara.co.jp/BR31` (GPU, page 1)
- `https://www.dospara.co.jp/BR31?start=20&sz=20` (GPU, page 2)
- `https://www.dospara.co.jp/BR31?start=80&sz=20` (GPU, last page: 4 of 84)
- `https://www.dospara.co.jp/cpu` and `?start=20&sz=20` (CPU, 34 items)
- `https://www.dospara.co.jp/BR21` (motherboard)
- `https://www.dospara.co.jp/BR12` (memory)
- `https://www.dospara.co.jp/BR115` (SSD)
- `https://www.dospara.co.jp/BR83` (PSU)
- `https://www.dospara.co.jp/BR72` (case)
- `https://www.dospara.co.jp/BR95` (CPU cooler)
- `https://www.dospara.co.jp/SBR1892/IC634895.html` (product page; the
  `Product` JSON-LD keeps name/mpn/sku/offers but drops the image array)
- `https://www.dospara.co.jp/robots.txt` (unchanged)

## Tax-inclusion decision

Dospara's 特定商取引法 page states: 「2021年3月22日より特に記載無い場合税込金額を
表示しております」. The fixtures contain the gross tax-included price exactly as
displayed (`319,800` means JPY 319,800 including consumption tax). Tests assert
whole-yen storage; a card explicitly marked 税抜 is refused instead of mixed in.

## Price unit

JPY has no minor unit in practice. `RawProduct.price_cents` therefore holds
whole yen (1 = ¥1), never sen or hundredths.
