if(!window.supabase||!window.CFG||CFG.url.includes('YOUR-')){document.body.textContent='Pastel Pages could not start. Check your connection and the values in config.js.';throw Error('setup')}
const sb=supabase.createClient(CFG.url,CFG.key),$=s=>document.querySelector(s),main=$('main'),dlg=$('dialog');
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const box=$('#msg'),say=(t,ms=4000)=>{(dlg.open?dlg:document.body).append(box);box.textContent=t;clearTimeout(say.t);if(ms)say.t=setTimeout(()=>box.textContent='',ms)};
const run=async q=>{const{data,error}=await q;if(error)throw error;return data};
const guard=f=>async(...a)=>{try{await f(...a)}catch(e){say(e.message,8000)}};
const bucket=()=>sb.storage.from('photos');
let uid,M=[],T=[],Y=[],view='Home',f={q:'',tag:'',month:'',year:'',asc:false,layout:'grid'},limit=40,list=[];
const day=d=>new Date(d+'T12:00').toLocaleDateString(undefined,{dateStyle:'long'});
const iso=d=>[d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');

async function all(table,sel,order){let out=[];for(let i=0;;i+=1000){const d=await run(sb.from(table).select(sel).order(order).range(i,i+999));out.push(...d);if(d.length<1000)return out}}
async function load(){
  [M,T,Y]=await Promise.all([all('memories','*,memory_tags(tag_id)','id'),all('tags','*','name'),all('year_settings','*','year')]);
  const s=await run(sb.from('user_settings').select().maybeSingle());document.documentElement.dataset.theme=s?.theme||'strawberry';
  render();
}
async function start(){uid=(await run(sb.auth.getUser())).user.id;$('#auth').hidden=true;$('#app').hidden=false;history.replaceState({view},'');await load()}

function showCode(c){
  dlg.innerHTML=`<h2>Your recovery code</h2><p>Save it now. You need it to sign in, and it will not be shown again.</p><h3>${c}</h3><button id="cp">Copy</button><button id="dl">Download</button><button class="soft" id="x">I saved it</button>`;
  $('#cp').onclick=guard(async()=>{await navigator.clipboard.writeText(c);say('Copied')});
  $('#dl').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([c]));a.download='pastel-pages-recovery-code.txt';a.click()};
  $('#x').onclick=()=>{delete dlg.dataset.lock;dlg.close()};dlg.dataset.lock=1;dlg.showModal();
}
const auth=isNew=>guard(async()=>{
  const cred={email:$('#email').value.trim(),password:$('#pass').value};
  if(isNew&&cred.password.length<8)throw Error('Use at least 8 characters.');
  const d=await run(isNew?sb.auth.signUp(cred):sb.auth.signInWithPassword(cred));
  if(!d.session)return say('Confirm your email, then sign in and leave the code blank.',0);
  if(!await run(sb.rpc('has_code')))showCode(await run(sb.rpc('issue_code')));
  else{try{if(!await run(sb.rpc('verify_code',{c:$('#code').value})))throw Error('That recovery code did not match.')}catch(e){await sb.auth.signOut();throw e}}
  await start();
});
let busy;
const submit=isNew=>async()=>{if(busy)return;busy=true;$('#signin').disabled=$('#signup').disabled=true;await auth(isNew)();busy=false;$('#signin').disabled=$('#signup').disabled=false};
$('#signup').onclick=submit(true);$('#signin').onclick=submit(false);
$('#auth').onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('input')){e.preventDefault();submit(false)()}};

async function shrink(file){
  const i=await createImageBitmap(file),r=Math.min(1,500/Math.max(i.width,i.height)),c=document.createElement('canvas');
  c.width=i.width*r;c.height=i.height*r;c.getContext('2d').drawImage(i,0,0,c.width,c.height);
  return new Promise(res=>c.toBlob(res,'image/jpeg',.82));
}
async function put(file){
  const base=uid+'/'+crypto.randomUUID(),path=base+'.'+(file.name.match(/\.(\w+)$/)?.[1]||'jpg').toLowerCase(),thumb=base+'_t.jpg';
  const small=await shrink(file);
  await run(bucket().upload(path,file));
  try{await run(bucket().upload(thumb,small))}catch(e){await bucket().remove([path]);throw e}
  return{path,thumb};
}
let adding;
async function add(files){
  if(adding)return say('Please wait for the current upload to finish.');adding=true;files=[...files];
  const failed=[];
  for(const[i,file]of[...files].entries()){
    say(`Saving ${i+1} of ${files.length}`,0);
    try{
      const x=await exifr.parse(file,['DateTimeOriginal']).catch(()=>null),p=await put(file);
      try{await run(sb.from('memories').insert({...p,taken_on:iso(x?.DateTimeOriginal instanceof Date&&!isNaN(x.DateTimeOriginal)?x.DateTimeOriginal:new Date())}))}
      catch(e){await bucket().remove([p.path,p.thumb]);throw e}
    }catch(e){failed.push(file.name+': '+e.message)}
  }
  adding=false;await load();say(failed.length?'Not saved. '+failed.join('; '):'Saved to your pages',failed.length?0:3000);
}

