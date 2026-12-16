"""Component parsing, price selection, provenance and collection-to-catalogue flows."""
import contextlib
import hashlib
import io
import itertools
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

from scraper.cli import main
from scraper.pipeline.components import ComponentNameParser, contradicts_category
from scraper.pipeline.category_guard import classify, lacks_identity
from scraper.common.specifications import parse_modular
from scraper.pipeline.listing_prices import ListingPriceSelector
from scraper.pipeline.export import build_web_copy, render
from scraper.pipeline.normalisation import (ComponentNormaliser, merge_product_specs,
                                            reconcile_storage_capacity)
from scraper.pipeline.specification_values import SpecificationValueResolver
from scraper.retailers.datatronic import DatatronicAdapter
from scraper.retailers.jimms import JimmsAdapter

from tests.support import ROOT, listing, product_page, product_url


class CategoryContradictionTests(unittest.TestCase):
    """A row reordered into the wrong shop category, and a row with no price, are the two
    ways the full catalogue produced rows the app cannot honestly show."""

    def test_storage_rows_with_a_board_form_factor_contradict(self):
        self.assertTrue(contradicts_category('storage', {'form_factor': 'mikro ATX'}))
        self.assertTrue(contradicts_category('storage', {'form_factor': 'Laajennettu ATX'}))
        self.assertTrue(contradicts_category('storage', {'form_factor': 'Micro-ATX'}))
        for specs in ({'form_factor': 'M.2 2280'}, {'form_factor': '2.5"'}, {'form_factor': 'U.2'},
                      {'form_factor': '3.5"'}, {'interface': 'SATA III'}, {}):
            self.assertFalse(contradicts_category('storage', specs))
        # The rule is one-way: the same value is fine where it belongs.
        for category in ('motherboard', 'case', 'psu'):
            self.assertFalse(contradicts_category(category, {'form_factor': 'mikro ATX'}))

    def test_export_drops_rows_without_a_priced_listing(self):
        priced = {'category': 'cpu', 'brand': 'AMD', 'model': 'Ryzen', 'raw_name': 'cpu with a price',
                  'specs': {}, 'listings': [{'shop': 'Datatronic', 'price_cents': 19900}]}
        unpriced = {'category': 'cpu', 'brand': 'AMD', 'model': 'Ryzen', 'raw_name': 'cpu without a price',
                    'specs': {}, 'listings': [{'shop': 'Datatronic', 'price_cents': None},
                                              {'shop': 'Jimms', 'price_cents': 0}]}
        copy = build_web_copy({'generated_at': 'now', 'source': 'Datatronic', 'components': [priced, unpriced]})
        self.assertEqual(copy['component_count'], 1)
        self.assertEqual([c['raw_name'] for c in copy['components']], ['cpu with a price'])


