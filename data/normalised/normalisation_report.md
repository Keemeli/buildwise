# Normalisation report — 2026-12-15

Scanned 12544 raw products from `data/raw/`, produced **11352 unique components** (818 duplicate rows merged).

Missing values are reported, not filled. A `null` spec means the shop's product name does not contain that information.

## Product identity grouping

Cross-retailer groups require every pair to match validated identifiers. Titles alone do not merge listings. See `identity_matches.json` for source evidence, contradictions and ambiguous groups.

- conflict: 114 components
- review: 1113 components
- unresolved: 10087 components
- verified: 38 components
- Conflicting product-page fields retained as null: 6; values and source URLs remain in each component’s `spec_conflicts`.

## Standardised GPU specification values

862 component fields use recognised common wording. Original values, canonical values and source details remain in `spec_observations`; unknown wording is not guessed. PCIe lane counts are retained when published, and contradictory details remain null.

## Coverage per category

| Category | Components | Field | Parsed | Coverage |
|---|---|---|---|---|
| gpu | 1020 | `chipset` | 790 | 77% |
| gpu | 1020 | `vram_gb` | 996 | 98% |
| gpu | 1020 | `memory_type` | 998 | 98% |
| gpu | 1020 | `gpu_vendor` | 1012 | 99% |
| cpu | 1076 | `family` | 368 | 34% |
| cpu | 1076 | `socket` | 405 | 38% |
| cpu | 1076 | `base_clock_ghz` | 1015 | 94% |
| cpu | 1076 | `cache_mb` | 163 | 15% |
| cooler | 361 | `sockets` | 190 | 53% |
| cooler | 361 | `height_mm` | 58 | 16% |
| motherboard | 1430 | `chipset` | 1396 | 98% |
| motherboard | 1430 | `socket` | 741 | 52% |
| motherboard | 1430 | `form_factor` | 1381 | 97% |
| motherboard | 1430 | `memory_type` | 1260 | 88% |
| memory | 2594 | `memory_type` | 2525 | 97% |
| memory | 2594 | `capacity_gb` | 2561 | 99% |
| memory | 2594 | `modules` | 1114 | 43% |
| memory | 2594 | `speed_mhz` | 2386 | 92% |
| memory | 2594 | `cas_latency` | 2236 | 86% |
| storage | 1470 | `capacity_gb` | 1446 | 98% |
| storage | 1470 | `interface` | 958 | 65% |
| storage | 1470 | `form_factor` | 1113 | 76% |
| storage | 1470 | `pcie_gen` | 632 | 43% |
| psu | 1611 | `wattage_w` | 934 | 58% |
| psu | 1611 | `efficiency` | 857 | 53% |
| psu | 1611 | `atx_version` | 800 | 50% |
| psu | 1611 | `form_factor` | 1089 | 68% |
| case | 1790 | `form_factor` | 876 | 49% |
| case | 1790 | `color` | 1644 | 92% |

## Facet vocabulary (values a UI filter would offer)

- **gpu.gpu_vendor**: NVIDIA ×742, AMD ×218, Intel ×52
- **gpu.memory_type**: GDDR7 ×566, GDDR6 ×404, GDDR5 ×17, GDDR3 ×7, GDDR4 ×4
- **cpu.socket**: LGA1700 ×125, AM5 ×114, AM4 ×64, LGA1851 ×55, SP5 ×13, STR5 ×13
- **cooler.sockets**: LGA1700 ×172, AM4 ×171, AM5 ×168, LGA1851 ×148, LGA1200 ×142, LGA1155 ×138
- **motherboard.memory_type**: DDR5 ×977, DDR4 ×282, DDR3 ×2
- **motherboard.socket**: AM5 ×279, LGA1700 ×200, LGA1851 ×177, AM4 ×65, STR5 ×5, LGA4677 ×4
- **motherboard.form_factor**: ATX ×824, mikro ATX ×271, Micro-ATX ×165, Mini-ITX ×53, Mini ITX ×31, E-ATX ×14
- **memory.memory_type**: DDR5 ×1641, DDR4 ×764, DDR3 ×119, DDR2 ×1
- **memory.speed_mhz**: 6000 ×540, 3200 ×428, 5600 ×400, 6400 ×212, 5200 ×142, 4800 ×102
- **storage.interface**: SATA ×264, NVMe ×214, SATA III ×197, PCI Express 4.0 ×149, PCI Express 5.0 ×63, PCI Express 3.0 ×35
- **storage.form_factor**: M.2 2280 ×470, 2.5" ×245, M.2 ×203, 3.5" ×172, U.2 ×13, M.2 2242 ×5
- **psu.efficiency**: 80 PLUS Gold ×153, Gold ×120, 90% ×90, Platinum ×87, 80 PLUS Bronze ×63, 80 PLUS Platinum ×62
- **case.tower_size**: Midi Tower ×307, Mini Tower ×59, Tower ×53, Micro Tower ×34, Full Tower ×30, Small Form Factor (SFF) ×11

