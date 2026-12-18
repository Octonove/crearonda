import { build } from 'esbuild'
import { copyFile, mkdir, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const files=['index.html','style.css','mark.svg','ronda.svg']
await mkdir('dist',{recursive:true})
const allowed=new Set([...files,'privacy.html','ui.js'])
for(const name of await readdir('dist')) {
  if(!allowed.has(name)) throw new Error('Archivo inesperado en dist: '+name)
}
await build({
  entryPoints:['web/ui.js'], outfile:'dist/ui.js', bundle:true, format:'esm',
  platform:'browser', target:'es2022', minify:true, legalComments:'inline', logLevel:'info'
})
for(const name of files) await copyFile('web/'+name,'dist/'+name)
await copyFile('privacy.html','dist/privacy.html')
