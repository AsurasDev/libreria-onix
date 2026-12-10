"""Receipt invariants independent of service credentials."""
import base64
import importlib
import io
import csv
import unittest

from bookstore_imports.celesa_intake import (decode_csv, partition_csv, destination_profiles, application_key)
from bookstore_imports.parser import HEADERS


def source(*publishers):
    stream = io.StringIO(newline='')
    writer = csv.writer(stream, delimiter=';')
    writer.writerow(HEADERS)
    for i, publisher in enumerate(publishers):
        values = dict.fromkeys(HEADERS, '')
        values.update(EAN=('9788433980830' if i == 0 else '9788433980847'), DESCRIPCION='Título; con separador', EDITORIAL=publisher,
                      **{'PRECIO NETO': '10,00', 'PRECIO S/IVA': '20,00'})
        writer.writerow([values[key] for key in HEADERS])
    return stream.getvalue().encode('cp1252')


class IntakeTests(unittest.TestCase):
    def test_partition_verifies_n8n_and_retains_quoted_values(self):
        groups = partition_csv(source('Ábada', 'Trotta'), ['ABADA', 'TROTTA'])
        self.assertEqual(set(groups), {'ABADA', 'TROTTA'})
        for group in groups.values():
            self.assertEqual(group['analysis']['valid_count'], 1)
            self.assertEqual(group['analysis']['rows'][0]['title'], 'Título; con separador')

    def test_mismatches_and_empty_editorial_block(self):
        for value in ([], ['TROTTA'], ['ABADA', 'TROTTA', 'OTRA'], 'ABADA'):
            with self.subTest(value=value), self.assertRaises(ValueError):
                partition_csv(source('Abada', 'Trotta'), value)
        with self.assertRaisesRegex(ValueError, 'Editorial vacía'):
            partition_csv(source(''), [''])

    def test_legacy_derivative_preserves_spanish_cells_as_utf8(self):
        from bookstore_imports.parser import parse
        legacy = source('Trotta').replace('Título; con separador'.encode('cp1252'),
                                         'Niñez; PIÑERO, ANTONIO'.encode('cp1252'))
        utf8 = legacy.decode('cp1252').encode('utf-8')
        expected = list(csv.reader(io.StringIO(legacy.decode('cp1252')), delimiter=';'))
        for original in (legacy, utf8, b'\xef\xbb\xbf' + utf8):
            with self.subTest(original_encoding=parse(original)['encoding']):
                derived = partition_csv(original, ['TROTTA'])['TROTTA']['content']
                self.assertEqual(list(csv.reader(io.StringIO(derived.decode('utf-8')), delimiter=';')), expected)
                self.assertEqual(parse(derived)['rows'], parse(original)['rows'])

    def test_bad_isbn_remains_a_row_error(self):
        data = source('Abada').replace(b'9788433980830', b'123')
        self.assertEqual(partition_csv(data, ['Abada'])['ABADA']['analysis']['error_count'], 1)
        mixed=source('Abada','Trotta').replace(b'9788433980847',b'123')
        self.assertEqual(partition_csv(mixed,['Abada','Trotta'])['TROTTA']['analysis']['issues'][0]['line'],3)
        multiline=mixed.replace('Título; con separador'.encode('cp1252'),b'Titulo\ncon salto')
        self.assertEqual(partition_csv(multiline,['Abada','Trotta'])['TROTTA']['analysis']['issues'][0]['line'],5)

    def test_mixed_rows_and_cross_publisher_duplicates_are_isolated(self):
        data=source('Abada','Trotta').replace(b'9788433980847',b'9788433980830')
        groups=partition_csv(data,['Abada','Trotta'])
        self.assertEqual(sum(g['analysis']['valid_count'] for g in groups.values()),0)
        self.assertEqual(sum(g['analysis']['error_count'] for g in groups.values()),2)
        data=source('Abada','Abada').replace(b'10,00;20,00',b'bad;20,00',1)
        group=partition_csv(data,['Abada'])['ABADA']
        self.assertEqual(group['analysis']['valid_count'],1)
        self.assertEqual(group['analysis']['issues'][0]['line'],2)
        self.assertEqual(group['present_isbns'],{'9788433980830','9788433980847'})
        self.assertNotIn(b'bad;',group['content'])
        with self.assertRaisesRegex(ValueError,'columnas incompletas'):
            partition_csv(source('Abada')+b'bad;columns\n',['Abada'])

    def test_destinations_never_default_or_create_used_copies(self):
        for rows in ([], [{'bookstore_id':'segundazo-libros'}],
                     [{'bookstore_id':'literaria'}, {'bookstore_id':'literaria'}]):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                destination_profiles({'destinations':rows})
        rows = [{'bookstore_id':'literaria'}, {'bookstore_id':'filosofica'}]
        self.assertEqual(destination_profiles({'destinations':rows}), rows)
        with self.assertRaisesRegex(ValueError, 'exclusiva'):
            destination_profiles({'destinations':rows, 'exclusive_bookstore_id':'filosofica'})

    def test_integrity_and_idempotency_are_scoped_per_destination(self):
        data = source('Abada')
        self.assertEqual(decode_csv(base64.b64encode(data).decode()), data)
        with self.assertRaises(ValueError):
            decode_csv('???')
        key = application_key(data, 'ABADA', 'filosofica')
        self.assertEqual(key, application_key(data, 'ABADA', 'filosofica'))
        self.assertNotEqual(key, application_key(data, 'ABADA', 'literaria'))
        self.assertNotEqual(key, application_key(source('Trotta'), 'TROTTA', 'filosofica'))


