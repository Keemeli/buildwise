"""BuildWise — ELS.ID (Indonesia) WooCommerce Store API adapter.

ELS.ID publishes WooCommerce's public Store API. Because the pretty REST path
``/wp-json/wc/store/...`` is refused by the shop's edge (HTTP 403), the adapter
uses the equivalent query form, which the shop serves as JSON:

    https://els.id/?rest_route=/wc/store/products
        &per_page=100&page=N&category=<term ids>

One canonical builder category is one filtered feed; categories that the shop
splits by vendor (Intel/AMD processors and motherboards, desktop/server RAM,
SSD/HDD) are combined with a comma-separated ``category`` term list. The
response is a JSON array, so nothing is guessed from markup.

Prices are Indonesian rupiah. ``RawProduct.price_cents`` holds hundredths of a
rupiah (IDR 9,299,000.00 -> 929900000), the same convention as the other IDR
adapter. WooCommerce publishes ``prices.price`` with an explicit
``currency_minor_unit``; the adapter scales by that value instead of assuming
two decimals. ``prices.price`` is the lowest variation price the storefront
itself displays, never a made-up average. The shared ``PageFetcher`` owns
robots.txt (Protego) and enforces at least one second between requests. This
module performs no network access.
"""

from __future__ import annotations

import html as html_module
import json
import re
from urllib.parse import parse_qs, parse_qsl, urlencode, urlsplit, urlunsplit

from scraper.common.raw_data import RawProduct
from scraper.retailers.contracts import (
    CategoryResult, ExcludedProduct, ParseIssue, RetailerCapabilities,
    RetailerConfig, UnsupportedOperationError,
)

SHOP = "ELS.ID"
HOSTS = {"els.id", "www.els.id"}
BASE_URL = "https://els.id"
CURRENCY = "IDR"
PAGE_SIZE = 100
REQUEST_DELAY_SECONDS = 1.0
EXTRACTION = "woocommerce:store_api.prices.price:IDR"
REST_ROUTE = "/wc/store/products"

# WooCommerce product-category term IDs read from
# https://els.id/?rest_route=/wc/store/products/categories on 2026-12-16.
# Vendor-split categories are combined; a comma-separated list is the only
# multi-category spelling the Store API accepts (``category[]=`` returns 400).
CATEGORY_TERMS = {
    "gpu": "556",
    "cpu": "554,555",
    "motherboard": "557,558",
    "memory": "955,1119",
    "storage": "569,567",
    "psu": "560",
    "case": "565",
    "cooler": "559",
}
CATEGORY_URLS = {
    category: f"/?rest_route={REST_ROUTE}&per_page={PAGE_SIZE}&page=1&category={terms}"
    for category, terms in CATEGORY_TERMS.items()
}

# Category slugs present in the Store API rows. Used only as a fallback: the
# shop misfiles a few products (a motherboard and a PSU inside the VGA feed, a
# SODIMM inside SSD), so the title is checked first.
SLUG_CATEGORY = {
    "vga-card": "gpu",
    "processor-intel": "cpu",
    "processor-amd": "cpu",
    "motherboard-intel": "motherboard",
    "motherboard-amd": "motherboard",
    "ram-komputer": "memory",
    "ram-server-ecc": "memory",
    "ssd": "storage",
    "hardisk-internal": "storage",
    "power-supply": "psu",
    "casing-komputer": "case",
    "fan-cooler": "cooler",
}

PREBUILT_TITLE = re.compile(
    r"\b(?:pc\s+rakitan|rakitan\s+pc|pc\s+ready|prebuilt|pre-built|gaming\s+pc|"
    r"workstation\s+pc|mini\s+pc)\b",
    re.I,
)
LAPTOP_TITLE = re.compile(r"\b(?:laptop|notebook)\b", re.I)
MONITOR_TITLE = re.compile(r"\bmonitor\b", re.I)
PERIPHERAL_TITLE = re.compile(
    r"\b(?:keyboard|mouse|mousepad|headset|headphone|earbuds|speaker|microphone|"
    r"gaming\s+chair|controller|webcam|router|switch|access\s+point)\b",
    re.I,
)
PORTABLE_STORAGE_TITLE = re.compile(r"\b(?:portable|external)\b", re.I)
FLASH_STORAGE_TITLE = re.compile(
    r"\b(?:usb\s+flash\s*drive|flashdisk|micro\s*sd(?:hc|xc)?|sd\s*card|sdxc)\b",
    re.I,
)
SODIMM_TITLE = re.compile(r"\bsodimm\b", re.I)
CASE_FAN_TITLE = re.compile(r"^\s*fan\s+case\b", re.I)
POWER_STATION_TITLE = re.compile(r"\b(?:power\s+station|ups)\b", re.I)

