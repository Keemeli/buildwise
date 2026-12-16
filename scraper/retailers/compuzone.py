"""BuildWise — Compuzone (컴퓨존) South Korean component adapter.

Compuzone's public category page is a thin shell: the product cards are loaded
from a GET fragment at ``/product/product_list.php``.  The same endpoint that
the shop's own ``product_list.js`` calls with ``actype=getList`` answers a plain
GET, so the shared ``PageFetcher`` can retrieve it without a browser, a session
or a POST:

    /product/product_list.php?actype=getList&BigDivNo=4&MediumDivNo=1016
        &DivNo=0&PageCount=20&StartNum=0&PageNum=1&ScrollPage=1
        &PreOrder=recommand&lvm=L&ps_po=P&ProductType=list&PageType=ProductList

The fragment is EUC-KR on the wire; ``PageFetcher`` decodes it with the
response's declared charset.  Each card is an ``li.li-obj`` with the retailer's
numeric ``ProductNo`` in its id, the displayed name in ``a.prd_info_name`` and
the displayed price in ``.prd_price .number`` (for example ``779,000`` with a
separate ``원``).  ``ScrollPage`` is the one-based page number; ``StartNum`` is
an additional offset, so it stays 0.

Prices are Korean won.  KRW has no subunit in practice, so ``price_cents``
stores *whole won* (1 unit = 1 KRW), not jeon; ``CURRENCY`` and ``EXTRACTION``
say so explicitly.  Twenty cards are returned per page and a short page is the
only end-of-category evidence Compuzone publishes in the fragment.

Category paths are the shop's own top-level component menus.  Sub-filters are
used only where the parent menu mixes builder parts with non-builder goods:
memory is the "PC용" (desktop) list, storage is the M.2 NVMe list, and cooler is
the CPU air-cooler list (liquid coolers live in a separate sub-menu).  HDD,
SATA SSD and liquid coolers are therefore not claimed by this adapter.

The shared ``PageFetcher`` owns robots.txt (Protego) and enforces at least one
second between requests.  This module performs no network access.
"""

from __future__ import annotations

import html as html_module
import re
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

from bs4 import BeautifulSoup

from scraper.common.raw_data import RawProduct
from scraper.retailers.contracts import (
    CategoryResult, ExcludedProduct, ParseIssue, ProductRequest, RetailerCapabilities,
    RetailerConfig, UnsupportedOperationError,
)

SHOP = "Compuzone"
HOSTS = {"compuzone.co.kr", "www.compuzone.co.kr"}
BASE_URL = "https://www.compuzone.co.kr"
CURRENCY = "KRW"
PAGE_SIZE = 20
REQUEST_DELAY_SECONDS = 1.0
EXTRACTION = "compuzone:list:.prd_price.number:KRW"

LIST_PATH = "/product/product_list.php"
PRODUCT_PATH = "/product/product_detail.htm"

# MediumDivNo / DivNo read from the component menu on 2026-12-16.
CATEGORY_FILTERS = {
    "gpu": (1016, 0),          # 그래픽카드
    "cpu": (1012, 0),          # CPU
    "motherboard": (1013, 0),  # 메인보드
    "memory": (1014, 2036),    # 메모리 > PC용
    "storage": (1276, 3400),   # SSD > M.2 (NVMe)
    "psu": (1148, 0),          # 파워
    "case": (1147, 0),         # 케이스
    "cooler": (1020, 2054),    # 쿨러/튜닝용품 > CPU쿨러(공랭)
}


def _listing_path(category: str, page: int = 1) -> str:
    medium, div = CATEGORY_FILTERS[category]
    query = [
        ("actype", "getList"),
        ("BigDivNo", "4"),
        ("MediumDivNo", str(medium)),
        ("DivNo", str(div)),
        ("PageCount", str(PAGE_SIZE)),
        ("StartNum", "0"),
        ("PageNum", str(page)),
        ("ScrollPage", str(page)),
        ("PreOrder", "recommand"),
        ("lvm", "L"),
        ("ps_po", "P"),
        ("ProductType", "list"),
        ("PageType", "ProductList"),
    ]
    return f"{LIST_PATH}?{urlencode(query)}"


CATEGORY_URLS = {category: _listing_path(category) for category in CATEGORY_FILTERS}

SPEC_FIELDS = ("socket", "chipset", "wattage_w", "capacity_gb")