class ReceiptServiceTests(unittest.TestCase):
    def setUp(self):
        import sys
        from types import ModuleType, SimpleNamespace
        from unittest.mock import Mock, patch
        self.api = importlib.import_module('bookstore_imports.celesa_intake')
        self.D = type('Document', (dict,), {
            '__getattr__': lambda doc, key: doc.get(key),
            '__setattr__': lambda doc, key, value: doc.__setitem__(key, value),
            'check_permission': lambda doc, *_: None,
            'reload': lambda doc: None,
            'insert': lambda doc: doc,
            'db_set': lambda doc, key, value=None: doc.update(key if isinstance(key,dict) else {key:value}),
        })
        self.receipt = self.D(name='CELESA-REC-00001', status='Pendiente',source_file='/private/files/a.csv',owner='manager',source_hash=None,attempts=0)
        self.file = self.D(file_name='a.csv',get_content=lambda **_:source('Abada'))
        self.frappe = ModuleType('frappe')
        self.frappe.get_doc = Mock(side_effect=lambda kind, name=None:self.receipt if kind == 'Celesa Receipt' else self.file)
        self.frappe.get_all = Mock(return_value=['file'])
        self.frappe.db = Mock()
        self.frappe.cache = SimpleNamespace(lock=Mock(return_value=__import__('contextlib').nullcontext()))
        self.frappe.conf = {'celesa_intake_webhook_url':'http://n8n:5678/webhook/celesa-intake-v1','celesa_intake_webhook_token':'qa-only'}
        self.frappe.set_user = Mock()
        self.frappe.enqueue = Mock()
        self.frappe.throw = Mock(side_effect=ValueError('Estado protegido'))
        self.native = ModuleType('bookstore_imports.api')
        self.native.authorize = Mock()
        self.native.analyze = Mock()
        self.native.apply_import = Mock()
        self.files = ModuleType('frappe.utils.file_manager')
        self.files.save_file = Mock()
        self.patch = patch.dict(sys.modules, {'frappe':self.frappe,'bookstore_imports.api':self.native,
                                             'frappe.utils.file_manager':self.files})
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def test_original_requires_owned_attachment_and_csv(self):
        self.assertEqual(self.api.receipt_bytes(self.receipt), source('Abada'))
        self.frappe.get_all.return_value=['duplicate-file-1','duplicate-file-2']
        self.assertEqual(self.api.receipt_bytes(self.receipt), source('Abada'))
        self.file.get_content = lambda **_:'original'
        self.assertEqual(self.api.receipt_bytes(self.receipt),b'original')
        self.file.file_name = 'a.exe'
        with self.assertRaises(ValueError):self.api.receipt_bytes(self.receipt)
        self.frappe.get_all.return_value = []
        with self.assertRaises(ValueError):self.api.receipt_bytes(self.receipt)

    def test_dispatch_preserves_hash_and_reports_transient_errors(self):
        from unittest.mock import patch, Mock
        import requests
        with patch('requests.post', return_value=Mock()) as post:
            self.api.dispatch(self.receipt.name,'manager')
            payload = post.call_args.kwargs['json']
            self.assertEqual(decode_csv(payload['csv_base64']), source('Abada'))
            self.assertEqual(self.receipt.source_hash,payload['sha256'])
            self.assertFalse(post.call_args.kwargs['allow_redirects'])
        with patch('requests.post',side_effect=requests.Timeout):
            self.api.dispatch(self.receipt.name,'manager')
        self.frappe.db.set_value.assert_called()
        self.assertNotIn('qa-only',str(self.frappe.db.set_value.call_args))
        self.receipt.source_hash = 'other'
        with patch('requests.post') as post:
            self.api.dispatch(self.receipt.name,'manager')
            post.assert_not_called()
        self.assertEqual(self.frappe.db.set_value.call_args.args[2]['status'],'Bloqueado')

    def test_missing_configuration_blocks_and_terminal_receipts_are_not_dispatched(self):
        from unittest.mock import patch
        self.frappe.conf = {}
        with patch('requests.post') as post:
            self.api.dispatch(self.receipt.name,'manager')
            post.assert_not_called()
        self.assertEqual(self.frappe.db.set_value.call_args.args[2]['status'],'Bloqueado')
        self.receipt.status='Aplicado'
        self.receipt.result_json='{"verification":{"status":"confirmed"}}'
        with patch('requests.post') as post:
            self.api.dispatch(self.receipt.name,'manager')
            post.assert_not_called()

    def test_durable_queue_and_explicit_retry(self):
        self.api.queue_receipt(self.receipt)
        self.assertTrue(self.frappe.enqueue.call_args.kwargs['enqueue_after_commit'])
        self.receipt.status='Aplicando'
        self.frappe.enqueue.reset_mock()
        self.api.queue_receipt(self.receipt)
        self.frappe.enqueue.assert_not_called()
        self.frappe.get_all.return_value=[self.receipt]
        self.api.dispatch_pending()
        self.frappe.enqueue.assert_called_once()
        self.receipt.status='Bloqueado'
        self.assertEqual(self.api.retry(self.receipt.name),{'status':'Pendiente'})
        self.assertEqual(self.api.retry(self.receipt.name),{'status':'Pendiente'})

    def test_recovery_scans_past_completed_receipts_and_bounds_actual_enqueues(self):
        import json
        done=self.D(name='done',owner='manager',source_file='/file',status='Aplicado',result_json=json.dumps({'verification':{'status':'confirmed'}}))
        empty=self.D(source_file=None)
        self.frappe.get_all.return_value=[done]*25+[empty]+[self.receipt]*21
        self.api.dispatch_pending()
        self.assertEqual(self.frappe.enqueue.call_count,20)
        self.assertEqual(self.frappe.get_all.call_args.kwargs['limit_page_length'],0)

    def test_resolver_detects_alias_conflicts_and_missing_destinations(self):
        from unittest.mock import Mock
        one = self.D(name='ABADA',publisher_name='Abada',aliases='Abada Editores')
        self.frappe.get_all.return_value=[one]
        one.destinations=[self.D(bookstore_id='filosofica')]
        self.frappe.get_doc=Mock(return_value=one)
        self.assertIs(self.api.resolve_publisher('Ábada Editores'),one)
        self.frappe.get_all.return_value=[one,one]
        with self.assertRaises(ValueError):self.api.resolve_publisher('Abada')
        self.frappe.get_all.return_value=[]
        with self.assertRaises(ValueError):self.api.resolve_publisher('Desconocida')

    def test_new_receipt_cannot_forge_a_success(self):
        self.receipt.get_doc_before_save=lambda:None
        self.receipt.status='Aplicado'
        self.api.validate_receipt(self.receipt)
        self.assertEqual(self.receipt.status,'Pendiente')
        old=self.D(self.receipt)
        self.receipt.get_doc_before_save=lambda:old
        self.receipt.status='Aplicado'
        with self.assertRaises(ValueError):self.api.validate_receipt(self.receipt)

    def test_bad_identification_and_row_errors_do_not_create_imports(self):
        import hashlib
        from unittest.mock import patch
        self.receipt.source_hash=hashlib.sha256(source('Abada')).hexdigest()
        with patch.object(self.api,'resolve_publisher') as resolve:
            with self.assertRaises(ValueError):
                self.api._process_receipt(self.receipt.name,['Trotta'],self.receipt.source_hash)
            resolve.assert_not_called()
        self.file.get_content=lambda **_:source('Abada').replace(b'9788433980830',b'123')
        self.receipt.source_hash=hashlib.sha256(self.file.get_content()).hexdigest()
        result=self.api._process_receipt(self.receipt.name,['Abada'],self.receipt.source_hash)
        self.assertEqual(result['status'],'Bloqueado')
        self.native.analyze.assert_not_called()
        self.native.apply_import.assert_not_called()

    def test_native_batches_are_reused_and_queued_once_per_destination(self):
        from unittest.mock import Mock, patch
        import hashlib
        self.receipt.source_hash=hashlib.sha256(source('Abada')).hexdigest()
        profiles=[self.D(bookstore_id='literaria'),self.D(bookstore_id='filosofica')]
        publisher=self.D(name='ABADA',destinations=profiles)
        batches={}
        counter=[0]
        def get_doc(kind, name=None):
            if kind == 'Celesa Receipt':return self.receipt
            if kind == 'File':return self.file
            if kind == 'Celesa Import':return batches[name]
            counter[0]+=1
            doc=self.D(kind)
            doc.update(name='IMP-'+str(counter[0]),status='Borrador')
            batches[doc.name]=doc
            return doc
        self.frappe.get_doc=Mock(side_effect=get_doc)
        def find(kind, filters, field):
            return next((b.name for b in batches.values() if b.intake_key==filters['intake_key']),None)
        self.frappe.db.get_value.side_effect=find
        self.files.save_file.return_value=self.D(file_url='/private/files/derived.csv')
        self.native.apply_import.side_effect=lambda name:batches[name].update(status='En cola')
        with patch.object(self.api,'resolve_publisher',return_value=publisher), patch.object(self.api,'reconcile_availability', side_effect=lambda doc,groups,plans,result:doc.db_set({'status':'Aplicado','result_json':__import__('json').dumps(result)})):
            result=self.api._process_receipt(self.receipt.name,['Abada'],self.receipt.source_hash)
            self.assertEqual(result['status'],'Aplicando')
            self.assertEqual(len(batches),2)
            self.assertEqual(self.native.apply_import.call_count,2)
            self.api._process_receipt(self.receipt.name,'["Abada"]',self.receipt.source_hash)
            self.assertEqual(self.native.apply_import.call_count,2)
            for batch in batches.values():batch.status='Importado'
            result=self.api._process_receipt(self.receipt.name,['Abada'],self.receipt.source_hash)
            self.assertEqual(result['status'],'Aplicado')
            self.assertEqual(self.api._process_receipt(self.receipt.name,['Abada'],self.receipt.source_hash),result)
            self.assertFalse(any(b.complete_catalog for b in batches.values()))

    def test_mixed_rows_apply_accepted_and_keep_original_rejections(self):
        import hashlib
        from unittest.mock import Mock, patch
        data=source('Abada','Abada').replace(b'9788433980847',b'bad-isbn')
        self.file.get_content=lambda **_:data
        self.receipt.source_hash=hashlib.sha256(data).hexdigest()
        profile=self.D(bookstore_id='filosofica')
        publisher=self.D(name='ABADA',destinations=[profile])
        batch=self.D(name='IMP-1',status='En cola')
        self.frappe.db.get_value.return_value=None
        self.frappe.get_doc=Mock(side_effect=lambda kind,name=None:self.receipt if kind=='Celesa Receipt' else self.file if kind=='File' else batch)
        self.files.save_file.return_value=self.D(file_url='/private/files/accepted.csv')
        with patch.object(self.api,'resolve_publisher',return_value=publisher):
            result=self.api._process_receipt(self.receipt.name,['Abada'],self.receipt.source_hash)
        self.assertEqual(result['status'],'Aplicando')
        self.assertEqual(result['counts'],{'received_rows':2,'valid_rows':1,'rejected_rows':1})
        self.assertEqual(result['issues'][0]['isbn_original'],'bad-isbn')
        self.assertEqual(result['issues'][0]['line'],3)
        accepted=self.files.save_file.call_args.args[1]
        self.assertNotIn(b'bad-isbn',accepted)
        self.assertEqual(partition_csv(accepted,['Abada'])['ABADA']['analysis']['valid_count'],1)

    def test_snapshot_withdraws_only_missing_scoped_offers_and_reuses_original(self):
        from unittest.mock import Mock, patch
        import json
        publisher=self.D(name='ABADA',publisher_name='Abada',aliases='Abada Editores')
        profile=self.D(bookstore_id='filosofica')
        included='9788433980830'; rejected_present='9788433980847'; missing='9788433977366'
        offer=self.D(name='offer',isbn=missing,item_code='filosofica-'+missing,availability='Disponible')
        self.frappe.get_all.side_effect=lambda kind,**_: [] if kind=='Celesa Receipt' else [offer,self.D(isbn=rejected_present,availability='Disponible')]
        self.frappe.get_doc=Mock(return_value=self.D(name='IMP-1'))
        groups={'ABADA':{'present_isbns':{included}},'ABADA EDITORES':{'present_isbns':{rejected_present}}}
        result={'batches':[{'publisher':'ABADA','bookstore_id':'filosofica','import':'IMP-1'}],'availability_policy':'full'}
        plans=[('ABADA',{},publisher,profile)]*2
        with patch('bookstore_imports.catalog.withdraw') as withdraw, patch.object(self.api,'verification_cases',return_value=[]):
            self.api.reconcile_availability(self.receipt,groups,plans,result)
            withdraw.assert_called_once()
            self.assertEqual(withdraw.call_args.args[0].name,'IMP-1')
            self.assertEqual(result['withdrawn_offers'],1)
            self.assertEqual(result['withdrawals'][0]['isbn'],missing)
            filters=self.frappe.get_all.call_args.kwargs['filters']
            self.assertEqual(filters['supplier'],'Celesa');self.assertEqual(filters['bookstore_id'],'filosofica')
            self.assertEqual(filters['publisher_key'],['in',['ABADA','ABADA EDITORES']])
            self.assertEqual(self.receipt.status,'Aplicado')
            self.frappe.db.commit.assert_called_once()
            withdraw.reset_mock()
            self.frappe.get_all.side_effect=None
            self.frappe.get_all.return_value=[self.D(name='PRIOR',result_json=json.dumps({'availability_policy':'full','batches':result['batches']}))]
            self.api.reconcile_availability(self.receipt,groups,plans,result)
            withdraw.assert_not_called()
            self.assertEqual(result['availability_reused_from'],'PRIOR')

    def test_immutable_file_and_identification_hash(self):
        from unittest.mock import patch
        old=self.D(source_hash='hash',source_file='/original')
        self.receipt.get_doc_before_save=lambda:old
        with self.assertRaises(ValueError):self.api.validate_receipt(self.receipt)
        with self.assertRaises(ValueError):self.api._process_receipt(self.receipt.name,[], 'wrong')
        self.receipt.source_file=None
        with patch('requests.post') as post:
            self.api.dispatch(self.receipt.name,'manager')
            post.assert_not_called()

    def test_verification_report_is_bound_to_receipt_and_expires_without_claiming_publication(self):
        import json
        from unittest.mock import patch
        self.receipt.status='Aplicado'
        self.receipt.result_json=json.dumps({'batches':[], 'verification_started_at_epoch':1})
        case={'isbn':'9788433980830','bookstore_id':'filosofica','review_key':'current'}
        with patch.object(self.api,'verification_cases',return_value=[case]):
            for report in [None,[1],[],[{**case,'bookstore_id':'literaria','status':'confirmed'}],[{**case,'status':'invented'}]]:
                with self.assertRaises(ValueError):self.api.record_verification(self.receipt.name,report)
            with self.assertRaises(ValueError):
                self.api.record_verification(self.receipt.name,[{**case,'review_key':'stale','status':'confirmed'}])
            result=self.api.record_verification(self.receipt.name,[{**case,'status':'pending'}])
            self.assertEqual(result['verification']['status'],'expired')
            self.assertIn('Muestra',result['verification']['scope'])
            result=self.api.record_verification(self.receipt.name,[{**case,'status':'confirmed'}])
            self.assertEqual(result['verification']['status'],'confirmed')
            self.receipt.result_json=json.dumps({'batches':[]})
            result=self.api.record_verification(self.receipt.name,json.dumps([{**case,'status':'pending'}]))
            self.assertEqual(result['verification']['status'],'pending')
        self.receipt.status='Aplicando'
        with self.assertRaises(ValueError):self.api.record_verification(self.receipt.name,[])

    def test_verification_cases_use_current_approved_source_not_stale_item_price(self):
        import json
        from unittest.mock import Mock
        from types import SimpleNamespace
        batch=self.D(preview_json=json.dumps({'rows':[{'isbn':'9788433980830','item_code':'custom'}]*4}))
        item=self.D(name='custom',custom_commerce_enabled=1,custom_daily_import_price=1,custom_commerce_lead_days=15,
                    custom_pvp_eur=20,custom_import_cop=5000,custom_import_eur=0)
        self.frappe.get_doc=Mock(side_effect=lambda kind,name:batch if kind=='Celesa Import' else item)
        self.frappe.utils=SimpleNamespace(nowdate=lambda:'2026-12-09',date_diff=lambda *args:0)
        self.frappe.get_all.side_effect=lambda kind,**kwargs:([self.D(eur_cop=4400,run_date='2026-12-09')]
            if kind=='Book Daily FX' else [self.D(price_list_rate=50000)])
        cases=self.api.verification_cases([{'status':'En cola'}, {'status':'Importado','import':'i','bookstore_id':'literaria'}])
        self.assertEqual(len(cases),1)
        self.assertEqual(cases[0]['expected_price_cop'],93000)
        self.assertEqual(cases[0]['expected_lead_days'],15)
        self.assertTrue(cases[0]['expected_public'])
        item.custom_pvp_eur=22
        self.assertEqual(self.api.expected_sale_price(item),101800)
        self.assertFalse(any(call.args[0]=='Item Price' for call in self.frappe.get_all.call_args_list))
        self.frappe.utils.date_diff=lambda *args:2
        self.assertIsNone(self.api.expected_sale_price(item))
        self.frappe.get_all.side_effect=None;self.frappe.get_all.return_value=[]
        self.assertIsNone(self.api.expected_sale_price(item))
        item.custom_daily_import_price=0
        self.assertIsNone(self.api.expected_sale_price(item))
        self.frappe.get_all.return_value=[self.D(suggested_price=61000)]
        self.assertEqual(self.api.expected_sale_price(item),61000)

    def test_expired_verification_restarts_without_reapplying_successful_imports(self):
        import json
        import hashlib
        from unittest.mock import patch
        self.receipt.status='Aplicado'
        self.receipt.source_hash=hashlib.sha256(source('Abada')).hexdigest()
        audit=[{'isbn':'9788433980847','bookstore_id':'filosofica'}]
        self.receipt.result_json=json.dumps({'batches':[],'withdrawals':audit,'withdrawn_offers':1,
            'issues':[{'line':4,'isbn':'bad','error':'ISBN-13 no válido'}], 'verification':{'status':'expired'}})
        self.assertEqual(self.api.retry(self.receipt.name),{'status':'Aplicado'})
        self.assertEqual(self.receipt.status,'Aplicado')
        self.assertFalse(self.api.verification_is_settled(self.receipt))
        self.assertTrue(self.frappe.enqueue.call_args.kwargs['enqueue_after_commit'])
        self.assertEqual(self.frappe.enqueue.call_args.args[0],'bookstore_imports.celesa_intake.dispatch')
        with patch.object(self.api,'reconcile_availability') as reconcile:
            result=self.api._process_receipt(self.receipt.name,['Abada'],self.receipt.source_hash)
            reconcile.assert_not_called()
        self.assertEqual(result['withdrawals'],audit)
        self.assertEqual(result['issues'][0]['isbn'],'bad')
        self.native.analyze.assert_not_called()
        self.native.apply_import.assert_not_called()

    def test_recent_verification_suppresses_duplicate_dispatch(self):
        import time,json
        from unittest.mock import patch
        self.receipt.status='Aplicado'
        self.receipt.result_json=json.dumps({'verification':{'status':'pending','checked_at_epoch':time.time()}})
        with patch('requests.post') as post:
            self.api.dispatch(self.receipt.name,'manager')
            post.assert_not_called()

    def test_native_validation_rejection_is_visible_and_rolls_back_the_plan(self):
        from unittest.mock import patch
        self.frappe.ValidationError=type('NativeValidationError',(Exception,),{})
        with patch.object(self.api,'_process_receipt',side_effect=self.frappe.ValidationError('Confirma la política comercial')):
            result=self.api.process_receipt(self.receipt.name,['ABADA'],'hash')
        self.assertEqual(result['status'],'Bloqueado')
        self.assertEqual(self.receipt.last_error,'Confirma la política comercial')
        self.frappe.db.rollback.assert_called()

    def test_original_must_be_private_and_never_downloads_an_external_link(self):
        for url in ['https://outside.invalid/catalog.csv','/files/public.csv',None]:
            self.receipt.source_file=url
            with self.assertRaisesRegex(ValueError,'archivo privado'):
                self.api.receipt_bytes(self.receipt)
        self.frappe.get_all.assert_not_called()
