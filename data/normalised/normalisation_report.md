# Normalisation report — 2026-12-16

Scanned 12716 raw products from `data/raw/`, produced **11325 unique components** (838 duplicate rows merged).

Missing values are reported, not filled. A `null` spec means the shop's product name does not contain that information.

## Market tagging

Every listing declares the market it was observed in and the currency its price is quoted in, so the app can show one country at a time from this single catalogue.

- `fi/EUR`: 11215 listings
- `id/IDR`: 148 listings

## Product identity grouping

Cross-retailer groups require every pair to match validated identifiers. Titles alone do not merge listings. See `identity_matches.json` for source evidence, contradictions and ambiguous groups.

- conflict: 126 components
- review: 964 components
- unresolved: 10197 components
- verified: 38 components
- Conflicting product-page fields retained as null: 6; values and source URLs remain in each component’s `spec_conflicts`.

## Standardised GPU specification values

862 component fields use recognised common wording. Original values, canonical values and source details remain in `spec_observations`; unknown wording is not guessed. PCIe lane counts are retained when published, and contradictory details remain null.

## Coverage per category

| Category | Components | Field | Parsed | Coverage |
|---|---|---|---|---|
| gpu | 1038 | `chipset` | 799 | 77% |
| gpu | 1038 | `vram_gb` | 1007 | 97% |
| gpu | 1038 | `memory_type` | 1014 | 98% |
| gpu | 1038 | `gpu_vendor` | 1029 | 99% |
| cpu | 1097 | `family` | 388 | 35% |
| cpu | 1097 | `socket` | 424 | 39% |
| cpu | 1097 | `base_clock_ghz` | 1015 | 93% |
| cpu | 1097 | `cache_mb` | 163 | 15% |
| cooler | 379 | `sockets` | 196 | 52% |
| cooler | 379 | `height_mm` | 58 | 15% |
| motherboard | 1447 | `chipset` | 1412 | 98% |
| motherboard | 1447 | `socket` | 747 | 52% |
| motherboard | 1447 | `form_factor` | 1382 | 96% |
| motherboard | 1447 | `memory_type` | 1273 | 88% |
| memory | 2618 | `memory_type` | 2549 | 97% |
| memory | 2618 | `capacity_gb` | 2571 | 98% |
| memory | 2618 | `modules` | 1118 | 43% |
| memory | 2618 | `speed_mhz` | 2410 | 92% |
| memory | 2618 | `cas_latency` | 2236 | 85% |
| storage | 1497 | `capacity_gb` | 1458 | 97% |
| storage | 1497 | `interface` | 984 | 66% |
| storage | 1497 | `form_factor` | 1135 | 76% |
| storage | 1497 | `pcie_gen` | 633 | 42% |
| psu | 1440 | `wattage_w` | 941 | 65% |
| psu | 1440 | `efficiency` | 864 | 60% |
| psu | 1440 | `atx_version` | 801 | 56% |
| psu | 1440 | `form_factor` | 1090 | 76% |
| case | 1809 | `form_factor` | 877 | 48% |
| case | 1809 | `color` | 1644 | 91% |

## Facet vocabulary (values a UI filter would offer)

- **gpu.gpu_vendor**: NVIDIA ×757, AMD ×220, Intel ×52
- **gpu.memory_type**: GDDR7 ×573, GDDR6 ×413, GDDR5 ×17, GDDR3 ×7, GDDR4 ×4
- **cpu.socket**: LGA1700 ×135, AM5 ×116, AM4 ×67, LGA1851 ×56, SP5 ×13, STR5 ×13
- **cooler.sockets**: LGA1700 ×178, AM4 ×178, AM5 ×175, LGA1851 ×154, LGA1200 ×149, LGA1155 ×145
- **motherboard.memory_type**: DDR5 ×980, DDR4 ×292, DDR3 ×2
- **motherboard.socket**: AM5 ×280, LGA1700 ×204, LGA1851 ×177, AM4 ×65, STR5 ×5, LGA1200 ×4
- **motherboard.form_factor**: ATX ×825, mikro ATX ×271, Micro-ATX ×165, Mini-ITX ×53, Mini ITX ×31, E-ATX ×14
- **memory.memory_type**: DDR5 ×1652, DDR4 ×776, DDR3 ×120, DDR2 ×1
- **memory.speed_mhz**: 6000 ×542, 3200 ×435, 5600 ×404, 6400 ×215, 5200 ×142, 4800 ×103
- **storage.interface**: SATA ×269, NVMe ×235, SATA III ×197, PCI Express 4.0 ×149, PCI Express 5.0 ×63, PCI Express 3.0 ×35
- **storage.form_factor**: M.2 2280 ×470, 2.5" ×245, M.2 ×205, 3.5" ×172, m.2 ×20, U.2 ×13
- **psu.efficiency**: 80 PLUS Gold ×152, Gold ×123, 90% ×90, Platinum ×87, 80 PLUS Bronze ×63, 80 PLUS Platinum ×62
- **case.tower_size**: Midi Tower ×307, Mini Tower ×59, Tower ×53, Micro Tower ×34, Full Tower ×30, Small Form Factor (SFF) ×11

