"""Build one disposable, deterministic Git checkout from pinned local checkouts."""
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import unicodedata


REPOSITORIES = {'central': 'AsurasDev/libreria-onix', 'frontends': 'AsurasDev/libreria-frontends',
                'backend': 'AsurasDev/libreria-backend'}
PREFIX = 'apps/libreria/'
STORES = ('literaria', 'filosofica', 'segundazo')
STORE_REPOSITORIES = {store: 'AsurasDev/libreria-frontend-' + store for store in STORES}
STORE_ROOTS = tuple(f'frontends/{store}' for store in STORES)
STORE_REPO_FILES = {'.dockerignore', '.gitignore', '.github/workflows/verify.yml',
                    'LICENSE', 'Makefile', 'README.md', 'railway.json', 'package.json', 'package-lock.json'}
ROOTS = {'frontends': ('package.json', 'package-lock.json', 'test/e2e', 'edge',
                       *STORE_ROOTS),
         'backend': ('backend', 'mercadopago')}
REQUIRED = {'central': {'projects.json'}, 'backend': {'backend/package.json', 'mercadopago/package.json'},
            'frontends': {'package.json', 'package-lock.json', *(f'frontends/{s}/package.json' for s in STORES)}}
# Read only local objects, even with a partial clone, inherited GIT_DIR or a configured hook.
ENV = dict(PATH=os.defpath, LC_ALL='C', GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM='1',
           GIT_OPTIONAL_LOCKS='0', GIT_TERMINAL_PROMPT='0', GIT_NO_LAZY_FETCH='1',
           GIT_NO_REPLACE_OBJECTS='1', GIT_ALLOW_PROTOCOL='', GIT_ATTR_NOSYSTEM='1')


def _require(ok, message):
    if not ok:
        raise RuntimeError(message)


def _git(root, *args, data=b''):
    cmd = ['git', '-c', 'core.hooksPath=' + os.devnull, '-c', 'core.fsmonitor=false', *args]
    result = subprocess.run(cmd, cwd=root, env=ENV, input=data, capture_output=True)
    _require(result.returncode == 0, 'Falló comprobación Git local: ' + args[0])
    return result.stdout


def _digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def _tree(root, sha):
    files = {}
    for entry in _git(root, 'ls-tree', '-rz', '--full-tree', sha).split(b'\0')[:-1]:
        meta, name = entry.decode('utf8').split('\t', 1)
        mode, kind, oid = meta.split()
        parts = name.casefold().split('/')
        _require(kind == 'blob' and mode in {'100644', '100755'}, 'Enlace, submódulo o modo no permitido')
        _require(not re.search(r'[\x00-\x1f\\:]|[ .](?:/|$)', name) and
                 not set(parts) & {'', '.', '..', '.git', '.gitmodules', 'git~1'}, 'Ruta Git insegura')
        files[name] = (mode, oid)
    return files


def exportable(name):
    parts = name.casefold().split('/')
    return not (set(parts) & {'.local-quality', 'node_modules', '.venv', '.next', '__pycache__',
                             'secret', 'secrets', '.aws', '.ssh', '.docker', '.npmrc', '.netrc', '.pypirc',
                             '.git-credentials', '.envrc', '.secrets', '.credentials', 'id_ecdsa', 'id_rsa',
                             'id_ed25519', 'id_dsa'}
                or any(re.fullmatch(r'(\.env|credentials?|secrets?)(\..*)?', p) for p in parts)
                or name.lower().endswith(('.pem', '.key', '.p12', '.pfx', '.jks', '.keystore')))


def _blobs(root, files):
    wanted = sorted({oid for _, oid in files.values()})
    stream = io.BytesIO(_git(root, 'cat-file', '--batch', data=''.join(o+'\n' for o in wanted).encode()))
    blobs = {}
    for oid in wanted:
        key, kind, size = stream.readline().decode().split()
        raw = stream.read(int(size))
        _require(key == oid and kind == 'blob' and stream.read(1) == b'\n', 'Objeto Git incompleto')
        blobs[oid] = raw
    return blobs


