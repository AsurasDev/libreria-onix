import json,sys,unittest
from types import ModuleType,SimpleNamespace
from unittest.mock import Mock,patch
from urllib.parse import urlparse,parse_qs
from pending_books import ensure_pending,sync_pending,lookup

class API:
    def __init__(self,books=()):self.books={x:{'id':x,'isbn13':x,'title':'Curated title'} for x in books};self.pending={};self.writes=0;self.fail_after=False
    def call(self,path,method='GET',data=None):
        if method=='POST':
            self.writes+=1
            for row in data:
                if row['isbn13'] in self.pending:raise RuntimeError('Unique ISBN')
                self.pending[row['isbn13']]={'id':row['isbn13'],**row}
            if self.fail_after: self.fail_after=False;raise RuntimeError('Response lost')
            return {'data':data}
        ids=json.loads(parse_qs(urlparse(path).query)['filter'][0])['isbn13']['_in']
        source=self.books if '/books?' in path else self.pending
        return {'data':[v for k,v in source.items() if k in ids]}

def offer(isbn='9788433980830',publisher='ANAGRAMA'):
    return {'isbn':isbn,'supplier':'Celesa','item_code':isbn,'last_import':'batch','source_metadata':json.dumps({'EDITORIAL':publisher})}

class PendingTests(unittest.TestCase):
    def test_new_and_repeat(self):
        a=API();ensure_pending(a,[offer()]);ensure_pending(a,[offer()]);self.assertEqual(a.writes,1);self.assertEqual(a.pending['9788433980830']['publisher'],'ANAGRAMA')
    def test_asteroide_title_is_preserved_for_exact_isbn_scrape(self):
        a=API();row=offer(publisher='LIBROS DEL ASTEROIDE');row['source_metadata']=json.dumps({'EDITORIAL':'LIBROS DEL ASTEROIDE','DESCRIPCION':'PUNTO DE ARAÑA'})
        ensure_pending(a,[row]);self.assertEqual(a.pending[row['isbn']]['source_title'],'PUNTO DE ARAÑA')
    def test_loaded_book_omitted(self):
        a=API(['9788433980830']);r=ensure_pending(a,[offer()]);self.assertEqual(a.writes,0);self.assertEqual(r['9788433980830'],'Ya existe en catálogo')
    def test_two_suppliers_same_isbn(self):
        a=API();b=offer();b['supplier']='Otro';ensure_pending(a,[offer(),b]);self.assertEqual(len(a.pending),1)
    def test_response_lost_retry(self):
        a=API();a.fail_after=True
        with self.assertRaises(RuntimeError):ensure_pending(a,[offer()])
        ensure_pending(a,[offer()]);self.assertEqual(a.writes,1)
    def test_empty_canonical_draft_is_not_omitted(self):
        a=API(['9788433980830']);a.books['9788433980830']['title']=None
        ensure_pending(a,[offer()]);self.assertEqual(a.writes,1)
    def test_supplier_metadata_preserves_date_and_isbn(self):
        a=API();row=offer(publisher='IMPEDIMENTA');source={'EAN':row['isbn']+'\u00a0','EDITORIAL':'IMPEDIMENTA','FECHA_EDICION':'04-03-2019'}
        row['source_metadata']=json.dumps(source);ensure_pending(a,[row])
        self.assertEqual(a.pending[row['isbn']]['source_metadata'],source)
    def test_invalid_isbn_no_write(self):
        a=API()
        with self.assertRaises(ValueError):ensure_pending(a,[offer('9788433980831')])
        self.assertEqual(a.writes,0)
    def test_does_not_overwrite_existing_editorial(self):
        a=API();ensure_pending(a,[offer()]);ensure_pending(a,[offer(publisher='OTHER')]);self.assertEqual(a.pending['9788433980830']['publisher'],'ANAGRAMA')
    def test_empty_lookup_and_sync_schema_or_queue_outcomes(self):
        api=API();self.assertEqual(lookup(api,'books',[]),{});self.assertEqual(ensure_pending(api,[]),{})
        frappe=ModuleType('frappe');frappe.db=Mock();frappe.get_meta=Mock();frappe.get_all=Mock()
        with patch.dict(sys.modules,{'frappe':frappe}):
            frappe.db.exists.return_value=False
            self.assertEqual(sync_pending(api),0);frappe.get_meta.assert_not_called()
            frappe.db.exists.return_value=True;frappe.get_meta.return_value=SimpleNamespace(has_field=lambda name:False)
            self.assertEqual(sync_pending(api),0)
            frappe.get_meta.return_value=SimpleNamespace(has_field=lambda name:True);frappe.get_all.return_value=[]
            self.assertEqual(sync_pending(api),0)
            class Row(dict):
                __getattr__=dict.__getitem__
            row=Row(offer());row['name']='OFFER-1'
            frappe.get_all.return_value=[row]
            self.assertEqual(sync_pending(api),1)
            frappe.db.set_value.assert_called_once();frappe.db.commit.assert_called_once()
if __name__=='__main__':unittest.main()
