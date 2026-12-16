# ELS.ID Store API fixture

Real rows saved on **2026-12-16** with the project user agent
`BuildWise-course-project/0.1 (eekarjal24@students.oamk.fi)`.

Source endpoint (the pretty `/wp-json/wc/store/...` path returns HTTP 403 at
the shop's edge, so the adapter uses the query form):

```
https://els.id/?rest_route=/wc/store/products&per_page=100&page=1&category=<term ids>
```

`products_page_1.json` is a 21-row excerpt assembled from the eight category
feeds (`gpu`, `cpu`, `motherboard`, `memory`, `storage`, `psu`, `case`,
`cooler`). The real response is a **bare JSON array**, not an object with a
`products` key. Rows are unmodified Store API objects; only the subset is our
choice.

The excerpt deliberately keeps real oddities the adapter must handle:

- a motherboard and a PSU filed under the `vga-card` category;
- a case with a bundled 300 W PSU filed under `power-supply`;
- portable SSD/HDD, a microSD card and a SODIMM filed under `ssd`;
- a "Portable Power Station" filed under `power-supply`;
- a case fan filed under `fan-cooler`, and a cooler whose title contains
  "Digital Display" (must not be read as a monitor);
- two variable products with `price = "0"` (no purchasable variation).

`prices.currency_code` is `IDR` and `prices.currency_minor_unit` is `2`, so
`prices.price` is already hundredths of a rupiah (Rp 9,299,000.00 ->
`929900000`). The adapter scales by the declared minor unit instead of
assuming two decimals, and uses `prices.price` (WooCommerce's lowest variation
price) rather than inventing an average.

`robots.txt` is the shop's real file. For our user agent it allows `/`,
including `/?rest_route=/wc/store/products...` and `/product/...`; it blocks
training crawlers such as `ClaudeBot` (`Disallow: /`). No test opens a socket.