## Values parsed from product pages (data sheet)

- Components matched to a product page: **3771**
- Fields filled in from the data sheet: 23399 (2121 gaps in the name-based specs closed)
- Guessed values replaced by parsed ones: 414
- CPU sockets now parsed instead of inferred: 100
- Storage capacities left unknown because the name and the data sheet disagree: 1

Each such field is recorded in the component's `spec_sources` as `parsed_product_page`. It comes from the shop's own data sheet for that exact product, not from the product name.

## Price conflicts requiring inspection

- **Datatronic** — https://datatronic.fi/komponentit/prosessorit/amd-ryzen-threadripper-pro-5965wx-suoritin-38-ghz-128-mb-l3-laatikko-amd-100-100000446wof — current price unknown
  - 268900 cents at 2026-11-12T14:45:42+00:00 — source: {'source_file': 'datatronic_cpu_p5_2026-11-12.json', 'source_type': None, 'source_url': 'https://datatronic.fi/prosessorit?page=5', 'raw_html': 'data/raw/html/datatronic_cpu_p5_2026-11-12_59b9b4a1e94c.html', 'origin': None, 'run_id': None, 'extraction': None}
  - 733900 cents at 2026-11-12T14:45:42+00:00 — source: {'source_file': 'datatronic_cpu_p5_2026-11-12.json', 'source_type': None, 'source_url': 'https://datatronic.fi/prosessorit?page=5', 'raw_html': 'data/raw/html/datatronic_cpu_p5_2026-11-12_59b9b4a1e94c.html', 'origin': None, 'run_id': None, 'extraction': None}
- **Datatronic** — https://datatronic.fi/komponentit/naytonohjaimet/asus-gt730-sl-2gd5-brk-nvidia-geforce-gt-730-2-gb-gddr5-asus-90yv06n2-m0na00 — current price unknown
  - 10990 cents at 2026-11-12T14:45:22+00:00 — source: {'source_file': 'datatronic_gpu_p14_2026-11-12.json', 'source_type': None, 'source_url': 'https://datatronic.fi/naytonohjaimet?page=14', 'raw_html': 'data/raw/html/datatronic_gpu_p14_2026-11-12_7c8fa99c8ee0.html', 'origin': None, 'run_id': None, 'extraction': None}
  - 8290 cents at 2026-11-12T14:45:22+00:00 — source: {'source_file': 'datatronic_gpu_p14_2026-11-12.json', 'source_type': None, 'source_url': 'https://datatronic.fi/naytonohjaimet?page=14', 'raw_html': 'data/raw/html/datatronic_gpu_p14_2026-11-12_7c8fa99c8ee0.html', 'origin': None, 'run_id': None, 'extraction': None}

## Products needing review (fewest specs found)

