"""Offline checks for the Nanokomputer Shopify JSON adapter.

The fixture is a 20-row subset of real ``products.json`` responses saved on
2026-12-16; no test opens a socket.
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
from scraper.retailers.nanokomputer import (
    CATEGORY_COLLECTIONS, NanokomputerAdapter, PAGE_SIZE, REQUEST_DELAY_SECONDS,
)
from scraper.retailers.registry import default_registry

FIXTURES = Path(__file__).resolve().parent / "fixtures/nanokomputer"
USER_AGENT = "BuildWise-course-project/0.1 (eekarjal24@students.oamk.fi)"
NO_NETWORK = patch("requests.Session.get", side_effect=AssertionError("unexpected network"))

EXPECTED = {
    "gpu": {
        "15616349438274": 3768900000,  # ASRock Intel Arc Pro B70 32GB
        "15540380238146": 1361900000,  # GIGABYTE Radeon RX 9070 GRE
        "15566157054274": 2854900000,  # PNY GeForce RTX 5070 Ti
    },
    "cpu": {
        "15413823570242": 396900000,  # Ryzen 5 5600X3D, empty product_type
        "10243809542466": 427900000,  # Ryzen 5 7500X3D, tray/box -> lowest
    },
    "motherboard": {"15563030495554": 442900000},             # MSI MAG B850M
    "memory": {"15641982042434": 993900000},                  # KLEVV 32GB DDR5
    "storage": {"15592421261634": 589900000},                 # TEAM 2TB NVMe
    "psu": {"15565221757250": 72900000},                      # FSP 650W
    "case": {"15635355271490": 137900000},                    # Thermaltake Retro 360
    "cooler": {"15634854936898": 38900000},                   # ARCTIC Freezer 36-S
}


class NanokomputerAdapterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.text = (FIXTURES / "products_page_1.json").read_text(encoding="utf-8")
        cls.rows = json.loads(cls.text)["products"]
        cls.by_id = {str(row["id"]): row for row in cls.rows}
        cls.adapter = NanokomputerAdapter()

    def parse(self, category, *, text=None, source_url=None):
        source_url = source_url or self.adapter.page_url(category, 1)
        with NO_NETWORK:
            return self.adapter.parse_category(text or self.text, category, source_url)

    def test_configuration_marks_idr_and_eight_category_feeds(self):
        self.assertEqual(self.adapter.config.key, "nanokomputer")
        self.assertEqual(self.adapter.config.name, "Nanokomputer")
        self.assertEqual(self.adapter.currency, "IDR")
        self.assertEqual(tuple(CATEGORY_COLLECTIONS),
                         ("gpu", "cpu", "motherboard", "memory",
                          "storage", "psu", "case", "cooler"))
        self.assertEqual(
            self.adapter.category_url("gpu"),
            "https://nanokomputer.com/collections/graphic-card/products.json"
            f"?limit={PAGE_SIZE}&page=1",
        )
        self.assertEqual(self.adapter.page_url("gpu", 1), self.adapter.category_url("gpu"))
        self.assertEqual(
            self.adapter.page_url("gpu", 2),
            "https://nanokomputer.com/collections/graphic-card/products.json"
            f"?limit={PAGE_SIZE}&page=2",
        )
        self.assertGreaterEqual(REQUEST_DELAY_SECONDS, 1.0)
        with self.assertRaises(UnsupportedCategoryError):
            self.adapter.category_url("peripheral")
        with self.assertRaises(ValueError):
            self.adapter.page_url("gpu", 0)

    def test_registry_exposes_nanokomputer(self):
        registry = default_registry()
        self.assertIn("nanokomputer", registry.keys)
        self.assertEqual(registry.get("nanokomputer").config.key, "nanokomputer")

    def test_real_fixture_maps_eight_categories_with_idr_cents(self):
        seen = {}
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
                    self.assertEqual(item.extraction, "shopify:variants.price_min:IDR")
                    self.assertTrue(item.url.startswith(
                        "https://nanokomputer.com/products/"))
                seen.update(actual)
        self.assertEqual(len(seen), 11)
        self.assertEqual(seen["15641982042434"], 993900000)  # 9,939,000.00 IDR

    def test_gaming_filter_drops_prebuilts_peripherals_laptops_monitors(self):
        cpu = self.parse("cpu")
        self.assertEqual([item.external_id for item in cpu.observations],
                         ["15413823570242", "10243809542466"])
        cpu_reasons = {item.external_id: item.reason for item in cpu.exclusions}
        self.assertEqual(cpu_reasons["15609233932610"], "prebuilt_pc")   # X3D PC Ready
        self.assertEqual(cpu_reasons["10522439713090"], "non_x3d_cpu")   # Intel 250KF
        self.assertEqual(cpu_reasons["15413819900226"], "non_x3d_cpu")   # Ryzen 5 5500F

        gpu_reasons = {item.external_id: item.reason
                       for item in self.parse("gpu").exclusions}
        self.assertEqual(gpu_reasons["15438009368898"], "non_gaming_gpu")  # Radeon AI PRO

        memory_reasons = {item.external_id: item.reason
                          for item in self.parse("memory").exclusions}
        self.assertEqual(memory_reasons["15641981321538"], "prebuilt_pc")
        self.assertEqual(memory_reasons["15591266091330"], "monitor")
        self.assertEqual(memory_reasons["15636488520002"], "peripheral")   # earbuds
        self.assertEqual(memory_reasons["15587199648066"], "peripheral")   # router
        self.assertEqual(memory_reasons["15505835327810"], "external_storage")
        self.assertEqual(memory_reasons["10543698673986"], "case_accessory")

        for category in EXPECTED:
            names = " ".join(item.name for item in self.parse(category).observations)
            self.assertNotIn("Gaming PC", names)
            self.assertNotIn("Monitor", names)
            self.assertNotIn("Portable SSD", names)
            self.assertNotIn("RAKITAN", names.upper())

    def test_title_policy_catches_laptop_and_rakitan_language(self):
        base = deepcopy(self.by_id["15641982042434"])
        base.update(id=99900000000002, handle="test-policy-row",
                    title="Example row", product_type="Memory")
        cases = {
            "laptop": ("ASUS TUF Gaming A15 Laptop", "Laptop"),
            "prebuilt_pc": ("PC Rakitan Ryzen 5 RTX 5060", ""),
            "monitor": ("AOC 24 inch Gaming Monitor", ""),
            "peripheral": ("Mechanical Keyboard RGB", "Gaming Gear"),
        }
        for reason, (title, product_type) in cases.items():
            with self.subTest(reason=reason):
                row = deepcopy(base)
                row.update(title=title, product_type=product_type)
                result = self.parse("memory", text=json.dumps({"products": [row]}))
                self.assertEqual(result.observations, ())
                self.assertEqual([item.reason for item in result.exclusions], [reason])

    def test_global_products_endpoint_is_accepted(self):
        url = "https://nanokomputer.com/products.json?limit=250&page=1"
        result = self.parse("gpu", source_url=url)
        self.assertEqual({item.external_id: item.price_cents
                          for item in result.observations}, EXPECTED["gpu"])
        # The same mixed page has no PSU in this subset. It still must produce a
        # non-empty signature (exclusions), or the shared worker calls it an
        # empty/broken category page.
        psu = self.parse("psu", text=json.dumps(
            {"products": [self.by_id["15566157054274"]]}), source_url=url)
        self.assertEqual(psu.observations, ())
        self.assertTrue(psu.exclusions)
        self.assertTrue(all(item.reason for item in psu.exclusions))

    def test_missing_and_ambiguous_prices_stay_null(self):
        base = deepcopy(self.by_id["15641982042434"])
        base.update(id=99900000000001, handle="test-ddr5-kit",
                    title="TEST DDR5 16GB Kit", product_type="Memory")
        cases = {
            "missing_price": [{"price": "100.00"}, {}],
            "invalid_price": [{"price": "9.939.000"}],
        }
        for reason, variants in cases.items():
            with self.subTest(reason=reason):
                row = deepcopy(base)
                row["variants"] = [
                    dict(variant, sku=f"SKU-{index}")
                    for index, variant in enumerate(variants)
                ]
                text = json.dumps({"products": [row]})
                result = self.parse("memory", text=text)
                self.assertEqual(len(result.observations), 1)
                self.assertIsNone(result.observations[0].price_cents)
                self.assertEqual([issue.code for issue in result.issues], [reason])
                self.assertEqual(result.product_requests, ())

    def test_multiple_variants_use_the_lowest_stated_offer(self):
        row = deepcopy(self.by_id["10243809542466"])
        row["variants"][0]["price"] = "500.00"
        row["variants"][1]["price"] = "400.00"
        result = self.parse("cpu", text=json.dumps({"products": [row]}))
        self.assertEqual(result.observations[0].price_cents, 40000)
        self.assertIsNone(result.observations[0].retailer_sku)  # two SKUs: do not pick one

    def test_duplicate_and_malformed_feed_rows_are_reported(self):
        duplicate = json.dumps({"products": [
            self.by_id["15641982042434"], self.by_id["15641982042434"],
        ]})
        result = self.parse("memory", text=duplicate)
        self.assertEqual(len(result.observations), 1)
        self.assertIn("duplicate_url", [issue.code for issue in result.issues])

        with self.assertRaisesRegex(ValueError, "not valid JSON"):
            self.parse("gpu", text="<html>challenge</html>")
        with self.assertRaisesRegex(ValueError, "products array"):
            self.parse("gpu", text='{"items": []}')
        with self.assertRaisesRegex(ValueError, "products array"):
            self.parse("gpu", text="[]")

    def test_empty_page_is_an_evidenced_category_end(self):
        result = self.parse("gpu", text='{"products": []}')
        self.assertEqual(result.observations, ())
        self.assertEqual(result.exclusions, ())
        self.assertTrue(result.end_of_category)
        self.assertEqual(result.end_reason, "empty_page")

    def test_specs_are_only_what_title_or_body_states(self):
        klevv = self.adapter.stated_specs(self.by_id["15641982042434"])
        self.assertEqual(klevv["capacity_gb"], 32)
        self.assertIsNone(klevv["socket"])
        self.assertIsNone(klevv["chipset"])
        self.assertIsNone(klevv["wattage_w"])
        self.assertEqual(klevv["missing"], ("socket", "chipset", "wattage_w"))

        board = self.adapter.stated_specs(self.by_id["15563030495554"])
        self.assertEqual(board["socket"], "AM5")
        self.assertEqual(board["chipset"], "B850")
        self.assertIsNone(board["wattage_w"])
        self.assertIsNone(board["capacity_gb"])

        psu = self.adapter.stated_specs(self.by_id["15565221757250"])
        self.assertEqual(psu["wattage_w"], 650)
        self.assertEqual(psu["missing"], ("socket", "chipset", "capacity_gb"))

        cpu = self.adapter.stated_specs(self.by_id["15413823570242"])
        self.assertEqual(cpu["socket"], "AM4")
        self.assertEqual(cpu["wattage_w"], 105)
        self.assertIsNone(cpu["chipset"])
        self.assertIsNone(cpu["capacity_gb"])

        # The cooler body lists AM4/AM5 and LGA1700/1851; picking one would invent
        # a single-socket product, so the socket stays null.
        cooler = self.adapter.stated_specs(self.by_id["15634854936898"])
        self.assertIsNone(cooler["socket"])
        self.assertEqual(cooler["missing"],
                         ("socket", "chipset", "wattage_w", "capacity_gb"))

    def test_product_urls_encode_shopify_handles_without_losing_them(self):
        row = deepcopy(self.by_id["15641982042434"])
        row["handle"] = "amd-ryzen\u2122-5-7600x-desktop-processor"
        self.assertEqual(
            self.adapter.product_url(row),
            "https://nanokomputer.com/products/"
            "amd-ryzen%E2%84%A2-5-7600x-desktop-processor",
        )
        row["handle"] = "../admin"
        with self.assertRaisesRegex(ValueError, "valid Shopify handle"):
            self.adapter.product_url(row)
        row["handle"] = ".."
        with self.assertRaisesRegex(ValueError, "valid Shopify handle"):
            self.adapter.product_url(row)

    def test_robots_fixture_allows_every_category_feed(self):
        rules = Protego.parse((FIXTURES / "robots.txt").read_text(encoding="utf-8"))
        for category in CATEGORY_COLLECTIONS:
            self.assertTrue(rules.can_fetch(self.adapter.page_url(category, 1),
                                            USER_AGENT), category)
        self.assertTrue(rules.can_fetch(
            "https://nanokomputer.com/products.json?limit=250&page=1", USER_AGENT))
        self.assertFalse(rules.can_fetch(
            "https://nanokomputer.com/a/downloads/-/private", USER_AGENT))
        self.assertIsNone(rules.crawl_delay(USER_AGENT))


if __name__ == "__main__":
    unittest.main()
