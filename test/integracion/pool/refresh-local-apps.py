"""Rebuild the two local application images, preserving databases and service env."""
import json,subprocess,tempfile,os
from pathlib import Path
root=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())

def run(*args):subprocess.check_call(list(args),cwd=root)
def inspect(name):return json.loads(subprocess.check_output(['docker','inspect',name],text=True))[0]

def replace(name,image,info):
    # Only these disposable application containers are eligible, never databases.
    assert name in ['libreria-onix-e2e-medusa','libreria-onix-e2e-storefront']
    alias='medusa' if name.endswith('medusa') else 'storefront'
    # Inside the ignored repo state folder, never the system temp dir (AGENTS.md);
    # mkstemp creates the file with mode 0600 before any secret is written.
    state=root/'.local-integration';state.mkdir(mode=0o700,exist_ok=True)
    with tempfile.NamedTemporaryFile(mode='w',prefix='local-app-env-',dir=state,delete=False) as file:
        file.write('\n'.join(info['Config']['Env'])+'\n');envpath=file.name
    try:
        os.chmod(envpath,0o600)
        run('docker','rm','-f',name)
        run('docker','run','-d','--name',name,'--restart','unless-stopped','--network','libreria-onix-e2e-network','--network-alias',alias,'--env-file',envpath,image)
    finally:os.unlink(envpath)

medusa=inspect('libreria-onix-e2e-medusa');storefront=inspect('libreria-onix-e2e-storefront')
run('docker','build','--platform','linux/amd64','-t','libreria-onix-e2e-medusa-base:local','apps/libreria/backend')
run('docker','build','--platform','linux/amd64','-f','test/integracion/docker/medusa-local.Dockerfile','-t','libreria-onix-e2e-medusa:local','.')
env=dict(v.split('=',1) for v in storefront['Config']['Env'] if '=' in v)
args=['docker','build','-f','test/integracion/docker/storefront.Dockerfile']
for key in ['NEXT_PUBLIC_MEDUSA_BACKEND_URL','NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY','NEXT_PUBLIC_BASE_URL']:args+=['--build-arg',key+'='+env[key]]
run(*args,'-t','libreria-onix-e2e-storefront:local','.')
replace('libreria-onix-e2e-medusa','libreria-onix-e2e-medusa:local',medusa)
replace('libreria-onix-e2e-storefront','libreria-onix-e2e-storefront:local',storefront)
