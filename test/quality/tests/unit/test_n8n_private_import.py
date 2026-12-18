"""Handoff por stdin de los JSON privados de n8n (credenciales y workflow 03 QA).

Los archivos se crean 0600 por root en tools; n8n corre como node. No se relajan
permisos: tools lee el archivo y un node efímero (usuario node) recibe los bytes
por stdin (FD 0, sin reabrir /dev/stdin), los deja en un 0600 de un directorio
0700 propio y ejecuta n8n con ese archivo, sin imprimirlo ni pasarlo por argv.
"""
import base64, json, subprocess, sys, time
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace
import pytest

ROOT=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
sys.path.insert(0,str(ROOT/'test'))
from quality import extras

SECRET='QA-SEGUNDAZO-SECRET-MARKER'
PAYLOADS={
    '/runtime/segundazo-credentials.json':('[{"id":"qa","type":"httpHeaderAuth","data":{"value":"%s"}}]'%SECRET).encode(),
    '/runtime/workflow-03-quality.json':('{"id":"QualitySegundazo03","nodes":[],"connections":{},"pinData":"%s"}'%SECRET).encode(),
}


class FakeCompose:
    """Registra las llamadas reales que haría run.compose; no simula servicios propios."""
    def __init__(self,payloads=PAYLOADS,fail_on=None):
        self.calls=[];self.payloads=payloads;self.fail_on=fail_on
    def __call__(self,*args,**kwargs):
        self.calls.append((args,kwargs))
        if self.fail_on and self.fail_on(args):
            raise subprocess.CalledProcessError(1,['docker','compose',*args])
        if 'tools' in args and extras.PRIVATE_RUNTIME_READER in args:
            return SimpleNamespace(stdout=self.payloads[args[-1]],returncode=0)
        return SimpleNamespace(stdout=None,returncode=0)


def _service(args):
    """Servicio Compose de una llamada `run` (primer argumento posicional tras opciones)."""
    if args[:1]!=('run',):return None
    rest=list(args[1:])
    while rest:
        item=rest.pop(0)
        if item in ('--user','--entrypoint'):rest.pop(0)
        elif not item.startswith('-'):return item
    return None


def _assert_never_exposed(calls,captured):
    for args,kwargs in calls:
        assert not any(SECRET in str(a) for a in args), 'El contenido privado no debe ir en argv'
    assert SECRET not in captured.out and SECRET not in captured.err


@pytest.mark.parametrize('command,path',[
    ('import:credentials','/runtime/segundazo-credentials.json'),
    ('import:workflow','/runtime/workflow-03-quality.json'),
])
def test_private_json_is_read_by_tools_and_handed_to_n8n_over_stdin(command,path,capsys):
    compose=FakeCompose()
    extras.import_private_n8n(compose,command,path)
    (reader,reader_kwargs),(importer,importer_kwargs)=compose.calls
    # Lector: tools (root, dueño del 0600), args separados, sin shell, solo stdout capturado.
    assert _service(reader)=='tools'
    assert reader==('run','--rm','-T','--no-deps','tools','node','-e',extras.PRIVATE_RUNTIME_READER,path)
    assert reader_kwargs=={'stdout':subprocess.PIPE}
    assert 'shell' not in reader_kwargs and 'input' not in reader_kwargs
    # Importador: servicio n8n como node con entrypoint node; nunca root; bytes por stdin.
    assert _service(importer)=='n8n'
    assert importer==('run','--rm','-T','--no-deps','--user=node','--entrypoint=node','n8n','-e',extras.N8N_NODE_OWNED_IMPORT,command)
    assert importer==(*extras.N8N_STDIN_IMPORT,command)
    assert 'root' not in importer and '0' not in importer and '--user=0' not in importer
    assert not any('/dev/stdin' in a for a in importer)
    assert path not in importer and not any(path in a for a in importer)
    assert importer_kwargs=={'input':PAYLOADS[path]}
    assert 'capture_output' not in importer_kwargs and 'text' not in importer_kwargs
    _assert_never_exposed(compose.calls,capsys.readouterr())