_USED_TITLE = re.compile(r"^\s*\[?\s*(?:중고|리퍼|리퍼비시|전시|반품)", re.I)
_EXTERNAL_STORAGE = re.compile(r"(?:외장|휴대용)\s*(?:SSD|HDD|하드)|(?:SSD|HDD|하드)\s*(?:외장|휴대용)", re.I)
_CASE_ACCESSORY = re.compile(
    r"액세서리|브라켓|라이저|지지대|팬\s*허브|ARGB\s*허브|PCIe\s*케이블", re.I
)
_SOCKET_TOKEN = re.compile(r"\b(?:AM[45]|LGA\s?\d{3,4}|SP[5-6]|sTR[5X])\b", re.I)
_CHIPSET = re.compile(r"\b([ABHXZ]\d{3}[A-Z]?)\b", re.I)
_WATTAGE = re.compile(r"\b(\d{3,4})\s*W\b", re.I)
_CAPACITY = re.compile(r"\b(\d+)\s*(TB|GB)\b", re.I)
_PRICE = re.compile(r"^(\d{1,3}(?:,\d{3})*|\d{1,9})$")


def _text(value) -> str:
    return " ".join(str(value or "").split())


def _infer_scope(title: str, category: str) -> str | None:
    """Return an exclusion reason only when the listing title states one."""
    if _USED_TITLE.search(title):
        return "used_or_refurbished"
    if category == "storage" and _EXTERNAL_STORAGE.search(title):
        return "external_storage"
    if category == "case" and _CASE_ACCESSORY.search(title):
        return "case_accessory"
    return None


def _price_won(text: str) -> tuple[int | None, str | None]:
    """Parse a displayed KRW amount into whole won (no jeon subunit)."""
    value = _text(text).replace("원", "").strip()
    if not value:
        return None, "missing_price"
    if _PRICE.fullmatch(value) is None:
        return None, "invalid_price"
    amount = int(value.replace(",", ""))
    if amount <= 0 or amount > 999_999_999:
        return None, "invalid_price"
    return amount, None


def _card_id(card) -> str | None:
    match = re.fullmatch(r"li-pno-(\d+)", str(card.get("id") or ""))
    if match is not None:
        return match.group(1)
    label = card.find("b")
    if label is not None:
        value = _text(label.get_text(" ", strip=True))
        if re.fullmatch(r"\d+", value):
            return value
    return None


def _product_url(card, external_id: str) -> str | None:
    anchor = card.select_one("a.prd_info_name[href]")
    if anchor is None:
        return None
    parsed = urlsplit(urljoin(BASE_URL, anchor["href"]))
    if (parsed.scheme != "https" or parsed.hostname not in HOSTS
            or parsed.username or parsed.password or parsed.port not in (None, 443)
            or parsed.path != PRODUCT_PATH):
        return None
    query = dict(parse_qsl(parsed.query, keep_blank_values=True))
    if query.get("ProductNo") != external_id:
        return None
    return urlunsplit((parsed.scheme, parsed.netloc, parsed.path,
                       urlencode([("ProductNo", external_id)]), ""))