def _clean(root, sha, files, blobs):
    _require(_git(root, 'rev-parse', 'HEAD').strip() == sha.encode(), 'HEAD no corresponde al SHA solicitado')
    _git(root, 'diff-index', '--cached', '--quiet', sha, '--')
    _require(not _git(root, 'ls-files', '--others', '--exclude-standard', '-z'), 'Archivos sin versionar')
    for name, (mode, oid) in files.items():
        path = root / name
        _require(path.resolve() == path and path.is_file(), 'Archivo ausente o sustituido por enlace')
        executable = bool(path.stat().st_mode & stat.S_IXUSR)
        _require(executable == (mode == '100755') and path.read_bytes() == blobs[oid],
                 'Contenido o modo local distinto de la revisión')


def store_path(name):
    return any(name.startswith(root + '/') for root in STORE_ROOTS)


def mapped_path(role, name, *, split=False):
    if role in STORE_REPOSITORIES:
        return PREFIX + name if name.startswith(f'frontends/{role}/') else None
    if split and role == 'frontends' and store_path(name):
        return None
    # Preserve each repository's instructions alongside the central README.
    # The payment verifier resolves backend/ and mercadopago/ from its parent.
    if (name == 'README.md' and role in ('backend', 'frontends')
            or role == 'frontends' and name == 'FRONTENDS.md'):
        return f'docs/repositorios/libreria-{role}/{name}'
    if role == 'frontends' and name == 'Makefile':
        return PREFIX + 'frontends.mk'
    if role == 'backend' and name == 'comprobar-plugin.py':
        return PREFIX + name
    relative = name.removeprefix(PREFIX) if role == 'central' else name
    owner = next((key for key, roots in ROOTS.items()
                  if any(relative == p or relative.startswith(p + '/') for p in roots)), None)
    if role == 'central':
        return None if name.startswith(PREFIX) and owner else name
    return PREFIX + name if role == owner else None


def _check_workspace(layers, store_inputs, split):
    for key in split:
        directories = layers[key]
        root = json.loads(directories[PREFIX + 'package.json'][1])
        packages = json.loads(directories[PREFIX + 'package-lock.json'][1])['packages']
        for store, (manifest, lock) in store_inputs[key].items():
            workspace = f'frontends/{store}'
            _require(manifest['workspaces'] == [workspace] and workspace in root['workspaces'],
                     'Workspace incompatible: ' + store)
            _require(all(manifest[k] == root[k] for k in ('packageManager', 'engines', 'overrides')),
                     'Configuración npm incompatible: ' + store)
            for name, entry in lock['packages'].items():
                if name:
                    _require(packages.get(name) == entry,
                             'Actualizar lockfile de QA para ' + store + ': ' + name)


