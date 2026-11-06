// Real Medusa inventory module + real PostgreSQL guard (QA Docker only).
// Run: docker compose --project-name literaria-quality -f test/quality/compose.yaml \
//        exec -T medusa npx medusa exec /quality/test-local-supply.cjs
// No mocks: every operation goes through the installed inventory/locking
// modules or the QA database. Each case uses its own SKU in a dedicated
// temporary stock location, removed at the end.
const sr = require('node:module').createRequire('/server/package.json')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')

exports.default = async function ({ container }) {
  if (process.env.QUALITY_TEST_ENV !== 'docker-local-only' || new URL(process.env.DATABASE_URL).hostname !== 'medusa-db') throw Error('Solo quality local')
  const { Modules, ContainerRegistrationKeys } = sr('@medusajs/framework/utils')
  await sr('/server/src/migration-scripts/local-inventory-guard.js').default({ container })
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const inventory = container.resolve(Modules.INVENTORY)
  const locking = container.resolve(Modules.LOCKING)
  const stock = container.resolve(Modules.STOCK_LOCATION)
  const run = Date.now()
  const location = await stock.createStockLocations({ name: 'quality-local-supply-' + run,
    metadata: { supply_type: 'local', erpnext_warehouse: 'Quality Local ' + run } })
  const items = []
  const results = []
  let seq = 0

  const newItem = async (stocked) => {
    const item = await inventory.createInventoryItems({ sku: `literaria-local-quality-${run}-${++seq}`,
      metadata: { supply_type: 'local', isbn: 'quality-' + run } })
    items.push(item.id)
    await inventory.createInventoryLevels({ inventory_item_id: item.id, location_id: location.id, stocked_quantity: stocked,
      metadata: { local_snapshot_revision: 'initial', local_acknowledged_fulfilled_quantity: 0 } })
    return item.id
  }
  const state = async (id) => {
    const level = await db('inventory_level').where({ inventory_item_id: id, location_id: location.id }).whereNull('deleted_at').first()
    const rows = await db('reservation_item').where({ inventory_item_id: id, location_id: location.id }).whereNull('deleted_at')
    return { stocked: Number(level.stocked_quantity), reservedColumn: Number(level.reserved_quantity),
      reservedRows: rows.reduce((s, r) => s + Number(r.quantity), 0), rows,
      counter: Number(level.metadata?.local_fulfilled_quantity ?? 0), metadata: level.metadata ?? {} }
  }
  // Same write the ERP snapshot route performs on an existing level.
  const snapshot = async (id, stocked, ack, { lock = true } = {}) => {
    const write = async () => {
      const [level] = await inventory.listInventoryLevels({ inventory_item_id: id, location_id: location.id })
      await inventory.updateInventoryLevels({ inventory_item_id: id, location_id: location.id, stocked_quantity: stocked,
        metadata: { ...(level.metadata ?? {}), local_snapshot_revision: randomUUID(), local_acknowledged_fulfilled_quantity: ack } })
    }
    return lock ? locking.execute([id], write, { timeout: 15 }) : write()
  }
  // Same calls as reserveInventoryStep / adjustInventoryLevelsStep / reservation steps.
  const reserve = (id, quantity, { lock = true } = {}) => {
    const write = () => inventory.createReservationItems([{ inventory_item_id: id, location_id: location.id, quantity, allow_backorder: false }]).then(r => r[0])
    return lock ? locking.execute([id], write, { timeout: 15 }) : write()
  }
  const adjust = (id, delta) => locking.execute([id], () => inventory.adjustInventory(id, location.id, delta), { timeout: 15 })
  const invariant = (s, label) => {
    assert.ok(s.reservedRows <= s.stocked, `${label}: reservas ${s.reservedRows} superan saldo físico ${s.stocked}`)
    assert.ok(s.stocked >= 0, `${label}: saldo negativo`)
  }
  const rejectedStock = /Insufficient local stock|Not enough stock|Local stock cannot be less|ERP has not acknowledged/
  const settledRejections = (settled) => settled.filter(r => r.status === 'rejected').map(r => String(r.reason?.message ?? r.reason))
  const check = async (name, fn) => {
    try { const detail = await fn(); results.push({ name, ok: true, detail }); console.log(`PASS ${name}${detail ? ' · ' + detail : ''}`) }
    catch (error) { results.push({ name, ok: false, detail: error.message }); console.log(`FAIL ${name}: ${error.stack ?? error}`) }
  }

  try {
    await check('ultima unidad: 6 reservas simultaneas sin bloqueo de aplicacion (solo trigger)', async () => {
      const id = await newItem(1)
      const settled = await Promise.allSettled(Array.from({ length: 6 }, () => reserve(id, 1, { lock: false })))
      const ok = settled.filter(r => r.status === 'fulfilled').length
      assert.equal(ok, 1, `reservas aceptadas: ${ok}`)
      for (const message of settledRejections(settled)) assert.match(message, rejectedStock)
      const s = await state(id); invariant(s, 'ultima unidad'); assert.equal(s.reservedRows, 1)
      return `1 aceptada, ${settled.length - 1} rechazadas; columna reserved=${s.reservedColumn}`
    })

    await check('ultima unidad: 6 reservas simultaneas con el bloqueo nativo del paso de reserva', async () => {
      const id = await newItem(1)
      const settled = await Promise.allSettled(Array.from({ length: 6 }, () => reserve(id, 1)))
      assert.equal(settled.filter(r => r.status === 'fulfilled').length, 1)
      for (const message of settledRejections(settled)) assert.match(message, rejectedStock)
      const s = await state(id); invariant(s, 'ultima unidad bloqueo')
      assert.equal(s.reservedRows, 1); assert.equal(s.reservedColumn, 1)
    })

    for (const lock of [true, false]) await check(`snapshot/reserva: reducir a 0 mientras se reserva la ultima unidad (20 rondas, ${lock ? 'bloqueo ruta+nativo' : 'solo trigger'})`, async () => {
      const outcomes = { snapshot: 0, reserva: 0 }
      for (let round = 0; round < 20; round++) {
        const id = await newItem(1)
        const [snap, res] = await Promise.allSettled([snapshot(id, 0, 0, { lock }), reserve(id, 1, { lock })])
        const s = await state(id); invariant(s, `ronda ${round}`)
        assert.equal(s.reservedColumn, s.reservedRows, `ronda ${round}: columna reserved desalineada`)
        assert.ok((snap.status === 'fulfilled') !== (res.status === 'fulfilled'), `ronda ${round}: deben ganar exactamente una (snap=${snap.status}, reserva=${res.status})`)
        for (const message of settledRejections([snap, res])) assert.match(message, rejectedStock)
        if (snap.status === 'fulfilled') { assert.equal(s.stocked, 0); assert.equal(s.reservedRows, 0); outcomes.snapshot++ }
        else { assert.equal(s.stocked, 1); assert.equal(s.reservedRows, 1); outcomes.reserva++ }
      }
      return `orden serial: snapshot primero ${outcomes.snapshot}, reserva primero ${outcomes.reserva}`
    })

    await check('alta simultanea: 4 altas del mismo SKU local y 4 niveles concurrentes convergen en uno', async () => {
      const sku = `literaria-local-quality-${run}-alta`
      const settled = await Promise.allSettled(Array.from({ length: 4 }, () => inventory.createInventoryItems({ sku, metadata: { supply_type: 'local' } })))
      const created = settled.filter(r => r.status === 'fulfilled')
      created.forEach(r => items.push(r.value.id))
      const rows = await db('inventory_item').where({ sku }).whereNull('deleted_at')
      assert.equal(rows.length, 1, `inventarios con el SKU: ${rows.length}`)
      assert.equal(created.length, 1)
      if (!items.includes(rows[0].id)) items.push(rows[0].id)
      const levels = await Promise.allSettled(Array.from({ length: 4 }, () => inventory.createInventoryLevels({ inventory_item_id: rows[0].id,
        location_id: location.id, stocked_quantity: 2, metadata: { local_snapshot_revision: randomUUID(), local_acknowledged_fulfilled_quantity: 0 } })))
      const levelRows = await db('inventory_level').where({ inventory_item_id: rows[0].id }).whereNull('deleted_at')
      assert.equal(levelRows.length, 1, `niveles: ${levelRows.length}`)
      assert.equal(levels.filter(r => r.status === 'fulfilled').length, 1)
      // Retrying the same absolute snapshot converges without duplicating.
      await snapshot(rows[0].id, 2, 0)
      assert.equal((await db('inventory_level').where({ inventory_item_id: rows[0].id }).whereNull('deleted_at')).length, 1)
      assert.equal((await state(rows[0].id)).stocked, 2)
    })

    await check('despacho parcial con varias reservas del mismo inventario (orden nativo: ajuste antes de liberar)', async () => {
      const id = await newItem(3)
      const a = await reserve(id, 2), b = await reserve(id, 1)
      invariant(await state(id), 'reservas iniciales')
      // createOrderFulfillmentWorkflow: adjust stock first, then reduce/delete reservations.
      await adjust(id, -1)
      await locking.execute([id], () => inventory.updateReservationItems({ id: a.id, quantity: 1 }), { timeout: 15 })
      await adjust(id, -1)
      await locking.execute([id], () => inventory.deleteReservationItems([b.id]), { timeout: 15 })
      const s = await state(id); invariant(s, 'tras despacho')
      assert.deepEqual([s.stocked, s.reservedRows, s.reservedColumn, s.counter], [1, 1, 1, 2])
      assert.ok(s.rows.every(row => row.allow_backorder === false), 'Reducir reservas no debe habilitar backorder')
      return 'saldo 1, reserva 1, entregas acumuladas 2'
    })

    await check('cancelacion antes del despacho: libera reserva y conserva saldo fisico y contador', async () => {
      const id = await newItem(2)
      const r = await reserve(id, 1)
      await locking.execute([id], () => inventory.deleteReservationItems([r.id]), { timeout: 15 })
      const s = await state(id)
      assert.deepEqual([s.stocked, s.reservedRows, s.reservedColumn, s.counter], [2, 0, 0, 0])
    })

    await check('compensacion: el ajuste inverso del paso nativo y el rollback restauran saldo y contador', async () => {
      const id = await newItem(2)
      await reserve(id, 1)
      await adjust(id, -1)
      assert.deepEqual([(await state(id)).stocked, (await state(id)).counter], [1, 1])
      await adjust(id, 1) // adjustInventoryLevelsStep compensation
      let s = await state(id); invariant(s, 'compensado')
      assert.deepEqual([s.stocked, s.counter, s.reservedRows], [2, 0, 1])
      await assert.rejects(db.transaction(async trx => {
        await trx('inventory_level').where({ inventory_item_id: id, location_id: location.id }).update({ stocked_quantity: 1 })
        throw Error('fallo forzado posterior al ajuste')
      }), /fallo forzado/)
      s = await state(id)
      assert.deepEqual([s.stocked, s.counter, s.reservedRows], [2, 0, 1])
      // ERP still sees zero deliveries: its snapshot is accepted and invents nothing.
      await snapshot(id, 2, 0)
      s = await state(id); assert.deepEqual([s.stocked, s.counter], [2, 0])
    })

    await check('snapshot atrasado: entrega Medusa concurrente con snapshot leido antes (10 rondas)', async () => {
      const orders = { snapshotPrimero: 0, entregaPrimero: 0 }
      for (let round = 0; round < 10; round++) {
        const id = await newItem(2)
        const r = await reserve(id, 1)
        const erpRead = { stocked: 2, ack: (await state(id)).counter } // ERP reads before the delivery
        const deliver = async () => { await adjust(id, -1); await locking.execute([id], () => inventory.deleteReservationItems([r.id]), { timeout: 15 }) }
        const [snap, delivered] = await Promise.allSettled([snapshot(id, erpRead.stocked, erpRead.ack), deliver()])
        assert.equal(delivered.status, 'fulfilled', `ronda ${round}: la entrega nativa no puede bloquearse: ${delivered.reason}`)
        const s = await state(id); invariant(s, `ronda ${round}`)
        assert.equal(s.stocked, 1, `ronda ${round}: la unidad entregada fue repuesta (saldo ${s.stocked})`)
        assert.equal(s.counter, 1, `ronda ${round}: contador ${s.counter}`)
        if (snap.status === 'fulfilled') orders.snapshotPrimero++
        else { assert.match(String(snap.reason?.message), /ERP has not acknowledged/); orders.entregaPrimero++ }
        // A repeated stale snapshot is still rejected; the acknowledged one converges.
        await assert.rejects(snapshot(id, 2, 0), /ERP has not acknowledged/)
        assert.equal((await state(id)).stocked, 1)
        await snapshot(id, 1, 1)
        assert.deepEqual([(await state(id)).stocked, (await state(id)).counter], [1, 1])
      }
      return `snapshot aceptado antes de la entrega ${orders.snapshotPrimero}, rechazado por atrasado ${orders.entregaPrimero}`
    })
  } finally {
    await db('reservation_item').whereIn('inventory_item_id', items).delete()
    await db('inventory_level').whereIn('inventory_item_id', items).delete()
    await db('inventory_item').whereIn('id', items).delete()
    await stock.deleteStockLocations([location.id])
  }
  const failed = results.filter(r => !r.ok)
  console.log(`Inventario local (módulo + PostgreSQL reales): ${results.length - failed.length}/${results.length} aprobados`)
  if (failed.length) throw Error('Fallaron: ' + failed.map(r => r.name).join(' | '))
}
