import { readFile } from 'node:fs/promises';
const paths=['examples/minimal-consumer.mjs','examples/nuxt-presentation.mjs'];
let count=0;
for(const path of paths){const s=await readFile(path,'utf8');count+=s.split('\n').filter(l=>l.trim()&&!l.trim().startsWith('//')).length;}
if(count>50)throw Error('NOT_COMPOSITION_BUDGET');
console.log('Example composition lines:',count);
