import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const workflow = JSON.parse(readFileSync(new URL('../../workflows/05-celesa-intake.json', import.meta.url)));
const code = workflow.nodes.find(n => n.type.endsWith('.code')).parameters.jsCode;
const run = csv => JSON.parse(JSON.stringify(vm.runInNewContext(`(function(){${code}})()`, {
  Buffer, $json:{body:{receipt:'CELESA-REC-00001',sha256:'a'.repeat(64),csv_base64:Buffer.from(csv,'latin1').toString('base64')}}
})));
test('identifica todas las editoriales sin decidir librerías y respeta campos citados', () => {
  const result = run('EAN;DESCRIPCION;EDITORIAL\r\n1;"Título; con separador";Ábada\r\n2;"otra\nlínea";Trotta\r\n3;x;ABADA;\r\n')[0].json;
  assert.deepEqual(result.publishers,['ABADA','TROTTA']);
  assert.equal(result.bookstore_id,undefined);
  assert.equal(result.name,'CELESA-REC-00001');
});
test('envía identificación vacía para que ERP bloquee archivos inválidos', () => {
  for (const csv of ['', 'EAN;EDITORIAL\n1;\n','EAN;EDITORIAL\n1;"ABADA']) assert.deepEqual(run(csv)[0].json.publishers,[]);
});
test('ambos extremos requieren credenciales y no incluyen descarga de Celesa', () => {
  assert.equal(workflow.nodes[0].parameters.authentication,'headerAuth');
  assert.equal(workflow.nodes[0].parameters.options.responseCode.values.responseCode,202);
  const http = workflow.nodes.find(n=>n.type.endsWith('.httpRequest'));
  assert.equal(http.parameters.genericAuthType,'httpHeaderAuth');
  assert.match(http.parameters.url,/ERP_BASE_URL/);
  assert.equal(workflow.settings.saveDataSuccessExecution,'none');
});

test('normaliza caracteres Windows-1252 que difieren de Latin-1', () => {
  const result = JSON.parse(JSON.stringify(vm.runInNewContext(`(function(){${code}})()`, {
    Buffer, $json:{body:{receipt:'CELESA-REC-00001',sha256:'a'.repeat(64),csv_base64:Buffer.from('EAN;EDITORIAL\n1;\x8cIL','latin1').toString('base64')}}
  })));
  assert.deepEqual(result[0].json.publishers,['ŒIL']);
});
