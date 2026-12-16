# PC Themes fixtures

Saved on **2026-12-16** from the public OpenCart storefront of
`https://www.pcthemes.com.sg` (PC Themes Technology Pte Ltd, Sim Lim Square,
Singapore). No test opens a socket.

Sources:

- `https://www.pcthemes.com.sg/robots.txt` — saved unchanged in `robots.txt`.
  It contains only comment lines (content-signal notes); there is no
  `User-agent`, `Allow` or `Disallow` directive, so Protego allows every path.
- `<category>.html` — four real `.product-gutter` blocks copied verbatim from
  each category listing, wrapped in a minimal `#product-filter-detect`
  container. The shop's own CSS/scripts are omitted; product cards are not.
  - `/video-card-graphics-card?limit=100&page=1`
  - `/Processor?limit=100&page=1`
  - `/cpu-cooler?limit=100&page=1`
  - `/motherboard?limit=100&page=1`
  - `/memory-ram?limit=100&page=1`
  - `/M2-Solid-State-Drives-SSD?limit=100&page=1`
  - `/power-supply?limit=100&page=1`
  - `/case?limit=100&page=1`
- `product_asus_gt730.html` — the real `h1`, `product_id` hidden input and
  `og:/product:` price metadata from
  `/video-card-graphics-card/asus-gt-710-2gb-ddr3-4-x-hdmi`, nothing else.
- `expected_products.json` — the four rows per category exactly as displayed
  (name, URL, numeric record ID, current `price-new` in integer SGD cents).

The subset deliberately includes:

- a sale card where `.price-old` differs from `.price-new`, so the adapter is
  proven to use the current price;
- a comma-thousands price (`$12,299.00`) and cent prices (`$155.82`);
- one enquiry-only memory card with no displayed price, so a null price plus an
  explicit `missing_price` issue and product request are exercised;
- a product whose displayed name and URL slug disagree (GIGABYTE `UD 850GM`
  sold under the `ud-750gm` slug); the adapter keeps both as shown rather than
  correcting the shop.

Prices are Singapore dollars: `$1,399.00` is 139900 integer SGD cents. The
`ComputerStore` JSON-LD on the live product page declares
`"currenciesAccepted": "SGD"`, and the product meta tag declares
`product:price:currency = SGD`.
