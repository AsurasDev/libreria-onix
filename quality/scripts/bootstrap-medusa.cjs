const serverRequire=require('node:module').createRequire('/server/package.json')
const {ContainerRegistrationKeys}=serverRequire('@medusajs/framework/utils')
exports.default=async function({container}){
 if(process.env.QUALITY_TEST_ENV!=='docker-local-only'||new URL(process.env.DATABASE_URL).hostname!=='medusa-db')throw Error('Bootstrap permitido solo en Docker quality')
 const db=container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
 const region=await db('region').where({currency_code:'cop'}).whereNull('deleted_at').first('id')
 const store=await db('store').whereNotNull('default_sales_channel_id').whereNull('deleted_at').first('id')
 const shipping=await db('shipping_option').whereNull('deleted_at').first('id')
 const location=await db('stock_location').where({name:'warehouse-co'}).whereNull('deleted_at').first('id')
 if(region&&store&&shipping&&location){console.log('Configuración colombiana existente; se conservan los pedidos locales');return}
 await serverRequire('/server/src/migration-scripts/initial-data-seed.js').default({container})
}
