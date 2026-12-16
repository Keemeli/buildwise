"""BuildWise — PC Themes (Singapore) OpenCart catalogue adapter.

PC Themes runs an OpenCart storefront at Sim Lim Square. Its public
``robots.txt`` publishes only comment lines (content-signal notes) and no
``User-agent``/``Allow``/``Disallow`` directive, so every listing and product
path below is allowed by the project's Protego check.

Each builder category is one server-rendered OpenCart category page:

    https://www.pcthemes.com.sg/<category>?limit=100&page=N

The listing is read from ``#product-filter-detect``. One product is one
``.product-gutter`` block with a numeric ``id="product-<id>"``; its name and
URL come from ``.product-name a`` and its displayed current price from
``.price .price-new`` (``.price-old`` is the struck-through comparison price and
is never used). Pages that return fewer than ``PAGE_SIZE`` cards are the
category end; the shop exposes no trustworthy "of N" total.

Prices are Singapore dollars. ``RawProduct.price_cents`` holds integer SGD
cents (S$1,399.00 -> 139900); the currency is declared in ``EXTRACTION`` and on
the adapter as ``currency = "SGD"``. The shared ``PageFetcher`` owns robots.txt
(Protego) and enforces at least one second between requests. This module
performs no network access.
"""

from __future__ import annotations

import html as html_module
import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

from bs4 import BeautifulSoup

from scraper.common.raw_data import RawProduct
from scraper.retailers.contracts import (
    CategoryResult, ParseIssue, PriceExtractionError, ProductRequest,
    RetailerCapabilities, RetailerConfig, UnsupportedOperationError,
    listing_page_url,
)

SHOP = "PC Themes"
HOSTS = {"pcthemes.com.sg", "www.pcthemes.com.sg"}
BASE_URL = "https://www.pcthemes.com.sg"
CURRENCY = "SGD"
PAGE_SIZE = 100
REQUEST_DELAY_SECONDS = 1.0
EXTRACTION = "category:.price .price-new:SGD"

# Category paths read from PC Themes' own component navigation on 2026-12-16.
# They are the top-level component lists, not a brand/chipset sub-filter.
CATEGORY_PATHS = {
    "gpu": "/video-card-graphics-card",
    "cpu": "/Processor",
    "cooler": "/cpu-cooler",
    "motherboard": "/motherboard",
    "memory": "/memory-ram",
    "storage": "/M2-Solid-State-Drives-SSD",
    "psu": "/power-supply",
    "case": "/case",
}
CATEGORY_URLS = {
    category: f"{path}?limit={PAGE_SIZE}" for category, path in CATEGORY_PATHS.items()
}

# A product card's ID must be the shop's numeric record id.
_CARD_ID = re.compile(r"^product-(\d{1,12})$")
# Displayed SGD amounts: "$1,399.00", "S$1,399.00", "SGD 1,399.00".
# A bare number is ambiguous and rejected; so is European "1.399,00".
_PRICE = re.compile(
    r"^(?:S\$|SGD\$?|\$)\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$", re.I
)

SPEC_FIELDS = ("socket", "chipset", "wattage_w", "capacity_gb")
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
    r"\b(?:tdp|power|wattage|rated\s+output\s+power|max\.?\s+power)\b"
    r"\s*[:\-\u2013]?\s*(?:up\s+to\s*)?(\d{3,4})\s*w\b",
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