class CategoryGuardTests(unittest.TestCase):
    """Names observed on the wrong Datatronic category pages in the full crawl."""

    def test_accessories_are_excluded_wherever_the_shop_filed_them(self):
        for category, name in [
            ('memory', 'Noctua NA-SC1 SX2 Tietokoneen jäähdytysjärjestelmän osa ja lisätarvike Kaapelisovitin'),
            ('gpu', 'Noctua NA-FG1-12 SX2 Tietokoneen jäähdytysjärjestelmän osa ja lisätarvike Tuuletusritilä'),
            ('gpu', 'NZXT Kraken Plus 240 Suoritin All-in-one-nesteenjäähdytin 12 cm musta'),
            ('gpu', 'Noctua NA-SAV2 chromax.green'),
            ('motherboard', 'Arozzi Zona Round Floor Pad Musta, Kulta Mikrokuitu, Kumi'),
            ('memory', 'Lenovo Tab M10 Plus (3rd Gen) 32 GB 26,9 cm (10.6") Mediatek 3 GB'),
            ('memory', 'Montech HP140 ARGB PWM Tietokonekotelo Tuuletin 14 cm Valkoinen 3 kpl'),
            ('case', 'SAMA Gears A40L Suoritin Ilmanjäähdytin 12 cm Valkoinen 1 kpl'),
            ('storage', 'Icy Dock ToughArmor MB834MK-B V2 SSD-kotelo musta'),
            # Proshop files mains hardware under the power-supply listing, and bundles under
            # the graphics cards. Observed live on 2026-12-16.
            ('psu', 'Deltaco GT-990 socket-outlet'),
            ('psu', 'Brennenstuhl ylivirtasuojaus Premium-Line 6-way'),
            ('psu', 'Pro Micro USB charger 1 A'),
            ('gpu', 'NVIDIA Game Bundle - DOOM: The Dark Ages Premium Edition - Näytönohjaimet'),
            ('cpu', 'Dell Intel Xeon Silver 4410Y Suorittimen jäähdytyslevy'),
            ('cooler', 'Thermalright Heilos Lämpölevy 40x40 mm'),
            ('cooler', 'Corsair LGA1700 Retention Kit'),
        ]:
            with self.subTest(name=name):
                self.assertEqual(classify(category, name), ('exclude', 'accessory'))

    def test_components_of_another_category_are_moved(self):
        for category, name, target in [
            ('storage', 'DeepCool PN750M virtalähdeyksikkö 750 W 20+4 pin ATX ATX musta', 'psu'),
            ('storage', 'GIGABYTE B550 EAGLE WIFI6 emolevy', 'motherboard'),
            ('storage', 'ASUS B850M MAX GAMING WIFI AMD B850 Pistoke AM5 mikro ATX', 'motherboard'),
            ('memory', 'Jonsbo D32 PRO Midi Tower musta', 'case'),
            ('memory', 'ADATA SMAR-980B-1TCS SSD-massamuisti 1 TB M.2 PCI Express 5.0 NVMe 3D NAND', 'storage'),
            ('storage', 'Asrock Intel Arc B580 Challenger 12GB OC GDDR6', 'gpu'),
            ('psu', 'Thermaltake AX500 Full Tower musta', 'case'),
            ('motherboard', 'ASUS TUF Gaming 650W Gold EVO PSU', 'psu'),
        ]:
            with self.subTest(name=name):
                self.assertEqual(classify(category, name), ('move', target))

    def test_real_components_stay_where_they_are(self):
        for category, name in [
            ('case', 'HYTE X50 MID TOWER CASE CHERRY'),
            ('case', 'NZXT H6 RGB+ Compact Dual-chamber ATX Case White With RGB Fans and Controller'),
            ('psu', 'MSI Netzteil MAG A1000PLS PCI5 1000Watt'),
            ('psu', 'be quiet! Pure Power 12 M 550 W 80+ Gold'),
            # A colour name is not an accessory: the chromax edition is the cooler itself.
            ('cooler', 'Noctua NH-D15 chromax.black'),
            ('storage', 'Kingston Technology A400 2.5" 240 GB Serial ATA III TLC'),
            ('cpu', 'AMD EPYC 4124P suoritin 3,8 GHz 16 MB L3 Lokero'),
            ('memory', 'XPG SPECTRIX D35G DDR4 3200 MHz 16 GB'),
            ('motherboard', 'Biostar B760MXC PRO (B760S1700mATXDDR5)'),
        ]:
            with self.subTest(name=name):
                self.assertEqual(classify(category, name), ('keep', None))

    def test_rows_without_any_defining_value_or_name_signal_lack_identity(self):
        self.assertTrue(lacks_identity('cpu', {}, 'K DeepCool AG300 G2'))
        self.assertTrue(lacks_identity('motherboard', {'width_mm': 300, 'depth_mm': 300}, 'Zona Round Pad'))
        # A defining value or a sign in the name is enough to keep the row.
        self.assertFalse(lacks_identity('psu', {}, 'AERO 650 (schwarz 2x PCIe 650 Watt)'))
        self.assertFalse(lacks_identity('memory', {'memory_type': 'DDR5'}, 'Vengeance'))
        self.assertFalse(lacks_identity('motherboard', {}, 'Biostar A620MT-E 2.0 (AM5) (D)'))
        # Case names rarely carry specs, so cases are never dropped this way.
        self.assertFalse(lacks_identity('case', {}, 'Antec C6 Curve Air White'))


