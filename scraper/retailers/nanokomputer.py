"""BuildWise — Nanokomputer (Indonesia) Shopify catalogue adapter.

Nanokomputer publishes Shopify's storefront JSON. Each canonical builder
category has its own collection feed, so one category still means one listing:

    https://nanokomputer.com/collections/<handle>/products.json?limit=250&page=N

The full catalogue endpoint, ``/products.json?limit=250&page=N``, has the same
shape and is accepted too; the category filter below then keeps only the
requested category, and the other rows are reported as exclusions. That keeps
the page signature non-empty for the shared worker, which would otherwise read
an all-other-category page as a broken listing.

Prices are Indonesian rupiah. ``RawProduct.price_cents`` holds hundredths of a
rupiah (IDR 9,939,000.00 -> 993900000), exactly like the Finnish adapters hold
euro cents; the currency is marked in ``EXTRACTION``. Multi-option products use
the lowest variant price the shop itself displays, never a made-up average. The
shared ``PageFetcher`` owns robots.txt (Protego) and enforces at least one second
between requests. This module performs no network access.
"""

from __future__ import annotations

import html as html_module
import json
import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from urllib.parse import parse_qs, quote, urlsplit

from scraper.common.raw_data import RawProduct
from scraper.retailers.contracts import (
    CategoryResult, ExcludedProduct, ParseIssue, RetailerCapabilities,
    RetailerConfig, UnsupportedOperationError, listing_page_url,
)

SHOP = "Nanokomputer"
HOSTS = {"nanokomputer.com", "www.nanokomputer.com"}
BASE_URL = "https://nanokomputer.com"
CURRENCY = "IDR"
PAGE_SIZE = 250
REQUEST_DELAY_SECONDS = 1.0
EXTRACTION = "shopify:variants.price_min:IDR"

# Handles read from https://nanokomputer.com/collections.json?limit=250 on
# 2026-12-16. Products can be filed under several collections; these are the
# top-level component collections, not a chipset/vendor sub-filter.
CATEGORY_COLLECTIONS = {
    "gpu": "graphic-card",
    "cpu": "processor",
    "motherboard": "motherboard",
    "memory": "memory",
    "storage": "storage",
    "psu": "psu",
    "case": "computer-case",
    "cooler": "cooler",
}
CATEGORY_URLS = {
    category: f"/collections/{handle}/products.json?limit={PAGE_SIZE}&page=1"
    for category, handle in CATEGORY_COLLECTIONS.items()
}

# Nanokomputer's product_type vocabulary. A type is only a hint: titles are
# checked as well because at least one real X3D CPU ships with an empty type.
TYPE_CATEGORY = {
    "graphic card": "gpu",
    "vga card": "gpu",
    "gpu": "gpu",
    "processor": "cpu",
    "cpu": "cpu",
    "motherboard": "motherboard",
    "mainboard": "motherboard",
    "memory": "memory",
    "ram": "memory",
    "storage": "storage",
    "ssd": "storage",
    "hard drive": "storage",
    "psu": "psu",
    "power supply": "psu",
    "computer case": "case",
    "case": "case",
    "casing": "case",
    "cooler": "cooler",
    "cpu cooler": "cooler",
}

PREBUILT_TYPES = {"pc ready", "powered by asus", "mini pc", "workstation pc ready"}
PERIPHERAL_TYPES = {"gaming gear", "networking", "peripheral", "peripheral other"}
LAPTOP_TYPES = {"laptop", "notebook"}
MONITOR_TYPES = {"monitor"}

PREBUILT_TITLE = re.compile(
    r"\b(?:gaming\s+pc|pc\s+ready|rakitan|prebuilt|pre-built|workstation\s+pc|mini\s+pc)\b",
    re.I,
)
LAPTOP_TITLE = re.compile(r"\b(?:laptop|notebook)\b", re.I)
MONITOR_TITLE = re.compile(r"\b(?:monitor|display)\b", re.I)
PERIPHERAL_TITLE = re.compile(
    r"\b(?:keyboard|mouse|mousepad|headset|headphone|earbuds|speaker|microphone|"
    r"gaming\s+chair|controller|webcam|router|switch|access\s+point)\b",
    re.I,
)
EXTERNAL_STORAGE_TITLE = re.compile(
    r"\b(?:portable|external)\s+(?:ssd|hdd|hard\s+drive)\b", re.I
)
CASE_ACCESSORY_TITLE = re.compile(
    r"\b(?:riser\s+cable|extension\s+cable|gpu\s+stand|gpu\s+support|usb\s+hub|"
    r"fan\s+hub|argb\s+hub)\b",
    re.I,
)

SPEC_FIELDS = ("socket", "chipset", "wattage_w", "capacity_gb")

