"""Every listing declares its market and currency; unknown shops fail loudly."""
import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from scraper.markets import SHOP_MARKETS, SHOPS, Market, UnknownShopError, market_for
from scraper.pipeline.export import CatalogueExporter, build_web_copy, render
from scraper.pipeline.normalisation import ComponentNormaliser, iter_raw_items
from scraper.pipeline.reports import NormalisationReportWriter
from scraper.retailers.registry import default_registry


class ShopMarketTableTests(unittest.TestCase):
    def test_every_registered_retailer_has_a_market(self):
        registry = default_registry()
        self.assertEqual(set(registry.keys), set(SHOP_MARKETS))
        for key in registry.keys:
            with self.subTest(shop=key):
                adapter = registry.get(key)
                market = SHOP_MARKETS[key]
                self.assertEqual(market.code in ('fi', 'id', 'sg', 'kr', 'jp'), True)
                self.assertIn(market.currency, ('EUR', 'IDR', 'SGD', 'KRW', 'JPY'))
                # An adapter's own declaration is the contract, never contradicted here.
                declared = getattr(adapter, 'currency', None)
                if declared is not None:
                    self.assertEqual(declared, market.currency)
                self.assertEqual(adapter.config.name, next(s.name for s in SHOPS if s.key == key))

    def test_lookup_accepts_keys_and_display_names(self):
        for value in ('datatronic', 'Datatronic', 'DATATRONIC'):
            self.assertEqual(market_for(value), Market('fi', 'EUR'))
        self.assertEqual(market_for('ELS.ID'), Market('id', 'IDR'))
        self.assertEqual(market_for('PC Themes'), Market('sg', 'SGD'))

    def test_unknown_shop_raises_instead_of_defaulting_to_finland(self):
        for name in ('acme', '', None):
            with self.subTest(name=name), self.assertRaises(UnknownShopError):
                market_for(name)

    def test_unknown_shop_in_raw_data_fails_normalisation(self):
        with tempfile.TemporaryDirectory() as directory:
            raw = Path(directory)
            (raw / 'acme.json').write_text(json.dumps({
                'shop': 'Acme', 'category': 'gpu', 'fetched_at': '2026-11-05T12:00:00+00:00',
                'items': [{'name': 'MSI RTX 5070 12GB GDDR7',
                           'url': 'https://acme.example/gpu', 'price_cents': 100}]}))
            with self.assertRaises(UnknownShopError):
                iter_raw_items(raw, None)

    def test_declared_currency_wins_over_the_table(self):
        self.assertEqual(market_for('Datatronic', 'usd'), Market('fi', 'USD'))
        self.assertEqual(market_for('Datatronic', None), Market('fi', 'EUR'))


class NormalisationMarketTests(unittest.TestCase):
    def setUp(self):
        self.output = contextlib.ExitStack()
        self.output.enter_context(contextlib.redirect_stdout(io.StringIO()))
        self.output.enter_context(contextlib.redirect_stderr(io.StringIO()))

    def tearDown(self):
        self.output.close()

    def test_all_eight_shops_are_stamped_with_their_market_and_currency(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            raw, out = root / 'raw', root / 'normalised'
            raw.mkdir()
            for index, (key, market) in enumerate(SHOP_MARKETS.items()):
                shop = next(s.name for s in SHOPS if s.key == key)
                (raw / f'{key}.json').write_text(json.dumps({
                    'shop': shop, 'category': 'gpu',
                    'fetched_at': '2026-11-05T12:00:00+00:00',
                    'items': [{'name': f'MSI RTX 5070 12GB GDDR7 {index}',
                               'url': f'https://shop{index}.example/gpu',
                               'price_cents': 100_000 + index}]}))
            self.assertEqual(ComponentNormaliser(raw, out).run(), 0)
            catalogue = json.loads((out / 'components.json').read_text())
            listings = [listing for component in catalogue['components']
                        for listing in component['listings']]
            self.assertEqual(len(listings), 8)
            by_shop = {listing['shop']: listing for listing in listings}
            for key, market in SHOP_MARKETS.items():
                shop = next(s.name for s in SHOPS if s.key == key)
                with self.subTest(shop=shop):
                    self.assertEqual(by_shop[shop]['market'], market.code)
                    self.assertEqual(by_shop[shop]['currency'], market.currency)

    def test_observation_currency_wins_over_the_shop_table(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            raw, out = root / 'raw', root / 'normalised'
            raw.mkdir()
            (raw / 'datatronic.json').write_text(json.dumps({
                'shop': 'Datatronic', 'category': 'gpu', 'currency': 'USD',
                'fetched_at': '2026-11-05T12:00:00+00:00',
                'items': [{'name': 'MSI RTX 5070 12GB GDDR7',
                           'url': 'https://datatronic.fi/gpu', 'price_cents': 29_999}]}))
            self.assertEqual(ComponentNormaliser(raw, out).run(), 0)
            listing = json.loads((out / 'components.json').read_text())['components'][0]['listings'][0]
            self.assertEqual((listing['market'], listing['currency']), ('fi', 'USD'))

    def test_report_surfaces_a_listing_without_market_as_a_contract_error(self):
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory)
            components = [{'category': 'gpu', 'raw_name': 'x', 'specs': {},
                           'missing_specs': [], 'listings': [{'shop': 'Datatronic', 'price_cents': 1}]}]
            path = NormalisationReportWriter().write(out, components, 0, 1, [], {})
            self.assertIn('Contract error', path.read_text())
            self.assertIn('1 listings', path.read_text())


class ExportMarketTests(unittest.TestCase):
    def setUp(self):
        self.output = contextlib.ExitStack()
        self.output.enter_context(contextlib.redirect_stdout(io.StringIO()))
        self.output.enter_context(contextlib.redirect_stderr(io.StringIO()))

    def tearDown(self):
        self.output.close()

    def test_web_copy_carries_market_and_currency(self):
        component = {'category': 'cpu', 'raw_name': 'cpu', 'specs': {},
                     'listings': [{'shop': 'Datatronic', 'market': 'fi', 'currency': 'EUR',
                                   'price_cents': 19900}]}
        copy = build_web_copy({'generated_at': 'now', 'components': [component]})
        listing = copy['components'][0]['listings'][0]
        self.assertEqual((listing['market'], listing['currency']), ('fi', 'EUR'))

    def test_untagged_listing_refuses_to_publish(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, target = root / 'source.json', root / 'target.json'
            source.write_text(json.dumps({'generated_at': 'now', 'component_count': 1, 'components': [
                {'category': 'cpu', 'raw_name': 'cpu', 'specs': {},
                 'listings': [{'shop': 'Datatronic', 'price_cents': 19900}]}]}))
            exporter = CatalogueExporter(source, target, root)
            self.assertEqual(exporter.run(), 1)
            self.assertFalse(target.exists())
            self.assertEqual(exporter.run(check=True), 1)

    def test_tagged_source_publishes_byte_identical_copy(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, target = root / 'source.json', root / 'target.json'
            source.write_text(json.dumps({'generated_at': 'now', 'component_count': 1, 'components': [
                {'category': 'cpu', 'raw_name': 'cpu', 'specs': {},
                 'listings': [{'shop': 'Datatronic', 'market': 'fi', 'currency': 'EUR',
                               'price_cents': 19900}]}]}))
            exporter = CatalogueExporter(source, target, root)
            self.assertEqual(exporter.run(), 0)
            self.assertEqual(target.read_bytes(), render(json.loads(source.read_text())))
            self.assertEqual(exporter.run(check=True), 0)


if __name__ == '__main__':
    unittest.main()
