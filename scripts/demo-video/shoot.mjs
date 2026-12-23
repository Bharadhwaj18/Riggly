// node shoot.mjs <wide|tall> <outDir> <workers> all | t1,t2,...
import {spawn} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';
const [cut,out,workers,what]=process.argv.slice(2),W=cut==='tall'?1080:1920,H=cut==='tall'?1920:1080,port=cut==='tall'?9402:9401,here=process.cwd();
fs.mkdirSync(out,{recursive:true});
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${path.join(here,'ud-'+cut)}`,'--hide-scrollbars','--no-first-run','about:blank'],{stdio:'ignore'});
try{
 const base=`http://127.0.0.1:${port}`;for(let i=0;;i++){try{await fetch(base+'/json/version');break}catch(e){if(i>60)throw e;await new Promise(r=>setTimeout(r,200))}}
 const times=what==='all'?Array.from({length:45*30},(_,i)=>i/30):what.split(',').map(Number);let next=0;
 await Promise.all(Array.from({length:+workers},async()=>{
  const tab=await(await fetch(`${base}/json/new?about:blank`,{method:'PUT'})).json(),ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
  let id=0;const wait=new Map();ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id){wait.get(d.id)(d);wait.delete(d.id)}};
  const send=(method,params={})=>new Promise((r,j)=>{wait.set(++id,d=>d.error?j(new Error(method+': '+d.error.message)):r(d.result));ws.send(JSON.stringify({id,method,params}))});
  const run=async e=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||'page error');return r.result.value};
  await send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:'file:///'+here.replaceAll('\\','/')+'/demo.html#'+cut});
  for(let i=0;!(await run('!!window.ready'));i++){if(i>100)throw new Error('page never loaded');await new Promise(r=>setTimeout(r,100))}
  await run('window.ready');
  while(next<times.length){const n=next++;await run(`seek(${times[n]})`);const s=await send('Page.captureScreenshot',{format:'jpeg',quality:94});fs.writeFileSync(path.join(out,String(n).padStart(5,'0')+'.jpg'),Buffer.from(s.data,'base64'))}
 }));console.log(cut,times.length,'frames');
}finally{chrome.kill()}
