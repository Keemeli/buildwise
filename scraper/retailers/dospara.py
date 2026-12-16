"""BuildWise — Dospara (ドスパラ) category and product-page adapter.

Dospara is a Japanese PC-parts retailer. Its catalogue is Salesforce Commerce
Cloud (Demandware) and server-renders the whole first listing page, so no
JavaScript or private JSON endpoint is needed:

    https://www.dospara.co.jp/BR31                       (graphics cards)
    https://www.dospara.co.jp/BR31?start=20&sz=20        (page 2)

Only ``div.container.search-results.tx-main-search`` holds the actual category
result. The page also renders a separate "popular ranking" grid with the same
card classes; using the container keeps recommendations out of the listing.

Currency and price units
------------------------
Prices are Japanese yen. ``RawProduct.price_cents`` holds **whole yen**, not
hundredths: JPY has no minor unit in practice, so 248,000 JPY is stored as
``248000`` (sen are never stored). ``CURRENCY``/``currency`` declare ``JPY``.

Dospara's published terms of sale state: "2021年3月22日より特に記載無い場合
税込金額を表示しております" — unless marked otherwise, displayed prices include
consumption tax. Every listing and product price is therefore recorded as the
gross tax-included amount. A card explicitly marked 税抜 is refused (reported,
price null) rather than mixed into the gross series.

Robots.txt only lists sitemaps and disallows nothing. The shared PageFetcher
owns robots.txt (Protego) and enforces at least one second between requests.
This module performs no network access.

Specifications are intentionally not extracted: Dospara's card spec tables vary
by category, so every unparsed field stays null instead of being guessed.
"""

from __future__ import annotations

import json
import re
import unicodedata
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

from bs4 import BeautifulSoup

from scraper.common.product_identity import ProductIdentity
from scraper.common.raw_data import RawProduct
from scraper.retailers.contracts import (
    CategoryResult, ExcludedProduct, ParseIssue, PriceExtractionError,
    ProductRequest, RetailerCapabilities, RetailerConfig,
    UnsupportedOperationError,
)

SHOP = "Dospara"
HOSTS = {"dospara.co.jp", "www.dospara.co.jp"}
BASE_URL = "https://www.dospara.co.jp"
CURRENCY = "JPY"
PRICE_UNIT = "yen"
PAGE_SIZE = 20
REQUEST_DELAY_SECONDS = 1.0
EXTRACTION = "category:.p-products-all-item-product__number:JPY_gross"
PRODUCT_EXTRACTION = "product:jsonld.offers.price:JPY_gross"

# Category pages read from Dospara's own component navigation on 2026-12-16.
# /cpu is the mixed Intel+AMD processor landing page (34 items); its auto
# permalink points at /BR10, which is AMD only, so the broader /cpu is used.
# storage is Dospara's SSD department; HDDs live in a separate /BR13 listing
# that this one-URL-per-category adapter does not merge.
CATEGORY_PATHS = {
    "gpu": "/BR31",
    "cpu": "/cpu",
    "motherboard": "/BR21",
    "memory": "/BR12",
    "storage": "/BR115",
    "psu": "/BR83",
    "case": "/BR72",
    "cooler": "/BR95",
}

MAIN_CONTAINER = "div.container.search-results.tx-main-search"
CARD = "div.p-products-all-item-product"
NAME_SELECTOR = ".p-products-all-item-product__name__text a"
PRICE_SELECTOR = ".p-products-all-item-product__number"
TOTAL_SELECTOR = ".js-spFilterApply"

_PRODUCT_PATH = re.compile(r"^/SBR\d+/(IC\d+)\.html$")
_TOTAL = re.compile(r"(\d+)\s*件")
_YEN = re.compile(r"^(?:\d{1,3}(?:,\d{3})+|\d+)$")

USED_TITLE = re.compile(r"(?:^|\s)(?:中古|ジャンク|訳あり)")


def _text(value) -> str:
    return " ".join(str(value or "").split())


def parse_yen(text: str) -> tuple[int | None, str | None]:
    """Return (whole yen, reason). Gross tax-included prices only.

    Accepts ``248,000``, ``￥248,000``, ``248,000円`` and ``248,000円(税込)``.
    A explicitly tax-exclusive card is refused with ``tax_exclusive_price`` so
    the caller never mixes net and gross observations. Fractional yen (sen) are
    not a real retail unit here and are rejected as invalid.
    """
    value = unicodedata.normalize("NFKC", str(text or "")).strip()
    if not value:
        return None, "missing_price"
    if "税抜" in value or "税別" in value:
        return None, "tax_exclusive_price"
    value = re.sub(r"(?:税込|税込み|\(税込\)|（税込）)", "", value)
    value = value.replace("¥", "").replace("￥", "").replace("円", "")
    value = re.sub(r"\s+", "", value)
    if not _YEN.fullmatch(value):
        return None, "invalid_price"
    amount = int(value.replace(",", ""))
    if amount <= 0:
        return None, "invalid_price"
    return amount, None


