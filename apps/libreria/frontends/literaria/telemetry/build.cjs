const esbuild=require('esbuild');
const fs=require('node:fs');
fs.mkdirSync('dist',{recursive:true});
Promise.all([
 esbuild.build({entryPoints:['preload.cjs'],outfile:'dist/preload.cjs',bundle:true,platform:'node',target:'node22',format:'cjs'}),
 esbuild.build({entryPoints:['browser.js'],outfile:'dist/browser.js',bundle:true,minify:true,platform:'browser',target:'es2020',format:'iife'})
]).catch(()=>process.exit(1));