def test_orchestration_imports_both_private_files_only_through_stdin_in_order(capsys, tmp_path, monkeypatch):
    compose=FakeCompose()
    monkeypatch.setattr(extras, 'verify_thema_restart', lambda *args, **kwargs: None)
    extras.prepare_orchestration(compose, state=tmp_path)
    calls=[args for args,_ in compose.calls]
    flat=[' '.join(args) for args in calls]
    for path in PAYLOADS:
        # Ninguna llamada a n8n abre el archivo privado por ruta.
        assert not any(_service(args)=='n8n' and any(path in a for a in args) for args in calls)
    prepare=next(i for i,c in enumerate(flat) if '/quality/prepare-segundazo-n8n.mjs' in c)
    read_credentials=next(i for i,c in enumerate(calls) if c[-1]=='/runtime/segundazo-credentials.json')
    import_credentials=next(i for i,c in enumerate(calls) if 'import:credentials' in c)
    read_workflow=next(i for i,c in enumerate(calls) if c[-1]=='/runtime/workflow-03-quality.json')
    import_workflow=next(i for i,c in enumerate(calls) if 'import:workflow' in c and '--entrypoint=node' in c)
    publish=next(i for i,c in enumerate(calls) if '--id=QualitySegundazo03' in c)
    assert prepare<read_credentials<import_credentials<read_workflow<import_workflow<publish
    assert compose.calls[import_credentials][1]=={'input':PAYLOADS['/runtime/segundazo-credentials.json']}
    assert compose.calls[import_workflow][1]=={'input':PAYLOADS['/runtime/workflow-03-quality.json']}
    # El resto del flujo se conserva (workflow 01 no es privado y sigue por archivo).
    assert ('run','--rm','-T','--no-deps','n8n','import:workflow','--input=/runtime/workflow-01-e2e.json') in calls
    assert calls[-1]==('run','--rm','-T','--no-deps','tools','npm','run','provision:n8n-webhook')
    _assert_never_exposed(compose.calls,capsys.readouterr())


def test_native_orchestration_imports_and_publishes_the_versioned_akeneo_relay(tmp_path, monkeypatch):
    compose = FakeCompose()
    scenarios = []
    monkeypatch.setattr(extras, 'verify_thema_restart', lambda *args, **kwargs: scenarios.append(kwargs))
    extras.prepare_orchestration(compose, state=tmp_path, native_akeneo=True)

    workflow = (ROOT/'apps/integraciones/n8n/workflows/06-akeneo-medusa-events.json').read_bytes()
    calls = [args for args, _ in compose.calls]
    imported = next(i for i, (_, kwargs) in enumerate(compose.calls) if kwargs.get('input') == workflow)
    published = next(i for i, args in enumerate(calls) if '--id=LibreriaAkeneoMedusaEvents' in args)
    started = next(i for i, args in enumerate(calls) if 'up' in args and args[-1] == 'n8n')
    assert calls[imported] == (*extras.N8N_STDIN_IMPORT, 'import:workflow')
    assert imported < published < started
    overlay = json.loads((tmp_path/'durable-thema-compose.json').read_text())
    assert overlay == {'services': {'n8n': {'environment': {
        'ONIX_DURABLE_THEMA': 'true',
        'EXECUTIONS_DATA_SAVE_ON_SUCCESS': 'all',
        'MEDUSA_BASE_URL': 'http://medusa:9000',
        'AKENEO_NATIVE_WEBHOOK_SECRET': extras.NATIVE_AKENEO_WEBHOOK_QA_SECRET,
        'AKENEO_MEDUSA_INGEST_TOKEN': extras.AKENEO_MEDUSA_INGEST_QA_TOKEN,
        'NODE_FUNCTION_ALLOW_BUILTIN': 'crypto',
    }}}}
    assert scenarios == [{'native_akeneo': True}]


