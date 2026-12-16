"""Which market and currency each shop prices in — the one place that says so.

The catalogue is market-neutral: every listing carries the market it was observed in
(`fi`, `id`, `sg`, `kr`, `jp`) and its currency, so the app can show one country at a
time from a single file instead of keeping a forked catalogue per country.

A shop that is not in this table is a programming error, never a silent Finnish
default: `market_for` raises `UnknownShopError`, and the test suite checks that every
registered retailer is covered.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Mapping


class UnknownShopError(ValueError):
    """A listing names a shop the catalogue has no market for."""


@dataclass(frozen=True)
class Market:
    """The country a listing belongs to and the currency its price is quoted in."""

    code: str
    currency: str


@dataclass(frozen=True)
class Shop:
    """One retailer: adapter key, display name and where it sells."""

    key: str
    name: str
    market: str
    currency: str


# The eight shops. Adapter keys match scraper/retailers/registry.py; names match the
# `shop` written into the raw payloads (and therefore into each listing).
SHOPS = (
    Shop("datatronic", "Datatronic", "fi", "EUR"),
    Shop("jimms", "Jimms", "fi", "EUR"),
    Shop("proshop", "Proshop", "fi", "EUR"),
    Shop("nanokomputer", "Nanokomputer", "id", "IDR"),
    Shop("els", "ELS.ID", "id", "IDR"),
    Shop("pcthemes", "PC Themes", "sg", "SGD"),
    Shop("compuzone", "Compuzone", "kr", "KRW"),
    Shop("dospara", "Dospara", "jp", "JPY"),
)

SHOP_MARKETS: Mapping[str, Market] = {
    shop.key: Market(shop.market, shop.currency) for shop in SHOPS
}

MARKET_CODES = tuple(dict.fromkeys(shop.market for shop in SHOPS))
MARKET_CURRENCIES: Mapping[str, str] = {shop.market: shop.currency for shop in SHOPS}


def _normalise(value: object) -> str:
    """Case- and punctuation-insensitive: 'PC Themes', 'pcthemes' and 'pc-themes' agree."""
    return re.sub(r"[^a-z0-9]+", "", str(value).casefold())


_BY_KEY = {shop.key: shop for shop in SHOPS}
_ALIASES = {}
for _shop in SHOPS:
    _ALIASES[_normalise(_shop.key)] = _shop.key
    _ALIASES[_normalise(_shop.name)] = _shop.key
del _shop


def shop_for(name: object) -> Shop:
    """Resolve an adapter key or a payload shop name to its table entry."""
    key = _ALIASES.get(_normalise(name))
    if key is None:
        known = ", ".join(shop.key for shop in SHOPS)
        raise UnknownShopError(
            f"unknown shop {name!r}: add it to scraper/markets.py (known shops: {known})")
    return _BY_KEY[key]


def market_for(name: object, currency: str | None = None) -> Market:
    """The market for a shop, with an adapter's own currency declaration winning.

    The table is the fallback for shops whose adapter does not declare a currency
    (the Finnish shops, which have always priced in EUR). A declared currency is
    never overwritten by the table: an adapter that changes what it quotes must not
    silently be relabelled by stale metadata here.
    """
    shop = shop_for(name)
    declared = str(currency).strip().upper() if currency is not None else ""
    return Market(shop.market, declared or shop.currency)
