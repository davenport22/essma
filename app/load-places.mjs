import {existsSync,readFileSync} from 'node:fs'
import {replaceCatalogue} from './places.mjs'
const file=new URL('./vienna.json',import.meta.url)
export const imported=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):null
if(imported)replaceCatalogue(imported)