def _sources(manifest):
    _require(isinstance(manifest, dict), 'Manifiesto de orígenes inválido')
    roles = manifest.keys() - REPOSITORIES.keys()
    _require(REPOSITORIES.keys() <= manifest.keys() and roles in (set(), set(STORES)),
             'Orígenes incompletos')
    repos = {**REPOSITORIES, **(STORE_REPOSITORIES if roles else {})}
    _require(all(isinstance(item, dict) for item in manifest.values()), 'Origen no autorizado')
    introduced = {role for role in roles if manifest[role].get('base') is None}
    _require(not introduced or introduced == roles, 'Traslado de tiendas incompleto')
    split = {'sha'} if introduced else {'base', 'sha'} if roles else set()
    sources, layers = {}, {'base': {}, 'sha': {}}
    store_inputs = {key: {} for key in layers}
    seen = set()
    for role, repo in repos.items():
        item = manifest[role]
        _require(isinstance(item, dict) and set(item) == {'path','repository','base','sha'}
                 and item['repository'] == repo, 'Origen no autorizado')
        root = Path(item['path'])
        _require(root.is_absolute() and root.resolve() == root and (root/'.git').exists()
                 and not (root/'.git').is_symlink() and root not in seen,
                 'Checkout inválido o repetido')
        seen.add(root)
        pattern = r'^(https://github.com/|git@github.com:|ssh://git@github.com/)' + repo + r'(\.git)?$'
        _require(_git(root, 'config', '--local', '--name-only', '--get-regexp', '^remote[.]origin[.]url$')
                 .splitlines() == [b'remote.origin.url'], 'Origen ambiguo')
        _git(root, 'config', '--local', '--get-all', 'remote.origin.url', pattern)
        base, head = item['base'], item['sha']
        revisions = (head,) if role in introduced else (base, head)
        _require(all(isinstance(s, str) and re.fullmatch('[0-9a-f]{40}', s) for s in revisions),
                 'Se requieren SHA completos')
        if role not in introduced:
            _require(_git(root, 'cat-file', '-t', base) == b'commit\n', 'La base debe ser un commit')
            _git(root, 'merge-base', '--is-ancestor', base, head)
        trees = {key: _tree(root, item[key]) if item[key] is not None else {} for key in layers}
        info = {'repository': repo, 'base': base, 'sha': head,
                'changes': sorted(n for n in trees['sha'].keys() | trees['base'].keys()
                                  if trees['sha'].get(n) != trees['base'].get(n))}
        hashes = {}
        for key, tree in trees.items():
            if item[key] is None:
                continue
            required = REQUIRED.get(role, {'package.json', 'package-lock.json', f'frontends/{role}/package.json'})
            if role == 'frontends' and key in split:
                required = {'package.json', 'package-lock.json', 'test/e2e/package.json', 'edge/Dockerfile'}
                _require(not any(name.startswith('frontends/') for name in tree),
                         'El repositorio de pasarelas todavía contiene tiendas')
            if role in STORE_REPOSITORIES:
                _require(not any(name.startswith('frontends/') and not name.startswith(f'frontends/{role}/')
                                 for name in tree), 'Una tienda contiene fuentes de otra')
            _require(required <= tree.keys(), 'Faltan entradas obligatorias de ' + role)
            info['base_tree' if key == 'base' else 'tree'] = _git(
                root, 'rev-parse', item[key] + '^{tree}').decode().strip()
            files = {n: entry for n, entry in tree.items() if exportable(n)}
            blobs = _blobs(root, files)
            if key == 'sha':
                _clean(root, head, files, blobs)
            hashes[key] = {}
            if role in STORE_REPOSITORIES:
                store_inputs[key][role] = tuple(json.loads(blobs[files[name][1]])
                                                for name in ('package.json', 'package-lock.json'))
            for name, (mode, oid) in files.items():
                raw = blobs[oid]
                hashes[key][name] = (mode, hashlib.sha256(raw).hexdigest())
                target = mapped_path(role, name, split=key in split)
                if target:
                    _require(target not in layers[key], 'Colisión entre repositorios: ' + target)
                    layers[key][target] = (mode, raw)
        info['fingerprint'] = _digest([info, hashes])
        sources[role] = info
    _check_workspace(layers, store_inputs, split)
    return sources, layers


def inspect_sources(manifest):
    return _sources(manifest)[0]


def _stream(sources, layers):
    stream = io.BytesIO()
    for i, (key, files) in enumerate(layers.items(), 1):
        names = {unicodedata.normalize('NFC', p).casefold() for p in files}
        _require(len(names) == len(files) and not any(str(parent) in names for p in names for parent in Path(p).parents),
                 'Colisión de rutas en el ensamblaje')
        identity = _digest({role: [s['repository'], s[key]] for role, s in sources.items()})
        stream.write(f'commit refs/heads/qa\nmark :{i}\ncommitter QA <qa@localhost> 946684800 +0000\ndata 64\n{identity}\n'.encode())
        if i == 2:
            stream.write(b'from :1\n')
        stream.write(b'deleteall\n')
        for path, (mode, data) in sorted(files.items()):
            quoted = json.dumps(path, ensure_ascii=False)
            stream.write(f'M {mode} inline {quoted}\ndata {len(data)}\n'.encode())
            stream.write(data)
            stream.write(b'\n')
        stream.write(b'\n')
    return stream.getvalue() + b'done\n'


def destination_path(destination):
    dest = Path(destination).absolute()
    _require('.local-quality' in dest.parent.parts and '.git' not in dest.parts
             and dest.resolve() == dest and dest.parent.is_dir(),
             'El destino debe estar bajo .local-quality, sin enlaces')
    return dest


def materialize(manifest, destination):
    """Create a new checkout and return its local identity. This is not a QA approval."""
    dest = destination_path(destination)
    _require(not dest.exists(), 'El destino ya existe')
    sources, layers = _sources(manifest)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        root = Path(tmp) / 'ensamblaje'
        _git(tmp, 'init', '--template=', '--initial-branch=qa', str(root))
        _git(root, 'fast-import', '--quiet', '--done', data=_stream(sources, layers))
        _git(root, 'read-tree', '-u', '--reset', 'HEAD')
        receipt = {'sources': sources, 'base': _git(root, 'rev-parse', 'HEAD^').decode().strip(),
                   'head': _git(root, 'rev-parse', 'HEAD').decode().strip()}
        receipt['fingerprint'] = _digest(receipt)
        verify(manifest, root, receipt)
        root.rename(dest)
    return receipt


