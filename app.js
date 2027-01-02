if(!window.supabase||!window.CFG||CFG.url.includes('YOUR-')){document.body.textContent='Pastel Pages could not start. Check your connection and the values in config.js.';throw Error('setup')}
const sb=supabase.createClient(CFG.url,CFG.key),$=s=>document.querySelector(s),main=$('main'),dlg=$('dialog');
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const box=$('#msg'),say=(t,ms=4000)=>{if(box.textContent===t)return;(dlg.open?dlg:document.body).append(box);box.textContent=t;clearTimeout(say.t);if(ms)say.t=setTimeout(()=>box.textContent='',ms)};
const run=async q=>{const result=await q;if(!result)throw Error('Supabase returned an empty response.');const{data,error}=result;if(error)throw error;return data};
const explain=e=>{
  if(['42703','PGRST204','PGRST202'].includes(e?.code))return 'Supabase is missing the latest Pastel Pages database changes. Run the current setup.sql in the Supabase SQL Editor, then reload this page.';
  if(['PGRST200','PGRST201'].includes(e?.code))return 'Supabase could not find a database relationship. Run the current setup.sql, then refresh the Supabase API schema cache and reload this page.';
  if(e?.code==='42501')return 'Supabase blocked this request. Run the current setup.sql in the Supabase SQL Editor to reapply the database permissions, then reload.';
  if(e?.code==='23505'&&String(e?.constraint||'').includes('tags_user_id_name'))return 'That tag already exists. Choose a different name.';
  if(e?.code==='23514'&&String(e?.constraint||'').includes('tags_name'))return 'Please enter a tag name between 1 and 40 characters.';
  if(e?.code==='23505')return 'This item conflicts with an existing record.';
  return e?.message||'Something went wrong. Please try again.';
};
const guard=f=>async(...a)=>{try{await f(...a)}catch(e){say(explain(e),8000)}};
const bucket=()=>sb.storage.from('photos');
let uid,M=[],T=[],Y=[],view='Home',f={q:'',tag:'',month:'',year:'',asc:false,layout:'masonry'},limit=40,list=[];
let archiveMonth='',archiveYear='',cameraStream;
const day=d=>new Date(d+'T12:00').toLocaleDateString(undefined,{dateStyle:'long'});
const iso=d=>[d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
const moment=m=>`${new Intl.DateTimeFormat(undefined,{dateStyle:'medium'}).format(new Date(m.taken_on+'T12:00'))} · ${new Intl.DateTimeFormat(undefined,{timeStyle:'short'}).format(new Date(m.taken_at||m.uploaded_at||m.taken_on+'T12:00'))}`;
const galleryClass=()=>({grid:'grid',masonry:'masonry',timeline:'timeline',polaroid:'polaroid'}[f.layout]||'masonry');
const palette=[['Pink','#bf5e7b'],['Coral','#d65f59'],['Peach','#d98561'],['Amber','#c0842f'],['Lemon','#aa8a27'],['Lime','#729a48'],['Leaf','#45875e'],['Mint','#3d927e'],['Teal','#328b9a'],['Sky','#4386ae'],['Ocean','#4d6daa'],['Periwinkle','#6d69ad'],['Violet','#845cb0'],['Plum','#995b91'],['Berry','#ae5478'],['Cocoa','#86614c']];
const fonts=[['nunito','Nunito'],['fredoka','Fredoka'],['comfortaa','Comfortaa'],['baloo','Baloo 2'],['quicksand','Quicksand']];
const layouts=[['masonry','Masonry'],['grid','Square grid'],['timeline','Timeline'],['polaroid','Polaroid wall']];

async function all(table,sel,order){let out=[];for(let i=0;;i+=1000){const d=await run(sb.from(table).select(sel).order(order).range(i,i+999));out.push(...d);if(d.length<1000)return out}}
async function load(){
  [M,T,Y]=await Promise.all([all('memories','*,memory_tags(tag_id)','id'),all('tags','*','name'),all('year_settings','*','year')]);
  const s=await run(sb.from('user_settings').select().maybeSingle());
  applyTheme(s?.theme_color||'#bf5e7b',s?.theme_mode||'light');
  document.documentElement.dataset.font=s?.font||'nunito';
  f.layout=layouts.some(([id])=>id===s?.gallery_layout)?s.gallery_layout:'masonry';
  render();
}
const saveSettings=updates=>run(sb.from('user_settings').upsert({user_id:uid,...updates}));
function applyTheme(color,mode){
  const hex=/^#[0-9a-f]{6}$/i.test(color)?color:'#bf5e7b';
  const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const max=Math.max(...rgb),min=Math.min(...rgb),delta=max-min;
  let hue=0;
  if(delta){if(max===rgb[0])hue=60*((rgb[1]-rgb[2])/delta%6);else if(max===rgb[1])hue=60*((rgb[2]-rgb[0])/delta+2);else hue=60*((rgb[0]-rgb[1])/delta+4)}
  hue=(hue+360)%360;
  const saturation=delta?delta/(1-Math.abs(2*((max+min)/2)-1)):0;
  const sat=Math.round(Math.max(42,Math.min(82,saturation*100)));
  const root=document.documentElement;
  root.dataset.theme='custom';root.dataset.themeMode=mode==='dark'?'dark':'light';root.dataset.themeColor=hex;
  root.style.colorScheme=root.dataset.themeMode;
  const luminance=lightness=>{
    const s=sat/100,c=(1-Math.abs(2*lightness/100-1))*s,x=c*(1-Math.abs((hue/60)%2-1)),m=lightness/100-c/2;
    const rgb=hue<60?[c,x,0]:hue<120?[x,c,0]:hue<180?[0,c,x]:hue<240?[0,x,c]:hue<300?[x,0,c]:[c,0,x];
    return rgb.map(v=>{v+=m;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  };
  let primaryLightness=42;
  while(primaryLightness>18&&1.05/(luminance(primaryLightness)+.05)<4.5)primaryLightness-=2;
  const vars=mode==='dark'
    ?{bg:`hsl(${hue} 26% 12%)`,card:`hsl(${hue} 22% 19%)`,ink:`hsl(${hue} 25% 94%)`,pri:`hsl(${hue} ${sat}% 73%)`,acc:`hsl(${hue} 28% 34%)`,wash:`hsl(${hue} 25% 24%)`,priText:`hsl(${hue} 25% 14%)`}
    :{bg:`hsl(${hue} 72% 97%)`,card:`hsl(${hue} 38% 99%)`,ink:`hsl(${hue} 24% 22%)`,pri:`hsl(${hue} ${sat}% ${primaryLightness}%)`,acc:`hsl(${hue} 50% 85%)`,wash:`hsl(${hue} 66% 94%)`,priText:'#fff'};
  for(const[name,value]of Object.entries(vars))root.style.setProperty(`--${name==='priText'?'pri-text':name}`,value);
}
async function showApp(){
  uid=await run(sb.rpc('account_id'));
  if(!uid)throw Error('Could not open this backup. Restore it again with its recovery code.');
  $('#auth').hidden=true;$('#app').hidden=false;history.replaceState({view},'');await load();
}

function showCode(c){
  dlg.innerHTML=`<h2>Your recovery code</h2><p>Save it now. You need it to restore your backup, and it will not be shown again.</p><h3>${c}</h3><button id="cp">Copy</button><button id="dl">Download</button><button class="soft" id="x">I saved it</button>`;
  $('#cp').onclick=guard(async()=>{await navigator.clipboard.writeText(c);say('Copied')});
  $('#dl').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([c]));a.download='pastel-pages-recovery-code.txt';a.click()};
  $('#x').onclick=()=>{delete dlg.dataset.lock;dlg.close()};dlg.dataset.lock=1;dlg.showModal();
}
function promptSwitchBackup(){
  dlg.innerHTML=`<p class="eyebrow">Your current backup is safe</p><h2>Open another backup</h2><p>Enter that backup's recovery code. This one stays open unless the code is accepted.</p><input id="switch-code" autocomplete="off" autocapitalize="characters" placeholder="32-character recovery code"><div class="dialog-actions"><button id="switch-confirm">Open backup</button><button id="switch-cancel" class="soft">Keep current backup</button></div>`;
  $('#switch-cancel').onclick=()=>dlg.close();
  $('#switch-code').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#switch-confirm').click()}};
  dlg.showModal();$('#switch-code').focus();
}
let busy;
const submit=async action=>{
  if(busy)return;busy=true;$('#signin').disabled=$('#signup').disabled=true;
  try{await action()}catch(e){say(explain(e),8000)}
  finally{busy=false;$('#signin').disabled=$('#signup').disabled=false}
};
$('#signup').onclick=()=>submit(async()=>{const c=await run(sb.rpc('issue_code'));showCode(c);await showApp()});
$('#signin').onclick=()=>submit(async()=>{
  const c=$('#code').value.trim();
  if(!c)throw Error('Enter your recovery code.');
  if(!await run(sb.rpc('claim_code',{input_code:c})))throw Error('That recovery code did not match.');
  $('#code').value='';await showApp();
});
$('#signin-start').onclick=()=>{$('#auth-home').hidden=true;$('#restore-panel').hidden=false;$('#code').focus()};
$('#auth-back').onclick=()=>{$('#code').value='';$('#restore-panel').hidden=true;$('#auth-home').hidden=false};
$('#auth').onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('input')){e.preventDefault();$('#signin').click()}};