class ModularCablingTests(unittest.TestCase):
    def test_shop_wordings_map_to_one_vocabulary_without_guessing(self):
        for text, expected in [
            ('Täysin modulaarinen', 'fully_modular'), ('Fully-Modular', 'fully_modular'),
            ('Puolimodulaarinen', 'semi_modular'), ('Semi-modular', 'semi_modular'),
            ('Ei-modulaarinen', 'non_modular'),
            # Fully or semi cannot be told apart, so neither is guessed.
            ('Modulaarinen', 'modular'), (True, 'modular'),
            (None, None), ('', None),
        ]:
            with self.subTest(text=text):
                self.assertEqual(parse_modular(text), expected)

    def test_a_non_modular_name_is_not_read_as_modular(self):
        parse = ComponentNameParser().parse
        item = {'category': 'psu', 'shop': 'Datatronic', 'url': 'u', 'external_id': '1',
                'price_cents': 1, 'snapshot_date': '2026-11-18', 'fetched_at': 'now'}
        self.assertEqual(parse({**item, 'raw_name': 'X 650W Ei-modulaarinen virtalähde'})['specs']['modular'], 'non_modular')
        self.assertEqual(parse({**item, 'raw_name': 'Antec Neo ECO Modular NE1000G'})['specs']['modular'], 'modular')


class StorageCapacityConflictTests(unittest.TestCase):
    def test_a_capacity_the_name_contradicts_becomes_unknown(self):
        conflicting = {'category': 'storage', 'missing_specs': [], 'specs': {'capacity_gb': 2099},
                       'raw_name': 'SanDisk WDS200T4G0E-00CPS0 SSD-massamuisti 500GB M.2 PCI Express 4.0 NVMe'}
        # 1 TB written as 1000 GB in the name and 1024 GB on the data sheet is not a conflict.
        agreeing = {'category': 'storage', 'missing_specs': [], 'specs': {'capacity_gb': 1024},
                    'raw_name': 'Samsung 870 EVO 1000 GB TLC Musta'}
        self.assertEqual(reconcile_storage_capacity([conflicting, agreeing]), 1)
        self.assertIsNone(conflicting['specs']['capacity_gb'])
        self.assertIn('capacity_gb', conflicting['missing_specs'])
        self.assertEqual(agreeing['specs']['capacity_gb'], 1024)