class CompuzoneAdapter:
    """Parse Compuzone's HTML fragment; prices are whole KRW won."""

    config = RetailerConfig(
        key="compuzone",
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
        self.category_url(category)  # Reject unsupported categories explicitly.
        if type(page) is not int or page < 1:
            raise ValueError("page must be a positive integer")
        base = category_url or self.category_url(category)
        parsed = urlsplit(base)
        query = [(key, value) for key, value in parse_qsl(parsed.query, keep_blank_values=True)
                 if key not in {"PageNum", "ScrollPage", "StartNum"}]
        query.extend([("StartNum", "0"), ("PageNum", str(page)),
                      ("ScrollPage", str(page))])
        url = urlunsplit((parsed.scheme, parsed.netloc, parsed.path, urlencode(query), ""))
        self.config.validate_url(url)
        return url

    def parse_category(self, html: str, category: str, source_url: str) -> CategoryResult:
        """Parse one listing fragment and keep only its displayed component cards."""
        self.category_url(category)
        self.config.validate_url(source_url)

        if not isinstance(html, str):
            raise ValueError("Compuzone response is not HTML text")
        if not html.strip():
            return CategoryResult(end_of_category=True, end_reason="empty_page")

        soup = BeautifulSoup(html, "html.parser")
        cards = soup.select("li.li-obj")
        if not cards:
            # Past the last page Compuzone answers with only the paging flag.
            flag = soup.select_one("#IsMaxPageing")
            if flag is not None and str(flag.get("value") or "").strip().upper() == "Y":
                return CategoryResult(end_of_category=True, end_reason="max_page")
            plain = _text(html_module.unescape(soup.get_text(" ", strip=True)))
            if any(token in plain for token in ("등록된 상품이 없", "상품이 없습니다",
                                                "검색 결과가 없")):
                return CategoryResult(end_of_category=True, end_reason="empty_page")
            raise ValueError("no Compuzone product cards found in listing fragment")

        observations, exclusions, issues, seen = [], [], [], set()
        for card in cards:
            external_id = _card_id(card)
            anchor = card.select_one("a.prd_info_name")
            name = _text(anchor.get_text(" ", strip=True)) if anchor is not None else ""
            if not external_id:
                issues.append(ParseIssue("missing_identity", "product card has no 상품번호"))
                continue
            url = _product_url(card, external_id)
            if not name or url is None:
                issues.append(ParseIssue(
                    "invalid_identity", "product card has an invalid name or detail URL"))
                continue
            if url in seen:
                issues.append(ParseIssue("duplicate_url", "product URL repeated in listing", url))
                continue
            seen.add(url)

            reason = _infer_scope(name, category)
            if reason is not None:
                exclusions.append(ExcludedProduct(name, url, external_id, reason))
                continue

            price_el = card.select_one(".prd_price .number")
            raw_price = price_el.get_text(" ", strip=True) if price_el is not None else ""
            price, price_reason = _price_won(raw_price)
            if price_reason is not None:
                issues.append(ParseIssue(
                    price_reason,
                    f"no unambiguous displayed KRW price ({price_reason})",
                    url,
                ))
            observations.append(RawProduct(
                name, price, url, external_id=external_id, extraction=EXTRACTION,
            ))

        if not seen and not issues:
            raise ValueError("no identifiable Compuzone products in listing fragment")

        short_page = len(cards) < PAGE_SIZE
        return CategoryResult(
            observations=tuple(observations),
            exclusions=tuple(exclusions),
            issues=tuple(issues),
            site_total_products=None,
            end_of_category=short_page,
            end_reason="short_page" if short_page else None,
        )

    def parse_product(self, html: str, request: ProductRequest):
        raise UnsupportedOperationError(
            "Compuzone product-page price extraction is not implemented; "
            "the listing fragment carries the displayed price"
        )

    def specification_parser(self):
        raise UnsupportedOperationError(
            "Compuzone specification-page parsing is not implemented"
        )

    def extract_identity(self, html, source_url, external_id=None):
        """Read explicit identifiers from an already-fetched product response."""
        from scraper.retailers.identifiers import product_identity
        self.config.validate_url(source_url)
        return product_identity(html, source_url, external_id)

    @staticmethod
    def stated_specs(title: str, subtitle: str = "", category: str | None = None) -> dict:
        """Return only specs the card text literally states; absent means null.

        Compuzone's card subtitle is a short spec summary, not a full table.  A
        cooler listing that names AM4, AM5 and LGA1700 is deliberately left with
        a null socket: choosing one would invent a single-socket product.
        """
        title = _text(title)
        text = f"{title} {_text(subtitle)}".strip()
        specs = dict.fromkeys(SPEC_FIELDS)

        if category in ("cpu", "motherboard"):
            tokens = {re.sub(r"\s+", "", value).upper()
                      for value in _SOCKET_TOKEN.findall(text)}
            if len(tokens) == 1:
                specs["socket"] = tokens.pop()

        if category == "motherboard":
            match = _CHIPSET.search(title) or _CHIPSET.search(text)
            if match is not None:
                specs["chipset"] = match.group(1).upper()

        if category == "psu":
            match = _WATTAGE.search(title) or _WATTAGE.search(text)
            if match is not None:
                specs["wattage_w"] = int(match.group(1))

        if category in ("memory", "storage"):
            match = _CAPACITY.search(title) or _CAPACITY.search(text)
            if match is not None:
                value = int(match.group(1))
                specs["capacity_gb"] = value * 1024 if match.group(2).upper() == "TB" else value

        specs["missing"] = tuple(field for field in SPEC_FIELDS if specs[field] is None)
        return specs
