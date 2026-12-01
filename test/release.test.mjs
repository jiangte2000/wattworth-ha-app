import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {resolve,join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url));
const app=join(root,'wattworth_dashboard');
const json=p=>JSON.parse(readFileSync(p,'utf8'));
const files=dir=>readdirSync(dir).flatMap(name=>{const p=join(dir,name);return statSync(p).isDirectory()?files(p):[p];});
test('release keeps original identity, no HA mounts or startup credentials',()=>{
 const cfg=json(join(app,'config.json'));
 assert.equal(cfg.slug,'wattworth_dashboard');assert.equal(cfg.version,json(join(app,'package.json')).version);
 assert.deepEqual(cfg.options,{});assert.deepEqual(cfg.schema,{});assert.equal(cfg.map,undefined);
 for(const key of ['homeassistant_api','hassio_api','full_access','host_network'])assert.equal(cfg[key],false,key);
 assert.equal(cfg.ingress,true);assert.deepEqual(cfg.ports,{});
 const docker=readFileSync(join(app,'Dockerfile'),'utf8');assert.ok(docker.includes('COPY www/ ./www/'));
 assert.ok(!/\b(?:RUN|ADD)\b/.test(docker));
});
test('unchanged static assets retain their baseline hashes; page build is consistent',()=>{
 const manifest=json(join(root,'source-manifest.json'));
 for(const [path,expected] of Object.entries(manifest.files))assert.equal(createHash('sha256').update(readFileSync(join(root,path))).digest('hex'),expected,path);
 const html=readFileSync(join(app,'www/index.html'),'utf8');
 const build=html.match(/<meta\s+name="watt-worth-build"\s+content="([^"]+)"/);
 assert.ok(build);assert.equal(build[1],json(join(app,'www/version.json')).v);
 for(const match of html.matchAll(/(?:src|href)="(assets\/[^"?#]+)(?:[?#][^"]*)?"/g))assert.ok(statSync(join(app,'www',match[1])).isFile(),match[1]);
});
test('distribution contains only expected code and static files',()=>{
 for(const path of files(app)){
  const name=relative(app,path).replaceAll('\\','/');
  assert.ok(!/(?:^|\/)(?:\.storage|\.env[^/]*|secrets\.yaml|options\.json|node_modules)(?:\/|$)|\.(?:db|sqlite|pem|key)$/i.test(name),name);
  if(/\.(?:js|html|json|css|md)$/.test(name))assert.ok(!/(?:github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|-----BEGIN [^-]*PRIVATE KEY-----)/.test(readFileSync(path,'utf8')),name);
 }
});
// Parse all inline production scripts, including the shared entity resolver.
test('all production inline scripts compile',async()=>{
 const {Script}=await import('node:vm');const html=readFileSync(join(app,'www/index.html'),'utf8');let count=0;
 for(const match of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))if(match[1].trim()){new Script(match[1]);count++;}
 assert.ok(count>15);
});