const cards=a=>a.map(m=>`<figure tabindex="0" data-id="${m.id}"><img data-p="${m.thumb}" alt="${esc(m.caption||day(m.taken_on))}" loading="lazy"><figcaption>${esc(m.caption||day(m.taken_on))}</figcaption></figure>`).join('');
const adder=`<label class="btn">Add memory<input type="file" accept="image/*" multiple hidden class="up"></label><label class="btn soft camera">Take photo<input type="file" accept="image/*" capture="environment" hidden class="up"></label>`;
const sorted=()=>[...M].sort((a,b)=>(f.asc?1:-1)*(a.taken_on.localeCompare(b.taken_on)||a.uploaded_at.localeCompare(b.uploaded_at)));
const years=()=>[...new Set(M.map(m=>m.taken_on.slice(0,4)))].sort().reverse();
const sel=(id,opts,v)=>`<select id="${id}">${opts.map(([k,n])=>`<option value="${k}" ${k===v?'selected':''}>${esc(n)}</option>`).join('')}</select>`;

function found(){
    const q=f.q.toLowerCase();
  return sorted().filter(m=>(m.caption.toLowerCase().includes(q)||(m.taken_on+' '+day(m.taken_on)).toLowerCase().includes(q))&&(!f.tag||m.memory_tags.some(t=>t.tag_id===f.tag))&&(!f.year||m.taken_on.startsWith(f.year))&&(!f.month||m.taken_on.slice(5,7)===f.month));
}
function render(){
  $('nav').innerHTML=['Home','My Years','All Memories','Tags','Settings'].map(n=>`<button class="${view===n?'on':''}" data-v="${n}">${n}</button>`).join('');
  const empty='<p>Your first page is waiting. Add a photograph to begin.</p>';
  if(view==='Home'){list=sorted().slice(0,8);main.innerHTML=`<h1>Hello. It is ${new Date().getFullYear()}.</h1><p>${M.length} memories kept</p>${adder}<h2>Recent photographs</h2><div class="grid">${cards(list)}</div>${M.length?'':empty}`}
  else if(view==='My Years'){
    main.innerHTML='<h1>My Years</h1>'+(years().map(y=>`<button class="soft" data-y="${y}">${y}</button>`).join('')||empty);
  }else if(view==='Year'){
    list=sorted().filter(m=>m.taken_on.startsWith(f.year)).reverse();
    const months=[...new Set(list.map(m=>m.taken_on.slice(0,7)))];list=months.flatMap(k=>list.filter(m=>m.taken_on.startsWith(k)));
    main.innerHTML=`<h1>My little life in ${f.year}.</h1><p>${list.length} memories across ${months.length} active months</p><textarea id="intro" placeholder="Write an introduction for this year">${esc(Y.find(y=>y.year==f.year)?.intro||'')}</textarea><button id="saveintro">Save introduction</button>`+months.map(k=>`<h2>${new Date(k+'-15').toLocaleString(undefined,{month:'long'})}</h2><div class="grid">${cards(list.filter(m=>m.taken_on.startsWith(k)))}</div>`).join('');
  }else if(view==='All Memories'){
    list=found();
    main.innerHTML=`<h1>All Memories</h1><div class="filters"><input id="q" placeholder="Search caption or date" value="${esc(f.q)}"> ${sel('year',[['','All years'],...years().map(y=>[y,y])],f.year)} ${sel('month',[['','All months'],...Array.from({length:12},(_,i)=>[String(i+1).padStart(2,'0'),new Date(2000,i).toLocaleString(undefined,{month:'long'})])],f.month)} ${sel('tag',[['','All tags'],...T.map(t=>[t.id,t.name])],f.tag)} ${sel('asc',[['','Newest first'],['1','Oldest first']],f.asc?'1':'')} ${sel('layout',[['grid','Grid'],['timeline','Timeline']],f.layout)}</div><div id="results"><div class="${f.layout==='grid'?'grid':'timeline'}">${cards(list.slice(0,limit))}</div>${list.length>limit?'<button id="more">Show more</button>':list.length?'':'<p>No memories match.</p>'}</div>`;
  }else if(view==='Tags'){
    main.innerHTML=`<h1>Tags</h1><input id="tn" placeholder="New tag name" maxlength="40"><input id="tc" type="color" value="#c9a7d8"><button id="addtag">Create tag</button>`+T.map(t=>`<p data-t="${t.id}"><input class="name" value="${esc(t.name)}" maxlength="40"><input type="color" value="${esc(t.color)}"><button class="savetag">Save</button><button class="soft deltag">Delete</button></p>`).join('');
  }else main.innerHTML=`<h1>Settings</h1><h2>Theme</h2>${sel('theme',[['strawberry','Strawberry Milk'],['lavender','Lavender Dreams'],['garden','Pastel Garden'],['midnight','Midnight Memories']],document.documentElement.dataset.theme)}<h2>Backup and recovery</h2><p>Changes are saved to your cloud account as you make them.</p><button id="newcode">Replace recovery code</button><button class="soft" id="out">Sign out</button>`;
  sign();
}
async function sign(){
  const imgs=[...main.querySelectorAll('img[data-p]')];if(!imgs.length)return;
  const{data,error}=await bucket().createSignedUrls(imgs.map(i=>i.dataset.p),3600);
  if(error)return say(error.message);
  imgs.forEach((e,i)=>e.src=data[i].signedUrl);
}

