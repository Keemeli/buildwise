"""Offline checks for the Compuzone (컴퓨존) listing-fragment adapter.

The fixtures are real EUC-KR listing fragments saved on 2026-12-16 and decoded
to UTF-8; no test opens a socket.
"""

from __future__ import annotations

from copy import deepcopy
import json
from pathlib import Path
import unittest
from unittest.mock import patch

from bs4 import BeautifulSoup
from protego import Protego

from scraper.common.raw_data import RawProduct
from scraper.retailers.compuzone import (
    CATEGORY_FILTERS, CompuzoneAdapter, PAGE_SIZE, REQUEST_DELAY_SECONDS,
)
from scraper.retailers.contracts import UnsupportedCategoryError

FIXTURES = Path(__file__).resolve().parent / "fixtures/compuzone"
USER_AGENT = "BuildWise-course-project/0.1 (eekarjal24@students.oamk.fi)"
NO_NETWORK = patch("requests.Session.get", side_effect=AssertionError("unexpected network"))


class CompuzoneAdapterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.adapter = CompuzoneAdapter()
        cls.pages = {}
        cls.expected = {}
        for category in ("gpu", "cpu", "memory"):
            cls.pages[category] = (FIXTURES / f"{category}_page_1.html").read_text(
                encoding="utf-8")
            cls.expected[category] = json.loads(
                (FIXTURES / f"{category}_expected.json").read_text(encoding="utf-8"))

    def parse(self, category, *, html=None, source_url=None):
        return self.adapter.parse_category(
            html if html is not None else self.pages[category],
            category, source_url or self.adapter.page_url(category, 1))

    def test_configuration_marks_krw_and_eight_categories(self):
        self.assertEqual(self.adapter.config.key, "compuzone")
        self.assertEqual(self.adapter.config.name, "Compuzone")
        self.assertEqual(self.adapter.currency, "KRW")
        self.assertEqual(tuple(CATEGORY_FILTERS),
                         ("gpu", "cpu", "motherboard", "memory",
                          "storage", "psu", "case", "cooler"))
        self.assertEqual(PAGE_SIZE, 20)
        self.assertGreaterEqual(REQUEST_DELAY_SECONDS, 1.0)
        gpu = self.adapter.category_url("gpu")
        self.assertTrue(gpu.startswith(
            "https://www.compuzone.co.kr/product/product_list.php?actype=getList"))
        self.assertIn("MediumDivNo=1016", gpu)
        self.assertIn("ScrollPage=1", gpu)
        with self.assertRaises(UnsupportedCategoryError):
            self.adapter.category_url("peripheral")
        with self.assertRaises(ValueError):
            self.adapter.page_url("gpu", 0)

    def test_page_url_uses_scrollpage_not_the_shell_page(self):
        first = self.adapter.page_url("memory", 1)
        third = self.adapter.page_url("memory", 3)
        self.assertIn("MediumDivNo=1014", third)
        self.assertIn("DivNo=2036", third)
        self.assertIn("ScrollPage=3", third)
        self.assertIn("PageNum=3", third)
        self.assertIn("StartNum=0", third)
        self.assertNotEqual(first, third)
        self.assertEqual(first.count("ScrollPage="), 1)

    def test_real_fixtures_map_three_categories_with_whole_won(self):
        with NO_NETWORK:
            for category, rows in self.expected.items():
                result = self.parse(category)
                actual = [(item.external_id, item.price_cents)
                          for item in result.observations]
                expected = [(external_id, int(price.replace(",", "")))
                            for external_id, price, _ in rows]
                self.assertEqual(actual, expected, category)
                self.assertEqual(len(actual), 20)
                self.assertEqual(result.exclusions, ())
                self.assertEqual(result.issues, ())
                self.assertFalse(result.end_of_category)
                for item in result.observations:
                    self.assertIsInstance(item, RawProduct)
                    self.assertEqual(item.extraction,
                                     "compuzone:list:.prd_price.number:KRW")
                    self.assertTrue(item.url.startswith(
                        "https://www.compuzone.co.kr/product/product_detail.htm?ProductNo="))
                    self.assertIsNone(item.retailer_sku)  # no SKU is shown on the card

    def test_krw_is_stored_as_won_and_not_multiplied_by_100(self):
        gpu = self.parse("gpu")
        first = gpu.observations[0]
        self.assertEqual(first.external_id, "1234579")
        self.assertEqual(first.price_cents, 779000)  # 779,000원, not 77,900,000
        self.assertNotEqual(first.price_cents, 77900000)

    def test_names_are_the_displayed_korean_titles(self):
        gpu = self.parse("gpu")
        self.assertEqual(gpu.observations[0].name,
                         "[MSI] 지포스 RTX 5060 Ti 벤투스 2X OC 플러스 D7 8GB")
        self.assertEqual(gpu.observations[1].price_cents, 10999000)

    def test_missing_and_invalid_prices_stay_null(self):
        soup = BeautifulSoup(self.pages["gpu"], "html.parser")
        cards = soup.select("li.li-obj")
        number = cards[0].select_one(".prd_price .number")
        number.string = "상담문의"
        result = self.parse("gpu", html=str(soup))
        self.assertIsNone(result.observations[0].price_cents)
        self.assertEqual([issue.code for issue in result.issues], ["invalid_price"])
        self.assertEqual(result.observations[0].name,
                         "[MSI] 지포스 RTX 5060 Ti 벤투스 2X OC 플러스 D7 8GB")

        soup = BeautifulSoup(self.pages["gpu"], "html.parser")
        soup.select("li.li-obj")[0].select_one(".prd_price .number").decompose()
        result = self.parse("gpu", html=str(soup))
        self.assertIsNone(result.observations[0].price_cents)
        self.assertEqual([issue.code for issue in result.issues], ["missing_price"])

    def test_duplicate_cards_are_reported_once(self):
        soup = BeautifulSoup(self.pages["gpu"], "html.parser")
        first = soup.select("li.li-obj")[0]
        first.insert_after(deepcopy(first))
        result = self.parse("gpu", html=str(soup))
        self.assertEqual(len(result.observations), 20)
        self.assertIn("duplicate_url", [issue.code for issue in result.issues])

    def test_used_and_case_accessory_rows_are_excluded_with_reasons(self):
        soup = BeautifulSoup(self.pages["gpu"], "html.parser")
        name = soup.select("li.li-obj")[0].select_one("a.prd_info_name")
        name.string = "[중고] 지포스 RTX 5060 Ti 벤투스"
        result = self.parse("gpu", html=str(soup))
        self.assertEqual(len(result.observations), 19)
        self.assertEqual(result.exclusions[0].reason, "used_or_refurbished")
        self.assertEqual(result.exclusions[0].external_id, "1234579")

        soup = BeautifulSoup(self.pages["gpu"], "html.parser")
        name = soup.select("li.li-obj")[0].select_one("a.prd_info_name")
        name.string = "PCIe 라이저 브라켓"
        result = self.parse("case", html=str(soup), source_url=self.adapter.page_url("case", 1))
        self.assertEqual(result.exclusions[0].reason, "case_accessory")

    def test_short_page_is_the_only_in_fragment_ending_evidence(self):
        soup = BeautifulSoup(self.pages["gpu"], "html.parser")
        one = str(soup.select("li.li-obj")[0])
        result = self.parse("gpu", html=f"<ul>{one}</ul>")
        self.assertEqual(len(result.observations), 1)
        self.assertTrue(result.end_of_category)
        self.assertEqual(result.end_reason, "short_page")

        empty = self.parse("gpu", html="")
        self.assertEqual(empty.observations, ())
        self.assertTrue(empty.end_of_category)
        self.assertEqual(empty.end_reason, "empty_page")

        no_rows = self.parse("gpu", html="<div>등록된 상품이 없습니다</div>")
        self.assertTrue(no_rows.end_of_category)
        self.assertEqual(no_rows.end_reason, "empty_page")

        # Compuzone's real past-the-end response is only the paging flag.
        maxed = self.parse("gpu", html='<input type="hidden" id="IsMaxPageing" value="Y">')
        self.assertEqual(maxed.observations, ())
        self.assertTrue(maxed.end_of_category)
        self.assertEqual(maxed.end_reason, "max_page")

    def test_a_bot_or_broken_page_is_not_mistaken_for_an_empty_category(self):
        with self.assertRaisesRegex(ValueError, "no Compuzone product cards"):
            self.parse("gpu", html="<html><body>Access denied</body></html>")

    def test_specs_are_only_what_the_card_states(self):
        cpu = self.adapter.stated_specs(
            "[AMD] 라이젠7 라파엘 7800X3D (8코어/16스레드/4.2GHz/쿨러미포함)",
            category="cpu")
        self.assertIsNone(cpu["socket"])
        self.assertIsNone(cpu["chipset"])
        self.assertIsNone(cpu["wattage_w"])
        self.assertIsNone(cpu["capacity_gb"])
        self.assertEqual(cpu["missing"],
                         ("socket", "chipset", "wattage_w", "capacity_gb"))

        board = self.adapter.stated_specs(
            "[ASUS] ROG CROSSHAIR X870E APEX 대원씨티에스 (AMD X870E/ATX)",
            "소켓 AM5 / 칩셋 X870E", category="motherboard")
        self.assertEqual(board["socket"], "AM5")
        self.assertEqual(board["chipset"], "X870E")
        self.assertIsNone(board["wattage_w"])

        psu = self.adapter.stated_specs(
            "[마이크로닉스] Classic II 80PLUS SILVER ATX3.1 700W", category="psu")
        self.assertEqual(psu["wattage_w"], 700)
        self.assertEqual(psu["missing"], ("socket", "chipset", "capacity_gb"))

        memory = self.adapter.stated_specs(
            "[삼성전자] 삼성 DDR5 PC5-44800", "32GB", category="memory")
        self.assertEqual(memory["capacity_gb"], 32)

        storage = self.adapter.stated_specs(
            "[삼성전자] 공식인증 9100 PRO M.2 NVMe 2280", "[2TB]", category="storage")
        self.assertEqual(storage["capacity_gb"], 2048)

        cooler = self.adapter.stated_specs(
            "[DEEPCOOL] AG620 G2 [CPU쿨러]", "AM4/AM5, LGA1700/LGA1851",
            category="cooler")
        self.assertIsNone(cooler["socket"])
        self.assertEqual(cooler["missing"],
                         ("socket", "chipset", "wattage_w", "capacity_gb"))

    def test_robots_fixture_allows_every_listing_and_product_page(self):
        rules = Protego.parse((FIXTURES / "robots.txt").read_text(encoding="utf-8"))
        for category in CATEGORY_FILTERS:
            for page in (1, 2, 3):
                self.assertTrue(rules.can_fetch(self.adapter.page_url(category, page),
                                                USER_AGENT), (category, page))
        self.assertTrue(rules.can_fetch(
            "https://www.compuzone.co.kr/product/product_detail.htm?ProductNo=1234579",
            USER_AGENT))
        self.assertTrue(rules.can_fetch("https://www.compuzone.co.kr/", USER_AGENT))
        self.assertIsNone(rules.crawl_delay(USER_AGENT))


if __name__ == "__main__":
    unittest.main()
