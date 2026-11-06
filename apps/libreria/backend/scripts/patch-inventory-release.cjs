/** Medusa 2.15.3: permit reservation reductions during partial fulfillment.
 * Only the transient availability check changes; stored allow_backorder and
 * PostgreSQL stock guards remain unchanged. Increases and moves still validate.
 */
const fs = require('node:fs')
const path = require('node:path')
const medusaRequire = require('node:module').createRequire(require.resolve('@medusajs/medusa'))
let directory = path.dirname(medusaRequire.resolve('@medusajs/inventory'))
while (!fs.existsSync(path.join(directory, 'package.json'))) directory = path.dirname(directory)
const pkg = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'))
if (pkg.version !== '2.15.3') throw Error('Review inventory release patch for Medusa ' + pkg.version)
const file = path.join(directory, 'dist/services/inventory-module.js')
const original = 'allow_backorder: data.allow_backorder || reservation.allow_backorder || false,'
const patched = 'allow_backorder: data.allow_backorder || reservation.allow_backorder || ((data.location_id === undefined || data.location_id === reservation.location_id) && data.quantity !== undefined && utils_1.MathBN.lte(data.quantity, reservation.quantity)) || false,'
const source = fs.readFileSync(file, 'utf8')
if (source.includes(patched)) process.exit(0)
if (source.split(original).length !== 2) throw Error('Unexpected inventory reservation validation source')
fs.writeFileSync(file, source.replace(original, patched))
console.log('Patched Medusa reservation reduction validation (2.15.3)')
