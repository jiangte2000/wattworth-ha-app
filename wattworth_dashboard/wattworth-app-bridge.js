// Keep WattWorth's own account links inside its new HA ingress entry.
// This adapter does not obtain credentials, call HA services, or replace controls.
(()=>{
  const entry=new URL('./',document.currentScript.src);
  function adapt(link){
    const href=link.getAttribute('href');
    if(!href)return;
    let url;try{url=new URL(href,location.href);}catch{return;}
    if(![location.origin,'https://ha.120426.top'].includes(url.origin)||!/^\/local\/watt-worth\/(?:index\.html)?$/.test(url.pathname))return;
    const target=new URL('index.html',entry);target.search=url.search;target.hash=url.hash;
    link.setAttribute('href',target.href);
  }
  const scan=node=>{if(node.nodeType!==1)return;if(node.matches('a[href]'))adapt(node);node.querySelectorAll('a[href]').forEach(adapt);};
  const observer=new MutationObserver(records=>records.forEach(record=>{if(record.type==='attributes')adapt(record.target);else record.addedNodes.forEach(scan);}));
  observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['href']});
  scan(document.documentElement);
})();
