"""Offline checks for the Dospara (Japan) HTML adapter.

Fixtures are real listing containers saved on 2026-12-16; no test opens a
socket. Prices are whole JPY, gross of consumption tax.
"""

from __future__ import annotations

import copy
from pathlib import Path
import unittest
from unittest.mock import patch

from bs4 import BeautifulSoup
from protego import Protego

from scraper.common.product_identity import ProductIdentity
from scraper.common.raw_data import RawProduct
from scraper.retailers.contracts import (
    PriceExtractionError, ProductRequest, UnsupportedCategoryError,
    UnsupportedOperationError,
)
from scraper.retailers.dospara import (
    CATEGORY_PATHS, DosparaAdapter, PAGE_SIZE, REQUEST_DELAY_SECONDS, parse_yen,
)

FIXTURES = Path(__file__).resolve().parent / "fixtures/dospara"
USER_AGENT = "BuildWise-course-project/0.1 (eekarjal24@students.oamk.fi)"
NO_NETWORK = patch("requests.Session.get", side_effect=AssertionError("unexpected network"))

EXPECTED = {
    "gpu": (20, 84, "IC663515", 319800),
    "cpu": (20, 34, "IC479652", 33138),
    "motherboard": (20, 143, "IC541467", 22980),
    "memory": (20, 97, "IC594750", 18980),
    "storage": (20, 134, "IC594766", 30980),
    "psu": (20, 197, "IC594771", 12980),
    "case": (20, 470, "IC514294", 6980),
    "cooler": (20, 346, "IC583090", 2780),
}
PAGE_FILE = {
    "gpu": "gpu_page_1.html", "cpu": "cpu_page_1.html",
    "motherboard": "motherboard_page_1.html", "memory": "memory_page_1.html",
    "storage": "storage_page_1.html", "psu": "psu_page_1.html",
    "case": "case_page_1.html", "cooler": "cooler_page_1.html",
}


class PriceParsingTests(unittest.TestCase):
    def test_yen_prices_are_whole_yen_and_gross(self):
        cases = {
            "248,000": 248000,
            "248,000円": 248000,
            "￥248,000": 248000,
            "248,000円(税込)": 248000,
            "19,980円（税込）": 19980,
            "２４８，０００円": 248000,
        }
        for raw, expected in cases.items():
            with self.subTest(raw=raw):
                self.assertEqual(parse_yen(raw), (expected, None))

    def test_invalid_and_tax_exclusive_prices_are_refused(self):
        self.assertEqual(parse_yen("248,000円（税抜）"), (None, "tax_exclusive_price"))
        self.assertEqual(parse_yen("248,000円 税別"), (None, "tax_exclusive_price"))
        for raw in ("", "お問い合わせ", "248,000.50円", "〜248,000円", "0円"):
            with self.subTest(raw=raw):
                expected = "missing_price" if raw == "" else "invalid_price"
                self.assertEqual(parse_yen(raw), (None, expected))


class DosparaAdapterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.adapter = DosparaAdapter()

    def parse(self, category, *, text=None, page=1):
        source = self.adapter.page_url(category, page)
        text = text if text is not None else (FIXTURES / PAGE_FILE[category]).read_text(encoding="utf-8")
        with NO_NETWORK:
            return self.adapter.parse_category(text, category, source)

    def test_configuration_declares_jpy_yen_and_eight_categories(self):
        self.assertEqual(self.adapter.config.key, "dospara")
        self.assertEqual(self.adapter.config.name, "Dospara")
        self.assertEqual(self.adapter.currency, "JPY")
        self.assertEqual(self.adapter.price_unit, "yen")
        self.assertEqual(tuple(CATEGORY_PATHS),
                         ("gpu", "cpu", "motherboard", "memory",
                          "storage", "psu", "case", "cooler"))
        self.assertEqual(self.adapter.config.category_url("gpu"),
                         "https://www.dospara.co.jp/BR31")
        self.assertEqual(self.adapter.page_url("gpu", 1),
                         "https://www.dospara.co.jp/BR31?start=0&sz=20")
        self.assertEqual(self.adapter.page_url("gpu", 2),
                         "https://www.dospara.co.jp/BR31?start=20&sz=20")
        self.assertEqual(PAGE_SIZE, 20)
        self.assertGreaterEqual(REQUEST_DELAY_SECONDS, 1.0)
        with self.assertRaises(UnsupportedCategoryError):
            self.adapter.category_url("peripheral")
        with self.assertRaises(ValueError):
            self.adapter.page_url("gpu", 0)

    def test_real_fixtures_parse_each_category_in_whole_yen(self):
        seen = set()
        for category, (count, total, first_id, first_price) in EXPECTED.items():
            with self.subTest(category=category):
                result = self.parse(category)
                self.assertEqual(len(result.observations), count)
                self.assertEqual(result.site_total_products, total)
                self.assertFalse(result.end_of_category)
                self.assertIsNone(result.end_reason)
                self.assertEqual(result.issues, ())
                self.assertEqual(result.product_requests, ())
                first = result.observations[0]
                self.assertEqual(first.external_id, first_id)
                self.assertEqual(first.price_cents, first_price)
                self.assertTrue(first.url.startswith("https://www.dospara.co.jp/SBR"))
                self.assertTrue(first.url.endswith(f"/{first_id}.html"))
                self.assertEqual(first.extraction,
                                 "category:.p-products-all-item-product__number:JPY_gross")
                self.assertNotIn(first.url, seen)
                seen.update(item.url for item in result.observations)
                for item in result.observations:
                    self.assertIsInstance(item, RawProduct)
                    self.assertIsInstance(item.price_cents, int)
                    self.assertGreater(item.price_cents, 0)
        self.assertEqual(len(seen), 160)

    def test_gpu_price_is_not_multiplied_by_100(self):
        result = self.parse("gpu")
        self.assertEqual(result.observations[0].price_cents, 319800)  # 319,800円
        self.assertLess(result.observations[0].price_cents, 1_000_000)

    def test_pagination_uses_start_offsets_and_detects_the_last_page(self):
        second = self.parse("gpu", text=(FIXTURES / "gpu_page_2.html").read_text(encoding="utf-8"), page=2)
        first = self.parse("gpu")
        self.assertEqual(len(second.observations), 20)
        self.assertEqual(second.observations[0].external_id, "IC584001")
        self.assertEqual(second.observations[0].price_cents, 39800)
        self.assertFalse(second.end_of_category)
        self.assertFalse({item.url for item in first.observations}
                         & {item.url for item in second.observations})

        last = self.parse("gpu", text=(FIXTURES / "gpu_page_5.html").read_text(encoding="utf-8"), page=5)
        self.assertEqual(len(last.observations), 4)
        self.assertEqual(last.site_total_products, 84)
        self.assertTrue(last.end_of_category)
        self.assertEqual(last.end_reason, "site_total_reached")

        cpu_last = self.parse("cpu", text=(FIXTURES / "cpu_page_2.html").read_text(encoding="utf-8"), page=2)
        self.assertEqual(len(cpu_last.observations), 14)
        self.assertTrue(cpu_last.end_of_category)

    def test_missing_or_tax_exclusive_card_price_stays_null_and_requests_product(self):
        html = (FIXTURES / "gpu_page_1.html").read_text(encoding="utf-8")
        soup = BeautifulSoup(html, "html.parser")
        card = soup.select_one("div.p-products-all-item-product")
        for element in card.select(".p-products-all-item-product__number"):
            element.decompose()
        result = self.parse("gpu", text=str(soup))
        self.assertEqual(len(result.observations), 20)
        self.assertIsNone(result.observations[0].price_cents)
        self.assertEqual(result.observations[0].external_id, "IC663515")
        self.assertEqual(result.issues[0].code, "missing_price")
        self.assertEqual(len(result.product_requests), 1)
        request = result.product_requests[0]
        self.assertEqual((request.category, request.external_id, request.reason),
                         ("gpu", "IC663515", "missing_price"))

        html = (FIXTURES / "gpu_page_1.html").read_text(encoding="utf-8")
        soup = BeautifulSoup(html, "html.parser")
        price = soup.select_one("div.p-products-all-item-product .p-products-all-item-product__number")
        price.string = "319,800円（税抜）"
        result = self.parse("gpu", text=str(soup))
        self.assertIsNone(result.observations[0].price_cents)
        self.assertEqual(result.issues[0].code, "tax_exclusive_price")
        self.assertEqual(result.product_requests[0].reason, "tax_exclusive_price")

    def test_used_listing_is_excluded_instead_of_priced(self):
        html = (FIXTURES / "gpu_page_1.html").read_text(encoding="utf-8")
        soup = BeautifulSoup(html, "html.parser")
        name = soup.select_one("div.p-products-all-item-product .p-products-all-item-product__name__text a")
        name.string = "中古 " + name.get_text(strip=True)
        result = self.parse("gpu", text=str(soup))
        self.assertEqual(len(result.observations), 19)
        self.assertEqual(len(result.exclusions), 1)
        self.assertEqual(result.exclusions[0].reason, "used_product")
        self.assertEqual(result.exclusions[0].external_id, "IC663515")

    def test_duplicate_and_broken_listing_rows_are_reported(self):
        html = (FIXTURES / "gpu_page_1.html").read_text(encoding="utf-8")
        soup = BeautifulSoup(html, "html.parser")
        container = soup.select_one("div.container.search-results.tx-main-search")
        container.append(copy.deepcopy(container.select_one("div.p-products-all-item-product")))
        result = self.parse("gpu", text=str(soup))
        self.assertEqual(len(result.observations), 20)
        self.assertIn("duplicate_url", [issue.code for issue in result.issues])

        with self.assertRaisesRegex(ValueError, "listing container"):
            self.parse("gpu", text="<html><body>challenge</body></html>")

        empty = ('<div class="container search-results tx-main-search">'
                 '<button class="js-spFilterApply">0件の検索結果を表示</button></div>')
        result = self.parse("gpu", text=empty)
        self.assertEqual(result.observations, ())
        self.assertTrue(result.end_of_category)
        self.assertEqual(result.end_reason, "published_total_zero")

    def test_product_page_reads_gross_jpy_offer(self):
        html = (FIXTURES / "product_ic634895.html").read_text(encoding="utf-8")
        url = "https://www.dospara.co.jp/SBR1892/IC634895.html"
        request = ProductRequest("gpu", url, external_id="IC634895")
        with NO_NETWORK:
            product = self.adapter.parse_product(html, request)
        self.assertEqual(product.name, "PNY VCG5070T16TFXXPB1-O (GeForce RTX 5070 Ti 16GB)")
        self.assertEqual(product.price_cents, 248000)
        self.assertEqual(product.external_id, "IC634895")
        self.assertEqual(product.extraction, "product:jsonld.offers.price:JPY_gross")
        self.assertEqual(product.identity, ProductIdentity())

    def test_product_page_rejects_foreign_currency_and_bad_ids(self):
        html = (FIXTURES / "product_ic634895.html").read_text(encoding="utf-8")
        payload = html.replace('"priceCurrency": "JPY"', '"priceCurrency": "USD"')
        url = "https://www.dospara.co.jp/SBR1892/IC634895.html"
        with self.assertRaises(PriceExtractionError) as caught:
            self.adapter.parse_product(payload, ProductRequest("gpu", url))
        self.assertEqual(caught.exception.reason, "invalid_currency")
        with self.assertRaisesRegex(ValueError, "conflicts"):
            self.adapter.parse_product(html, ProductRequest("gpu", url, external_id="IC000000"))

    def test_identity_is_null_because_mpn_is_the_shop_code(self):
        html = (FIXTURES / "product_ic634895.html").read_text(encoding="utf-8")
        identity = self.adapter.extract_identity(
            html, "https://www.dospara.co.jp/SBR1892/IC634895.html", "IC634895")
        self.assertIsNone(identity.gtin)
        self.assertIsNone(identity.manufacturer_part_number)
        self.assertIsNone(identity.brand)

    def test_specifications_are_unsupported_not_guessed(self):
        self.assertFalse(self.adapter.config.capabilities.specifications)
        with self.assertRaises(UnsupportedOperationError):
            self.adapter.specification_parser()

    def test_robots_fixture_allows_every_listing_used(self):
        rules = Protego.parse((FIXTURES / "robots.txt").read_text(encoding="utf-8"))
        for category in CATEGORY_PATHS:
            self.assertTrue(rules.can_fetch(self.adapter.page_url(category, 1),
                                            USER_AGENT), category)
        self.assertTrue(rules.can_fetch(
            "https://www.dospara.co.jp/SBR1892/IC634895.html", USER_AGENT))
        self.assertTrue(rules.can_fetch(
            "https://www.dospara.co.jp/5info/cts_sc_law.html", USER_AGENT))
        self.assertIsNone(rules.crawl_delay(USER_AGENT))


if __name__ == "__main__":
    unittest.main()