async function open(id){
  const m=list.find(x=>x.id===id);if(!m)return;
  const u=(await run(bucket().createSignedUrl(m.path,3600))).signedUrl;
  dlg.innerHTML=`<img src="${u}" alt=""><textarea id="cap" placeholder="Caption" maxlength="4000">${esc(m.caption)}</textarea><input id="date" type="date" value="${m.taken_on}"><p>${T.map(t=>`<label style="border-bottom:4px solid ${esc(t.color)};margin-right:12px"><input type="checkbox" value="${t.id}" ${m.memory_tags.some(x=>x.tag_id===t.id)?'checked':''}> ${esc(t.name)}</label>`).join('')}</p><button id="prev">Previous</button><button id="next">Next</button><button id="save">Save</button><label class="btn soft">Replace image<input id="rep" type="file" accept="image/*" hidden></label><button class="soft" id="del">Delete</button><button class="soft" id="x">Close</button>`;
  const step=n=>guard(open)(list[(list.indexOf(m)+n+list.length)%list.length].id);
  dlg.step=step;$('#prev').onclick=()=>step(-1);$('#next').onclick=()=>step(1);$('#x').onclick=()=>dlg.close();
  const done=async()=>{dlg.close();await load();say('Saved')};
  $('#save').onclick=guard(async()=>{
    if(!$('#date').value)throw Error('Choose a date.');
    const ids=[...dlg.querySelectorAll(':checked')].map(c=>c.value),old=m.memory_tags.map(t=>t.tag_id);
    await run(sb.from('memories').update({caption:$('#cap').value,taken_on:$('#date').value}).eq('id',id));
    if(ids.length)await run(sb.from('memory_tags').upsert(ids.map(tag_id=>({memory_id:id,tag_id}))));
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
dlg.onclose=()=>{dlg.step=null;document.body.append(box);if(history.state?.dlg)history.back()};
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
  if(t.dataset.v){view=t.dataset.v;f.year='';f.month='';limit=40;go()}
  else if(t.dataset.y){view='Year';f.year=t.dataset.y;f.asc=false;go()}
  else if(t.dataset.id)await open(t.dataset.id);
  else if(t.id==='more'){limit+=40;render()}
  else if(t.id==='saveintro'){await run(sb.from('year_settings').upsert({user_id:uid,year:+f.year,intro:$('#intro').value}));await load();say('Saved')}
  else if(t.id==='addtag'){await run(sb.from('tags').insert({name:$('#tn').value.trim(),color:$('#tc').value}));await load()}
  else if(t.classList.contains('savetag')){const[n,c]=t.parentNode.querySelectorAll('input');await run(sb.from('tags').update({name:n.value.trim(),color:c.value}).eq('id',row));await load();say('Saved')}
  else if(t.classList.contains('deltag')&&confirm('Delete this tag? Your photos stay.')){await run(sb.from('tags').delete().eq('id',row));await load()}
  else if(t.id==='newcode'&&confirm('Your old code will stop working.'))showCode(await run(sb.rpc('issue_code')));
  else if(t.id==='out'){await sb.auth.signOut();location.reload()}
}));
main.addEventListener('input',e=>{
  if(e.target.id!=='q')return;f.q=e.target.value;limit=40;list=found();
  $('#results').innerHTML=list.length?`<div class="${f.layout}">${cards(list.slice(0,limit))}</div>${list.length>limit?'<button id="more">Show more</button>':''}`:'<p>No memories match.</p>';sign();
});
main.addEventListener('change',guard(async e=>{
  const t=e.target;
  if(t.classList.contains('up'))await add(t.files);
  else if(t.id==='theme'){await run(sb.from('user_settings').upsert({user_id:uid,theme:t.value}));document.documentElement.dataset.theme=t.value}
  else if(['year','month','tag','asc','layout'].includes(t.id)){f[t.id]=t.id==='asc'?!!t.value:t.value;limit=40;render()}
}));
guard(async()=>{
  const{data}=await sb.auth.getSession();
  if(data.session&&await run(sb.rpc('ok')))await start();else{if(data.session)await sb.auth.signOut();$('#auth').hidden=false}
})();