_PRICE = re.compile(r"^(?:Rp\.?\s*)?(\d{1,12})(?:\.(\d{1,2}))?$", re.I)
_HANDLE = re.compile(r"^[^\s/?#\\]{1,255}$")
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
    r"processor\s+base\s+power)\b\s*[:\-\u2013]?\s*(?:up\s+to\s*)?(\d{3,4})\s*w\b",
    re.I,
)
_TITLE_WATTAGE = re.compile(r"\b(\d{3,4})\s*w\b", re.I)
_CAPACITY = re.compile(r"\b(\d+)\s*(tb|gb)\b", re.I)


def _text(value) -> str:
    return " ".join(str(value or "").split())


def _plain_text(body_html: str) -> str:
    """Read visible text without executing or trusting the shop's HTML."""
    value = re.sub(r"<(script|style)\b[^>]*>.*?</\1>", " ", body_html or "",
                   flags=re.I | re.S)
    value = re.sub(r"<[^>]+>", " ", value)
    return _text(html_module.unescape(value))


def _infer_category(title: str, product_type: str) -> str | None:
    """Return a category only when the words state one; never guess from price."""
    if product_type in TYPE_CATEGORY:
        return TYPE_CATEGORY[product_type]
    lowered = title.lower()
    if re.search(r"\b(?:processor|cpu)\b", lowered):
        return "cpu"
    if re.search(r"\b(?:geforce|rtx|radeon|rx\s?\d|arc)\b", lowered):
        return "gpu"
    if re.search(r"\b(?:motherboard|mainboard)\b", lowered):
        return "motherboard"
    if re.search(r"\bddr[45]\b", lowered):
        return "memory"
    if re.search(r"\b(?:ssd|nvme|hdd|hard\s+drive)\b", lowered):
        return "storage"
    if re.search(r"\b(?:psu|power\s+supply)\b", lowered):
        return "psu"
    if re.search(r"\b(?:computer\s+case|chassis|mid\s+tower|full\s+tower|"
                 r"mini\s+tower)\b", lowered):
        return "case"
    if re.search(r"\b(?:cooler|aio|liquid\s+cooling|air\s+cooler)\b", lowered):
        return "cooler"
    return None


def _scope(product: dict) -> tuple[str | None, str | None]:
    """Return (canonical category, exclusion reason) for one catalogue row.

    Exactly one value is non-null. A category can still be rejected by the
    gaming-parts policy (a non-X3D CPU, a GTX/Radeon-AI card), in which case the
    category is returned together with a reason so the caller can report it.
    """
    title = _text(product.get("title"))
    product_type = _text(product.get("product_type")).lower()
    if not title:
        return None, "missing_identity"
    if product_type in PREBUILT_TYPES or PREBUILT_TITLE.search(title):
        return None, "prebuilt_pc"
    if product_type in LAPTOP_TYPES or LAPTOP_TITLE.search(title):
        return None, "laptop"
    if product_type in MONITOR_TYPES or MONITOR_TITLE.search(title):
        return None, "monitor"
    if product_type in PERIPHERAL_TYPES or PERIPHERAL_TITLE.search(title):
        return None, "peripheral"

    category = TYPE_CATEGORY.get(product_type) or _infer_category(title, product_type)
    if category is None:
        return None, "not_a_builder_component"
    if category == "storage" and EXTERNAL_STORAGE_TITLE.search(title):
        return None, "external_storage"
    if category == "case" and CASE_ACCESSORY_TITLE.search(title):
        return None, "case_accessory"
    if category == "cpu" and not re.search(r"x3d", title, re.I):
        return category, "non_x3d_cpu"
    if category == "gpu" and not re.search(r"\b(?:rtx|rx|arc)\b", title, re.I):
        return category, "non_gaming_gpu"
    return category, None


def _price_cents(variants) -> tuple[int | None, str | None]:
    """Convert variant prices to IDR cents and use the shop's lowest offer.

    Shopify emits one price per option (for example a CPU's tray and box, or a
    case's black and white). A storefront card shows the lowest offer, so the
    minimum is a displayed price, not an invented one. A malformed or missing
    variant price makes the whole product unknown rather than silently picking
    the remaining variants.
    """
    if not isinstance(variants, list) or not variants:
        return None, "missing_price"
    amounts = []
    for variant in variants:
        if not isinstance(variant, dict) or "price" not in variant:
            return None, "missing_price"
        raw = variant.get("price")
        if not isinstance(raw, (str, int)) or isinstance(raw, bool):
            return None, "invalid_price"
        match = _PRICE.fullmatch(str(raw).strip())
        if match is None:
            return None, "invalid_price"
        whole, fraction = match.group(1), match.group(2) or ""
        try:
            amount = Decimal(whole) + Decimal(fraction.ljust(2, "0") or "0") / 100
        except InvalidOperation:
            return None, "invalid_price"
        if not amount.is_finite() or amount <= 0:
            return None, "invalid_price"
        amounts.append(int((amount * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP)))
    return min(amounts), None


def _sku(variants) -> str | None:
    values = []
    if isinstance(variants, list):
        for variant in variants:
            if isinstance(variant, dict):
                value = _text(variant.get("sku"))
                if value and value not in values:
                    values.append(value)
    return values[0] if len(values) == 1 else None


