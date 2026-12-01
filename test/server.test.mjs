import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import http from 'node:http';
import {createWattWorthApp} from '../wattworth_dashboard/server.js';

function fixture(){
  const dir=mkdtempSync(join(tmpdir(),'wattworth-app-test-'));
  const www=join(dir,'www');mkdirSync(join(www,'assets'),{recursive:true});
  writeFileSync(join(www,'index.html'),'<!doctype html><html><head><title>Existing WattWorth</title><link rel="stylesheet" href="assets/fonts-0.css"></head><body><script>window.originalHeatingControl="preserved";</script></body></html>');
  writeFileSync(join(www,'assets','fonts-0.css'),'body{color:green}');
  writeFileSync(join(www,'assets','tailwind-runtime.js'),'/* existing runtime */');
  writeFileSync(join(www,'version.json'),'{"version":"original-version"}');
  writeFileSync(join(dir,'private.js'),'must-not-be-served');
  return {dir,www,cleanup(){assert.equal(dirname(resolve(dir)),resolve(tmpdir()));assert.ok(dir.includes('wattworth-app-test-'));rmSync(dir,{recursive:true,force:true});}};
}
const listen=server=>new Promise(r=>server.listen(0,'127.0.0.1',()=>r(`http://127.0.0.1:${server.address().port}`)));
const close=server=>new Promise(r=>server.close(r));
const headers={'X-Ingress-Path':'/api/hassio_ingress/test-token/'};

test('rejects direct connections even when ingress headers are forged',async()=>{
  const f=fixture();const server=await createWattWorthApp({www:f.www});const base=await listen(server);
  try{assert.equal((await fetch(base+'/',{headers})).status,403);}finally{await close(server);f.cleanup();}
});

test('serves existing page and assets under ingress without changing HA control code',async()=>{
  const f=fixture();const server=await createWattWorthApp({www:f.www,ingressAddress:'127.0.0.1'});const base=await listen(server);
  try{
    assert.equal((await fetch(base+'/')).status,403);
    assert.equal((await fetch(base+'/',{headers:{'X-Ingress-Path':'/wrong-path/'}})).status,403);
    const page=await fetch(base+'/',{headers});const html=await page.text();
    assert.equal(page.status,200);assert.ok(page.headers.get('content-security-policy').includes("frame-ancestors 'self'"));
    assert.ok(html.includes('/api/hassio_ingress/test-token/wattworth-app-bridge.js'));
    assert.ok(html.includes('window.originalHeatingControl="preserved";'));assert.ok(html.includes('href="assets/fonts-0.css"'));
    const js=await fetch(base+'/assets/tailwind-runtime.js?plugins=forms,container-queries',{headers});assert.equal(js.status,200);assert.equal(await js.text(),'/* existing runtime */');
    const head=await fetch(base+'/assets/fonts-0.css',{headers,method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');assert.ok(Number(head.headers.get('content-length'))>0);
    assert.deepEqual(await (await fetch(base+'/version.json',{headers})).json(),{version:'original-version'});
    const bridge=await fetch(base+'/wattworth-app-bridge.js',{headers});assert.equal(bridge.status,200);assert.ok((await bridge.text()).includes('MutationObserver'));
  }finally{await close(server);f.cleanup();}
});

test('does not expose runtime files, HA API proxy, writes or encoded traversal',async()=>{
  const f=fixture();const server=await createWattWorthApp({www:f.www,ingressAddress:'127.0.0.1'});const base=await listen(server);
  const raw=path=>new Promise((resolveResult,reject)=>{http.get(base,{path,headers},res=>{res.resume();res.on('end',()=>resolveResult(res.statusCode));}).on('error',reject);});
  try{
    for(const path of ['/server.js','/package.json','/.env','/api/states','/api/services/switch/turn_on','/assets/%2e%2e/%2e%2e/private.js','/assets/%2e%2e%5cprivate.js','/assets/%00.js'])assert.equal(await raw(path),404,path);
    assert.equal((await fetch(base+'/',{headers,method:'POST',body:'test'})).status,405);
  }finally{await close(server);f.cleanup();}
});

test('rejects an asset symlink escaping the website directory',async t=>{
  const f=fixture();let server;
  try{
    const outside=join(f.dir,'outside');mkdirSync(outside);writeFileSync(join(outside,'private.js'),'must-not-be-served');
    try{symlinkSync(outside,join(f.www,'assets','outside'),process.platform==='win32'?'junction':'dir');}catch(error){if(error.code==='EPERM'){t.skip('OS does not permit test symlinks');return;}throw error;}
    server=await createWattWorthApp({www:f.www,ingressAddress:'127.0.0.1'});const base=await listen(server);
    assert.equal((await fetch(base+'/assets/outside/private.js',{headers})).status,404);
  }finally{if(server)await close(server);f.cleanup();}
});
