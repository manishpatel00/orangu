// GPL-3.0-or-later; browser regression verification for orangu PR #536.
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const cp=require('node:child_process');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const repo=process.env.ORANGU_REPO||process.cwd();
const assets=path.join(repo,'src/bin/orangu-server/web/assets');
const output=process.env.VOICE_TEST_OUTPUT||path.join(__dirname,'run-output');
const speechFile=path.join(__dirname,'speech.wav');
const transcriptText='This voice message belongs to chat A.';
const json=(res,value)=>{res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
const readBody=req=>new Promise((resolve,reject)=>{const parts=[];req.on('data',b=>parts.push(b));req.on('end',()=>resolve(Buffer.concat(parts)));req.on('error',reject);});
async function fixture(baseline=false){
 const sessions=new Map(['a','b'].map((id,i)=>[id,{id,title:`Chat ${i?'B':'A'}`,messages:[],settings:{},created_at:1800000000,updated_at:1800000000}]));
 const transcriptions=[],messages=[];let next=1;
 const source=baseline?cp.execFileSync('git',['show','4a2f72c46934a660353b4b0ec28253d2a28f3375:src/bin/orangu-server/web/assets/app.js'],{cwd:repo}):await fs.readFile(path.join(assets,'app.js'));
 const server=http.createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://localhost');
   if(u.pathname==='/'){
    let html=await fs.readFile(path.join(assets,'index.html'),'utf8');
    for(const [key,value] of Object.entries({MODEL:'Browser verification fixture',VERSION:'PR #536',YEAR:'2026',ASSET_VERSION:'browser-test',MAX_ATTACHMENT_BYTES:'26214400'}))html=html.replaceAll(`{{${key}}}`,value);
    res.writeHead(200,{'Content-Type':'text/html'});return res.end(html);
   }
   if(u.pathname.startsWith('/static/')){
    const file=u.pathname.slice(8);
    assert(!file.includes('..'));
    const data=file==='app.js'?source:await fs.readFile(path.join(assets,file));
    const mime={'.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.woff':'font/woff'}[path.extname(file)]||'application/octet-stream';
    res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-store'});return res.end(data);
   }
   if(u.pathname==='/api/props')return json(res,{model:'Browser verification fixture',architecture:'fixture',speech:{languages:['en']},speech_only:false,tts:false,image:null,video:null,audio:null,languages:[{code:'en',name:'English'}],chat:{max_tokens:128},context:4096});
   if(u.pathname==='/api/asset-version')return json(res,{version:'browser-test'});
   if(u.pathname==='/api/sessions'&&req.method==='GET')return json(res,[...sessions.values()]);
   if(u.pathname==='/api/sessions'&&req.method==='POST'){
    const id='new-'+next++;const session={id,title:'New chat',messages:[],settings:{},created_at:1800000000,updated_at:1800000000};sessions.set(id,session);return json(res,session);
   }
   const match=u.pathname.match(/^\/api\/sessions\/([^/]+)(\/messages)?$/);
   if(match&&match[2]&&req.method==='POST'){
    const body=JSON.parse((await readBody(req)).toString());messages.push({session:match[1],...body});
    sessions.get(match[1]).messages.push({role:'user',content:body.content},{role:'assistant',content:'Fixture answer',html:'<p>Fixture answer</p>'});
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    return res.end('data: '+JSON.stringify({type:'done',content:'Fixture answer',html:'<p>Fixture answer</p>',generation_ms:10,versions:1,active_version:0})+'\n\n');
   }
   if(match&&req.method==='GET')return json(res,sessions.get(match[1]));
   if(u.pathname==='/api/transcriptions'&&req.method==='POST'){
    const body=await readBody(req);const offset=body.indexOf(Buffer.from('RIFF'));assert(offset>=0,'Native capture must upload a WAV file');
    const wav=body.subarray(offset);assert.equal(wav.toString('ascii',8,12),'WAVE');assert.equal(wav.readUInt32LE(24),16000);assert.equal(wav.readUInt16LE(22),1);assert.equal(wav.readUInt16LE(34),16);assert(wav.readUInt32LE(40)>16000,'Capture must contain actual audio samples');
    let peak=0;for(let i=44;i<Math.min(wav.length,44+wav.readUInt32LE(40));i+=2)peak=Math.max(peak,Math.abs(wav.readInt16LE(i)));assert(peak>100,'Recorded waveform must not be silent');
    const item={bytes:wav.readUInt32LE(40),sampleRate:16000,peak,aborted:false,replied:false};
    item.reply=(text=transcriptText)=>{item.replied=true;if(!res.destroyed)json(res,{text,language:'en'});};
    res.on('close',()=>{if(!res.writableEnded)item.aborted=true;});transcriptions.push(item);return;
   }
   res.writeHead(404);res.end('Fixture route not implemented: '+u.pathname);
  }catch(e){console.error('Fixture error',e);if(!res.headersSent)res.writeHead(500);res.end(String(e));}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 return {url:'http://127.0.0.1:'+server.address().port,transcriptions,messages,close:()=>new Promise(r=>{server.closeAllConnections();server.close(r);})};
}
async function until(fn,description,ms=10000){const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await new Promise(r=>setTimeout(r,30));}throw Error('Timed out: '+description);}
(async()=>{
 await fs.mkdir(output,{recursive:true});
 const browser=await chromium.launch({headless:true,channel:'chromium',args:['--no-sandbox','--use-fake-device-for-media-stream',`--use-file-for-fake-audio-capture=${speechFile}`,'--autoplay-policy=no-user-gesture-required']});
 const report={browser:await browser.version(),mode:'Chrome for Testing, new headless mode (desktop browser engine)',nativeMedia:true,microphone:'Chromium file-backed virtual microphone (48 kHz synthesized speech)',transcription:'Controlled HTTP fixture, not a live speech model',cases:[]};
 async function run(name,autoSend,body,baseline=false){
  const api=await fixture(baseline);const context=await browser.newContext({viewport:{width:1280,height:850},permissions:['microphone'],recordVideo:{dir:path.join(output,'video'),size:{width:1280,height:850}}});
  await context.addInitScript(({autoSend})=>{localStorage.setItem('orangu-session-id','a');localStorage.setItem('orangu-theme','light');localStorage.setItem('orangu-audio',JSON.stringify({output:'text',speech_language:'auto',reply_language:'same',auto_send:autoSend}));},{autoSend});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const cdp=await context.newCDPSession(page);await cdp.send('WebAudio.enable');const audio=[];
  cdp.on('WebAudio.contextCreated',e=>audio.push({type:'created',id:e.context.contextId}));
  cdp.on('WebAudio.contextWillBeDestroyed',e=>audio.push({type:'closed',id:e.contextId}));
  const input=page.locator('#input'),mic=page.locator('#mic-btn');
  const current=()=>page.evaluate(()=>localStorage.getItem('orangu-session-id'));
  const newChat=async()=>{const before=await current();await page.locator('#new-chat-btn').click();await until(async()=>await current()!==before,'chat switch');};
  const history=async title=>{await page.locator('#history-btn').click();await page.locator('.history-title',{hasText:title}).click();await until(async()=>await current()===(title==='Chat A'?'a':'b'),'history switch');};
  const record=async()=>{await mic.click();await until(async()=>await mic.getAttribute('aria-label')==='Stop recording','real microphone/AudioWorklet');await page.waitForTimeout(1300);};
  const finish=async()=>{const n=api.transcriptions.length;await mic.click();await until(()=>api.transcriptions.length>n,'native WAV upload');return api.transcriptions[n];};
  let result;
  try{
   await page.goto(api.url);await until(async()=>await current()==='a'&&await mic.isVisible(),'console ready');
   await body({page,api,mic,input,current,newChat,history,record,finish,context});
   assert.deepEqual(errors,[],'No uncaught browser errors');
   await page.screenshot({path:path.join(output,name+'.png'),fullPage:true});
   result={name,status:'passed',autoSend,baseline,audioContexts:audio,uploads:api.transcriptions.map(({bytes,sampleRate,peak,aborted})=>({bytes,sampleRate,peak,aborted})),submitted:api.messages.map(m=>({session:m.session,content:m.content}))};
  }catch(e){await page.screenshot({path:path.join(output,name+'-failure.png'),fullPage:true}).catch(()=>{});result={name,status:'failed',error:e.stack,autoSend,baseline,audioContexts:audio};}
  finally{const video=page.video();await context.close();if(video)result.video=await video.path();await api.close();}
  report.cases.push(result);await fs.writeFile(path.join(output,'results.json'),JSON.stringify(report,null,2));console.log(result.status.toUpperCase(),name,result.error||'');return result;
 }
 for(const autoSend of [true,false]){
  await run('switch-during-transcription-'+autoSend,autoSend,async({page,api,input,mic,newChat,record,finish})=>{
   await record();const pending=await finish();await newChat();await input.fill('Draft for the new chat');
   await until(()=>pending.aborted,'actual browser fetch cancellation');pending.reply();await page.waitForTimeout(300);
   assert.equal(await input.inputValue(),'Draft for the new chat');assert.equal(api.messages.length,0);assert.equal(await mic.getAttribute('aria-label'),'Speak a message');
  });
  await run('same-chat-transcription-'+autoSend,autoSend,async({api,input,mic,record,finish})=>{
   await record();const pending=await finish();pending.reply();
   if(autoSend){await until(()=>api.messages.length===1,'same-chat auto-send');assert.equal(api.messages[0].session,'a');assert.equal(api.messages[0].content,transcriptText);}
   else await until(async()=>await input.inputValue()===transcriptText,'same-chat draft');
   await until(async()=>await mic.getAttribute('aria-label')==='Speak a message','microphone returned idle');
  });
 }
 await run('switch-during-recording',false,async({api,mic,newChat,record})=>{await record();await newChat();await until(async()=>await mic.getAttribute('aria-label')==='Speak a message','recording cancelled');assert.equal(api.transcriptions.length,0);await record();});
 await run('history-switch-during-transcription',false,async({page,api,input,mic,history,record,finish})=>{await record();const old=await finish();await history('Chat B');await input.fill('History chat draft');await until(()=>old.aborted,'history fetch cancellation');old.reply();await page.waitForTimeout(300);assert.equal(await input.inputValue(),'History chat draft');assert.equal(api.messages.length,0);assert.equal(await mic.getAttribute('aria-label'),'Speak a message');});
 await run('return-to-origin-with-new-recording',false,async({page,api,mic,input,newChat,history,record,finish})=>{
  await record();const old=await finish();await newChat();await record();await history('Chat A');await record();old.reply('Old recording must not return');await page.waitForTimeout(300);assert.equal(await mic.getAttribute('aria-label'),'Stop recording');const fresh=await finish();fresh.reply('Current recording only');await until(async()=>await input.inputValue()==='Current recording only','new capture preserved');assert.equal(api.messages.length,0);
 });
 await run('delayed-native-microphone-return',false,async({page,api,mic,input,newChat})=>{
  await page.evaluate(()=>{const native=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async(...args)=>{const stream=await native(...args);window.delayedNativeStream=stream;await new Promise(r=>{window.releaseNativeStream=r;});return stream;};});
  await mic.click();await page.waitForFunction(()=>window.delayedNativeStream);await newChat();await input.fill('New chat stays clean');await page.evaluate(()=>window.releaseNativeStream());await page.waitForFunction(()=>window.delayedNativeStream.getTracks().every(t=>t.readyState==='ended'));assert.equal(await mic.getAttribute('aria-label'),'Speak a message');assert.equal(await input.inputValue(),'New chat stays clean');assert.equal(api.transcriptions.length,0);
 });
 for(const autoSend of [true,false]){
  await run('unpatched-negative-control-'+autoSend,autoSend,async({page,api,input,newChat,record,finish})=>{await record();const old=await finish();await newChat();const changed=await page.evaluate(()=>localStorage.getItem('orangu-session-id'));old.reply();if(autoSend){await until(()=>api.messages.length>0,'baseline bug submits late text');assert.equal(api.messages[0].session,changed);}else{await until(async()=>await input.inputValue()===transcriptText,'baseline bug pollutes new draft');}assert.equal(old.aborted,false);},true);
 }
 await browser.close();
 const failed=report.cases.filter(c=>c.status!=='passed');console.log('TOTAL',report.cases.length,'FAILED',failed.length);if(failed.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