SPEC_FIELDS = ("socket", "chipset", "wattage_w", "capacity_gb")

_PRICE = re.compile(r"^\d{1,12}$")
_SOCKET_LABEL = re.compile(
    r"(?:cpu\s+socket|sockets?\s+supported|socket)\s*[:\-\u2013]?\s*"
    r"(f?lga\s?\d{3,4}|am[45]|sp[5-6]|str[5x])",
    re.I,
)
_TITLE_SOCKET = re.compile(r"\b(am[45]|lga\s?\d{3,4})\b", re.I)
_CHIPSET_LABEL = re.compile(
    r"\bchipset\b\s*[:\-\u2013]?\s*(?:amd\s+|intel\s+)?([a-z]\d{3}[a-z]?)\b",
    re.I,
)
_TITLE_CHIPSET = re.compile(r"\b([abhxz]\d{3}[a-z]?)\b", re.I)
_WATTAGE_LABEL = re.compile(
    r"\b(?:tdp|default\s+tdp|power|wattage|rated\s+output\s+power|"
    r"processor\s+base\s+power)\b\s*[:\-\u2013]?\s*(?:up\s+to\s*)?(\d{2,4})\s*(?:w|watts?)\b",
    re.I,
)
_TITLE_WATTAGE = re.compile(r"\b(\d{3,4})\s*w\b", re.I)
_CAPACITY = re.compile(r"\b(\d+)\s*(tb|gb)\b", re.I)
_BOARD_MODEL = re.compile(r"\b[abhxz]\d{3}[a-z]{0,2}\b", re.I)


def _text(value) -> str:
    return " ".join(str(value or "").split())


def _name(product: dict) -> str:
    """Store API names carry HTML entities (``&#8211;``, ``&#038;``)."""
    return _text(html_module.unescape(str(product.get("name") or "")))


def _plain_text(body_html: str) -> str:
    """Read visible text without executing or trusting the shop's HTML."""
    value = re.sub(r"<(script|style)\b[^>]*>.*?</\1>", " ", body_html or "",
                   flags=re.I | re.S)
    value = re.sub(r"<[^>]+>", " ", value)
    return _text(html_module.unescape(value))


def _slug_category(product: dict) -> str | None:
    entries = product.get("categories")
    if not isinstance(entries, list):
        return None
    for entry in entries:
        if isinstance(entry, dict):
            category = SLUG_CATEGORY.get(_text(entry.get("slug")).casefold())
            if category is not None:
                return category
    return None


def _infer_category(title: str) -> str | None:
    """Return a category only when the title states one.

    Order matters: a case that ships with a PSU is still a case, and a
    "Fan Processor" is a cooler, not a CPU. A bare board model (B450M, H610M)
    must be checked before the DDR generation in the same title.
    """
    lowered = title.casefold()
    if re.search(r"\b(?:motherboard|mainboard)\b", lowered):
        return "motherboard"
    if re.search(r"\b(?:casing|computer\s+case|pc\s+case|mid\s+tower|"
                 r"mini\s+tower|full\s+tower)\b", lowered):
        return "case"
    # Do not treat a CPU that bundles a "Wraith Cooler" as a cooler, and do not
    # treat the "Cooler Master" brand as proof of a cooling product.
    if re.search(r"\b(?:fan\s+processor|fan\s+cpu|cpu\s+cooler|air\s+cooler|"
                 r"liquid\s+(?:cpu\s+)?cooler|aio)\b", lowered):
        return "cooler"
    if re.search(r"\b(?:processor|cpu)\b", lowered):
        return "cpu"
    if re.search(r"\b(?:vga|geforce|rtx|radeon|gtx|graphics\s+card)\b", lowered):
        return "gpu"
    if re.search(r"\b(?:power\s+supply|psu)\b", lowered):
        return "psu"
    if _BOARD_MODEL.search(title):
        return "motherboard"
    if re.search(r"\b(?:longdimm|sodimm|memory|ram|ddr[345])\b", lowered):
        return "memory"
    if re.search(r"\b(?:ssd|nvme|hdd|hard\s*disk|hardisk|storage)\b", lowered):
        return "storage"
    return None