@pytest.mark.parametrize('status,observed', [(202, None), (503, 'HTTP 503'), (None, 'sin respuesta')])
def test_akeneo_ack_requires_the_matching_native_event_isbn_and_proxy_url(status, observed, monkeypatch):
    event_id = '224ba035-06cd-487b-a763-883e96d0d6b8'
    isbn = '9788410178229'
    url = 'http://n8n:5678/webhook/akeneo-medusa-events-v1'
    calls = []
    monkeypatch.setattr(extras.time, 'sleep', lambda _: None)

    def log(url, event, identifier, code):
        return {'_source': {
            'level': 'info' if code == 202 else 'error',
            'message': 'The API event request was sent.' if code == 202 else 'The endpoint failed.',
            'context': {'status_code': code, 'event_subscription_url': url,
                        'events': [{'event_id': event, 'product_identifier': identifier}]},
        }}

    def compose(*args, **kwargs):
        query = json.loads(args[args.index('--data-binary') + 1])
        calls.append(query)
        assert kwargs == {'capture_output': True, 'text': True, 'timeout': 8}
        assert args[-1] == 'http://elasticsearch:9200/akeneo_connectivity_connection_events_api_debug/_search'
        hits = [
            log('http://medusa:9000/admin/akeneo/webhook', event_id, isbn, 202),
            log(url, event_id, '9788410171015', 202),
            log(url, 'aab37541-cf48-4aea-98c1-7e71fa880c68', isbn, 202),
        ]
        if len(calls) == 2:
            hits.append(log(url, event_id, isbn, status))
        return SimpleNamespace(stdout=json.dumps({'hits': {'hits': hits}}))

    if observed:
        with pytest.raises(RuntimeError, match=observed):
            extras.wait_akeneo_webhook_ack(compose, event_id, isbn)
    else:
        extras.wait_akeneo_webhook_ack(compose, event_id, isbn)
    assert len(calls) == 2
    assert calls[0]['query']['bool']['filter'] == [
        {'term': {'connection_code': 'quality_medusa_webhook'}},
        {'match_phrase': {'context_flattened': event_id}},
    ]
    assert set(calls[0]['_source']) == {
        'level', 'message', 'context.status_code', 'context.event_subscription_url',
        'context.events.event_id', 'context.events.product_identifier',
    }


@pytest.mark.parametrize('phase,expected_sleep', [
    (0, 5), (4.75, .25), (5, 0), (60, 0), (115, 0), (115.25, 189.75), (299.75, 5.25),
])
def test_native_webhook_window_keeps_the_scenario_between_cron_ticks(phase, expected_sleep, monkeypatch):
    sleeps = []

    def monotonic():
        return sum(sleeps)

    monkeypatch.setattr(extras, 'time', SimpleNamespace(
        time=lambda: 600 + phase + monotonic(), monotonic=monotonic, sleep=sleeps.append,
    ))
    extras.wait_for_native_webhook_test_window()
    assert sum(sleeps) == pytest.approx(expected_sleep)
    assert all(0 < duration <= 30 for duration in sleeps)


def test_native_webhook_window_fails_if_clock_does_not_reach_the_window(monkeypatch):
    clock = iter([0, 0, 201])
    sleeps = []
    monkeypatch.setattr(extras, 'time', SimpleNamespace(
        time=lambda: 599, monotonic=lambda: next(clock), sleep=sleeps.append,
    ))
    with pytest.raises(RuntimeError, match='No se pudo reservar una ventana'):
        extras.wait_for_native_webhook_test_window()
    assert sleeps == [6]


@pytest.mark.parametrize('native', [False, True])
def test_restart_handoff_stops_services_after_each_durable_acceptance(tmp_path, monkeypatch, native):
    subject = '7a55fc41-cf48-4aea-98c1-7e71fa880c68'
    event = '224ba035-06cd-487b-a763-883e96d0d6b8'
    calls = []
    lifecycle = []
    acknowledgements = []
    monkeypatch.setattr(extras, 'wait_for_native_webhook_test_window', lambda: lifecycle.append('window'))

    def native_destination(compose):
        lifecycle.append('native_fixture')
        return nullcontext()

    monkeypatch.setattr(extras, 'native_akeneo_webhook', native_destination)
    monkeypatch.setattr(extras, 'wait_akeneo_webhook_idle', lambda compose: None)
    monkeypatch.setattr(extras, 'wait_akeneo_webhook_ack',
                        lambda compose, event_id, isbn: acknowledgements.append((event_id, isbn, len(calls))))

    def compose(*args, **kwargs):
        calls.append(args)
        if args[0] == 'run':
            lifecycle.append('runner')
            name = next(arg.split('=', 1)[1] for arg in args if arg.startswith('QUALITY_THEMA_RESTART='))
            handoff = tmp_path / name
            (handoff/'subject.new').write_text(subject)
            (handoff/'subject.new').rename(handoff/'subject')
            deadline = time.monotonic() + 3
            while not (handoff/'restarted').exists() and time.monotonic() < deadline:
                time.sleep(.01)
            assert (handoff/'restarted').read_text() == 'ok'
            if native:
                (handoff/'medusa-request').write_text(f'{event} 9788410178229')
                deadline = time.monotonic() + 3
                while not (handoff/'medusa-restarted').exists() and time.monotonic() < deadline:
                    time.sleep(.01)
                assert (handoff/'medusa-restarted').read_text() == 'ok'
                (handoff/'native-followup').touch()
                deadline = time.monotonic() + 3
                while not (handoff/'native-followup-ready').exists() and time.monotonic() < deadline:
                    time.sleep(.01)
                assert (handoff/'native-followup-ready').read_text() == 'ok'
        if args[0] == 'exec':
            assert args[-1] == subject
            return SimpleNamespace(stdout='202\n')

    extras.verify_thema_restart(compose, tmp_path, include_medusa=True, native_akeneo=native)
    assert len(calls) == (6 if native else 4)
    assert lifecycle == (['window', 'native_fixture', 'runner'] if native else ['runner'])
    assert acknowledgements == ([(event, '9788410178229', 4)] if native else [])
    assert [args[0] for args in calls[:3]] == ['run', 'exec', 'kill']
    assert calls[2] == ('kill', '-s', 'SIGKILL', 'onix-sync')
    assert calls[3] == ('--profile', 'catalog', 'up', '-d', '--wait', '--no-deps',
                        '--no-recreate', '--wait-timeout', '60', 'onix-sync')
    if native:
        assert calls[4] == ('kill', '-s', 'SIGKILL', 'medusa')
        assert calls[5] == ('up', '-d', '--wait', '--no-deps', '--no-recreate', '--wait-timeout', '90', 'medusa')
    assert not list(tmp_path.iterdir())


