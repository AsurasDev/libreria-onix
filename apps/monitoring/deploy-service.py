"""Deploy a monitoring service with an explicit project and environment.

Requires an already provisioned Railway project and service. Never reads app secrets.
"""
import argparse,json,os,pathlib,shutil,subprocess,tempfile
parser=argparse.ArgumentParser()
parser.add_argument('service',choices=['collector','prometheus','alertmanager','blackbox','grafana','synthetic'])
parser.add_argument('--project',required=True)
parser.add_argument('--environment',default='production')
args=parser.parse_args()
root=pathlib.Path(__file__).resolve().parent
checks={'prometheus':'/-/ready','alertmanager':'/-/ready','blackbox':'/','grafana':'/api/health','synthetic':'/health'}
with tempfile.TemporaryDirectory(prefix='literaria-monitor-') as stage_dir:
 stage=pathlib.Path(stage_dir)
 shutil.copytree(root,stage,ignore=shutil.ignore_patterns('node_modules','.local','.env','__pycache__'),dirs_exist_ok=True)
 shutil.copyfile(root/args.service/'Dockerfile',stage/'Dockerfile')
 config={'build':{'builder':'DOCKERFILE','dockerfilePath':'Dockerfile'},'deploy':{'sleepApplication':False,'restartPolicyType':'ON_FAILURE','restartPolicyMaxRetries':10}}
 if args.service in checks: config['deploy'].update(healthcheckPath=checks[args.service],healthcheckTimeout=180)
 (stage/'railway.json').write_text(json.dumps(config))
 env={**os.environ,'RAILWAY_CALLER':'skill:use-railway@1.2.1','RAILWAY_AGENT_SESSION':os.environ.get('RAILWAY_AGENT_SESSION','literaria-monitor-deploy')}
 subprocess.run(['railway','up','--project',args.project,'--environment',args.environment,'--service',args.service,'--detach','-m','Store observability: versioned metrics, alerts and dashboards'],cwd=stage,env=env,check=True)
