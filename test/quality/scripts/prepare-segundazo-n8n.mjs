import { readFile, writeFile } from 'node:fs/promises'
// Only called by the isolated quality stack. Credentials stay in its local runtime.
const response = await fetch('http://medusa:9000/auth/user/emailpass', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'admin@example.com', password: 'Quality-Medusa-local-2026!' }),
})
if (!response.ok) throw new Error(`Medusa local authentication: HTTP ${response.status}`)
const { token } = await response.json()
if (!token) throw new Error('Missing local Medusa token')
const workflow = JSON.parse(await readFile('/app/integraciones/n8n/workflows/03-segundazo-inventory.json', 'utf8'))
workflow.id = 'QualitySegundazo03'
workflow.active = false
workflow.nodes.find(n => n.type.endsWith('.webhook')).credentials.httpHeaderAuth.id = 'qualitySegundazoIn'
workflow.nodes.find(n => n.type.endsWith('.httpRequest')).credentials.httpHeaderAuth.id = 'qualitySegundazoOut'
// Use the known isolated destination rather than a production environment value.
workflow.nodes.find(n => n.type.endsWith('.httpRequest')).parameters.url = 'http://medusa:9000/admin/erpnext/snapshot'
const credentials = [
  { id: 'qualitySegundazoIn', name: 'ERPNext Segundazo webhook', type: 'httpHeaderAuth', data: { name: 'Authorization', value: 'Bearer quality-segundazo-local-only' } },
  { id: 'qualitySegundazoOut', name: 'Medusa Admin Segundazo', type: 'httpHeaderAuth', data: { name: 'Authorization', value: `Bearer ${token}` } },
]
await writeFile('/runtime/segundazo-credentials.json', JSON.stringify(credentials), { mode: 0o600 })
await writeFile('/runtime/workflow-03-quality.json', JSON.stringify(workflow), { mode: 0o600 })