@pytest.mark.parametrize('exists', [False, True])
def test_native_akeneo_fixture_enables_a_distinct_connection_while_consumer_runs(exists, monkeypatch):
    calls = []
    pending = iter(('2', '0'))
    monkeypatch.setattr(extras.time, 'sleep', lambda seconds: None)

    def compose(*args, **kwargs):
        calls.append((args, kwargs))
        sql = args[-1]
        if 'messenger:consume webhook' in sql:
            return SimpleNamespace(stdout='42\n')
        if sql.startswith('SELECT COUNT(*)'):
            if 'messenger_messages' in sql:
                return SimpleNamespace(stdout=next(pending))
            return SimpleNamespace(stdout='1' if exists or 'user_id <>' in sql else '0')
        return SimpleNamespace(stdout='1')

    with extras.native_akeneo_webhook(compose):
        assert calls[-1][0][-1].startswith('SELECT webhook_enabled')
        relay_url = 'http://n8n:5678/webhook/akeneo-medusa-events-v1'
        assert f"webhook_url = '{relay_url}'" in calls[-1][0][-1]
        assert any('UPDATE ' in args[-1] and 'webhook_enabled = 1' in args[-1] and
                   f"webhook_url = '{relay_url}'" in args[-1] for args, _ in calls)
    creates = [kwargs for args, kwargs in calls if 'akeneo:connectivity-connection:create' in args]
    assert creates == ([] if exists else [{'stdout': subprocess.DEVNULL}])
    assert calls[-2][0][-1].startswith('UPDATE akeneo_connectivity_connection SET webhook_enabled = 0')
    assert calls[-1][0][-3:] == ('kill', '-TERM', '42')


@pytest.mark.parametrize('failure,worker,message', [
    ('same-user', '42', None),
    ('invalid-pid', 'not-a-pid', 'iniciar el consumidor'),
    ('invalid-pid', '1', 'iniciar el consumidor'),
    ('backlog', '42', 'no drenó los eventos'),
    ('not-enabled', '42', None),
    ('scenario', '42', 'fallo durante el escenario'),
    ('disable', '42', 'fallo al desactivar'),
])
def test_native_akeneo_fixture_cleans_up_only_its_consumer_after_failure(failure, worker, message, monkeypatch):
    calls = []
    now = iter((0, 41))
    monkeypatch.setattr(extras, 'time', SimpleNamespace(monotonic=lambda: next(now), sleep=lambda _: None))

    def compose(*args, **kwargs):
        calls.append(args)
        sql = args[-1]
        if 'messenger:consume webhook' in sql:
            return SimpleNamespace(stdout=worker)
        if sql.startswith('SELECT'):
            if 'user_id <>' in sql:
                return SimpleNamespace(stdout='0' if failure == 'same-user' else '1')
            if 'messenger_messages' in sql:
                return SimpleNamespace(stdout='2' if failure == 'backlog' else '0')
            if sql.startswith('SELECT webhook_enabled'):
                return SimpleNamespace(stdout='0' if failure == 'not-enabled' else '1')
            return SimpleNamespace(stdout='1')
        if failure == 'disable' and 'webhook_enabled = 0' in sql:
            if sum('webhook_enabled = 0' in call[-1] for call in calls) == 2:
                raise RuntimeError('fallo al desactivar')
        return SimpleNamespace(stdout='')

    error = RuntimeError if message else AssertionError
    with pytest.raises(error, match=message):
        with extras.native_akeneo_webhook(compose):
            if failure == 'scenario':
                raise RuntimeError('fallo durante el escenario')
            if failure != 'disable':
                pytest.fail('El arnés inició el escenario tras fallar la preparación')

    if failure == 'same-user':
        assert len(calls) == 2 and 'user_id <>' in calls[-1][-1]
    elif failure == 'invalid-pid':
        assert calls[-2][-1].startswith('UPDATE akeneo_connectivity_connection SET webhook_enabled = 0')
        assert not any('kill' in args for args in calls)
    else:
        assert calls[-2][-1].startswith('UPDATE akeneo_connectivity_connection SET webhook_enabled = 0')
        assert calls[-1][-3:] == ('kill', '-TERM', '42')
        if failure == 'backlog':
            assert not any('webhook_enabled = 1' in args[-1] for args in calls)


