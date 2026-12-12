"""Handoff por stdin de los JSON privados de n8n (credenciales y workflow 03 QA).

Los archivos se crean 0600 por root en tools; n8n corre como node. No se relajan
permisos: tools lee el archivo y un node efímero (usuario node) recibe los bytes
por stdin (FD 0, sin reabrir /dev/stdin), los deja en un 0600 de un directorio
0700 propio y ejecuta n8n con ese archivo, sin imprimirlo ni pasarlo por argv.
"""
import subprocess, sys, time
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
    monkeypatch.setattr(extras, 'verify_thema_restart', lambda *args: None)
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


def test_restart_handoff_stops_only_onix_after_http_acceptance(tmp_path):
    subject = '7a55fc41-cf48-4aea-98c1-7e71fa880c68'
    calls = []

    def compose(*args, **kwargs):
        calls.append(args)
        if args[0] == 'run':
            name = next(arg.split('=', 1)[1] for arg in args if arg.startswith('QUALITY_THEMA_RESTART='))
            handoff = tmp_path / name
            (handoff/'subject.new').write_text(subject)
            (handoff/'subject.new').rename(handoff/'subject')
            deadline = time.monotonic() + 3
            while not (handoff/'restarted').exists() and time.monotonic() < deadline:
                time.sleep(.01)
            assert (handoff/'restarted').read_text() == 'ok'
        if args[0] == 'exec':
            assert args[-1] == subject
            return SimpleNamespace(stdout='202\n')

    extras.verify_thema_restart(compose, tmp_path, include_medusa=True)
    assert len(calls) == 4
    assert [args[0] for args in calls[:3]] == ['run', 'exec', 'kill']
    assert calls[2] == ('kill', '-s', 'SIGKILL', 'onix-sync')
    assert calls[3] == ('--profile', 'catalog', 'up', '-d', '--wait', '--no-deps',
                        '--no-recreate', '--wait-timeout', '60', 'onix-sync')
    assert not list(tmp_path.iterdir())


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