async function shrink(file){
  const i=await createImageBitmap(file),r=Math.min(1,500/Math.max(i.width,i.height)),c=document.createElement('canvas');
  c.width=i.width*r;c.height=i.height*r;c.getContext('2d').drawImage(i,0,0,c.width,c.height);
  return new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('Could not prepare this image.')),'image/jpeg',.82));
}
async function put(file){
  const base=uid+'/'+crypto.randomUUID(),path=base+'.'+(file.name.match(/\.(\w+)$/)?.[1]||'jpg').toLowerCase(),thumb=base+'_t.jpg';
  const small=await shrink(file);
  await run(bucket().upload(path,file));
  try{await run(bucket().upload(thumb,small))}catch(e){await bucket().remove([path]);throw e}
  return{path,thumb};
}
function makeTagPicker(root,initial=[]){
  root.innerHTML='<div class="selected-tags"></div><input class="tag-search-input" type="search" autocomplete="off" placeholder="Type a tag name…"><div class="tag-suggestions"></div>';
  const selected=new Map(initial.map(t=>[t.id,{id:t.id,name:t.name}]));
  const input=root.querySelector('.tag-search-input'),chips=root.querySelector('.selected-tags'),suggestions=root.querySelector('.tag-suggestions');
  const draw=()=>{
    chips.innerHTML=[...selected.entries()].map(([key,t])=>`<button type="button" class="chosen-tag" data-remove-tag="${esc(key)}"><span>${esc(t.name)}</span><span aria-hidden="true">×</span></button>`).join('')||'<span class="tag-picker-hint">No tags chosen yet.</span>';
    const q=input.value.trim(),lower=q.toLowerCase();
    const matches=T.filter(t=>!selected.has(t.id)&&(!lower||t.name.toLowerCase().includes(lower))).slice(0,8);
    const exact=T.find(t=>t.name.toLowerCase()===lower);
    suggestions.innerHTML=matches.map(t=>`<button type="button" class="tag-suggestion" data-pick-tag="${t.id}"><span class="tag-swatch" style="--tag-color:${esc(t.color)}"></span>${esc(t.name)}</button>`).join('');
    if(q&&!exact&&!matches.some(t=>t.name.toLowerCase()===lower))suggestions.innerHTML+=`<button type="button" class="tag-suggestion create-tag-suggestion" data-create-tag="${esc(q)}">＋ Create “${esc(q)}”</button>`;
    if(!suggestions.innerHTML)suggestions.innerHTML=exact&&selected.has(exact.id)?'<span class="tag-picker-hint">That tag is already selected.</span>':'<span class="tag-picker-hint">No matching tags. Type a name to create one.</span>';
  };
  const addExisting=id=>{const tag=T.find(t=>t.id===id);if(tag){selected.set(id,{id:tag.id,name:tag.name});input.value='';draw()}};
  const addNew=name=>{
    const clean=name.trim().replace(/\s+/g,' ');
    if(!clean||clean.length>40)return say('Tag names must be between 1 and 40 characters.');
    const existing=T.find(t=>t.name.toLowerCase()===clean.toLowerCase());
    if(existing)addExisting(existing.id);
    else{selected.set('new:'+clean.toLowerCase(),{name:clean,isNew:true});input.value='';draw()}
  };
  input.addEventListener('input',draw);
  input.addEventListener('keydown',e=>{
    if(e.key!=='Enter')return;
    e.preventDefault();
    const q=input.value.trim(),exact=T.find(t=>t.name.toLowerCase()===q.toLowerCase());
    if(exact)addExisting(exact.id);else addNew(q);
  });
  root.addEventListener('click',e=>{
    const button=e.target.closest('[data-pick-tag],[data-create-tag],[data-remove-tag]');
    if(!button)return;
    if(button.dataset.pickTag)addExisting(button.dataset.pickTag);
    else if(button.dataset.createTag)addNew(button.dataset.createTag);
    else{selected.delete(button.dataset.removeTag);draw();input.focus()}
  });
  draw();
  return()=>[...selected.values()];
}
async function ensureTags(names){
  if(!names.length)return[];
  await run(sb.from('tags').upsert(names.map(name=>({user_id:uid,name,color:'#c9a7d8'})),{onConflict:'user_id,name',ignoreDuplicates:true}));
  return run(sb.from('tags').select('id,name').eq('user_id',uid).in('name',names));
}
function collectDetails(file,index,total){
  return new Promise(resolve=>{
    const preview=URL.createObjectURL(file);
    dlg.innerHTML=`<div class="upload-head"><p class="eyebrow">A little note for this moment · ${index+1} of ${total}</p><h2>What should we remember?</h2></div><img class="upload-preview" src="${preview}" alt="Preview of ${esc(file.name)}"><p class="file-name">${esc(file.name)}</p><label class="field-label" for="newcaption">Description <span class="optional">optional</span></label><textarea id="newcaption" maxlength="4000" placeholder="The story behind this photo..."></textarea><section class="dialog-tag-section"><h3>Find or create tags <span>optional</span></h3><div class="tag-picker"></div></section><div class="dialog-actions"><button id="saveupload">Save this memory</button><button id="cancelupload" class="soft">Cancel</button></div>`;
    const getTags=makeTagPicker(dlg.querySelector('.tag-picker'));
    let settled=false;
    const finish=value=>{if(settled)return;settled=true;URL.revokeObjectURL(preview);dlg.onclose=closeDialog;dlg.close();resolve(value)};
    dlg.onclose=()=>{if(!settled){settled=true;URL.revokeObjectURL(preview);resolve(null)}closeDialog()};
    $('#saveupload').onclick=()=>finish({caption:$('#newcaption').value.trim(),tags:getTags()});
    $('#cancelupload').onclick=()=>finish(null);
    dlg.showModal();$('#newcaption').focus();
  });
}
function stopCamera(){
  cameraStream?.getTracks().forEach(track=>track.stop());
  cameraStream=null;
}
async function openCamera(){
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera access is not available here. Open Pastel Pages in a secure browser context and try again.');
  dlg.innerHTML='<p class="eyebrow">Take a photo</p><h2>Requesting camera access…</h2><p>Allow camera permission when your browser asks.</p><button id="cancel-camera" class="soft">Cancel</button>';
  dlg.showModal();
  $('#cancel-camera').onclick=()=>dlg.close();
  try{
    cameraStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if(!dlg.open){stopCamera();return}
    dlg.innerHTML='<p class="eyebrow">Take a photo</p><h2>Ready when you are</h2><video id="camera-preview" autoplay playsinline muted></video><div class="dialog-actions"><button id="capture-photo">Take photo</button><button id="cancel-camera" class="soft">Cancel</button></div>';
    $('#camera-preview').srcObject=cameraStream;
    $('#cancel-camera').onclick=()=>dlg.close();
    $('#capture-photo').onclick=guard(async()=>{
      const video=$('#camera-preview');
      if(!video.videoWidth||!video.videoHeight)throw Error('The camera is still starting. Try again in a moment.');
      const canvas=document.createElement('canvas');
      canvas.width=video.videoWidth;canvas.height=video.videoHeight;
      canvas.getContext('2d').drawImage(video,0,0);
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Could not capture this photo.')),'image/jpeg',.92));
      const file=new File([blob],`camera-${Date.now()}.jpg`,{type:'image/jpeg'});
      stopCamera();dlg.close();await add([file]);
    });
  }catch(e){
    if(dlg.open)dlg.close();
    if(e?.name==='NotAllowedError'||e?.name==='PermissionDeniedError')throw Error('Camera permission was denied. Allow camera access in your browser or Android app settings, then try again.');
    if(e?.name==='NotFoundError'||e?.name==='DevicesNotFoundError')throw Error('No camera was found on this device.');
    throw e;
  }
}
const archiveFilename=m=>{
  const time=new Date(m.taken_at||m.uploaded_at||m.taken_on+'T12:00');
  const clock=[time.getHours(),time.getMinutes(),time.getSeconds()].map(n=>String(n).padStart(2,'0')).join('');
  const extension=m.path.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase()||'jpg';
  return`${m.taken_on}_${clock}_${m.id}.${extension}`;
};
const csvCell=value=>`"${String(value??'').replace(/"/g,'""')}"`;
async function downloadMonthArchive(){
  if(!archiveYear||!archiveMonth)throw Error('Choose both a month and a year.');
  if(!window.JSZip)throw Error('ZIP support did not load. Check your connection and try again.');
  const key=`${archiveYear}-${archiveMonth}`;
  const memories=sorted().filter(m=>m.taken_on.startsWith(key));
  if(!memories.length)throw Error('There are no memories saved for that month.');
  say(`Preparing ${memories.length} ${memories.length===1?'photo':'photos'}…`,0);
  const zip=new JSZip(),rows=[['Image','Description','Date','Time']];
  for(const memory of memories){
    const filename=archiveFilename(memory);
    const {signedUrl}=await run(bucket().createSignedUrl(memory.path,3600));
    const response=await fetch(signedUrl);
    if(!response.ok)throw Error(`Could not download ${filename} (${response.status}).`);
    zip.file(filename,await response.blob());
    const time=new Date(memory.taken_at||memory.uploaded_at||memory.taken_on+'T12:00');
    const date=memory.taken_on,timeText=new Intl.DateTimeFormat(undefined,{timeStyle:'short'}).format(time);
    rows.push([filename,memory.caption,date,timeText]);
    zip.file(`${filename}.txt`,`Description: ${memory.caption||''}\nDate: ${date}\nTime: ${timeText}\n`);
  }
  zip.file('manifest.csv',rows.map(row=>row.map(csvCell).join(',')).join('\r\n'));
  const blob=await zip.generateAsync({type:'blob'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=`pastel-pages-${key}.zip`;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  say(`Downloaded ${memories.length} ${memories.length===1?'memory':'memories'} ✨`);
}
const closeDialog=()=>{dlg.step=null;document.body.append(box);if(history.state?.dlg)history.back()};
let adding;
async function add(files){
  if(adding)return say('Please wait for the current upload to finish.');
  adding=true;files=[...files];const failed=[];let cancelled=false;
  try{
    for(const[i,file]of files.entries()){
      try{
        const details=await collectDetails(file,i,files.length);if(!details){cancelled=true;break}
        say(`Saving ${i+1} of ${files.length}`,0);
        const x=await exifr.parse(file,['DateTimeOriginal']).catch(()=>null);
        const taken=x?.DateTimeOriginal instanceof Date&&!isNaN(x.DateTimeOriginal)?x.DateTimeOriginal:new Date();
        const p=await put(file);let memoryId;
        try{
          const data=await run(sb.from('memories').insert({...p,user_id:uid,caption:details.caption,taken_on:iso(taken),taken_at:taken.toISOString()}).select('id').single());
          memoryId=data.id;
            const existingIds=details.tags.filter(t=>t.id).map(t=>t.id),newNames=details.tags.filter(t=>t.isNew).map(t=>t.name);
            const created=await ensureTags(newNames),ids=[...existingIds,...created.map(t=>t.id)];
            if(ids.length)await run(sb.from('memory_tags').insert(ids.map(tag_id=>({memory_id:data.id,tag_id,user_id:uid}))));
        }catch(e){if(memoryId)await run(sb.from('memories').delete().eq('id',memoryId));await run(bucket().remove([p.path,p.thumb]));throw e}
      }catch(e){failed.push(file.name+': '+explain(e))}
    }
    await load();
    say(failed.length?'Some photos were not saved. '+failed.join('; '):cancelled?'Photo selection cancelled.':'Your memories are tucked away safely ✨',failed.length?0:3500);
  }finally{adding=false}
}

const cards=a=>a.map(m=>`<figure tabindex="0" data-id="${m.id}"><img data-p="${m.thumb}" alt="${esc(m.caption||moment(m))}" loading="lazy"><figcaption>${m.caption?`<span class="memory-caption">${esc(m.caption)}</span>`:''}<time class="memory-date" datetime="${esc(m.taken_at||m.taken_on)}">${esc(moment(m))}</time></figcaption></figure>`).join('');
const adder=`<div class="add-actions"><label class="btn">＋ Add from files<input type="file" accept="image/*" multiple hidden class="up"></label><button type="button" class="btn soft camera" data-camera>📷 Take a photo</button></div>`;
const sorted=()=>[...M].sort((a,b)=>(f.asc?1:-1)*(a.taken_on.localeCompare(b.taken_on)||new Date(a.taken_at||a.uploaded_at).getTime()-new Date(b.taken_at||b.uploaded_at).getTime()));
const years=()=>[...new Set(M.map(m=>m.taken_on.slice(0,4)))].sort().reverse();
const sel=(id,opts,v)=>`<select id="${id}">${opts.map(([k,n])=>`<option value="${k}" ${k===v?'selected':''}>${esc(n)}</option>`).join('')}</select>`;

function found(){
    const q=f.q.toLowerCase();
  return sorted().filter(m=>((m.caption||'').toLowerCase().includes(q)||(m.taken_on+' '+day(m.taken_on)).toLowerCase().includes(q))&&(!f.tag||m.memory_tags.some(t=>t.tag_id===f.tag))&&(!f.year||m.taken_on.startsWith(f.year))&&(!f.month||m.taken_on.slice(5,7)===f.month));
}
function render(){
  $('nav').innerHTML=['Home','My Years','All Memories','Tags','Settings'].map(n=>`<button class="${view===n?'on':''}" data-v="${n}">${n}</button>`).join('');
  const empty='<div class="empty-card"><span>✿</span><p>Your first page is waiting. Add a photograph to begin.</p></div>';
  if(view==='Home'){list=sorted().slice(0,8);main.innerHTML=`<section class="welcome-card"><p class="eyebrow">A pocketful of moments</p><h1>Hello, lovely.</h1><p>${M.length} memories kept close</p>${adder}</section><div class="section-heading"><h2>Recent photographs</h2><button class="soft" data-v="All Memories">See all memories</button></div><div class="${galleryClass()}">${cards(list)}</div>${M.length?'':empty}`}
  else if(view==='My Years'){
    main.innerHTML='<h1>My Years</h1>'+(years().map(y=>`<button class="soft" data-y="${y}">${y}</button>`).join('')||empty);
  }else if(view==='Year'){
    list=sorted().filter(m=>m.taken_on.startsWith(f.year)).reverse();
    const months=[...new Set(list.map(m=>m.taken_on.slice(0,7)))];list=months.flatMap(k=>list.filter(m=>m.taken_on.startsWith(k)));
    main.innerHTML=`<h1>My little life in ${f.year}.</h1><p>${list.length} memories across ${months.length} active months</p><textarea id="intro" placeholder="Write an introduction for this year">${esc(Y.find(y=>y.year==f.year)?.intro||'')}</textarea><button id="saveintro">Save introduction</button>`+months.map(k=>`<h2>${new Date(k+'-15').toLocaleString(undefined,{month:'long'})}</h2><div class="${galleryClass()}">${cards(list.filter(m=>m.taken_on.startsWith(k)))}</div>`).join('');
  }else if(view==='All Memories'){
    list=found();
    const archiveYears=years();
    if(!archiveYears.includes(archiveYear)){archiveYear=archiveYears[0]||'';archiveMonth=''}
    const archiveMonths=Array.from({length:12},(_,i)=>[String(i+1).padStart(2,'0'),new Date(2000,i).toLocaleString(undefined,{month:'long'})]);
    main.innerHTML=`<h1>All Memories</h1><section class="settings-card archive-card"><h2>Download a month as ZIP</h2><p>Photos include a description, date, and time, plus a manifest.csv.</p><div class="archive-controls">${sel('archive-month',[['','Choose month'],...archiveMonths],archiveMonth)}${sel('archive-year',[['','Choose year'],...archiveYears.map(y=>[y,y])],archiveYear)}<button id="download-archive" ${archiveYears.length?'':'disabled'}>Download ZIP</button></div></section><div class="filters"><input id="q" placeholder="Search caption or date" value="${esc(f.q)}"> ${sel('year',[['','All years'],...years().map(y=>[y,y])],f.year)} ${sel('month',[['','All months'],...Array.from({length:12},(_,i)=>[String(i+1).padStart(2,'0'),new Date(2000,i).toLocaleString(undefined,{month:'long'})])],f.month)} ${sel('tag',[['','All tags'],...T.map(t=>[t.id,t.name])],f.tag)} ${sel('asc',[['','Newest first'],['1','Oldest first']],f.asc?'1':'')} ${sel('layout',layouts,f.layout)}</div><div id="results"><div class="${galleryClass()}">${cards(list.slice(0,limit))}</div>${list.length>limit?'<button id="more">Show more</button>':list.length?'':'<p>No memories match.</p>'}</div>`;
  }else if(view==='Tags'){
    main.innerHTML=`<h1>Your little labels</h1><p class="page-intro">Make tags for the moments you want to find again.</p><section class="tag-manager"><h2>Create a tag</h2><div class="tag-create-row"><label for="tn">Tag name<input id="tn" placeholder="e.g. Sunday walks" maxlength="40"></label><label for="tc">Pick a color<input id="tc" type="color" value="#c9a7d8"></label><button id="addtag">＋ Create tag</button></div></section><div class="tag-list-heading"><h2>Your tags</h2><span id="tag-count">${T.length} ${T.length===1?'tag':'tags'}</span></div><input id="tag-search" type="search" placeholder="Search your tags…" autocomplete="off"><div class="tag-list">${T.map(t=>`<article class="tag-edit-row" data-t="${t.id}"><span class="tag-swatch" style="--tag-color:${esc(t.color)}"></span><input class="name" aria-label="Tag name" value="${esc(t.name)}" maxlength="40"><input type="color" aria-label="Tag color" value="${esc(t.color)}"><button class="tag-filter-button soft" data-tagfilter="${t.id}">See photos</button><button class="savetag soft">Save</button><button class="deltag remove-tag" aria-label="Delete ${esc(t.name)}">×</button></article>`).join('')||'<p class="empty-tags" id="tag-empty-state">Your tags will live here. Create one above to get started.</p>'}<p class="empty-tags" id="tag-no-results" hidden>No tags match that search.</p></div>`;
  }else main.innerHTML=`<h1>Make it yours</h1><section class="settings-card palette-card"><h2>Pick your color theme</h2><p>Choose a shade, then switch between light and dark themes. Your choice is saved to your backup.</p><div class="palette-grid">${palette.map(([name,color])=>`<button class="palette-swatch ${document.documentElement.dataset.themeColor===color?'selected':''}" data-palette="${color}" style="--swatch:${color}" aria-label="${name}" aria-pressed="${document.documentElement.dataset.themeColor===color}" title="${name}"></button>`).join('')}</div><label class="custom-color" for="theme-color">Or choose any color<input id="theme-color" type="color" value="${document.documentElement.dataset.themeColor||'#bf5e7b'}"></label><div class="theme-mode" role="group" aria-label="Color theme"><button class="${document.documentElement.dataset.themeMode==='light'?'selected':''}" data-mode="light" aria-pressed="${document.documentElement.dataset.themeMode==='light'}">☀ Light</button><button class="${document.documentElement.dataset.themeMode==='dark'?'selected':''}" data-mode="dark" aria-pressed="${document.documentElement.dataset.themeMode==='dark'}">☾ Dark</button></div></section><section class="settings-card"><h2>More little details</h2><label class="setting-row"><span>Choose your font</span>${sel('font',fonts,document.documentElement.dataset.font)}</label><label class="setting-row"><span>Gallery style</span>${sel('layout',layouts,f.layout)}</label></section><section class="settings-card"><h2>Cloud backup</h2><p>Your memories and photos are saved to Supabase. Keep your recovery code safe to restore them on another device.</p><button id="newcode">Replace recovery code</button><button class="soft" id="out">Switch to another backup</button><p class="setting-hint">Your current backup stays open unless the other backup's recovery code works.</p></section>`;
  sign();
}
const signedUrls=new Map();
let signRequest=0;
async function sign(){
  const imgs=[...main.querySelectorAll('img[data-p]')];if(!imgs.length)return;
  const request=++signRequest,now=Date.now(),missing=[...new Set(imgs.map(i=>i.dataset.p).filter(path=>(signedUrls.get(path)?.expires||0)<now))];
  if(missing.length){
    let result;
    try{result=await bucket().createSignedUrls(missing,3600)}catch(e){if(request===signRequest)say(explain(e),8000);return}
    const{data,error}=result;
    if(error){if(request===signRequest)say(explain(error),8000);return}
    data?.forEach((item,i)=>{if(item?.signedUrl)signedUrls.set(missing[i],{url:item.signedUrl,expires:now+55*60*1000})});
  }
  if(request!==signRequest)return;
  imgs.forEach(img=>{const result=signedUrls.get(img.dataset.p);if(result)img.src=result.url});
}

async function open(id){
  const m=list.find(x=>x.id===id);if(!m)return;
  const u=(await run(bucket().createSignedUrl(m.path,3600))).signedUrl;
  dlg.innerHTML=`<img src="${u}" alt=""><p class="memory-timestamp">${esc(moment(m))}</p><label class="field-label" for="cap">Description</label><textarea id="cap" placeholder="Add a little story..." maxlength="4000">${esc(m.caption)}</textarea><div class="memory-details-grid"><label class="field-label" for="date">Date<input id="date" type="date" value="${m.taken_on}"></label><section class="dialog-tag-section"><h3>Find or create tags <span>optional</span></h3><div class="tag-picker"></div></section></div><div class="dialog-actions memory-actions"><div class="memory-navigation"><button id="prev" class="soft">← Previous</button><button id="next" class="soft">Next →</button></div><div class="memory-tools"><button class="soft" id="x">Close</button><label class="btn soft">Replace photo<input id="rep" type="file" accept="image/*" hidden></label><button class="remove-tag" id="del">Delete memory</button><button id="save">Save changes</button></div></div>`;
  const getTags=makeTagPicker(dlg.querySelector('.tag-picker'),T.filter(t=>m.memory_tags.some(x=>x.tag_id===t.id)));
  const step=n=>guard(open)(list[(list.indexOf(m)+n+list.length)%list.length].id);
  dlg.step=step;$('#prev').onclick=()=>step(-1);$('#next').onclick=()=>step(1);$('#x').onclick=()=>dlg.close();
  const done=async()=>{dlg.close();await load();say('Saved')};
  $('#save').onclick=guard(async()=>{
    if(!$('#date').value)throw Error('Choose a date.');
    const oldMoment=new Date(m.taken_at||m.taken_on+'T12:00'),time=[oldMoment.getHours(),oldMoment.getMinutes(),oldMoment.getSeconds()].map(n=>String(n).padStart(2,'0')).join(':');
    const takenAt=new Date(`${$('#date').value}T${time}`);
    const chosen=getTags(),created=await ensureTags(chosen.filter(t=>t.isNew).map(t=>t.name));
    const ids=[...chosen.filter(t=>t.id).map(t=>t.id),...created.map(t=>t.id)],old=m.memory_tags.map(t=>t.tag_id);
    await run(sb.from('memories').update({caption:$('#cap').value,taken_on:$('#date').value,taken_at:takenAt.toISOString()}).eq('id',id));
    if(ids.length)await run(sb.from('memory_tags').upsert(ids.map(tag_id=>({memory_id:id,tag_id,user_id:uid}))));
    const gone=old.filter(t=>!ids.includes(t));if(gone.length)await run(sb.from('memory_tags').delete().eq('memory_id',id).in('tag_id',gone));
    await done();
  });
  $('#rep').onchange=guard(async e=>{if(!e.target.files[0])return;say('Replacing image',0);const p=await put(e.target.files[0]);try{await run(sb.from('memories').update(p).eq('id',id))}catch(err){await bucket().remove([p.path,p.thumb]);throw err}await bucket().remove([m.path,m.thumb]);await done()});
  $('#del').onclick=guard(async()=>{if(!confirm('Delete this memory for good?'))return;await run(sb.from('memories').delete().eq('id',id));await bucket().remove([m.path,m.thumb]);await done()});
  if(!dlg.open){history.pushState({view,year:f.year,dlg:1},'');dlg.showModal()}
}
document.addEventListener('keydown',e=>{if(dlg.open&&dlg.step&&!e.target.matches('input,textarea')){if(e.key==='ArrowLeft')dlg.step(-1);if(e.key==='ArrowRight')dlg.step(1)}if(e.key==='Enter'&&e.target.matches('figure'))guard(open)(e.target.dataset.id)});
let x0;dlg.ontouchstart=e=>x0=e.target.tagName==='IMG'?e.touches[0].clientX:null;
dlg.ontouchend=e=>{const d=e.changedTouches[0].clientX-x0;if(x0!=null&&Math.abs(d)>60)dlg.step?.(d<0?1:-1)};
dlg.onclose=()=>{stopCamera();dlg.step=null;document.body.append(box);if(history.state?.dlg)history.back()};
dlg.oncancel=e=>{if(dlg.dataset.lock)e.preventDefault()};
onpopstate=e=>{
  if(dlg.open){if(!dlg.dataset.lock)dlg.close();return}
  const s=e.state;if(!uid||!s)return;
  if(s.view==='Year')f.year=s.year;else if(view==='Year')f.year='';
  view=s.view;render();
};
const go=()=>{render();history.pushState({view,year:f.year},'');scrollTo(0,0)};
// drag photos onto the page on a laptop
ondragover=e=>e.preventDefault();
ondrop=e=>{e.preventDefault();const a=[...e.dataTransfer.files].filter(x=>x.type.startsWith('image/'));if(uid&&!dlg.open&&a.length)guard(add)(a)};

document.addEventListener('click',guard(async e=>{
  const t=e.target.closest('button,figure');if(!t)return;const row=t.closest('[data-t]')?.dataset.t;
  if(t.dataset.camera)await openCamera();
  else if(t.id==='download-archive')await downloadMonthArchive();
  else if(t.dataset.v){view=t.dataset.v;f.year='';f.month='';limit=40;go()}
  else if(t.dataset.y){view='Year';f.year=t.dataset.y;f.asc=false;go()}
  else if(t.dataset.tagfilter){view='All Memories';f.tag=t.dataset.tagfilter;f.q='';f.year='';f.month='';limit=40;go()}
  else if(t.dataset.id)await open(t.dataset.id);
  else if(t.dataset.palette){await saveSettings({theme_color:t.dataset.palette});applyTheme(t.dataset.palette,document.documentElement.dataset.themeMode);render()}
  else if(t.dataset.mode){await saveSettings({theme_mode:t.dataset.mode});applyTheme(document.documentElement.dataset.themeColor,t.dataset.mode);render()}
  else if(t.id==='more'){limit+=40;render()}
  else if(t.id==='switch-confirm'){
    const code=$('#switch-code').value.trim();
    if(!code)throw Error('Enter the other backup’s recovery code.');
    if(!await run(sb.rpc('claim_code',{input_code:code})))throw Error('That recovery code did not match. Your current backup is still open.');
    dlg.close();await showApp();say('Backup switched ✨');
  }
  else if(t.id==='saveintro'){await run(sb.from('year_settings').upsert({user_id:uid,year:+f.year,intro:$('#intro').value}));await load();say('Saved')}
  else if(t.id==='addtag'){const name=$('#tn').value.trim();if(!name)throw Error('Give your tag a name first.');await run(sb.from('tags').insert({user_id:uid,name,color:$('#tc').value}));await load();say('Tag added ✨')}
  else if(t.classList.contains('savetag')){const[n,c]=t.parentNode.querySelectorAll('input');if(!n.value.trim())throw Error('A tag name cannot be empty.');await run(sb.from('tags').update({name:n.value.trim(),color:c.value}).eq('id',row));await load();say('Tag saved ✨')}
  else if(t.classList.contains('deltag')&&confirm('Delete this tag? Your photos stay.')){await run(sb.from('tags').delete().eq('id',row));await load()}
  else if(t.id==='newcode'&&confirm('Your old code will stop working.'))showCode(await run(sb.rpc('issue_code')));
  else if(t.id==='out')promptSwitchBackup();
}));
main.addEventListener('input',e=>{
  if(e.target.id==='tag-search'){
    const q=e.target.value.trim().toLowerCase(),rows=[...main.querySelectorAll('.tag-edit-row')];
    let shown=0;
    rows.forEach(row=>{const match=row.querySelector('.name').value.toLowerCase().includes(q);row.hidden=!match;if(match)shown++});
    $('#tag-count').textContent=`${shown} of ${T.length} ${T.length===1?'tag':'tags'}`;
    const empty=$('#tag-empty-state');if(empty)empty.hidden=!!q;
    $('#tag-no-results').hidden=shown>0||!q;
    return;
  }
  if(e.target.id!=='q')return;f.q=e.target.value;limit=40;list=found();
  $('#results').innerHTML=list.length?`<div class="${f.layout}">${cards(list.slice(0,limit))}</div>${list.length>limit?'<button id="more">Show more</button>':''}`:'<p>No memories match.</p>';sign();
});
main.addEventListener('change',guard(async e=>{
  const t=e.target;
  if(t.classList.contains('up')){const files=[...t.files];t.value='';await add(files)}
  else if(t.id==='archive-month'){archiveMonth=t.value}
  else if(t.id==='archive-year'){archiveYear=t.value}
  else if(t.id==='theme-color'){await saveSettings({theme_color:t.value});applyTheme(t.value,document.documentElement.dataset.themeMode)}
  else if(t.id==='font'){await saveSettings({font:t.value});document.documentElement.dataset.font=t.value}
  else if(t.id==='layout'){f.layout=t.value;limit=40;await saveSettings({gallery_layout:t.value});render()}
  else if(['year','month','tag','asc'].includes(t.id)){f[t.id]=t.id==='asc'?!!t.value:t.value;limit=40;render()}
}));
async function initialize(){
 try{
  const authData=await run(sb.auth.getSession());
  let session=authData?.session;
  if(!session){
    const created=await run(sb.auth.signInAnonymously());
    if(!created?.session)throw Error('Supabase did not create a session. Enable Anonymous Sign-Ins in Authentication settings.');
    session=created.session;
  }
  if(await run(sb.rpc('ok')))await showApp();else $('#auth').hidden=false;
 }catch(e){$('#auth').hidden=false;say(explain(e)||'Could not connect to Supabase. Check your project settings.',8000)}
}
initialize();