@pytest.mark.parametrize('stage,ended,now,message,restarted', [
    ('subject', True, [0], 'antes de solicitar el reinicio de onix-sync', []),
    ('subject', False, [0, 201], 'Directus no encoló', []),
    ('n8n', False, [0, 0, 0, 26], 'no registró HTTP 202', []),
    ('medusa', True, [0, 0, 0, 0], 'antes de solicitar el reinicio de Medusa', ['onix-sync']),
    ('medusa', False, [0, 0, 0, 0, 121], 'Akeneo no entregó', ['onix-sync']),
    ('followup', True, [0, 0, 0, 0, 0], 'sin verificar la segunda materia', ['onix-sync', 'medusa']),
    ('followup', False, [0, 0, 0, 0, 0, 171], 'no solicitó la segunda entrega', ['onix-sync', 'medusa']),
])
def test_native_restart_handoff_reports_failure_and_never_restarts_without_acceptance(
        tmp_path, monkeypatch, stage, ended, now, message, restarted):
    subject = '7a55fc41-cf48-4aea-98c1-7e71fa880c68'
    event = '224ba035-06cd-487b-a763-883e96d0d6b8'
    if stage != 'subject':
        (tmp_path/'subject').write_text(subject)
    if stage == 'followup':
        (tmp_path/'medusa-request').write_text(f'{event} 9788410178229')
    clock = iter(now)
    monkeypatch.setattr(extras, 'time', SimpleNamespace(monotonic=lambda: next(clock), sleep=lambda _: None))
    monkeypatch.setattr(extras, 'TemporaryDirectory', lambda **kwargs: nullcontext(str(tmp_path)))
    monkeypatch.setattr(extras, 'wait_for_native_webhook_test_window', lambda: None)
    monkeypatch.setattr(extras, 'native_akeneo_webhook', lambda compose: nullcontext())
    monkeypatch.setattr(extras, 'wait_akeneo_webhook_idle', lambda compose: None)
    monkeypatch.setattr(extras, 'wait_akeneo_webhook_ack', lambda *args: None)
    task = SimpleNamespace(done=lambda: ended, result=lambda: None)
    engine = SimpleNamespace(submit=lambda *args, **kwargs: task)
    monkeypatch.setattr(extras, 'ThreadPoolExecutor', lambda **kwargs: nullcontext(engine))
    killed = []

    def compose(*args, **kwargs):
        if args[0] == 'kill':
            killed.append(args[-1])
        if args[:2] == ('exec', '-T'):
            assert args[-1] == subject
            return SimpleNamespace(stdout='503' if stage == 'n8n' else '202')
        return None

    with pytest.raises(RuntimeError, match=message):
        extras.verify_thema_restart(compose, tmp_path, include_medusa=True, native_akeneo=True)
    assert killed == restarted
    assert (tmp_path/'restarted').read_text() == ('ok' if 'onix-sync' in restarted else 'falló')
    assert (tmp_path/'medusa-restarted').read_text() == ('ok' if 'medusa' in restarted else 'falló')
    assert (tmp_path/'native-followup-ready').read_text() == 'falló'


