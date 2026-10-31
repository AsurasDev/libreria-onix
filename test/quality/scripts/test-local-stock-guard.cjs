const sr = require('node:module').createRequire('/server/package.json')
const assert = require('node:assert/strict')
exports.default = async function ({container}) {
  if (process.env.QUALITY_TEST_ENV !== 'docker-local-only' || new URL(process.env.DATABASE_URL).hostname !== 'medusa-db') throw Error('Solo quality local')
  await sr('/server/src/migration-scripts/local-inventory-guard.js').default({container})
  const db = container.resolve(sr('@medusajs/framework/utils').ContainerRegistrationKeys.PG_CONNECTION)
  const id = 'quality-local-guard-' + Date.now()
  const location = await db('stock_location').whereNull('deleted_at').first('id')
  try {
    await db('inventory_item').insert({id,sku:'literaria-local-'+id,metadata:{supply_type:'local'}})
    await db('inventory_level').insert({id,inventory_item_id:id,location_id:location.id,stocked_quantity:3,reserved_quantity:0,incoming_quantity:0,metadata:{local_snapshot_revision:'initial',local_acknowledged_fulfilled_quantity:0}})
    await db('inventory_level').where({id}).update({stocked_quantity:2})
    await assert.rejects(db('inventory_level').where({id}).update({stocked_quantity:3,metadata:{local_snapshot_revision:'stale',local_acknowledged_fulfilled_quantity:0}}), /ERP has not acknowledged/)
    assert.equal(Number((await db('inventory_level').where({id}).first()).stocked_quantity),2)
    console.log('PASS snapshot atrasado: entrega no repuesta')
    await assert.rejects(db.transaction(async trx => {
      await trx('inventory_level').where({id}).update({stocked_quantity:1})
      throw Error('forced fulfillment failure')
    }), /forced fulfillment failure/)
    const level = await db('inventory_level').where({id}).first()
    assert.equal(Number(level.stocked_quantity),2)
    assert.equal(Number(level.metadata.local_fulfilled_quantity),1)
    console.log('PASS rollback: saldo y contador restaurados juntos')
    await db('inventory_level').where({id}).update({stocked_quantity:2,metadata:{local_snapshot_revision:'acknowledged',local_acknowledged_fulfilled_quantity:1}})
    console.log('PASS confirmación ERP: saldo converge sin incremento')
  } finally {
    await db('inventory_level').where({inventory_item_id:id}).delete()
    await db('inventory_item').where({id}).delete()
  }
}