class NanokomputerAdapter:
    """Parse Nanokomputer's Shopify JSON; prices are IDR cents."""

    config = RetailerConfig(
        key="nanokomputer",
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
        self.category_url(category)
        url = listing_page_url(category_url or self.category_url(category), page,
                               include_first=True)
        self.config.validate_url(url)
        return url

    @staticmethod
    def product_url(product: dict) -> str:
        """Build the public product URL from the shop's own handle."""
        handle = product.get("handle")
        if (not isinstance(handle, str) or _HANDLE.fullmatch(handle.strip()) is None
                or handle.strip() in {".", ".."}):
            raise ValueError("product has no valid Shopify handle")
        return f"{BASE_URL}/products/{quote(handle.strip(), safe='-._~')}"

    @staticmethod
    def product_id(product: dict) -> str:
        value = product.get("id")
        if type(value) is not int or value <= 0:
            raise ValueError("product has no numeric Shopify product ID")
        return str(value)

    def parse_category(self, html: str, category: str, source_url: str) -> CategoryResult:
        """Parse one JSON page and keep only the requested builder category."""
        self.category_url(category)  # Reject unsupported categories explicitly.
        self.config.validate_url(source_url)
        try:
            payload = json.loads(html)
        except (TypeError, ValueError) as exc:
            raise ValueError("Nanokomputer response is not valid JSON") from exc
        if not isinstance(payload, dict) or not isinstance(payload.get("products"), list):
            raise ValueError("missing Nanokomputer products array from Shopify JSON")

        query = parse_qs(urlsplit(source_url).query)
        try:
            limit = int(query.get("limit", [PAGE_SIZE])[0])
        except (TypeError, ValueError):
            limit = PAGE_SIZE
        if not 1 <= limit <= PAGE_SIZE:
            limit = PAGE_SIZE

        observations, exclusions, issues, seen = [], [], [], set()
        for product in payload["products"]:
            if not isinstance(product, dict):
                issues.append(ParseIssue("invalid_product", "catalogue row is not an object"))
                continue
            name = _text(product.get("title"))
            try:
                external_id = self.product_id(product)
                url = self.product_url(product)
                self.config.validate_url(url)
            except ValueError as exc:
                issues.append(ParseIssue("missing_identity", str(exc)))
                continue
            if not name:
                issues.append(ParseIssue("missing_identity", "product has no title", url))
                continue
            if url in seen:
                issues.append(ParseIssue("duplicate_url", "product URL repeated in feed", url))
                continue
            seen.add(url)

            product_category, reason = _scope(product)
            if product_category != category:
                # Every identifiable row is accounted for, so a page containing only
                # other categories still has a non-empty signature for the worker.
                exclusions.append(ExcludedProduct(
                    name, url, external_id,
                    reason or f"other_category:{product_category}",
                ))
                continue
            if reason is not None:
                exclusions.append(ExcludedProduct(name, url, external_id, reason))
                continue

            variants = product.get("variants")
            price, price_reason = _price_cents(variants)
            if price_reason is not None:
                issues.append(ParseIssue(
                    price_reason,
                    f"no unambiguous IDR variant price ({price_reason})",
                    url,
                ))
            observations.append(RawProduct(
                name, price, url, external_id=external_id,
                extraction=EXTRACTION, retailer_sku=_sku(variants),
            ))

        confirmed_end = len(payload["products"]) < limit
        return CategoryResult(
            observations=tuple(observations),
            exclusions=tuple(exclusions),
            issues=tuple(issues),
            site_total_products=None,
            end_of_category=confirmed_end,
            end_reason=("empty_page" if not payload["products"] else "short_page")
            if confirmed_end else None,
        )

    def parse_product(self, html: str, request):
        raise UnsupportedOperationError(
            "Nanokomputer product-page price extraction is not implemented; "
            "listing JSON carries the variant price"
        )

    def specification_parser(self):
        raise UnsupportedOperationError(
            "Nanokomputer specification-page parsing is not implemented"
        )

    def extract_identity(self, html, source_url, external_id=None):
        """Read explicit identifiers from an already-fetched product response."""
        from scraper.retailers.identifiers import product_identity
        self.config.validate_url(source_url)
        return product_identity(html, source_url, external_id)

    @staticmethod
    def stated_specs(product: dict, category: str | None = None) -> dict:
        """Return only specs the title/body literally state; absent means null.

        The shared RawProduct contract has no specification fields, so this is a
        conservative reading used when a caller needs the stated values. It never
        fills a default, infers a socket from a chipset, or turns VRAM into a
        storage capacity. ``missing`` names every null field explicitly.
        """
        title = _text(product.get("title"))
        body = _plain_text(product.get("body_html") or "")
        text = f"{title} {body}".strip()
        category = category or _scope(product)[0]
        specs = dict.fromkeys(SPEC_FIELDS)

        if category in ("cpu", "motherboard"):
            match = _SOCKET_LABEL.search(text)
            if match is None and category == "cpu":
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
