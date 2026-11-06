// Run inside the local Directus tools image after the catalog schema exists.
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
const require=createRequire('/app/package.json')
const pg=require('pg')
const c=new pg.Client({connectionString:process.env.DIRECTUS_DATABASE_URL})
await c.connect()
try{await c.query('BEGIN');await c.query(await readFile('/app/schema/migrations/book-content-index.sql','utf8'));await c.query('COMMIT')}
catch(e){await c.query('ROLLBACK');throw e}
finally{await c.end()}
console.log('Índice del contenido instalado')
