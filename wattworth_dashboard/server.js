import http from 'node:http';
import {readFile,realpath,stat} from 'node:fs/promises';
import {resolve,relative,isAbsolute,sep,extname,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const appRoot=dirname(fileURLToPath(import.meta.url));
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.otf':'font/otf','.eot':'application/vnd.ms-fontobject','.wasm':'application/wasm'};

export async function createWattWorthApp({www=join(appRoot,'www'),ingressAddress='172.30.32.2'}={}){
  const root=await realpath(www);
  const index=await stat(join(root,'index.html'));
  if(!index.isFile())throw new Error('WattWorth index.html missing');
  return http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','SAMEORIGIN');
    res.setHeader('Referrer-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
    res.setHeader('Cache-Control','no-store');
    const fail=(status,text)=>{res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8'});res.end(req.method==='HEAD'?undefined:text);};
    try{
      if(req.socket.remoteAddress?.replace(/^::ffff:/,'')!==ingressAddress){fail(403,'请通过 Home Assistant 侧边栏打开 WattWorth。');return;}
      const prefix=req.headers['x-ingress-path'];
      if(typeof prefix!=='string'||!/^\/api\/hassio_ingress\/[A-Za-z0-9_-]+\/?$/.test(prefix)){fail(403,'Home Assistant 入口无效。');return;}
      if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');fail(405,'Method not allowed');return;}
      const path=decodeURIComponent((req.url??'/').split('?')[0]);
      if(!path.startsWith('/')||path.includes('\\')||path.includes('\0')||path.split('/').some(part=>part==='.'||part==='..'||part.startsWith('.'))){fail(404,'Not found');return;}
      const requested=path==='/'?'/index.html':path;
      let content;
      if(requested==='/wattworth-app-bridge.js')content=await readFile(join(appRoot,'wattworth-app-bridge.js'));
      else{
        if(!['/index.html','/version.json'].includes(requested)&&!(requested.startsWith('/assets/')&&Object.hasOwn(types,extname(requested)))){fail(404,'Not found');return;}
        const target=await realpath(resolve(root,'.'+requested));
        const inside=relative(root,target);
        if(isAbsolute(inside)||inside==='..'||inside.startsWith('..'+sep)||resolve(root,inside)!==target){fail(404,'Not found');return;}
        const metadata=await stat(target);
        if(!metadata.isFile()||metadata.size>20*1024*1024){fail(404,'Not found');return;}
        content=await readFile(target);
        if(requested==='/index.html'){
          const html=content.toString('utf8');
          if(!/<head(?:\s[^>]*)?>/i.test(html))throw new Error('Invalid HTML');
          // Only inject the navigation adapter; preserve original HA control code.
          content=Buffer.from(html.replace(/<head(?:\s[^>]*)?>/i,head=>head+'<script src="'+prefix.replace(/\/$/,'')+'/wattworth-app-bridge.js"></script>'));
        }
      }
      res.writeHead(200,{'Content-Type':types[extname(requested)]??'application/octet-stream','Content-Length':content.length});
      res.end(req.method==='HEAD'?undefined:content);
    }catch{if(!res.headersSent)fail(404,'页面资源尚未就绪，请检查 WattWorth 应用安装文件。');else res.end();}
  });
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  process.umask(0o077);
  try{
    const server=await createWattWorthApp();
    server.listen(8099,'0.0.0.0',()=>console.log('WattWorth 应用已启动；从 HA 侧边栏访问；继续使用现有 HA 实体与自动化。'));
    for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close(()=>process.exit(0)));
  }catch{console.error('WattWorth 页面文件未就绪，请按文档重新准备安装包；未修改热水设备。');process.exitCode=1;}
}