## Values parsed from product pages (data sheet)

- Components matched to a product page: **3776**
- Fields filled in from the data sheet: 23399 (2125 gaps in the name-based specs closed)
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
- **psu** — `Zalman GigaMax III ZM850-GV3 Virtalähde - 850 Watt - 120 mm - 80 Plus Pronssi se` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Xilence Performance C+ Series XP750R6.2 Virtalähde - 750 Watt - 120 mm - 80 Plus` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Xilence Performance C+ Series XP650R6.2 Virtalähde - 650 Watt - 120 mm - 80 Plus` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Xilence Performance C Series XP600 Virtalähde - 600 Watt - 0 - Ilman tuuletinta ` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Xilence Performance C Series XP500 Virtalähde - 500 Watt - 0 - Ilman tuuletinta ` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Xilence Performance C Series XP400 Virtalähde - 400 Watt - 0 - Ilman tuuletinta ` — missing: wattage_w, efficiency, atx_version, form_factor
- **storage** — `WD BLACK SN8100 SED ATA` — missing: capacity_gb, interface, form_factor, pcie_gen
- **gpu** — `VGA Digital Alliance GT730 4GB DDR3` — missing: chipset, vram_gb, memory_type, gpu_vendor
- **psu** — `Ubiquiti Power Module Virtalähde - 1200 Watt - 80 Plus` — missing: wattage_w, efficiency, atx_version, form_factor
- **psu** — `Ubiquiti - power supply - 550 Watt Virtalähde - 550 Watt - 80 Plus` — missing: wattage_w, efficiency, atx_version, form_factor
- **memory** — `Transcend JetRAM hukommelse - 2 GB - DIMM 240-pin` — missing: memory_type, modules, speed_mhz, cas_latency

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

545 scraped rows do not belong to the shop category they were found in. They are listed in `excluded_category_mismatch.json` with a reason: `accessory` (the product type in the name is a cooler, fan, cable, ...), `unverifiable` (no category-defining value and no sign of the category in the name) or `form_factor` (a parsed value that cannot belong to the category).

### `accessory` — 374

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

### `unverifiable` — 171

- **cooler** — `Fan Processor Digital Alliance Kaze 240`
- **cooler** — `Fan Processor LGA Intel`
- **cooler** — `Fan Processor MSI MAG CoreLiquid A13 240`
- **cooler** — `DUTZO Kōri LGA1700 Bracket`
- **cooler** — `Montech Light Flow ARGB 360 Black`
- **cooler** — `Sudokoo SK700`
- **cooler** — `Thermal Grizzly AM5 High Performance Heatspreader - Modaus`
- **cooler** — `Thermal Grizzly AM5 Short Backplate Black - CPU Kiinnityskannattimet`
- **cooler** — `Thermal Grizzly CPU Contact Frame Intel 1700 LT - Modaus`
- **cooler** — `Thermal Grizzly CPU Contact Frame Intel 1851 - Modaus`

## Rows moved to the category their name states

27 scraped rows name a product type of another category we carry (a power supply on a storage page) and nothing in the name points to the page's category. They are parsed as the named category.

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

- Component listings with a price: 11288
- Median price: 260.90 €
- Min 6.90 € / max 16499000.00 €