def _scope(product: dict) -> tuple[str | None, str | None]:
    """Return (canonical category, exclusion reason) for one Store API row.

    Exactly one value is non-null. Absolute exclusions are checked before the
    category so they stay explicit even when the shop misfiled the row.
    """
    title = _name(product)
    if not title:
        return None, "missing_identity"
    if PREBUILT_TITLE.search(title):
        return None, "prebuilt_pc"
    if LAPTOP_TITLE.search(title):
        return None, "laptop"
    if MONITOR_TITLE.search(title):
        return None, "monitor"
    if PERIPHERAL_TITLE.search(title):
        return None, "peripheral"
    if POWER_STATION_TITLE.search(title):
        return None, "not_a_builder_component"
    if CASE_FAN_TITLE.search(title):
        return None, "case_fan"
    if SODIMM_TITLE.search(title):
        return None, "laptop_memory"
    if PORTABLE_STORAGE_TITLE.search(title) or FLASH_STORAGE_TITLE.search(title):
        return None, "external_storage"

    category = _infer_category(title) or _slug_category(product)
    if category is None:
        return None, "not_a_builder_component"
    return category, None


def _price_cents(prices) -> tuple[int | None, str | None]:
    """Convert the Store API price to IDR cents using its declared minor unit.

    ``prices.price`` is the storefront's own lowest offer (WooCommerce's
    ``price_range.min_amount`` for variable products). A zero price means no
    purchasable variation; it is not a free product, so it stays null.
    """
    if not isinstance(prices, dict):
        return None, "missing_price"
    if _text(prices.get("currency_code")).upper() != CURRENCY:
        return None, "unexpected_currency"
    raw = prices.get("price")
    if raw is None or _text(raw) == "":
        return None, "missing_price"
    if not isinstance(raw, str) or _PRICE.fullmatch(raw.strip()) is None:
        return None, "invalid_price"
    minor_unit = prices.get("currency_minor_unit")
    if type(minor_unit) is not int or minor_unit not in (0, 1, 2):
        return None, "invalid_price"
    amount = int(raw.strip())
    if amount <= 0:
        return None, "invalid_price"
    return amount * 10 ** (2 - minor_unit), None


def _sku(product: dict) -> str | None:
    value = _text(product.get("sku"))
    return value or None


