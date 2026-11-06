import unittest
from enrichment.onix import write_onix
from test_enrichment import FakeAPI
import test_enrichment

class PublisherLogo(unittest.TestCase):
    def test_shared_logo_preserves_manual_selection(self):
        api=FakeAPI()
        imports=[]
        def logo(url,name):
            imports.append(url)
            return {'id':'official-logo'}
        api.import_logo=logo
        data=test_enrichment.Tests().data()
        data['publisher_logo_url']='https://www.anagrama-ed.es/img/logo.png'
        write_onix(api,data)
        org=api.data['organizations'][0]
        self.assertEqual(org['logo_file'],'official-logo')
        org['logo_file']='curated-logo'
        write_onix(api,data)
        self.assertEqual(org['logo_file'],'curated-logo')
        self.assertEqual(len(imports),1)
