import json
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from enrichment import scrape, worker
from test_enrichment import FakeAPI

ISBN = '9788433980830'
TEMP_ROOT = Path(__file__).resolve().parents[4] / '.local-quality/unit-test-temp'
TEMP_ROOT.mkdir(parents=True, exist_ok=True)


class WorkerLifecycleTests(unittest.TestCase):
    def test_normal_start_provisions_abada_before_advertising_health(self):
        with patch('sys.argv', ['worker']), patch.dict('os.environ', {
            'ABADA_DEPLOY_DIRECTUS_TOKEN': 'qa-deploy-token',
        }, clear=True), patch.object(worker, 'Directus') as directus, \
             patch.object(worker, 'provision_abada_mapping') as provision, \
             patch.object(worker.signal, 'signal'), patch.object(worker, 'STOP', True), \
             patch('http.server.HTTPServer') as health, patch('threading.Thread'), patch('builtins.print'):
            def verify_before_health(api):
                self.assertNotIn('ABADA_DEPLOY_DIRECTUS_TOKEN', worker.os.environ)
                health.assert_not_called()
            provision.side_effect = verify_before_health
            self.assertEqual(worker.main(), 0)
        self.assertEqual([call.kwargs for call in directus.call_args_list], [{}, {'token': 'qa-deploy-token'}])
        provision.assert_called_once_with(directus.return_value)
        health.assert_called_once()

    def test_normal_start_skips_without_a_deploy_token_and_fails_on_conflict(self):
        for env, status, exit_code in [
            ({}, 'abada_mapping_skipped', 0),
            ({'ABADA_DEPLOY_DIRECTUS_TOKEN': 'qa-deploy-token'}, 'abada_mapping_failed', 1),
        ]:
            with self.subTest(status=status), patch('sys.argv', ['worker']), \
                 patch.dict('os.environ', env, clear=True), patch.object(worker, 'Directus'), \
                 patch.object(worker, 'provision_abada_mapping', side_effect=ValueError('conflict')) as provision, \
                 patch.object(worker.signal, 'signal'), patch.object(worker, 'STOP', True), \
                 patch('http.server.HTTPServer') as health, patch('threading.Thread'), patch('builtins.print') as log:
                self.assertEqual(worker.main(), exit_code)
            self.assertEqual(json.loads(log.call_args.args[0])['status'], status)
            self.assertEqual(health.call_count, int(exit_code == 0))
            self.assertEqual(provision.call_count, int(bool(env)))

    def test_shutdown_terminates_only_a_running_child(self):
        child = Mock(); child.poll.return_value = None
        with patch.object(worker, 'STOP', False), patch.object(worker, 'CHILD', child):
            worker.stop(None, None)
            self.assertTrue(worker.STOP)
            child.terminate.assert_called_once()
        child.reset_mock(); child.poll.return_value = 0
        with patch.object(worker, 'STOP', False), patch.object(worker, 'CHILD', child):
            worker.stop(None, None)
            child.terminate.assert_not_called()

    def test_timeout_marks_interrupted_and_kills_a_child_that_refuses_termination(self):
        api = FakeAPI()
        row = {'id': 'pending', 'isbn13': ISBN, 'publisher': 'ANAGRAMA', 'source_title': 'Title'}
        api.data['pending_books'] = [row]
        child = Mock(); child.poll.return_value = None
        child.wait.side_effect = [subprocess.TimeoutExpired('fixture', 5), None]
        with patch.object(worker, 'STOP', False), patch.object(worker, 'CHILD', None), \
             patch.object(worker.subprocess, 'Popen', return_value=child), \
             patch.object(worker.time, 'monotonic', side_effect=[0, 301]), patch('builtins.print'):
            self.assertEqual(worker.process_one(api, row, {'script_key': 'anagrama_v1'}), 'interrupted')
        child.terminate.assert_called_once(); child.kill.assert_called_once()
        self.assertIn('300 segundos', api.data['pending_books'][0]['result_message'])

    def test_successful_child_heartbeats_and_keeps_manual_approval(self):
        api = FakeAPI()
        row = {'id': 'pending', 'isbn13': ISBN, 'publisher': 'ANAGRAMA', 'source_title': 'Title'}
        api.data['pending_books'] = [row]
        data = {
            'isbn13': ISBN, 'title': 'Title', 'authors': [{'name': 'Author', 'profile_status': 'partial'}],
            'translators': [], 'product_form': 'BC', 'page_count': 100, 'publication_date': '2026-01-01',
            'synopsis': 'Synopsis', 'cover_url': None, 'collections': [], 'source_url': 'https://www.anagrama-ed.es/libro/example'
        }
        class Child:
            returncode = 0
            def __init__(self): self.polls = iter([None, 0])
            def poll(self): return next(self.polls, 0)
        def spawn(args, **kwargs):
            Path(args[-1]).write_text(json.dumps(data)); return Child()
        with patch.object(worker, 'STOP', False), patch.object(worker, 'CHILD', None), \
             patch.object(worker.subprocess, 'Popen', side_effect=spawn), \
             patch.object(worker.time, 'monotonic', side_effect=[0, 1, 21, 21]), \
             patch.object(worker.time, 'sleep'), patch.dict('os.environ', {}, clear=True), patch('builtins.print'):
            self.assertEqual(worker.process_one(api, row, {'script_key': 'anagrama_v1'}), 'completed')
        self.assertEqual(api.data['pending_books'][0]['extraction_status'], 'completed')
        self.assertIn('Perfiles de autor pendientes', api.data['pending_books'][0]['result_message'])
        self.assertFalse(api.data['books'][0]['active'])

    def test_replaced_run_loses_ownership_before_processing(self):
        api = FakeAPI()
        row = {'id': 'pending', 'isbn13': ISBN, 'publisher': 'ANAGRAMA'}
        api.data['pending_books'] = [row]
        def spawn(*args, **kwargs):
            api.data['pending_books'][0]['run_id'] = 'replacement'
            return SimpleNamespace(poll=lambda: None, terminate=lambda: None, wait=lambda timeout=None: None)
        with patch.object(worker, 'STOP', False), patch.object(worker, 'CHILD', None), \
             patch.object(worker.subprocess, 'Popen', side_effect=spawn), patch.object(worker.time, 'monotonic', return_value=0), \
             patch('builtins.print'):
            self.assertEqual(worker.process_one(api, row, {'script_key': 'anagrama_v1'}), 'interrupted')
        self.assertEqual(api.data['pending_books'][0]['run_id'], 'replacement')

    def test_author_backfill_skips_ineligible_rows_and_records_subprocess_errors(self):
        api = FakeAPI()
        for data in ['invalid', {}, {'authors': []}, {'authors': [{'name': 'A'}], 'author_profiles_version': 1}]:
            worker.backfill_authors(api, {'id': 'p', 'isbn13': ISBN, 'publisher': 'ANAGRAMA', 'extracted_data': data})
        self.assertNotIn('book_extraction_runs', api.data)

        row = {'id': 'p', 'isbn13': ISBN, 'publisher': 'ANAGRAMA', 'book_id': 'book',
               'extracted_data': {'authors': [{'name': 'A'}]}}
        api.data['pending_books'] = [row]
        with patch.object(worker.subprocess, 'run', side_effect=subprocess.TimeoutExpired('scrape', 300)), patch('builtins.print'):
            worker.backfill_authors(api, row)
        self.assertEqual(api.data['book_extraction_runs'][0]['status'], 'error')
        self.assertIn('Perfiles de autores', api.data['book_extraction_runs'][0]['message'])

    def run_once(self, argv, rows, mappings=None, status='completed'):
        api = Mock()
        api.rows.side_effect = lambda collection, *args, **kwargs: (
            [{'publisher_text': 'ANAGRAMA', 'script_key': 'anagrama_v1'}] if collection == 'publisher_extractors' and mappings is None
            else mappings if collection == 'publisher_extractors' else rows)
        with patch('sys.argv', ['worker', *argv]), patch.dict('os.environ', {
            'ABADA_DEPLOY_DIRECTUS_TOKEN': 'qa-deploy-token',
        }), patch.object(worker, 'Directus', return_value=api), \
             patch.object(worker, 'provision_abada_mapping') as provision, \
             patch.object(worker.signal, 'signal'), patch.object(worker, 'STOP', False), \
             patch.object(worker, 'interrupted_records'), patch.object(worker, 'process_one', return_value=status) as process, \
             patch('builtins.print'):
            result = worker.main()
        provision.assert_not_called()
        # A disabled extractor is never offered to the worker: Directus filters it out.
        api.rows.assert_any_call('publisher_extractors', {'enabled': {'_eq': True}})
        return result, process

    def test_once_selects_only_supported_publishers_and_reports_the_processing_result(self):
        row = {'id': 'pending', 'isbn13': ISBN, 'publisher': 'ANAGRAMA'}
        for status, expected in [('completed', 0), ('error', 1), ('interrupted', 1)]:
            result, process = self.run_once(['--once'], [{'publisher': 'Unsupported'}, row], status=status)
            self.assertEqual(result, expected)
            self.assertEqual(process.call_args.args[1], row)
        result, process = self.run_once(['--once'], [])
        self.assertEqual(result, 1); process.assert_not_called()

    def test_explicit_isbn_refuses_missing_processing_or_wrong_publisher_rows(self):
        args = ['--isbn', ISBN, '--publisher', 'ANAGRAMA']
        for rows in [[], [{'publisher': 'ANAGRAMA', 'extraction_status': 'processing'}], [{'publisher': 'Other'}]]:
            result, process = self.run_once(args, rows)
            self.assertEqual(result, 1); process.assert_not_called()
        row = {'id': 'pending', 'isbn13': ISBN, 'publisher': 'ANAGRAMA'}
        self.assertEqual(self.run_once(args, [row])[0], 0)
        for argv in [['--isbn', ISBN], ['--publisher', 'ANAGRAMA']]:
            with patch('sys.argv', ['worker', *argv]), patch('sys.stderr'), self.assertRaises(SystemExit):
                worker.main()

    def test_scrape_cli_writes_one_result_and_refuses_zero_or_multiple_results(self):
        for publisher, count, expected in [('ANAGRAMA', 1, 0), ('SEIX BARRAL', 1, 0), ('ANAGRAMA', 0, 2), ('ANAGRAMA', 2, 2)]:
            with self.subTest(publisher=publisher, count=count), tempfile.TemporaryDirectory(dir=TEMP_ROOT) as directory:
                target = Path(directory) / 'book.json'
                crawler = SimpleNamespace(signals=Mock(), stats=Mock(get_value=lambda key: 'fixture error'))
                callbacks = []
                crawler.signals.connect.side_effect = lambda callback, **kwargs: callbacks.append(callback)
                process = Mock(); process.create_crawler.return_value = crawler
                process.start.side_effect = lambda: [callbacks[0]({'isbn13': ISBN}, None, None) for _ in range(count)]
                with patch('sys.argv', ['scrape', '--publisher', publisher, '--isbn', ISBN, '--output', str(target), '--title', 'Title']), \
                     patch.object(scrape, 'CrawlerProcess', return_value=process), patch('builtins.print'):
                    self.assertEqual(scrape.main(), expected)
                if expected == 0:
                    self.assertEqual(json.loads(target.read_text()), {'isbn13': ISBN})
                else:
                    self.assertFalse(target.exists())
