"""Offline checks for the PC Themes (Singapore) OpenCart adapter.

Listing fixtures are verbatim ``.product-gutter`` blocks copied from public
category pages saved on 2026-12-16 (four real rows per category); no test opens
a socket. Prices are unchanged Singapore-dollar strings.
"""

from __future__ import annotations

import json
from pathlib import Path
import unittest
from unittest.mock import patch

from protego import Protego

from scraper.common.raw_data import RawProduct
from scraper.retailers.contracts import (
    ProductRequest, UnsupportedCategoryError, UnsupportedOperationError,
)
from scraper.retailers.pcthemes import (
    CATEGORY_PATHS, PAGE_SIZE, PCThemesAdapter, REQUEST_DELAY_SECONDS, _price_cents,
)

FIXTURES = Path(__file__).resolve().parent / "fixtures/pcthemes"
USER_AGENT = "BuildWise-course-project/0.1 (eekarjal24@students.oamk.fi)"
NO_NETWORK = patch("requests.Session.get", side_effect=AssertionError("unexpected network"))


def card(product_id=123456, name="ASUS GeForce RTX 5070 Graphics Card",
         price="$1,399.00", href="/video-card-graphics-card/asus-rtx-5070"):
    return (f'<div class="product-gutter" id="product-{product_id}">'
            f'<div class="product-name"><a href="{href}">{name}</a></div>'
            f'<div class="price"><span class="price-new">{price}</span></div>'
            f'</div>')


def page(*cards):
    return ('<html><body><div id="product-filter-detect">'
            + "".join(cards) + '</div></body></html>')


class PCThemesAdapterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.expected = json.loads(
            (FIXTURES / "expected_products.json").read_text(encoding="utf-8")
        )
        cls.adapter = PCThemesAdapter()

    def parse(self, category, *, text=None, source_url=None):
        source_url = source_url or self.adapter.page_url(category, 1)
        with NO_NETWORK:
            return self.adapter.parse_category(
                text if text is not None else (FIXTURES / f"{category}.html").read_text(
                    encoding="utf-8"),
                category, source_url,
            )

    def test_configuration_marks_sgd_and_eight_category_listings(self):
        self.assertEqual(self.adapter.config.key, "pcthemes")
        self.assertEqual(self.adapter.config.name, "PC Themes")
        self.assertEqual(self.adapter.currency, "SGD")
        self.assertEqual(set(CATEGORY_PATHS),
                         {"gpu", "cpu", "cooler", "motherboard",
                          "memory", "storage", "psu", "case"})
        self.assertEqual(self.adapter.category_url("gpu"),
                         "https://www.pcthemes.com.sg/video-card-graphics-card")
        self.assertEqual(
            self.adapter.page_url("gpu", 1),
            "https://www.pcthemes.com.sg/video-card-graphics-card"
            f"?limit={PAGE_SIZE}&page=1",
        )
        self.assertEqual(
            self.adapter.page_url("gpu", 2),
            "https://www.pcthemes.com.sg/video-card-graphics-card"
            f"?limit={PAGE_SIZE}&page=2",
        )
        self.assertGreaterEqual(REQUEST_DELAY_SECONDS, 1.0)
        self.assertEqual(
            self.adapter.page_url(
                "gpu", 2,
                category_url="https://www.pcthemes.com.sg/video-card-graphics-card"
                             "?limit=24&sort=p.price",
            ),
            "https://www.pcthemes.com.sg/video-card-graphics-card"
            f"?sort=p.price&limit={PAGE_SIZE}&page=2",
        )
        with self.assertRaises(UnsupportedCategoryError):
            self.adapter.category_url("peripheral")
        with self.assertRaises(ValueError):
            self.adapter.page_url("gpu", 0)

    def test_robots_fixture_publishes_no_disallow_directive(self):
        text = (FIXTURES / "robots.txt").read_text(encoding="utf-8")
        self.assertNotRegex(text, r"(?im)^\s*(?:user-agent|allow|disallow):")
        rules = Protego.parse(text)
        for path in CATEGORY_PATHS.values():
            self.assertTrue(
                rules.can_fetch(f"https://www.pcthemes.com.sg{path}?limit=100&page=1",
                                USER_AGENT),
                path,
            )

    def test_real_fixture_maps_eight_categories_with_sgd_cents(self):
        for category, rows in self.expected.items():
            with self.subTest(category=category):
                result = self.parse(category)
                actual = [
                    {"external_id": item.external_id, "name": item.name,
                     "price_cents": item.price_cents, "url": item.url}
                    for item in result.observations
                ]
                self.assertEqual(actual, rows)
                self.assertTrue(result.end_of_category)
                self.assertEqual(result.end_reason, "short_page")
                self.assertIsNone(result.site_total_products)
                for item in result.observations:
                    self.assertIsInstance(item, RawProduct)
                    self.assertEqual(item.extraction,
                                     "category:.price .price-new:SGD")
                    self.assertTrue(item.url.startswith(
                        "https://www.pcthemes.com.sg/"))

    def test_current_price_is_used_not_the_struck_through_old_price(self):
        result = self.parse("gpu")
        first = result.observations[0]
        self.assertEqual(first.external_id, "773366")
        self.assertEqual(first.price_cents, 15582)  # $155.82, not the old price
        self.assertEqual(result.observations[1].price_cents, 1229900)  # $12,299.00

    def test_enquiry_only_card_keeps_identity_but_reports_missing_price(self):
        result = self.parse("memory")
        missing = [item for item in result.observations if item.price_cents is None]
        self.assertEqual([item.external_id for item in missing], ["777201"])
        self.assertEqual(missing[0].name,
                         "Kingston 64GB 6400MT/s DDR5 CL32 DIMM (Kit of 2) "
                         "FURY Beast RGB - White")
        self.assertEqual(result.issues[0].code, "missing_price")
        self.assertEqual(result.issues[0].url, missing[0].url)
        self.assertEqual(result.product_requests[0],
                         ProductRequest("memory", missing[0].url,
                                        external_id="777201", reason="missing_price"))

    def test_cents_parser_accepts_singapore_amounts_and_rejects_ambiguity(self):
        for text, cents in [("$155.82", 15582), ("S$1,399.00", 139900),
                            ("SGD 12,299.00", 1229900), ("$1,399", 139900),
                            ("$0.50", 50)]:
            with self.subTest(text=text):
                self.assertEqual(_price_cents(text), cents)
        for text in ("", "1,399.00", "€1.399,00", "$1,399.000", "$1,39.00",
                     "Enquiry", "$-5.00", "$0.00", "S$1.2.3"):
            with self.subTest(text=text):
                self.assertIsNone(_price_cents(text))

    def test_invalid_price_and_old_only_price_are_reported(self):
        html = page(card(price="Enquiry"),
                    card(product_id=2, price="",
                         href="/video-card-graphics-card/other-gpu"))
        result = self.parse("gpu", text=html,
                            source_url=self.adapter.page_url("gpu", 1))
        self.assertEqual([item.price_cents for item in result.observations],
                         [None, None])
        self.assertEqual([issue.code for issue in result.issues],
                         ["invalid_price", "missing_price"])
        self.assertEqual(len(result.product_requests), 2)

    def test_missing_container_is_an_error_and_empty_container_ends_category(self):
        with self.assertRaisesRegex(ValueError, "product-filter-detect"):
            self.parse("gpu", text="<html><body>challenge</body></html>")
        result = self.parse("gpu", text='<div id="product-filter-detect"></div>')
        self.assertEqual(result.observations, ())
        self.assertTrue(result.end_of_category)
        self.assertEqual(result.end_reason, "empty_page")

    def test_one_hundred_cards_is_not_treated_as_the_category_end(self):
        html = page(*(card(product_id=i, href=f"/video-card-graphics-card/gpu-{i}")
                      for i in range(PAGE_SIZE)))
        result = self.parse("gpu", text=html,
                            source_url=self.adapter.page_url("gpu", 2))
        self.assertEqual(len(result.observations), PAGE_SIZE)
        self.assertFalse(result.end_of_category)
        self.assertIsNone(result.end_reason)

    def test_duplicate_and_foreign_cards_are_rejected_without_erasing_the_page(self):
        duplicate = card(product_id=7)
        foreign = card(product_id=8, href="https://evil.example/gpu")
        html = page(duplicate, duplicate, foreign)
        result = self.parse("gpu", text=html,
                            source_url=self.adapter.page_url("gpu", 1))
        self.assertEqual([item.external_id for item in result.observations], ["7"])
        self.assertEqual([issue.code for issue in result.issues],
                         ["duplicate_url", "missing_identity"])

    def test_card_id_must_agree_with_its_button_id(self):
        html = page(card(product_id=7).replace(
            "</div></div>",
            '<button data-product-id="8"></button></div></div>',
        ))
        result = self.parse("gpu", text=html,
                            source_url=self.adapter.page_url("gpu", 1))
        self.assertEqual(result.observations, ())
        self.assertEqual(result.issues[0].code, "invalid_identity")

    def test_product_page_reads_sgd_meta_price_and_verifies_the_id(self):
        html = (FIXTURES / "product_asus_gt730.html").read_text(encoding="utf-8")
        request = ProductRequest(
            "gpu",
            "https://www.pcthemes.com.sg/video-card-graphics-card/"
            "asus-gt-710-2gb-ddr3-4-x-hdmi",
            "773366",
        )
        with NO_NETWORK:
            product = self.adapter.parse_product(html, request)
        self.assertEqual(product.name,
                         "ASUS GT 730 2GB DDR5 Low Profile Graphics Card")
        self.assertEqual(product.price_cents, 15900)  # 159.0000 SGD
        self.assertEqual(product.external_id, "773366")
        self.assertEqual(product.extraction, "product:metadata")

        with self.assertRaisesRegex(ValueError, "conflicts"):
            self.adapter.parse_product(
                html, ProductRequest("gpu", request.url, "999999"))
        with self.assertRaisesRegex(ValueError, "currency"):
            self.adapter.parse_product(
                html.replace('content="SGD"', 'content="USD"'), request)

    def test_unsupported_and_foreign_urls_are_rejected(self):
        with self.assertRaises(ValueError):
            self.parse("gpu", text=page(card()),
                       source_url="https://other.example/video-card-graphics-card")
        with self.assertRaises(UnsupportedOperationError):
            self.adapter.specification_parser()

    def test_stated_specs_are_only_what_the_text_states(self):
        storage = self.adapter.stated_specs(
            {"title": "SAMSUNG 990 Pro 1TB NVMe M.2 Gen.4 Solid State Drive"})
        self.assertEqual(storage["capacity_gb"], 1024)
        self.assertIsNone(storage["socket"])
        self.assertIsNone(storage["chipset"])
        self.assertIsNone(storage["wattage_w"])
        self.assertEqual(storage["missing"], ("socket", "chipset", "wattage_w"))

        cpu = self.adapter.stated_specs(
            {"title": "AMD Ryzen 5 5500 AM4 Processor Box"})
        self.assertEqual(cpu["socket"], "AM4")
        self.assertIsNone(cpu["chipset"])
        self.assertEqual(cpu["missing"], ("chipset", "wattage_w", "capacity_gb"))

        board = self.adapter.stated_specs(
            {"title": "MSI B550 GAMING WIFI 6E AM4 MOTHERBOARD"})
        self.assertEqual(board["chipset"], "B550")
        self.assertIsNone(board["socket"])

        psu = self.adapter.stated_specs(
            {"title": "CORSAIR HX1000i ATX 3.0 80+ Platinum 1000W Power Supply"})
        self.assertEqual(psu["wattage_w"], 1000)

        unknown = self.adapter.stated_specs({"title": "ASUS GeForce RTX 5070"})
        self.assertEqual(unknown["missing"],
                         ("socket", "chipset", "wattage_w", "capacity_gb"))


if __name__ == "__main__":
    unittest.main()