def _total_count(soup: BeautifulSoup) -> int | None:
    element = soup.select_one(TOTAL_SELECTOR)
    if element is not None:
        match = _TOTAL.search(element.get_text(" ", strip=True))
        if match is not None:
            return int(match.group(1))
    return None


def _page_start(source_url: str) -> int:
    query = dict(parse_qsl(urlsplit(source_url).query, keep_blank_values=True))
    raw = query.get("start")
    if raw is None:
        return 0
    try:
        value = int(raw)
    except (TypeError, ValueError):
        return 0
    return value if value >= 0 else 0


class DosparaParser:
    """Own Dospara listing markup; performs no requests."""

    def parse_listing(self, html: str, source_url: str) -> tuple[list[dict], int | None]:
        soup = BeautifulSoup(html, "html.parser")
        container = soup.select_one(MAIN_CONTAINER)
        if container is None:
            raise ValueError("missing Dospara category listing container")
        total = _total_count(soup)
        items = []
        for card in container.select(CARD):
            name_el = card.select_one(NAME_SELECTOR)
            price_el = card.select_one(PRICE_SELECTOR)
            name = _text(name_el.get_text(" ", strip=True) if name_el else "")
            href = name_el.get("href") if name_el else None
            items.append({
                "name": name,
                "href": href,
                "external_id": card.get("data-pid"),
                "price_text": _text(price_el.get_text(" ", strip=True) if price_el else ""),
            })
        if not items and total != 0:
            raise ValueError("no product cards found; inspect cached category HTML")
        return items, total