class MultiShopNormalisationTests(unittest.TestCase):
    def test_multiple_shops_and_intraday_price(self):
        with tempfile.TemporaryDirectory() as directory:
            raw = Path(directory) / 'raw'
            raw.mkdir()
            # Deliberately make the older record sort last by filename.
            for filename, shop, timestamp, price in [
                ('a.json', 'Jimms', '2026-11-05T12:00:00+00:00', 100),
                ('z.json', 'Jimms', '2026-11-05T09:00:00+00:00', 200),
                ('b.json', 'Datatronic', '2026-11-05T11:00:00+00:00', 300)]:
                (raw / filename).write_text(json.dumps({'shop': shop, 'category': 'gpu',
                    'fetched_at': timestamp, 'items': [{'name': 'MSI RTX 5070 12GB GDDR7',
                    'url': f'https://{shop.lower()}.fi/product', 'price_cents': price}]}))
            result = subprocess.run([sys.executable, '-m', 'scraper', 'normalise',
                '--raw-dir', str(raw), '--out', str(Path(directory) / 'out')], cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            catalogue = json.loads((Path(directory) / 'out/components.json').read_text())
            self.assertEqual(catalogue['component_count'], 2)
            listings = [listing for component in catalogue['components'] for listing in component['listings']]
            self.assertEqual({x['shop']: x['price_cents'] for x in listings}, {'Jimms': 100, 'Datatronic': 300})
            self.assertIn('Jimms', catalogue['source'])

    def test_new_identifiers_survive_normalisation_with_legacy_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            raw = root / 'raw'
            raw.mkdir()
            records = [
                ('new.json', 2, 'Jimms', 'https://www.jimms.fi/fi/Product/Show/209432/gpu',
                 '209432', 'PRIME-RTX5070-O12G'),
                ('old.json', 1, 'Datatronic', 'https://datatronic.fi/gpu', '168663', None),
                ('legacy.json', None, 'Jimms', 'https://www.jimms.fi/legacy-gpu', 'OLD-SKU', None),
            ]
            for filename, version, shop, url, external_id, sku in records:
                item = {'name': 'MSI RTX 5070 12GB GDDR7', 'url': url,
                        'price_cents': 29999, 'external_id': external_id}
                if sku is not None:
                    item['retailer_sku'] = sku
                payload = {'shop': shop, 'category': 'gpu', 'fetched_at': '2026-11-05T12:00:00+00:00',
                           'items': [item]}
                if version is not None:
                    payload['schema_version'] = version
                (raw / filename).write_text(json.dumps(payload))
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(ComponentNormaliser(raw, root / 'out').run(), 0)
            catalogue = json.loads((root / 'out/components.json').read_text())
            listings = {item['url']: item for component in catalogue['components'] for item in component['listings']}
            for _, _, _, url, external_id, sku in records:
                self.assertEqual(listings[url]['external_id'], external_id)
                self.assertEqual(listings[url].get('retailer_sku'), sku)
            self.assertNotIn('retailer_sku', listings['https://datatronic.fi/gpu'])


class NormaliserConfigurationTests(unittest.TestCase):
    def test_component_parser_configuration_does_not_change_default_parser(self):
        item = {'category': 'gpu', 'raw_name': 'MSI RTX 5070 12GB GDDR7',
                'shop': 'Jimms', 'url': 'https://www.jimms.fi/product',
                'external_id': None, 'price_cents': 29999,
                'fetched_at': '2026-11-05T12:00:00+00:00', 'snapshot_date': '2026-11-05'}
        custom = ComponentNameParser(parsers={'gpu': lambda name: {'custom': 42}},
                                     expected_fields={'gpu': ('custom',)})
        self.assertEqual(custom.parse(item)['specs'], {'custom': 42})
        self.assertEqual(ComponentNameParser().parse(item)['specs']['chipset'], 'RTX 5070')
        self.assertEqual(custom.parse(item)['missing_specs'], [])

    def test_normaliser_can_use_a_report_writer_without_replacing_parsing(self):
        class RecordingWriter:
            def write(self, out_dir, components, *args, **kwargs):
                self.components = components
                return out_dir / 'custom-report.md'

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            raw = root / 'raw'
            raw.mkdir()
            (raw / 'gpu.json').write_text(json.dumps({'shop': 'Jimms', 'category': 'gpu',
                'fetched_at': '2026-11-05T12:00:00+00:00', 'items': [
                    {'name': 'MSI RTX 5070 12GB GDDR7', 'url': 'https://www.jimms.fi/product',
                     'price_cents': 29999}]}))
            writer = RecordingWriter()
            worker = ComponentNormaliser(raw, root / 'out', report_writer=writer)
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(worker.run(), 0)
            payload = json.loads((root / 'out/components.json').read_text())
            self.assertEqual(writer.components, payload['components'])
            self.assertEqual(payload['components'][0]['listings'][0]['shop'], 'Jimms')


def observation(price, timestamp, source='source.json', shop='Jimms'):
    return {'shop': shop, 'url': 'https://shop/product', 'price_cents': price,
            'fetched_at': timestamp, 'snapshot_date': timestamp[:10],
            'external_id': '123', 'retailer_sku': 'SKU',
            'provenance': {'source_file': source, 'run_id': source}}


class ListingPriceTests(unittest.TestCase):
    def test_priced_null_recovered_sequence_for_both_retailers(self):
        for shop in ('Jimms', 'Datatronic'):
            with self.subTest(shop=shop):
                rows = [observation(300, '2026-11-10T10:00:00Z', shop=shop),
                        observation(None, '2026-11-10T11:00:00Z', shop=shop),
                        observation(250, '2026-11-10T12:00:00Z', shop=shop)]
                selector = ListingPriceSelector()
                null = selector.select(rows[:2])
                self.assertIsNone(null['price_cents'])
                self.assertEqual(null['last_known_price_cents'], 300)
                self.assertEqual(null['last_known_price_fetched_at'], rows[0]['fetched_at'])
                recovered = selector.select(rows)
                self.assertEqual(recovered['price_cents'], 250)
                self.assertEqual(recovered['last_known_price_cents'], 250)
                self.assertEqual(recovered['retailer_sku'], 'SKU')

    def test_equal_timestamp_valid_beats_null_and_conflicts_are_order_independent(self):
        timestamp = '2026-11-10T10:00:00Z'
        rows = [observation(None, timestamp, 'null'), observation(300, timestamp, 'priced')]
        for ordered in itertools.permutations(rows):
            self.assertEqual(ListingPriceSelector().select(ordered)['price_cents'], 300)
        rows += [observation(400, timestamp, 'conflict'),
                 observation(200, '2026-11-09T10:00:00Z', 'old')]
        outputs = [ListingPriceSelector().select(ordered) for ordered in itertools.permutations(rows)]
        self.assertTrue(all(output == outputs[0] for output in outputs))
        self.assertEqual(outputs[0]['price_status'], 'conflict')
        self.assertIsNone(outputs[0]['price_cents'])
        self.assertEqual(outputs[0]['last_known_price_cents'], 200)
        self.assertEqual(len(outputs[0]['price_observations']), 3)

    def test_timezones_compare_as_instants_and_cached_reparse_stays_old(self):
        rows = [observation(300, '2026-11-10T12:00:00+03:00', 'z-new-filename'),
                observation(None, '2026-11-10T10:00:00Z', 'a-old-filename')]
        selected = ListingPriceSelector().select(rows)
        self.assertIsNone(selected['price_cents'])
        self.assertEqual(selected['last_known_price_cents'], 300)
        # Equivalent instants must conflict even when their spellings differ.
        rows.append(observation(400, '2026-11-10T09:00:00Z', 'same-instant'))
        selected = ListingPriceSelector().select(rows)
        self.assertIsNone(selected['last_known_price_cents'])

    def test_legacy_missing_times_and_all_null_are_not_given_processing_dates(self):
        row = observation(None, '', 'legacy')
        selected = ListingPriceSelector().select([row])
        self.assertEqual(selected['fetched_at'], '')
        self.assertEqual(selected['price_status'], 'unknown')
        self.assertIsNone(selected['last_known_price_fetched_at'])
        row['snapshot_date'] = '2026-11-09'
        self.assertEqual(ListingPriceSelector().observed_at(row).isoformat(), '2026-11-09T00:00:00+00:00')

    def test_identifier_fallback_preserves_source_evidence(self):
        old = observation(300, '2026-11-09T10:00:00Z', 'old')
        new = observation(None, '2026-11-10T10:00:00Z', 'new')
        new.update(external_id=None, retailer_sku=None)
        selected = ListingPriceSelector().select([old, new])
        self.assertEqual(selected['external_id'], '123')
        self.assertEqual(selected['retailer_sku'], 'SKU')
        self.assertEqual(selected['identifier_sources']['external_id']['provenance']['source_file'], 'old')
        self.assertEqual(selected['provenance']['source_file'], 'new')
        self.assertEqual(selected['last_known_price_source']['provenance']['source_file'], 'old')
        self.assertIsNone(selected['price_observations'][0]['external_id'])

    def test_normaliser_reports_conflicts_and_preserves_raw_provenance(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            raw, out = root / 'raw', root / 'out'
            raw.mkdir()
            for name, price in [('a', 300), ('b', 400)]:
                payload = {'shop': 'Jimms', 'category': 'gpu', 'schema_version': 2,
                    'fetched_at': '2026-11-10T10:00:00Z', 'run_id': name,
                    'source_type': 'category', 'source_url': 'https://shop/gpu',
                    'raw_html': f'raw/html/{name}.html', 'items': [{
                        'name': 'MSI RTX 5070 12GB GDDR7', 'url': 'https://shop/product',
                        'price_cents': price, 'external_id': '123', 'retailer_sku': 'SKU'}]}
                (raw / f'{name}.json').write_text(json.dumps(payload))
            before = {p: p.read_bytes() for p in raw.iterdir()}
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(ComponentNormaliser(raw, out).run(), 0)
            listing = json.loads((out / 'components.json').read_text())['components'][0]['listings'][0]
            self.assertIsNone(listing['price_cents'])
            self.assertEqual({item['provenance']['run_id'] for item in listing['price_observations']}, {'a', 'b'})
            report = '\n'.join(p.read_text() for p in out.glob('*.md'))
            self.assertIn('Price conflicts requiring inspection', report)
            self.assertIn('300 cents', report)
            self.assertIn('400 cents', report)
            self.assertEqual({p: p.read_bytes() for p in raw.iterdir()}, before)


class GpuSpecificationValueTests(unittest.TestCase):
    def resolve(self, field, values):
        return SpecificationValueResolver().resolve('gpu', field, [
            {'value': value, 'shop': f'Shop{index}', 'url': f'https://shop/{index}'}
            for index, value in enumerate(values)])

    def test_equivalent_chipsets_and_connectors_keep_variant_and_count_details(self):
        for field, values, expected in [
            ('graphics_chipset', ['GeForce RTX5070 ti', 'NVIDIA GeForce RTX 5070 Ti'], 'NVIDIA GeForce RTX 5070 Ti'),
            ('graphics_chipset', ['Radeon RX9070 xt', 'AMD Radeon RX 9070 XT'], 'AMD Radeon RX 9070 XT'),
            ('graphics_chipset', ['Arc B580', 'Intel Arc B 580'], 'Intel Arc B580'),
            ('power_connectors', [['1x 16-pin'], ['1 × 16 pin']], ['1 x 16-pin']),
            ('power_connectors', [['1x8-pin', '1 x 8-pin'], ['2x 8-pin']], ['2 x 8-pin']),
        ]:
            with self.subTest(field=field):
                value, evidence, conflict = self.resolve(field, values)
                self.assertFalse(conflict)
                self.assertEqual(value, expected)
                self.assertEqual([item['value'] for item in evidence], values)
                self.assertTrue(all(item['canonical_value'] == expected for item in evidence))
        for field, values in [
            ('graphics_chipset', ['GeForce RTX 5070', 'GeForce RTX 5070 Ti']),
            ('graphics_chipset', ['GeForce RTX 4070 Ti', 'GeForce RTX 4070 Ti SUPER']),
            ('graphics_chipset', ['Radeon RX 7900 XT', 'Radeon RX 7900 XTX']),
            ('power_connectors', [['1x16-pin'], ['2x16-pin']]),
            ('power_connectors', [['1x8-pin'], ['1x6+2-pin']]),
            ('power_connectors', [['16-pin'], ['1x16-pin']]),
        ]:
            with self.subTest(values=values):
                value, _, conflict = self.resolve(field, values)
                self.assertTrue(conflict)
                self.assertIsNone(value)

    def test_pcie_missing_details_can_be_enriched_but_never_discarded(self):
        for values, expected in [
            (['PCI-E 5.0', 'PCI Express x16 5.0', 'PCI Express 5.0'], 'PCI Express 5.0 x16'),
            (['PCIe x8', 'PCI Express 4 x8'], 'PCI Express 4.0 x8'),
            (['PCIe', 'PCI Express'], 'PCI Express'),
        ]:
            for ordered in itertools.permutations(values):
                value, evidence, conflict = self.resolve('interface', ordered)
                self.assertFalse(conflict)
                self.assertEqual(value, expected)
                self.assertCountEqual([item['value'] for item in evidence], list(ordered))
        for values in (['PCI Express 4.0', 'PCI Express 5.0'],
                       ['PCI Express 5.0 x8', 'PCI Express 5.0 x16'],
                       ['PCI Express 5.0 x16', 'PCI Express 5.0 x16 (x8)']):
            value, _, conflict = self.resolve('interface', values)
            self.assertTrue(conflict)
            self.assertIsNone(value)

    def test_unknown_wording_and_non_gpu_fields_keep_existing_exact_comparison(self):
        resolver = SpecificationValueResolver()
        for category, field, value in [('gpu', 'graphics_chipset', 'NVIDIA RTX PRO 6000 Blackwell'),
                                       ('gpu', 'interface', 'PCI Express 5.0 / 4.0'),
                                       ('gpu', 'power_connectors', ['12VHPWR']),
                                       ('storage', 'interface', 'PCI-E 5.0'),
                                       ('cpu', 'graphics_chipset', 'GeForce RTX5070 ti')]:
            self.assertEqual(resolver.canonical(category, field, value), value)
        original = [{'value': 'PCI-E 5.0'}, {'value': 'PCI Express 5.0'}]
        value, evidence, conflict = resolver.resolve('storage', 'interface', original)
        self.assertTrue(conflict)
        self.assertIsNone(value)
        self.assertCountEqual(evidence, original)

    def test_normaliser_retains_raw_and_canonical_provenance_without_rewriting_store(self):
        published = [
            ('Jimms', 'NVIDIA GeForce RTX 5070 Ti', 'PCI-E 5.0', ['1 x 16-pin']),
            ('Datatronic', 'GeForce RTX 5070 Ti', 'PCI Express x16 5.0', ['1x 16-pin']),
            ('Proshop', 'NVIDIA GeForce RTX 5070 Ti', 'PCI Express 5.0', None)]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'specs.json'
            listings, items = [], {}
            for shop, chipset, interface, connectors in published:
                url = f'https://{shop.lower()}/gpu'
                listings.append({'shop': shop, 'url': url})
                items[url] = {'shop': shop, 'category': 'gpu', 'status': 'ok',
                              'raw_html': f'raw/html/{shop}.html', 'fetched_at': '2026-11-12',
                              'specs': {'graphics_chipset': chipset, 'interface': interface,
                                        'power_connectors': connectors}}
            path.write_text(json.dumps({'items': items}))
            original = path.read_bytes()
            outputs = []
            for ordered in itertools.permutations(listings):
                component = {'category': 'gpu', 'specs': {}, 'missing_specs': [], 'listings': list(ordered)}
                merge_product_specs([component], path)
                self.assertEqual(component['specs'], {'graphics_chipset': 'NVIDIA GeForce RTX 5070 Ti',
                    'interface': 'PCI Express 5.0 x16', 'power_connectors': ['1 x 16-pin']})
                self.assertFalse(component.get('spec_conflicts'))
                observations = component['spec_observations']['interface']
                self.assertEqual({item['value'] for item in observations}, {row[2] for row in published})
                self.assertTrue(all(item['raw_html'] and item['url'] and item['fetched_at'] for item in observations))
                outputs.append(component['spec_observations'])
            self.assertTrue(all(output == outputs[0] for output in outputs))
            self.assertEqual(path.read_bytes(), original)
            # A new explicit generation conflict remains null, with both values.
            items[listings[0]['url']]['specs']['interface'] = 'PCI Express 4.0 x16'
            path.write_text(json.dumps({'items': items}))
            merge_product_specs([component], path)
            self.assertIsNone(component['specs']['interface'])
            self.assertEqual(len(component['spec_conflicts']['interface']), 3)
            self.assertTrue(all('canonical_value' in item for item in component['spec_conflicts']['interface']))


class PriceWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.context = contextlib.ExitStack()
        self.addCleanup(self.context.close)
        self.context.enter_context(contextlib.redirect_stdout(io.StringIO()))
        self.context.enter_context(contextlib.redirect_stderr(io.StringIO()))
        self.context.enter_context(patch('requests.Session.get', side_effect=AssertionError('live request forbidden')))

    def test_collection_null_retry_and_cached_reparse_for_both_retailers(self):
        for adapter in (JimmsAdapter(), DatatronicAdapter()):
            with self.subTest(shop=adapter.config.key), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                raw, out = root / 'raw', root / 'normalised'
                category, product = adapter.page_url('gpu', 1), product_url(adapter)
                def cache(url, html, timestamp):
                    path = raw / 'html' / adapter.config.key / date.today().isoformat() / (
                        hashlib.sha256(url.encode()).hexdigest() + '.html')
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text(html)
                    os.utime(path, (timestamp, timestamp))
                def collect():
                    return main(['collect', '--shop', adapter.config.key, '--category', 'gpu',
                                 '--data-dir', str(root), '--offline'])
                def normalise():
                    self.assertEqual(main(['normalise', '--raw-dir', str(raw), '--out', str(out)]), 0)
                    return json.loads((out / 'components.json').read_text())['components'][0]['listings'][0]
                def originals():
                    return {p: p.read_bytes() for p in raw.glob('*.json')}
                cache(category, listing(adapter), 1700000000)
                self.assertEqual(collect(), 0)
                self.assertEqual(normalise()['price_cents'], 29999)
                original = originals()
                cache(category, listing(adapter, price=None), 1700003600)
                if adapter.config.capabilities.product_prices:
                    cache(product, product_page(price=None), 1700003600)
                self.assertEqual(collect(), 1)
                unknown = normalise()
                self.assertIsNone(unknown['price_cents'])
                self.assertEqual(unknown['last_known_price_cents'], 29999)
                self.assertEqual(unknown['last_known_price_fetched_at'], '2023-11-14T22:13:20+00:00')
                before_retry = originals()
                cache(product if adapter.config.capabilities.product_prices else category,
                      product_page('249.99') if adapter.config.capabilities.product_prices else listing(adapter, '249,99 €'),
                      1700007200)
                self.assertEqual(main(['retry', '--shop', adapter.config.key, '--data-dir', str(root), '--offline']), 0)
                recovered = normalise()
                self.assertEqual(recovered['price_cents'], 24999)
                self.assertEqual(recovered['fetched_at'], '2023-11-15T00:13:20+00:00')
                self.assertEqual(recovered['external_id'], '123')
                if adapter.config.key == 'jimms':
                    self.assertEqual(recovered['retailer_sku'], 'SKU-123')
                pending = json.loads((root / 'pending/collection.json').read_text())
                entry = next(iter(pending['entries'].values()))
                self.assertEqual(entry['status'], 'resolved')
                self.assertEqual(recovered['provenance']['run_id'], entry['resolved_run_id'])
                # Reprocessing older cached HTML does not become a new source time.
                cache(category, listing(adapter), 1700000000)
                self.assertEqual(collect(), 0)
                self.assertEqual(normalise()['price_cents'], 24999)
                for path, content in {**original, **before_retry}.items():
                    self.assertEqual(path.read_bytes(), content)
                target = root / 'web/components.json'
                self.assertEqual(main(['export', '--source', str(out / 'components.json'), '--target', str(target)]), 0)
                # Slimmed, minified deployment copy: exactly what the exporter would write.
                self.assertEqual(target.read_bytes(), render(json.loads((out / 'components.json').read_text())))

    def test_legacy_and_versioned_ties_are_reported_without_cross_shop_history(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            raw, out = root / 'raw', root / 'out'
            raw.mkdir()
            for filename, version, shop, price, timestamp in [
                ('legacy', None, 'Jimms', 100, '2026-11-09'),
                ('v1', 1, 'Jimms', 200, '2026-11-10T12:00:00+02:00'),
                ('v2', 2, 'Jimms', 300, '2026-11-10T10:00:00Z'),
                ('null', 2, 'Jimms', None, '2026-11-10T10:00:00Z'),
                ('datatronic', 2, 'Datatronic', None, '2026-11-10T10:00:00Z')]:
                payload = {'shop': shop, 'category': 'gpu', 'fetched_at': timestamp, 'items': [{
                    'name': 'MSI RTX 5070 12GB GDDR7', 'url': 'https://shop/product',
                    'external_id': shop, 'price_cents': price}]}
                if version is not None:
                    payload['schema_version'] = version
                (raw / f'{filename}.json').write_text(json.dumps(payload))
            self.assertEqual(main(['normalise', '--raw-dir', str(raw), '--out', str(out)]), 0)
            listings = {item['shop']: item for component in json.loads((out / 'components.json').read_text())['components'] for item in component['listings']}
            self.assertEqual(listings['Jimms']['price_status'], 'conflict')
            self.assertIsNone(listings['Jimms']['price_cents'])
            self.assertEqual(listings['Jimms']['last_known_price_cents'], 100)
            self.assertIsNone(listings['Datatronic']['last_known_price_cents'])
            report = '\n'.join(path.read_text() for path in out.glob('*.md'))
            self.assertIn('Price conflicts requiring inspection', report)


if __name__ == '__main__':
    unittest.main()
