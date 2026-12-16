# Nanokomputer fixtures

Saved on **2026-12-16** from the public Shopify storefront JSON of
`https://nanokomputer.com` (Indonesia). Product objects are preserved as the
shop returned them; `products_page_1.json` contains a 21-row subset, not a full
catalogue page.

Sources used for the subset:

- `https://nanokomputer.com/products.json?limit=50&page=1` through `page=8`
- `https://nanokomputer.com/collections/processor/products.json?limit=50&page=1`
  (the Ryzen 5 7500X3D tray/box row, which has two real variant prices)
- `https://nanokomputer.com/robots.txt` (`robots.txt`, unchanged)

The subset deliberately includes:

- an X3D CPU whose Shopify `product_type` is empty, so title inference is tested;
- an X3D CPU with tray and box prices, so the lowest displayed offer is tested;
- RTX, RX and Arc cards plus a Radeon AI PRO card rejected by the gaming filter;
- `PC Ready` prebuilts, a monitor, gaming gear, a router, a portable SSD and a
  case riser cable, so every exclusion reason is exercised;
- one row per remaining builder category for the eight-category mapping.

Prices are Indonesian rupiah, unchanged from the JSON (`"9939000.00"` means
Rp 9,939,000.00). Tests convert them to integer IDR cents and never make a
network request.