class ElsAdapter:
    """Parse ELS.ID's WooCommerce Store API JSON; prices are IDR cents."""

    config = RetailerConfig(
        key="els",
        name=SHOP,
        base_url=BASE_URL,
        allowed_hosts=frozenset(HOSTS),
        category_paths=CATEGORY_URLS,
        capabilities=RetailerCapabilities(
            category_prices=True, product_prices=False, specifications=False
        ),
    )
    currency = CURRENCY

    def category_url(self, category: str) -> str:
        return self.config.category_url(category)

    def page_url(self, category: str, page: int, *, category_url: str | None = None) -> str:
        if type(page) is not int or page < 1:
            raise ValueError("page must be a positive integer")
        base = category_url or self.category_url(category)
        self.config.validate_url(base)
        parsed = urlsplit(base)
        query = parse_qsl(parsed.query, keep_blank_values=True)
        for index, (key, _) in enumerate(query):
            if key.casefold() == "page":
                query[index] = ("page", str(page))
                break
        else:
            query.append(("page", str(page)))
        url = urlunsplit((parsed.scheme, parsed.netloc, parsed.path,
                          urlencode(query, safe="/,"), ""))
        self.config.validate_url(url)
        return url

    @staticmethod
    def product_url(product: dict) -> str:
        """Use the shop's own permalink, constrained to its product path."""
        value = product.get("permalink")
        if not isinstance(value, str) or not value.strip():
            raise ValueError("product has no WooCommerce permalink")
        url = value.strip()
        parsed = urlsplit(url)
        if (parsed.scheme != "https" or parsed.hostname not in HOSTS
                or parsed.username or parsed.password
                or parsed.port not in (None, 443)):
            raise ValueError("product permalink is outside ELS.ID")
        if parsed.query or parsed.fragment:
            raise ValueError("product permalink carries a query or fragment")
        if (not parsed.path.startswith("/product/")
                or parsed.path in {"/product/", "/product"}
                or ".." in parsed.path.split("/")):
            raise ValueError("product permalink is not a product path")
        return url

    @staticmethod
    def product_id(product: dict) -> str:
        value = product.get("id")
        if type(value) is not int or value <= 0:
            raise ValueError("product has no numeric WooCommerce ID")
        return str(value)

    def parse_category(self, html: str, category: str, source_url: str) -> CategoryResult:
        """Parse one Store API page and keep only the requested category."""
        self.category_url(category)  # Reject unsupported categories explicitly.
        self.config.validate_url(source_url)
        try:
            payload = json.loads(html)
        except (TypeError, ValueError) as exc:
            raise ValueError("ELS.ID response is not valid JSON") from exc
        if not isinstance(payload, list):
            raise ValueError("missing ELS.ID products array from Store API JSON")

        query = parse_qs(urlsplit(source_url).query)
        try:
            limit = int(query.get("per_page", [PAGE_SIZE])[0])
        except (TypeError, ValueError):
            limit = PAGE_SIZE
        if not 1 <= limit <= PAGE_SIZE:
            limit = PAGE_SIZE

        observations, exclusions, issues, seen = [], [], [], set()
        for product in payload:
            if not isinstance(product, dict):
                issues.append(ParseIssue("invalid_product", "catalogue row is not an object"))
                continue
            try:
                external_id = self.product_id(product)
                url = self.product_url(product)
                self.config.validate_url(url)
            except ValueError as exc:
                issues.append(ParseIssue("missing_identity", str(exc)))
                continue
            name = _name(product)
            if not name:
                issues.append(ParseIssue("missing_identity", "product has no name", url))
                continue
            if url in seen:
                issues.append(ParseIssue("duplicate_url", "product URL repeated in feed", url))
                continue
            seen.add(url)

            product_category, reason = _scope(product)
            if product_category != category:
                exclusions.append(ExcludedProduct(
                    name, url, external_id,
                    reason or f"other_category:{product_category}",
                ))
                continue
            if reason is not None:
                exclusions.append(ExcludedProduct(name, url, external_id, reason))
                continue

            price, price_reason = _price_cents(product.get("prices"))
            if price_reason is not None:
                issues.append(ParseIssue(
                    price_reason,
                    f"no unambiguous IDR Store API price ({price_reason})",
                    url,
                ))
            observations.append(RawProduct(
                name, price, url, external_id=external_id,
                extraction=EXTRACTION, retailer_sku=_sku(product),
            ))

        confirmed_end = len(payload) < limit
        return CategoryResult(
            observations=tuple(observations),
            exclusions=tuple(exclusions),
            issues=tuple(issues),
            site_total_products=None,
            end_of_category=confirmed_end,
            end_reason=("empty_page" if not payload else "short_page")
            if confirmed_end else None,
        )

    def parse_product(self, html: str, request):
        raise UnsupportedOperationError(
            "ELS.ID product-page price extraction is not implemented; "
            "listing JSON carries the Store API price"
        )

    def specification_parser(self):
        raise UnsupportedOperationError(
            "ELS.ID specification-page parsing is not implemented"
        )

    def extract_identity(self, html, source_url, external_id=None):
        """Read explicit identifiers from an already-fetched product response."""
        from scraper.retailers.identifiers import product_identity
        self.config.validate_url(source_url)
        return product_identity(html, source_url, external_id)

    @staticmethod
    def stated_specs(product: dict, category: str | None = None) -> dict:
        """Return only specs the title/body literally state; absent means null.

        ``missing`` names every null field explicitly. A cooler that lists both
        AM5 and LGA1700 mounts is not reduced to one socket, and a case that
        bundles a 300 W PSU does not become a 300 W power supply.
        """
        title = _name(product)
        body = _plain_text(product.get("description") or "")
        text = f"{title} {body}".strip()
        category = category or _scope(product)[0]
        specs = dict.fromkeys(SPEC_FIELDS)

        if category in ("cpu", "motherboard"):
            match = _SOCKET_LABEL.search(text)
            if match is None and category in ("cpu", "motherboard"):
                match = _TITLE_SOCKET.search(title)
            if match is not None:
                token = re.sub(r"\s+", "", match.group(1)).upper()
                if token.startswith("FLGA"):
                    token = token[1:]
                specs["socket"] = token

        if category == "motherboard":
            match = _CHIPSET_LABEL.search(text)
            if match is None:
                match = _TITLE_CHIPSET.search(title)
            if match is not None:
                specs["chipset"] = match.group(1).upper()

        if category in ("cpu", "psu"):
            match = _WATTAGE_LABEL.search(text)
            if match is None:
                match = _TITLE_WATTAGE.search(title)
            if match is not None:
                specs["wattage_w"] = int(match.group(1))

        if category in ("memory", "storage"):
            match = _CAPACITY.search(title) or _CAPACITY.search(body)
            if match is not None:
                value = int(match.group(1))
                specs["capacity_gb"] = value * 1024 if match.group(2).upper() == "TB" else value

        specs["missing"] = tuple(field for field in SPEC_FIELDS if specs[field] is None)
        return specs
