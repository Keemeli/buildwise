"""Offline checks for the ELS.ID WooCommerce Store API adapter.

The fixture is a 21-row subset of real ``/?rest_route=/wc/store/products``
responses saved on 2026-12-16; no test opens a socket.
"""

from __future__ import annotations

from copy import deepcopy
import json
from pathlib import Path
import unittest
from unittest.mock import patch

from protego import Protego

from scraper.common.raw_data import RawProduct
from scraper.retailers.contracts import UnsupportedCategoryError
from scraper.retailers.els import (
    CATEGORY_TERMS, ElsAdapter, PAGE_SIZE, REQUEST_DELAY_SECONDS,
)

FIXTURES = Path(__file__).resolve().parent / "fixtures/els"
USER_AGENT = "BuildWise-course-project/0.1 (eekarjal24@students.oamk.fi)"
NO_NETWORK = patch("requests.Session.get", side_effect=AssertionError("unexpected network"))

EXPECTED = {
    "gpu": {"71835": 929900000},                    # Gigabyte RTX 5060
    "cpu": {
        "68756": 569900000,                         # Ryzen 7 7800X3D
        "12943": 184000000,                         # Ryzen 5 5500, Wraith Cooler in title
    },
    "motherboard": {
        "70920": 231000000,                         # misfiled under the VGA feed
        "50205": 254000000,                         # MSI B650M Gaming WiFi
        "14463": 184000000,                         # B760M-E, no "motherboard" word needed
    },
    "memory": {"71757": 819900000, "43069": None},
    "storage": {"73637": 289900000},
    "psu": {"63580": 112000000, "71827": 70000000},
    "case": {"54582": 32500000, "72115": 76000000},
    "cooler": {"72963": 85000000, "65805": 45000000},
}


class ElsAdapterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.text = (FIXTURES / "products_page_1.json").read_text(encoding="utf-8")
        cls.rows = json.loads(cls.text)
        cls.by_id = {str(row["id"]): row for row in cls.rows}
        cls.adapter = ElsAdapter()

    def parse(self, category, *, text=None, source_url=None):
        source_url = source_url or self.adapter.page_url(category, 1)
        with NO_NETWORK:
            return self.adapter.parse_category(text or self.text, category, source_url)

    def test_configuration_marks_idr_and_eight_category_feeds(self):
        self.assertEqual(self.adapter.config.key, "els")
        self.assertEqual(self.adapter.config.name, "ELS.ID")
        self.assertEqual(self.adapter.currency, "IDR")
        self.assertEqual(tuple(CATEGORY_TERMS),
                         ("gpu", "cpu", "motherboard", "memory",
                          "storage", "psu", "case", "cooler"))
        self.assertEqual(
            self.adapter.category_url("gpu"),
            "https://els.id/?rest_route=/wc/store/products"
            f"&per_page={PAGE_SIZE}&page=1&category=556",
        )
        self.assertEqual(self.adapter.page_url("gpu", 1), self.adapter.category_url("gpu"))
        self.assertEqual(
            self.adapter.page_url("cpu", 2),
            "https://els.id/?rest_route=/wc/store/products"
            f"&per_page={PAGE_SIZE}&page=2&category=554,555",
        )
        self.assertGreaterEqual(REQUEST_DELAY_SECONDS, 1.0)
        with self.assertRaises(UnsupportedCategoryError):
            self.adapter.category_url("peripheral")
        with self.assertRaises(ValueError):
            self.adapter.page_url("gpu", 0)

    def test_real_fixture_maps_eight_categories_with_idr_cents(self):
        with NO_NETWORK:
            for category, expected in EXPECTED.items():
                result = self.adapter.parse_category(
                    self.text, category, self.adapter.page_url(category, 1)
                )
                actual = {item.external_id: item.price_cents
                          for item in result.observations}
                self.assertEqual(actual, expected, category)
                self.assertEqual(result.product_requests, ())
                self.assertTrue(result.end_of_category)
                self.assertEqual(result.end_reason, "short_page")
                for item in result.observations:
                    self.assertIsInstance(item, RawProduct)
                    self.assertEqual(
                        item.extraction, "woocommerce:store_api.prices.price:IDR")
                    self.assertTrue(item.url.startswith("https://els.id/product/"))
        self.assertEqual(self.parse("gpu").observations[0].price_cents, 929900000)

    def test_scope_policy_drops_misfiled_and_unsupported_rows(self):
        gpu_reasons = {item.external_id: item.reason
                       for item in self.parse("gpu").exclusions}
        self.assertEqual(gpu_reasons["70920"], "other_category:motherboard")
        self.assertEqual(gpu_reasons["63580"], "other_category:psu")

        psu_reasons = {item.external_id: item.reason
                       for item in self.parse("psu").exclusions}
        self.assertEqual(psu_reasons["71735"], "not_a_builder_component")  # power station
        self.assertEqual(psu_reasons["54582"], "other_category:case")      # case + 300 W PSU

        storage_reasons = {item.external_id: item.reason
                           for item in self.parse("storage").exclusions}
        self.assertEqual(storage_reasons["73648"], "external_storage")  # portable SSD
        self.assertEqual(storage_reasons["26581"], "external_storage")  # external HDD
        self.assertEqual(storage_reasons["72542"], "external_storage")  # microSD
        self.assertEqual(storage_reasons["32513"], "laptop_memory")     # SODIMM

        cooler_reasons = {item.external_id: item.reason
                          for item in self.parse("cooler").exclusions}
        self.assertEqual(cooler_reasons["52546"], "case_fan")

        # A cooler whose title says "Digital Display" is not a monitor, and a
        # case whose title says "Panoramic Case Fan" is not a case fan.
        self.assertIn("65805", {item.external_id
                                for item in self.parse("cooler").observations})
        self.assertIn("72115", {item.external_id
                                for item in self.parse("case").observations})

        # A CPU that ships with a Wraith cooler is still a CPU.
        self.assertIn("12943", {item.external_id
                                for item in self.parse("cpu").observations})

    def test_zero_price_stays_null_with_an_issue(self):
        result = self.parse("memory")
        zero = {item.external_id: item for item in result.observations}["43069"]
        self.assertIsNone(zero.price_cents)
        self.assertEqual([issue.code for issue in result.issues], ["invalid_price"])

    def test_price_uses_declared_minor_unit(self):
        row = deepcopy(self.by_id["71835"])
        row["prices"] = dict(row["prices"], price="9299000", currency_minor_unit=0)
        result = self.parse("gpu", text=json.dumps([row]))
        self.assertEqual(result.observations[0].price_cents, 929900000)

        row["prices"] = dict(row["prices"], currency_code="USD")
        result = self.parse("gpu", text=json.dumps([row]))
        self.assertIsNone(result.observations[0].price_cents)
        self.assertEqual([issue.code for issue in result.issues], ["unexpected_currency"])

    def test_missing_and_malformed_prices_stay_null(self):
        base = deepcopy(self.by_id["71835"])
        cases = {
            "missing_price": {"currency_code": "IDR", "price": None,
                              "currency_minor_unit": 2},
            "invalid_price": {"currency_code": "IDR", "price": "9.299.000",
                              "currency_minor_unit": 2},
        }
        for reason, prices in cases.items():
            with self.subTest(reason=reason):
                row = deepcopy(base)
                row["prices"] = prices
                result = self.parse("gpu", text=json.dumps([row]))
                self.assertEqual(len(result.observations), 1)
                self.assertIsNone(result.observations[0].price_cents)
                self.assertEqual([issue.code for issue in result.issues], [reason])

    def test_duplicate_and_malformed_feed_rows_are_reported(self):
        duplicate = json.dumps([self.by_id["71835"], self.by_id["71835"]])
        result = self.parse("gpu", text=duplicate)
        self.assertEqual(len(result.observations), 1)
        self.assertIn("duplicate_url", [issue.code for issue in result.issues])

        with self.assertRaisesRegex(ValueError, "not valid JSON"):
            self.parse("gpu", text="<html>challenge</html>")
        with self.assertRaisesRegex(ValueError, "products array"):
            self.parse("gpu", text='{"products": []}')
        with self.assertRaisesRegex(ValueError, "products array"):
            self.parse("gpu", text="null")

    def test_empty_page_is_an_evidenced_category_end(self):
        result = self.parse("gpu", text="[]")
        self.assertEqual(result.observations, ())
        self.assertEqual(result.exclusions, ())
        self.assertTrue(result.end_of_category)
        self.assertEqual(result.end_reason, "empty_page")

    def test_specs_are_only_what_title_or_body_states(self):
        board = self.adapter.stated_specs(self.by_id["50205"])
        self.assertEqual(board["socket"], "AM5")
        self.assertEqual(board["chipset"], "B650")
        self.assertIsNone(board["wattage_w"])
        self.assertIsNone(board["capacity_gb"])

        cpu = self.adapter.stated_specs(self.by_id["68756"])
        self.assertEqual(cpu["socket"], "AM5")
        self.assertEqual(cpu["wattage_w"], 120)
        self.assertIsNone(cpu["chipset"])
        self.assertIsNone(cpu["capacity_gb"])

        psu = self.adapter.stated_specs(self.by_id["71827"])
        self.assertEqual(psu["wattage_w"], 650)
        self.assertEqual(psu["missing"], ("socket", "chipset", "capacity_gb"))

        ssd = self.adapter.stated_specs(self.by_id["73637"])
        self.assertEqual(ssd["capacity_gb"], 1024)
        self.assertEqual(ssd["missing"], ("socket", "chipset", "wattage_w"))

        ram = self.adapter.stated_specs(self.by_id["71757"])
        self.assertEqual(ram["capacity_gb"], 32)

        # A case that bundles a 300 W PSU is not a 300 W power supply.
        case = self.adapter.stated_specs(self.by_id["54582"])
        self.assertIsNone(case["wattage_w"])
        self.assertEqual(case["missing"],
                         ("socket", "chipset", "wattage_w", "capacity_gb"))

        # A cooler lists several mounts; picking one would invent a product.
        cooler = self.adapter.stated_specs(self.by_id["72963"])
        self.assertIsNone(cooler["socket"])
        self.assertEqual(cooler["missing"],
                         ("socket", "chipset", "wattage_w", "capacity_gb"))

    def test_product_url_is_constrained_to_the_shop(self):
        url = self.adapter.product_url(self.by_id["71835"])
        self.assertTrue(url.startswith("https://els.id/product/"))

        row = deepcopy(self.by_id["71835"])
        for bad in ("http://els.id/product/x/", "https://evil.example/product/x/",
                    "https://els.id/cart/", "https://els.id/product/x/?a=1",
                    "javascript:alert(1)", ""):
            with self.subTest(bad=bad):
                row["permalink"] = bad
                with self.assertRaises(ValueError):
                    self.adapter.product_url(row)

    def test_robots_fixture_allows_every_category_feed(self):
        rules = Protego.parse((FIXTURES / "robots.txt").read_text(encoding="utf-8"))
        for category in CATEGORY_TERMS:
            self.assertTrue(rules.can_fetch(self.adapter.page_url(category, 1),
                                            USER_AGENT), category)
        self.assertTrue(rules.can_fetch(
            "https://els.id/product/vga-geforce-gigabyte-rtx-5060-"
            "windforce-max-oc-8g-gddr7/", USER_AGENT))
        self.assertFalse(rules.can_fetch(
            "https://els.id/product/x/", "ClaudeBot"))
        self.assertIsNone(rules.crawl_delay(USER_AGENT))


if __name__ == "__main__":
    unittest.main()