def _price_cents(raw) -> int | None:
    """Convert one displayed SGD amount to integer cents; invalid stays unknown.

    The shop writes thousands with commas and decimals with a point. A value
    without a currency marker, with mixed separators or with more than two
    decimal places is rejected rather than guessed.
    """
    value = _text(raw)
    match = _PRICE.fullmatch(value)
    if match is None:
        return None
    whole = match.group(1).replace(",", "")
    fraction = (match.group(2) or "").ljust(2, "0")
    try:
        amount = Decimal(whole) + Decimal(fraction) / 100
    except InvalidOperation:
        return None
    if not amount.is_finite() or amount <= 0:
        return None
    return int((amount * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _meta_amount_cents(raw) -> int | None:
    """Convert OpenCart's 4-decimal meta amount ("159.0000") to cents."""
    value = _text(raw).replace(",", "")
    if re.fullmatch(r"\d{1,9}(?:\.\d{1,4})?", value) is None:
        return None
    try:
        amount = Decimal(value)
    except InvalidOperation:
        return None
    if not amount.is_finite() or amount <= 0:
        return None
    return int((amount * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _infer_category(title: str) -> str | None:
    """Return a category only when the words state one; never guess from price."""
    lowered = title.lower()
    if re.search(r"\b(?:processor|cpu)\b", lowered):
        return "cpu"
    if re.search(r"\b(?:geforce|rtx|radeon|graphics?\s+card|vga)\b", lowered):
        return "gpu"
    if re.search(r"\b(?:motherboard|mainboard)\b", lowered):
        return "motherboard"
    if re.search(r"\bddr[45]\b", lowered):
        return "memory"
    if re.search(r"\b(?:ssd|nvme|hdd|hard\s+drive)\b", lowered):
        return "storage"
    if re.search(r"\b(?:psu|power\s+supply)\b", lowered):
        return "psu"
    if re.search(r"\b(?:case|casing|chassis|tower)\b", lowered):
        return "case"
    if re.search(r"\b(?:cooler|aio|liquid\s+cooling|air\s+cooling)\b", lowered):
        return "cooler"
    return None


def _card_price(card) -> tuple[int | None, str | None]:
    """Use only the current displayed price, never the struck-through old one."""
    elements = card.select(".price .price-new")
    if not elements:
        return None, "missing_price"
    texts = [_text(element.get_text(" ", strip=True)) for element in elements]
    if any(not text for text in texts):
        return None, "missing_price"
    values = [_price_cents(text) for text in texts]
    if any(value is None for value in values):
        return None, "invalid_price"
    if len(set(values)) != 1:
        return None, "conflicting_price"
    return values[0], None


class PCThemesAdapter:
    """Parse PC Themes' OpenCart listings; prices are integer SGD cents."""

    config = RetailerConfig(
        key="pcthemes",
        name=SHOP,
        base_url=BASE_URL,
        allowed_hosts=frozenset(HOSTS),
        category_paths=CATEGORY_PATHS,
        capabilities=RetailerCapabilities(
            category_prices=True, product_prices=True, specifications=False
        ),
    )
    currency = CURRENCY

    def category_url(self, category: str) -> str:
        return self.config.category_url(category)

    def page_url(self, category: str, page: int, *, category_url: str | None = None) -> str:
        self.category_url(category)  # Reject unsupported categories explicitly.
        base = category_url or self.category_url(category)
        # Keep any caller-supplied filter but own the page size, so an override
        # carrying its own ``limit`` cannot produce a duplicated query key.
        parsed = urlsplit(base)
        query = [(key, value) for key, value in parse_qsl(parsed.query)
                 if key.casefold() != "limit"]
        query.append(("limit", str(PAGE_SIZE)))
        base = urlunsplit((parsed.scheme, parsed.netloc, parsed.path,
                           urlencode(query), ""))
        url = listing_page_url(base, page, include_first=True)
        self.config.validate_url(url)
        return url

    @staticmethod
    def product_id_from_card(card) -> str:
        """Read OpenCart's numeric product record id from the listing block."""
        match = _CARD_ID.fullmatch(_text(card.get("id")) if card is not None else "")
        if match is None:
            raise ValueError("PC Themes product card has no numeric product ID")
        return match.group(1)

    def _product_url(self, source_url: str, href: str) -> str:
        parsed = urlsplit(urljoin(source_url, href))
        if (parsed.scheme != "https" or parsed.hostname not in self.config.allowed_hosts
                or parsed.username or parsed.password or parsed.port not in (None, 443)):
            raise ValueError("PC Themes product link is outside the allowed HTTPS host")
        path = parsed.path.rstrip("/")
        if not path or path == "/index.php" or re.fullmatch(r"/(?:index\.php)?", path):
            raise ValueError("PC Themes product link has no product path")
        if re.match(r"^/(?:account|login|logout|checkout|cart|admin)(?:/|$)", path, re.I):
            raise ValueError("PC Themes product link points at an account or checkout page")
        if path.count("/") < 1 or len(path.rsplit("/", 1)[-1]) < 3:
            raise ValueError("PC Themes product link has no product slug")
        return urlunsplit((parsed.scheme, parsed.netloc, path, "", ""))

    def parse_category(self, html: str, category: str, source_url: str) -> CategoryResult:
        """Parse one OpenCart listing page and keep every identifiable product."""
        self.category_url(category)  # Reject unsupported categories explicitly.
        self.config.validate_url(source_url)
        soup = BeautifulSoup(html, "html.parser")
        container = soup.select_one("#product-filter-detect")
        if container is None:
            raise ValueError("missing PC Themes category listing #product-filter-detect")
        cards = container.select(".product-gutter")
        if not cards:
            return CategoryResult(
                observations=(), end_of_category=True, end_reason="empty_page",
            )

        observations, requests, issues, seen = [], [], [], set()
        for card in cards:
            name_el = card.select_one(".product-name a[href]")
            name = _text(name_el.get_text(" ", strip=True)) if name_el is not None else ""
            try:
                external_id = self.product_id_from_card(card)
                if name_el is None or not name:
                    raise ValueError("PC Themes product card has no name")
                url = self._product_url(source_url, name_el["href"])
                self.config.validate_url(url)
            except (KeyError, ValueError) as exc:
                issues.append(ParseIssue("missing_identity", str(exc)))
                continue
            # The card's cart/enquiry button carries the same record id; a
            # disagreement means the markup cannot identify the product safely.
            buttons = card.select("[data-product-id]")
            if any(_text(button.get("data-product-id")) != external_id for button in buttons):
                issues.append(ParseIssue(
                    "invalid_identity",
                    "PC Themes card ID conflicts with its button product ID",
                    url,
                ))
                continue
            if url in seen:
                issues.append(ParseIssue("duplicate_url", "product URL repeated in listing", url))
                continue
            seen.add(url)

            price, reason = _card_price(card)
            sku_el = card.select_one("[data-sku], .product-sku, .product-model")
            sku = _text(sku_el.get_text(" ", strip=True)) if sku_el is not None else None
            observations.append(RawProduct(
                name, price, url, external_id=external_id, extraction=EXTRACTION,
                retailer_sku=sku or None,
            ))
            if reason is not None:
                issues.append(ParseIssue(
                    reason, "no unambiguous displayed SGD price on PC Themes card", url,
                ))
                requests.append(ProductRequest(
                    category, url, external_id=external_id, reason=reason,
                    retailer_sku=sku or None,
                ))

        confirmed_end = len(cards) < PAGE_SIZE
        return CategoryResult(
            observations=tuple(observations),
            product_requests=tuple(requests),
            issues=tuple(issues),
            site_total_products=None,
            end_of_category=confirmed_end,
            end_reason="short_page" if confirmed_end else None,
        )

    def parse_product(self, html: str, request: ProductRequest) -> RawProduct:
        """Read the product page's own SGD meta price when a listing lacks one."""
        self.config.validate_url(request.url)
        if not request.external_id:
            raise ValueError("PC Themes product request needs the listing's product ID")
        soup = BeautifulSoup(html, "html.parser")
        name_el = soup.select_one("h1") or soup.select_one('meta[property="og:title"]')
        name = (_text(name_el.get("content")) if name_el is not None and name_el.name == "meta"
                else _text(name_el.get_text(" ", strip=True)) if name_el is not None else "")
        if not name:
            raise ValueError("missing PC Themes product name")

        page_id = soup.select_one('input[name="product_id"]')
        if page_id is not None:
            observed = _text(page_id.get("value"))
            if observed and observed != request.external_id:
                raise ValueError("PC Themes page product ID conflicts with its request")

        currencies = {
            _text(element.get("content") or element.get_text(strip=True)).upper()
            for element in soup.select(
                'meta[property="product:price:currency"], '
                'meta[property="og:price:currency"], [itemprop="priceCurrency"]'
            )
        }
        if currencies and currencies != {CURRENCY}:
            raise ValueError(f"unsupported or conflicting currency: {sorted(currencies)}")

        prices = []
        for selector in ('meta[property="product:price:amount"]',
                         'meta[property="og:price:amount"]', '[itemprop="price"]'):
            for element in soup.select(selector):
                raw = element.get("content") or element.get("value") or element.get_text(" ", strip=True)
                cents = _meta_amount_cents(raw)
                if cents is None:
                    raise ValueError(f"invalid SGD price metadata: {raw!r}")
                prices.append(cents)
        if not prices:
            product = RawProduct(name, None, request.url, external_id=request.external_id,
                                 retailer_sku=request.retailer_sku, extraction="product:metadata",
                                 identity=self.extract_identity(html, request.url,
                                                                request.external_id))
            raise PriceExtractionError("missing SGD price metadata", product, "missing_price")
        if len(set(prices)) != 1:
            product = RawProduct(name, None, request.url, external_id=request.external_id,
                                 retailer_sku=request.retailer_sku, extraction="product:metadata",
                                 identity=self.extract_identity(html, request.url,
                                                                request.external_id))
            raise PriceExtractionError("conflicting SGD price metadata", product,
                                       "conflicting_price")
        return RawProduct(name, prices[0], request.url, external_id=request.external_id,
                          retailer_sku=request.retailer_sku, extraction="product:metadata",
                          identity=self.extract_identity(html, request.url,
                                                         request.external_id))

    def specification_parser(self):
        raise UnsupportedOperationError(
            "PC Themes specification-page parsing is not implemented"
        )

    def extract_identity(self, html, source_url, external_id=None):
        """Read explicit identifiers from an already-fetched product response."""
        from scraper.retailers.identifiers import product_identity
        self.config.validate_url(source_url)
        return product_identity(html, source_url, external_id)

    @staticmethod
    def stated_specs(product: dict, category: str | None = None) -> dict:
        """Return only specs the title/text literally state; absent means null.

        The shared ``RawProduct`` contract has no specification fields, so this
        is a conservative reading used when a caller needs the stated values.
        It never fills a default or turns VRAM into a storage capacity.
        ``missing`` names every null field explicitly.
        """
        title = _text(product.get("title") or product.get("name"))
        body = _plain_text(product.get("body") or product.get("description") or "")
        text = f"{title} {body}".strip()
        category = category or product.get("category") or _infer_category(title)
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