- **memory** — `QNAP RAM-4GDR3LA0-SO-1600` — missing: memory_type, capacity_gb, modules, speed_mhz, cas_latency
- **memory** — `QNAP RAM-32GDR4ECT0-RD-2133 -muisti.` — missing: memory_type, capacity_gb, modules, speed_mhz, cas_latency
- **memory** — `QNAP RAM-2GDR3LA0-SO-1866 -muisti.` — missing: memory_type, capacity_gb, modules, speed_mhz, cas_latency
- **psu** — `be quiet! TFX Power 3 Virtalähde - 300 Watt - 80 mm - 80 Plus Kulta sertifioitu` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Zebra PowerPrecision Virtalähde - 80 Plus` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Zebra PowerPrecision Plus -voima-akku Virtalähde - 80 Plus` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Zebra LAJITELTU AKKU ZQ51 ZQ52:lle Virtalähde - 80 Plus` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Zebra 36XX PERHEEN VARAVIRTALÄHDE Virtalähde - 80 Plus` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Zalman GigaMax III ZM850-GV3 Virtalähde - 850 Watt - 120 mm - 80 Plus Pronssi se` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Xilence Performance C+ Series XP750R6.2 Virtalähde - 750 Watt - 120 mm - 80 Plus` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Xilence Performance C+ Series XP650R6.2 Virtalähde - 650 Watt - 120 mm - 80 Plus` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Xilence Performance C Series XP600 Virtalähde - 600 Watt - 0 - Ilman tuuletinta ` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Xilence Performance C Series XP500 Virtalähde - 500 Watt - 0 - Ilman tuuletinta ` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Xilence Performance C Series XP400 Virtalähde - 400 Watt - 0 - Ilman tuuletinta ` — missing: wattage_w, efficiency, atx_version, form_factor
- **storage** — `WD BLACK SN8100 SED ATA` — missing: capacity_gb, interface, form_factor, pcie_gen

## Rows excluded as non-components

8 scraped rows were not hardware (assembly services or accessories the shop lists inside a component category). They are kept in `excluded_non_components.json` but must never reach the compatibility engine.

- `AMD Ryzen 7 7800X3D suoritin 4,2 GHz 96 MB L3 TRAY Kasauspalveluun`
- `AMD Ryzen 7 7800X3D suoritin 4,2 GHz 96 MB L3 TRAY Kasauspalveluun`
- `AMD Ryzen 7 7800X3D suoritin 4,2 GHz 96 MB L3 TRAY Kasauspalveluun`
- `BenQ ScreenBar Halo 2 Näytön valo Harmaa`
- `BenQ ScreenBar Halo 2 Näytön valo Harmaa`
- `BenQ ScreenBar Halo 2 Näytön valo Harmaa`
- `Mousetrapper Sleeve Näppäimistölaukku`
- `ASUS ROG Falchion Ace HFX näppäimistö Pelaaminen USB Musta`

## Rows excluded for contradicting their category

366 scraped rows do not belong to the shop category they were found in. They are listed in `excluded_category_mismatch.json` with a reason: `accessory` (the product type in the name is a cooler, fan, cable, ...), `unverifiable` (no category-defining value and no sign of the category in the name) or `form_factor` (a parsed value that cannot belong to the category).

### `accessory` — 180

- **case** — `Cooler Master Hyper 612 APEX Suoritin Ilmanjäähdytin 12 cm musta 1 kpl`
- **case** — `HAVN HVN-FS-H1230-01-TRI Tietokoneen jäähdytysjärjestelmä Tietokonekotelo Tuulet`
- **case** — `HAVN HVN-FS-H1230-01 Tietokoneen jäähdytysjärjestelmä Tietokonekotelo Tuuletin 1`
- **case** — `Phanteks PH-MLEDKT6_BK01 tietokonekotelon osa Näyttö`
- **case** — `SAMA Gears A40L Suoritin Ilmanjäähdytin 12 cm Valkoinen 1 kpl`
- **case** — `Gamiac TKL90G - White/Red - TKL - Kailh Blue`
- **case** — `DeepCool FL12R Tietokonekotelo Tuuletin 12 cm musta 1 kpl`
- **case** — `Phanteks PH-MLEDKT6_WT01 tietokonekotelon osa Näyttö`
- **cpu** — `Intel Wireless-N 7260 Plus Bluetooth Sisäinen WLAN / Bluetooth 300 Mbit/s`
- **gpu** — `NZXT AB-RH175-B1 tietokonekotelon osa Universaali Grafiikkakortin pidike`