def test_native_overlay_sets_only_the_ingest_token_on_medusa_and_is_idempotent(tmp_path, monkeypatch):
    from quality import run as qa

    monkeypatch.setitem(sys.modules, 'extras', extras)
    monkeypatch.setattr(qa, 'STATE', tmp_path)
    monkeypatch.setattr(qa, 'COMPOSE', ['docker', 'compose', '-f', 'base.yaml'])
    qa.configure_akeneo_native_qa()
    qa.configure_akeneo_native_qa()
    overlay = tmp_path/'akeneo-native-compose.json'
    assert qa.COMPOSE == ['docker', 'compose', '-f', 'base.yaml', '-f', str(overlay)]
    assert json.loads(overlay.read_text()) == {'services': {'medusa': {'environment': {
        'AKENEO_MEDUSA_INGEST_TOKEN': extras.AKENEO_MEDUSA_INGEST_QA_TOKEN,
    }}}}


@pytest.mark.parametrize('failing,expected_last',[
    (lambda a:a[-1]=='/runtime/segundazo-credentials.json','read'),
    (lambda a:'import:credentials' in a,'import'),
    (lambda a:a[-1]=='/runtime/workflow-03-quality.json','read'),
    (lambda a:'import:workflow' in a and '--entrypoint=node' in a,'import'),
])
def test_reader_or_importer_failure_stops_orchestration(failing,expected_last,capsys,tmp_path):
    compose=FakeCompose(fail_on=failing)
    with pytest.raises(subprocess.CalledProcessError):extras.prepare_orchestration(compose,state=tmp_path)
    last,_=compose.calls[-1]
    assert failing(last)
    if expected_last=='read':
        # Un fallo del lector impide invocar el importador con datos vacíos.
        assert _service(last)=='tools'
    assert not any('--id=QualitySegundazo03' in args for args,_ in compose.calls)
    assert not any('provision:n8n-webhook' in args for args,_ in compose.calls)
    _assert_never_exposed(compose.calls,capsys.readouterr())


@pytest.mark.parametrize('payload',[b'',None,('{"token":"%s"'%SECRET).encode()])
def test_empty_or_invalid_private_json_fails_without_revealing_it(payload,capsys):
    path='/runtime/segundazo-credentials.json'
    compose=FakeCompose(payloads={path:payload})
    with pytest.raises(RuntimeError,match='contenido omitido') as error:
        extras.import_private_n8n(compose,'import:credentials',path)
    assert SECRET not in str(error.value)
    assert error.value.__cause__ is None and error.value.__suppress_context__
    assert len(compose.calls)==1, 'n8n no debe recibir un JSON vacío o inválido'
    _assert_never_exposed(compose.calls,capsys.readouterr())


@pytest.mark.parametrize('path',['/etc/shadow','/runtime/../etc/passwd','segundazo-credentials.json'])
def test_reader_only_accepts_runtime_paths(path):
    compose=FakeCompose()
    with pytest.raises(ValueError):extras.read_private_runtime(compose,path)
    assert not compose.calls


def test_reader_script_takes_path_as_argument_and_writes_only_stdout():
    script=extras.PRIVATE_RUNTIME_READER
    assert 'readFileSync(process.argv[1])' in script
    assert 'process.stdout.write' in script
    assert 'console.' not in script and 'chmod' not in script and '/runtime' not in script


def test_node_owned_importer_reads_fd0_into_private_file_and_propagates_n8n_status():
    script=extras.N8N_NODE_OWNED_IMPORT
    # Lee el FD 0 heredado; reabrir /dev/stdin falla con EACCES tras su-exec.
    assert 'fs.readFileSync(0)' in script and '/dev/stdin' not in script
    # Rechaza ejecutarse como root.
    assert "if(process.getuid()===0)throw Error('Expected node user')" in script
    # Directorio privado 0700 dentro del volumen ya inicializado de n8n; archivo 0600 exclusivo.
    assert "fs.mkdtempSync('/home/node/.n8n/.quality-import-')" in script
    assert 'fs.chmodSync(dir,0o700)' in script
    assert "{mode:0o600,flag:'wx'}" in script
    # n8n recibe el subcomando de argv y solo la ruta temporal; hereda stdio (sin capturar).
    assert "cp.spawnSync('n8n',[process.argv[1],'--input='+file],{stdio:'inherit'})" in script
    # Errores de arranque y código de salida (incluida señal) se propagan.
    assert 'if(r.error)throw r.error' in script
    assert 'process.exitCode=r.status===null?1:r.status' in script
    # Limpieza siempre, también si n8n falla.
    assert script.index('try{')<script.index('finally{fs.rmSync(dir,{recursive:true,force:true});}')
    # Nada del contenido se imprime ni se pasa a n8n por argv.
    assert 'console.' not in script and 'process.stdout' not in script and 'process.stderr' not in script