class DosparaAdapter:
    """Parse Dospara listing cards and product pages; prices are whole JPY."""

    config = RetailerConfig(
        key="dospara",
        name=SHOP,
        base_url=BASE_URL,
        allowed_hosts=frozenset(HOSTS),
        category_paths=CATEGORY_PATHS,
        capabilities=RetailerCapabilities(
            category_prices=True, product_prices=True, specifications=False
        ),
    )
    currency = CURRENCY
    price_unit = PRICE_UNIT

    def __init__(self, parser: DosparaParser | None = None):
        self.parser = parser if parser is not None else DosparaParser()

    def category_url(self, category: str) -> str:
        return self.config.category_url(category)

    def page_url(self, category: str, page: int, *, category_url: str | None = None) -> str:
        """Dospara paginates with ``start`` offsets and ``sz`` page size."""
        if type(page) is not int or page < 1:
            raise ValueError("page must be a positive integer")
        base = category_url or self.category_url(category)
        self.config.validate_url(base)
        parsed = urlsplit(base)
        query = [(key, value) for key, value in parse_qsl(parsed.query, keep_blank_values=True)
                 if key.casefold() not in {"start", "sz"}]
        query.extend((("start", str((page - 1) * PAGE_SIZE)), ("sz", str(PAGE_SIZE))))
        url = urlunsplit((parsed.scheme, parsed.netloc, parsed.path,
                          urlencode(query), ""))
        self.config.validate_url(url)
        return url

    @staticmethod
    def product_id_from_url(url: str) -> str:
        """Return Dospara's IC product ID; never substitute our own ID."""
        match = _PRODUCT_PATH.fullmatch(urlsplit(url).path)
        if match is None:
            raise ValueError("Dospara product URL has no IC product ID")
        return match.group(1)

    def _identity(self, card: dict, source_url: str) -> tuple[str, str, str]:
        name = _text(card.get("name"))
        if not name:
            raise ValueError("product card has no name")
        href = card.get("href")
        if not isinstance(href, str) or not href:
            raise ValueError("product card has no link")
        parsed = urlsplit(urljoin(source_url, href))
        if (parsed.scheme != "https" or parsed.hostname not in self.config.allowed_hosts
                or parsed.username or parsed.password or parsed.port not in (None, 443)):
            raise ValueError("product card URL is outside Dospara")
        match = _PRODUCT_PATH.fullmatch(parsed.path)
        if match is None:
            raise ValueError("product card URL is not a Dospara product page")
        external_id = match.group(1)
        declared = str(card.get("external_id") or "").strip()
        if declared and declared != external_id:
            raise ValueError("product card ID conflicts with its URL")
        url = urlunsplit(("https", "www.dospara.co.jp", parsed.path, "", ""))
        self.config.validate_url(url)
        return name, url, external_id

    def parse_category(self, html: str, category: str, source_url: str) -> CategoryResult:
        self.category_url(category)  # Reject unsupported categories explicitly.
        self.config.validate_url(source_url)
        items, total = self.parser.parse_listing(html, source_url)

        observations, requests, exclusions, issues = [], [], [], []
        seen = set()
        for card in items:
            try:
                name, url, external_id = self._identity(card, source_url)
            except ValueError as exc:
                issues.append(ParseIssue("missing_identity", str(exc)))
                continue
            if url in seen:
                issues.append(ParseIssue("duplicate_url", "product URL repeated in listing", url))
                continue
            seen.add(url)

            if USED_TITLE.search(name):
                exclusions.append(ExcludedProduct(name, url, external_id, "used_product"))
                continue

            price, reason = parse_yen(card.get("price_text", ""))
            if reason is not None:
                observations.append(RawProduct(
                    name, None, url, external_id=external_id, extraction=EXTRACTION,
                ))
                requests.append(ProductRequest(
                    category, url, external_id=external_id, reason=reason,
                ))
                issues.append(ParseIssue(
                    reason,
                    f"no unambiguous tax-included JPY price on product card ({reason})",
                    url,
                ))
                continue
            observations.append(RawProduct(
                name, price, url, external_id=external_id, extraction=EXTRACTION,
            ))

        start = _page_start(source_url)
        end_of_category = False
        end_reason = None
        if total is not None:
            if total == 0 and not items:
                end_of_category, end_reason = True, "published_total_zero"
            elif start + len(items) >= total:
                end_of_category, end_reason = True, "site_total_reached"
        elif len(items) < PAGE_SIZE:
            end_of_category, end_reason = True, "short_page"
        if not items and total is None:
            end_of_category, end_reason = True, "empty_page"

        return CategoryResult(
            observations=tuple(observations),
            product_requests=tuple(requests),
            exclusions=tuple(exclusions),
            issues=tuple(issues),
            site_total_products=total,
            end_of_category=end_of_category,
            end_reason=end_reason,
        )

    def parse_product(self, html: str, request: ProductRequest) -> RawProduct:
        self.config.validate_url(request.url)
        external_id = self.product_id_from_url(request.url)
        if request.external_id is not None and request.external_id != external_id:
            raise ValueError("Dospara request product ID conflicts with its URL")

        soup = BeautifulSoup(html, "html.parser")
        name_el = soup.select_one("h1")
        name = _text(name_el.get_text(" ", strip=True) if name_el else "")
        if not name:
            raise ValueError("missing Dospara product name")

        amounts, currencies = [], []
        for element in soup.select('[itemprop="price"]'):
            raw = element.get("content") or element.get_text(" ", strip=True)
            amounts.append(str(raw))
        for script in soup.select('script[type="application/ld+json"]'):
            try:
                payload = json.loads(script.get_text())
            except (TypeError, ValueError):
                continue
            nodes = payload if isinstance(payload, list) else [payload]
            pending = list(nodes)
            while pending:
                node = pending.pop(0)
                if not isinstance(node, dict):
                    continue
                if isinstance(node.get("@graph"), list):
                    pending.extend(node["@graph"])
                offers = node.get("offers")
                for offer in offers if isinstance(offers, list) else [offers]:
                    if not isinstance(offer, dict):
                        continue
                    if offer.get("priceCurrency") is not None:
                        currencies.append(str(offer["priceCurrency"]).strip().upper())
                    if offer.get("price") is not None:
                        amounts.append(str(offer["price"]))

        if any(currency != CURRENCY for currency in currencies):
            raise PriceExtractionError(
                "unsupported or conflicting currency on Dospara product page",
                RawProduct(name, None, request.url, external_id=external_id,
                           extraction=PRODUCT_EXTRACTION),
                "invalid_currency",
            )
        if not amounts:
            raise PriceExtractionError(
                "missing price metadata on Dospara product page",
                RawProduct(name, None, request.url, external_id=external_id,
                           extraction=PRODUCT_EXTRACTION),
                "missing_price",
            )
        parsed = [parse_yen(value) for value in amounts]
        if any(reason is not None for _, reason in parsed):
            reason = next(reason for _, reason in parsed if reason is not None)
            raise PriceExtractionError(
                f"invalid price metadata on Dospara product page ({reason})",
                RawProduct(name, None, request.url, external_id=external_id,
                           extraction=PRODUCT_EXTRACTION),
                reason,
            )
        values = {value for value, _ in parsed}
        if len(values) != 1:
            raise PriceExtractionError(
                "conflicting price metadata on Dospara product page",
                RawProduct(name, None, request.url, external_id=external_id,
                           extraction=PRODUCT_EXTRACTION),
                "conflicting_price",
            )
        return RawProduct(
            name, values.pop(), request.url, external_id=external_id,
            extraction=PRODUCT_EXTRACTION, retailer_sku=request.retailer_sku,
            identity=self.extract_identity(html, request.url, external_id),
        )

    def specification_parser(self):
        raise UnsupportedOperationError(
            "Dospara specification-page parsing is not implemented; card specs "
            "are category-specific and are left null rather than guessed"
        )

    def extract_identity(self, html, source_url, external_id=None):
        """Return an empty identity: Dospara's JSON-LD mpn is its own IC code.

        The page's ``sku``/``mpn`` are the retailer's internal product number,
        not a manufacturer part number, so promoting them would fabricate
        identity. No GTIN or brand is published on the listing, hence null.
        """
        self.config.validate_url(source_url)
        return ProductIdentity()