### `unverifiable` — 186

- **cooler** — `DUTZO Kōri LGA1700 Bracket`
- **cooler** — `Montech Light Flow ARGB 360 Black`
- **cooler** — `Sudokoo SK700`
- **cooler** — `Thermal Grizzly AM5 High Performance Heatspreader - Modaus`
- **cooler** — `Thermal Grizzly AM5 Short Backplate Black - CPU Kiinnityskannattimet`
- **cooler** — `Thermal Grizzly CPU Contact Frame Intel 1700 LT - Modaus`
- **cooler** — `Thermal Grizzly CPU Contact Frame Intel 1851 - Modaus`
- **cooler** — `Thermal Grizzly CPU Contact Frame for Intel 13th gen Raptor Lake & 14th gen Rapt`
- **cooler** — `Thermal Grizzly - CPU contact sealing frame`
- **cooler** — `Thermal Grizzly Digital Caliper`

## Rows moved to the category their name states

24 scraped rows name a product type of another category we carry (a power supply on a storage page) and nothing in the name points to the page's category. They are parsed as the named category.

- gpu → **case** — `NZXT H9 Flow RGB Midi Tower musta`
- gpu → **case** — `NZXT H9 Flow Midi Tower musta`
- gpu → **case** — `NZXT H9 Flow RGB+ Midi Tower musta`
- memory → **storage** — `XPG Spectrix S65G 500GB (aluminium PCIe 4.0 x4 M.2 2280)`
- memory → **storage** — `XPG SPECTRIX S65G 1 TB M.2 PCI Express 4.0 NVMe 3D NAND`
- memory → **storage** — `ADATA SMAR-980B-1TCS SSD-massamuisti 1 TB M.2 PCI Express 5.0 NVMe 3D NAND`
- memory → **case** — `Jonsbo D32 PRO Midi Tower musta`
- motherboard → **gpu** — `Asrock AMD Radeon RX 9060 XT Challenger 16GB OC GDDR6`
- motherboard → **psu** — `ASUS TUF Gaming 650W Gold EVO PSU`
- psu → **case** — `Thermaltake AX500 Full Tower musta`
- psu → **case** — `Thermaltake AX500 Full Tower Valkoinen`
- storage → **psu** — `DeepCool PN750M virtalähdeyksikkö 750 W 20+4 pin ATX ATX musta`
- storage → **motherboard** — `ASUS B850M MAX GAMING WIFI AMD B850 Pistoke AM5 mikro ATX`
- storage → **motherboard** — `MSI MEG X870E GODLIKE emolevy AMD X870E Pistoke AM5 Laajennettu ATX`
- storage → **motherboard** — `GIGABYTE B550 EAGLE WIFI6 emolevy`

## Suspect categories (nothing parsed at all)

- **case** — `Antec C6 Curve Air White`
- **case** — `ASUS ProArt PA401 Wood Edition Beige - Tempered Glass Panel`
- **case** — `ASUS Proart PA401 Wood Mesh PWM Beige`
- **case** — `ASUS ProArt PA602 Wood Edition Retro Brown - Tempered Glass Panel`
- **case** — `ASUS TEK COMPUTER`
- **case** — `Chieftec UNC-209SR-B modulaarinen palvelinalusta Teline ( 2U )`
- **case** — `Cooler Master Qube Q340 White`
- **case** — `Fractal Design Fractal Epoche XL Weiss TG`
- **case** — `Fractal Design Meshify 2 Compact Lite White TG Clear`
- **case** — `Fractal Design Terra Small Form Factor (SFF) Grafiitti`

## Sanity check

- Component listings with a price: 11317
- Median price: 251.19 €
- Min 5.47 € / max 160080.74 €