def test_importer_rejects_unknown_n8n_command_before_reading():
    compose=FakeCompose()
    with pytest.raises(ValueError):
        extras.import_private_n8n(compose,'execute','/runtime/segundazo-credentials.json')
    assert not compose.calls


@pytest.mark.parametrize('keys,error', [
    ({'literaria': 'sk_literaria_fixture', 'filosofica': 'sk_filosofica_fixture'}, None),
    ({'literaria': 'sk_fixture', 'filosofica': 'sk_fixture'}, 'clave API de Medusa QA distinta'),
    ({'literaria': 'not-a-secret-key'}, 'Faltan claves API nativas'),
])
def test_erp_inventory_qa_imports_real_key_references_privately_or_stops(monkeypatch, tmp_path, keys, error):
    calls = []

    def compose(*args, **kwargs):
        calls.append((args, kwargs))
        if args[-1] == '/runtime/erp-inventory-fixture.cjs':
            assert 'exports.default' in (tmp_path/'erp-inventory-fixture.cjs').read_text()
            (tmp_path/'erp-inventory-keys.json').write_text(json.dumps(keys))
        if extras.PRIVATE_RUNTIME_READER in args:
            return SimpleNamespace(stdout=(tmp_path/'erp-inventory-keys.json').read_bytes())
        return SimpleNamespace(stdout=b'')

    if error:
        with pytest.raises(RuntimeError, match=error):
            extras.prepare_erp_inventory_workflow(compose, ROOT, tmp_path)
        assert not any(args[-1] == 'import:credentials' for args, _ in calls)
    else:
        extras.prepare_erp_inventory_workflow(compose, ROOT, tmp_path)
        imported = [options['input'] for args, options in calls if args[-1] == 'import:credentials']
        assert len(imported) == 1
        ingress, literaria, filosofica = json.loads(imported[0])
        assert ingress['id'] == 'ErpInventoryIngress07'
        assert ingress['data']['value'] == 'Bearer ' + extras.ERP_INVENTORY_QA_TOKEN
        for store, item in (('literaria', literaria), ('filosofica', filosofica)):
            assert item['id'] == 'ErpInventory' + store.capitalize() + '07'
            assert item['data']['name'] == 'Authorization'
            scheme, value = item['data']['value'].split(' ')
            assert scheme == 'Basic' and base64.b64decode(value).decode() == keys[store] + ':'
            assert not any(keys[store] in arg for args, _ in calls for arg in args)
        workflow = next(options['input'] for args, options in calls if args[-1] == 'import:workflow')
        assert json.loads(workflow)['id'] == 'LibreriaErpInventory07'
        assert calls[-1][0][-2:] == ('publish:workflow', '--id=LibreriaErpInventory07')
    assert list(tmp_path.iterdir()) == []


def test_erp_inventory_qa_overlay_is_local_and_idempotent(monkeypatch, tmp_path):
    from quality import run as qa

    monkeypatch.setitem(sys.modules, 'extras', extras)
    monkeypatch.setattr(qa, 'STATE', tmp_path)
    monkeypatch.setattr(qa, 'COMPOSE', ['docker', 'compose', '-f', 'base.yaml'])
    qa.configure_erp_inventory_qa()
    qa.configure_erp_inventory_qa()
    overlay = tmp_path/'erp-inventory-compose.json'
    assert qa.COMPOSE.count(str(overlay)) == 1
    services = json.loads(overlay.read_text())['services']
    assert services['erpnext']['environment']['ERP_INVENTORY_RELAY_STORES'] == 'filosofica,literaria'
    assert services['erpnext']['environment']['N8N_ERP_INVENTORY_WEBHOOK_URL'] == extras.ERP_INVENTORY_QA_WEBHOOK
    assert services['medusa']['environment']['FILOSOFICA_SALES_CHANNEL_ID'] == 'sc_quality_filosofica'
    assert set(services['n8n']['environment'].values()) == {'http://medusa:9000'}
    assert services['runner']['volumes'] == ['erp-logs:/erp-logs:ro']