def verify(manifest, destination, receipt):
    root = destination_path(destination)
    _require((root/'.git').is_dir() and not (root/'.git').is_symlink(), 'Falta el Git local de QA')
    sources, layers = _sources(manifest)
    actual = {'sources': sources, 'base': _git(root, 'rev-parse', 'HEAD^').decode().strip(),
              'head': _git(root, 'rev-parse', 'HEAD').decode().strip()}
    actual['fingerprint'] = _digest(actual)
    _require(receipt == actual, 'Identidad de fuentes o recibo alterada')
    for key, commit in [('base', actual['base']), ('sha', actual['head'])]:
        files = _tree(root, commit)
        blobs = _blobs(root, files)
        _require({name: (mode, blobs[oid]) for name, (mode, oid) in files.items()} == layers[key],
                 'El árbol ensamblado difiere de las fuentes')
        if key == 'sha':
            _clean(root, commit, files, blobs)


PIN_FILE = 'test/quality/multirepo.json'


def validate_pins(pins):
    _require(isinstance(pins, dict) and set(pins) in ({'frontends', 'backend'},
                                                       {'frontends', 'backend', *STORES}),
             'Faltan revisiones comerciales')
    for entry in pins.values():
        _require(isinstance(entry, dict) and set(entry) == {'sha', 'tree'} and all(
            isinstance(v, str) and re.fullmatch('[0-9a-f]{40}', v) for v in entry.values()),
            'Se requieren un commit y un árbol completos')
    return pins


def pinned_checkout(parent, role, pin, previous):
    """Fetch only from the owner. A cached checkout must match both pinned objects."""
    repo = (REPOSITORIES | STORE_REPOSITORIES)[role]
    path = parent / (role + '-' + pin['sha'])
    if not path.exists():
        url = 'https://github.com/' + repo + '.git'
        with tempfile.TemporaryDirectory(dir=parent) as tmp:
            _git(parent, 'init', '--template=', tmp)
            _git(tmp, 'remote', 'add', 'origin', url)
            # Only this fetch uses the local authenticated Git client.
            subprocess.run(['git', '-c', 'core.hooksPath=' + os.devnull, 'fetch', '--no-tags', url,
                            pin['sha']], cwd=tmp, check=True, env={**os.environ, 'GIT_TERMINAL_PROMPT':'0'})
            _require(all(exportable(name) for name in _tree(tmp, pin['sha'])), 'Fuente comercial no exportable')
            _git(tmp, 'checkout', '--detach', pin['sha'])
            Path(tmp).rename(path)
    _require(path.resolve() == path and (path/'.git').is_dir(), 'Checkout comercial inseguro')
    for item in (pin, previous) if previous else (pin,):
        _require(_git(path, 'rev-parse', item['sha'] + '^{tree}').decode().strip() == item['tree'],
                 'Árbol comercial distinto al fijado')
    return dict(repository=repo, path=str(path), base=previous['sha'] if previous else None, sha=pin['sha'])


def pinned_assembly(root, base):
    parent = destination_path(root/'.local-quality'/'revisiones')
    parent.mkdir(exist_ok=True)
    head = _git(root, 'rev-parse', 'HEAD').decode().strip()
    ancestor = _git(root, 'merge-base', base, head).decode().strip()
    pins = validate_pins(json.loads(_git(root, 'show', head + ':' + PIN_FILE)))
    before = (validate_pins(json.loads(_git(root, 'show', ancestor + ':' + PIN_FILE)))
              if _git(root, 'ls-tree', ancestor, '--', PIN_FILE) else pins)
    manifest = {'central': dict(repository=REPOSITORIES['central'], path=str(root), base=ancestor, sha=head)}
    _require(before.keys() <= pins.keys(), 'No se pueden retirar orígenes fijados')
    for role, pin in pins.items():
        manifest[role] = pinned_checkout(parent, role, pin, before.get(role))
    dest = parent / (ancestor + '-' + head)
    record = dest/'.local-quality/assembly.json'
    if dest.exists():
        assembly = json.loads(record.read_text())
        verify(manifest, dest, assembly)
    else:
        assembly = materialize(manifest, dest)
        record.parent.mkdir(exist_ok=True)
        record.write_text(json.dumps(assembly, indent=2))
    return manifest, dest, assembly
