#!/usr/bin/env python3
"""Check that one checkout contains all application sources, without gitlinks."""
import json, os, subprocess
from pathlib import Path
ROOT=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())


def check(root=ROOT):
    manifest=json.loads((root/'projects.json').read_text())
    if (root/'.gitmodules').exists():raise RuntimeError('El monorepo no debe contener .gitmodules')
    entries=subprocess.check_output(['git','-c','safe.directory='+str(root),'-C',str(root),'ls-files','--stage','-z']).split(b'\0')
    if any(entry.startswith(b'160000 ') for entry in entries):raise RuntimeError('Hay proyectos registrados como submódulos')
    for project in manifest['projects']:
        path=root/project['path']
        if not path.is_dir() or not any(path.iterdir()):raise RuntimeError('Falta el proyecto '+project['path'])
        if (path/'.git').exists():raise RuntimeError('Repositorio anidado: '+project['path'])
    tracked={os.fsdecode(entry.split(b'\t',1)[1]) for entry in entries if entry}
    for relative in manifest.get('required_build_inputs',[]):
        if relative not in tracked or not (root/relative).is_file():
            raise RuntimeError('Falta fuente de build versionada: '+relative)
    return manifest['projects']


if __name__=='__main__':
    for project in check():print('Proyecto incluido: '+project['path'])
