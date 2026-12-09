"use strict";
{
/* =========================================================
   Player de audiolivros do diário.
   ?k=<chave do acervo> → gravação LibriVox (domínio público) no Internet Archive.
   A lista de capítulos vem do archive.org; a posição fica salva no Supabase
   (reader_progress, book_key 'audio:<chave>') e também no aparelho.
   ========================================================= */
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const params=new URLSearchParams(location.search);
const KEY=(params.get('k')||'').match(/^a\d{2}$/)?params.get('k'):null;
const AUD=KEY&&window.AUDIO?window.AUDIO[KEY]:null;
const ITEM=KEY&&window.ACERVO?window.ACERVO.livros.find(v=>v.k===KEY):null;
const bookKey='audio:'+KEY;
const RATES=[0.8,1,1.15,1.25,1.5,1.75,2];
const SLEEP=[0,15,30,60,-1]; // minutos; -1 = fim do capítulo
const LANG={pt:'em português',en:'em inglês'};
const audio=$('#o-audio');

let sb=null,user=null,tracks=[],idx=0,total=0,saveT=null,lastSaved=0,sleepI=0,sleepT=null,seeking=false,triedLow=false,want=false;
let prefs={rate:1,q:'alta'};
try{Object.assign(prefs,JSON.parse(localStorage.getItem('ouvir-prefs')||'{}'))}catch(e){}
const savePrefs=()=>localStorage.setItem('ouvir-prefs',JSON.stringify(prefs));

function msg(html){const m=$('#o-msg');m.innerHTML=html;m.hidden=false}
function toast(t){const el=$('#otoast');el.textContent=t;el.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>el.hidden=true,2600)}
function fmt(s){s=Math.max(0,Math.floor(s||0));const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;
  return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(x).padStart(2,'0')}
function hm(s){const h=Math.floor(s/3600),m=Math.round(s%3600/60);return h?h+' h '+(m?m+' min':''):m+' min'}
const secs=l=>{l=String(l||'0');return l.includes(':')?l.split(':').reduce((a,x)=>a*60+parseFloat(x),0)|0:Math.round(parseFloat(l)||0)};

/* ---------- capítulos (archive.org) ---------- */
async function loadTracks(){
  const ck='ouvir-cap-'+KEY;
  try{const c=JSON.parse(localStorage.getItem(ck)||'null');if(c&&c.v===1&&Date.now()-c.at<7*864e5&&c.t.length)return c.t}catch(e){}
  const all=[];
  for(let i=0;i<AUD.ia.length;i++){const id=AUD.ia[i];
    const r=await fetch('https://archive.org/metadata/'+encodeURIComponent(id)+'/files',{credentials:'omit'});
    if(!r.ok)throw new Error('archive '+r.status);
    const fs=((await r.json()).result||[]).filter(f=>/_64kb\.mp3$/.test(f.name));
    const names=new Set(fs.map(f=>f.name));
    fs.sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}));
    for(const f of fs){const base=f.name.replace(/_64kb\.mp3$/,'');
      all.push({ia:id,base,title:(f.title||base).slice(0,120),sec:secs(f.length)})}}
  if(!all.length)throw new Error('sem faixas');
  try{localStorage.setItem(ck,JSON.stringify({v:1,at:Date.now(),t:all}))}catch(e){}
  return all}
const src=(t,low)=>'https://archive.org/download/'+encodeURIComponent(t.ia)+'/'+encodeURIComponent(t.base)+(low?'_64kb':'')+'.mp3';
const before=i=>tracks.slice(0,i).reduce((s,t)=>s+t.sec,0);

/* ---------- progresso ---------- */
function position(){return before(idx)+(audio.currentTime||0)}
function persist(force){
  const loc='t:'+idx+':'+Math.floor(audio.currentTime||0);const pct=total?Math.min(100,position()/total*100):0;
  try{localStorage.setItem('ouvir-pos-'+KEY,JSON.stringify({loc,at:Date.now()}))}catch(e){}
  if(!user||!sb)return;
  if(!force&&Date.now()-lastSaved<15000)return;lastSaved=Date.now();
  clearTimeout(saveT);saveT=setTimeout(async()=>{
    const {error}=await sb.from('reader_progress').upsert({user_id:user.id,book_key:bookKey,loc,percent:+pct.toFixed(2)},{onConflict:'user_id,book_key'});
    if(error)console.error(error)},force?0:300)}
async function savedLoc(){
  let local=null;try{local=JSON.parse(localStorage.getItem('ouvir-pos-'+KEY)||'null')}catch(e){}
  if(user&&sb){const {data}=await sb.from('reader_progress').select('loc,updated_at').eq('book_key',bookKey).maybeSingle();
    if(data&&(!local||Date.parse(data.updated_at)>=local.at))return data.loc}
  return local&&local.loc}

/* ---------- tocar ---------- */
function load(i,at,play){
  idx=Math.max(0,Math.min(tracks.length-1,i));triedLow=false;
  const t=tracks[idx];audio.src=src(t,prefs.q==='economia');audio.playbackRate=prefs.rate;
  const start=at||0;
  audio.addEventListener('loadedmetadata',()=>{if(start)audio.currentTime=Math.min(start,(audio.duration||start+1)-1);audio.playbackRate=prefs.rate},{once:true});
  want=!!play;if(play)audio.play().catch(()=>{});
  drawNow();drawList();mediaSession()}
function drawNow(){const t=tracks[idx];if(!t)return;
  $('#o-now').textContent='Capítulo '+(idx+1)+' de '+tracks.length+' · '+t.title;
  document.title=t.title+' · '+(ITEM?ITEM.t:'Audiolivro')}
function drawTime(){if(seeking)return;const d=audio.duration||tracks[idx]?.sec||0,c=audio.currentTime||0;
  $('#o-seek').value=d?Math.round(c/d*1000):0;$('#o-cur').textContent=fmt(c);$('#o-left').textContent='-'+fmt(d-c);
  const p=total?position()/total*100:0;$('#o-bar').style.width=p+'%';
  $('#o-total').textContent=Math.floor(p)+'% do livro · faltam '+hm(Math.max(0,total-position())/prefs.rate)+(prefs.rate!==1?' nesta velocidade':'')}
function drawPlay(){const p=!audio.paused;$('#o-play').textContent=p?'⏸':'▶';$('#o-play').setAttribute('aria-label',p?'Pausar':'Tocar')}
function drawList(){
  $('#o-list').innerHTML=tracks.map((t,i)=>'<li><button type="button" data-i="'+i+'"'+(i===idx?' aria-current="true"':'')+' class="'+(i<idx?'done':'')+'">'
    +'<span class="n">'+(i<idx?'✓':i+1)+'</span><span class="tt">'+esc(t.title)+'</span><span class="d">'+fmt(t.sec)+'</span></button></li>').join('');
  const cur=$('#o-list [aria-current]'),ol=$('#o-list');if(cur)ol.scrollTop=Math.max(0,cur.parentElement.offsetTop-ol.offsetTop-ol.clientHeight/2+cur.offsetHeight/2)}
$('#o-list').addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b)load(+b.dataset.i,0,true)});

$('#o-play').onclick=()=>{if(audio.paused){want=true;audio.play().catch(()=>toast('Toque de novo para começar.'))}else{want=false;audio.pause()}};
$('#o-back').onclick=()=>{audio.currentTime=Math.max(0,audio.currentTime-15)};
$('#o-fwd').onclick=()=>{audio.currentTime=Math.min((audio.duration||1e9)-1,audio.currentTime+30)};
$('#o-prev').onclick=()=>{if(audio.currentTime>5)audio.currentTime=0;else if(idx>0)load(idx-1,0,want)};
$('#o-next').onclick=()=>{if(idx<tracks.length-1)load(idx+1,0,want)};
const seek=$('#o-seek');
seek.addEventListener('input',()=>{seeking=true;const d=audio.duration||tracks[idx].sec;$('#o-cur').textContent=fmt(seek.value/1000*d)});
seek.addEventListener('change',()=>{const d=audio.duration||tracks[idx].sec;audio.currentTime=seek.value/1000*d;seeking=false;persist(true)});

audio.addEventListener('timeupdate',()=>{drawTime();if(!audio.paused)persist(false)});
audio.addEventListener('play',()=>{drawPlay();if(navigator.mediaSession)navigator.mediaSession.playbackState='playing'});
audio.addEventListener('pause',()=>{drawPlay();persist(true);if(navigator.mediaSession)navigator.mediaSession.playbackState='paused'});
audio.addEventListener('ended',()=>{
  if(SLEEP[sleepI]===-1){setSleep(0);toast('Boa noite! Parei no fim do capítulo.');load(Math.min(idx+1,tracks.length-1),0,false);persist(true);return}
  if(idx<tracks.length-1)load(idx+1,0,true);else{persist(true);toast('Fim do livro. Que leitura! 🎉')}});
audio.addEventListener('error',()=>{
  if(!audio.src)return;
  if(prefs.q!=='economia'&&!triedLow){triedLow=true;const at=audio.currentTime,play=want;audio.src=src(tracks[idx],true);
    audio.addEventListener('loadedmetadata',()=>{if(at)audio.currentTime=at},{once:true});if(play)audio.play().catch(()=>{});return}
  toast('Não consegui carregar este capítulo. Verifique a internet.')});
addEventListener('pagehide',()=>persist(true));
document.addEventListener('visibilitychange',()=>{if(document.hidden)persist(true)});

/* ---------- opções ---------- */
function drawOpts(){$('#o-rate').textContent=String(prefs.rate).replace('.',',')+'×';
  $('#o-q').textContent=prefs.q==='economia'?'Economia de dados':'Alta qualidade';
  $('#o-q').setAttribute('aria-pressed',prefs.q==='economia');
  const s=SLEEP[sleepI];$('#o-sleep').textContent=s===0?'☾ Timer':s===-1?'☾ Fim do capítulo':'☾ '+s+' min';$('#o-sleep').classList.toggle('on',s!==0)}
$('#o-rate').onclick=()=>{prefs.rate=RATES[(RATES.indexOf(prefs.rate)+1)%RATES.length]||1;audio.playbackRate=prefs.rate;savePrefs();drawOpts();drawTime()};
$('#o-q').onclick=()=>{prefs.q=prefs.q==='economia'?'alta':'economia';savePrefs();drawOpts();
  const at=audio.currentTime;load(idx,at,want);toast(prefs.q==='economia'?'Modo economia: gasta menos internet.':'Alta qualidade: som original da gravação.')};
function setSleep(i){sleepI=i;clearTimeout(sleepT);const s=SLEEP[i];
  if(s>0)sleepT=setTimeout(()=>{fadeOut();setSleep(0)},s*60000);drawOpts()}
function fadeOut(){const v0=audio.volume;let k=0;const it=setInterval(()=>{k++;audio.volume=Math.max(0,v0*(1-k/20));if(k>=20){clearInterval(it);want=false;audio.pause();audio.volume=v0;toast('Boa noite! O audiolivro pausou.')}},250)}
$('#o-sleep').onclick=()=>{setSleep((sleepI+1)%SLEEP.length);const s=SLEEP[sleepI];
  toast(s===0?'Timer desligado.':s===-1?'Vou pausar no fim deste capítulo.':'Vou pausar em '+s+' minutos.')};

document.addEventListener('keydown',e=>{if(e.target.closest('input,textarea,button'))return;
  if(e.key===' '){e.preventDefault();$('#o-play').click()}else if(e.key==='ArrowLeft')$('#o-back').click();else if(e.key==='ArrowRight')$('#o-fwd').click()});

/* ---------- tela de bloqueio / fones ---------- */
function mediaSession(){if(!('mediaSession' in navigator))return;const t=tracks[idx];
  try{navigator.mediaSession.metadata=new MediaMetadata({title:t.title,artist:ITEM?ITEM.a:'',album:ITEM?ITEM.t:'',
    artwork:ITEM&&ITEM.cv?[{src:'https://covers.openlibrary.org/b/id/'+ITEM.cv+'-L.jpg',sizes:'400x600',type:'image/jpeg'}]:[]})}catch(e){}
  const h={play:()=>{want=true;audio.play()},pause:()=>{want=false;audio.pause()},seekbackward:()=>$('#o-back').click(),seekforward:()=>$('#o-fwd').click(),
    previoustrack:()=>$('#o-prev').click(),nexttrack:()=>$('#o-next').click()};
  for(const [a,f] of Object.entries(h)){try{navigator.mediaSession.setActionHandler(a,f)}catch(e){}}}

/* ---------- início ---------- */
(async()=>{
  if(!AUD){msg('Este livro ainda não tem audiolivro aqui.<br><a href="./#acervo">Voltar ao acervo</a>');return}
  try{const {SUPABASE_URL,SUPABASE_KEY}=window.APP_CONFIG;sb=supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
    const {data:{session}}=await sb.auth.getSession();user=session?session.user:null}catch(e){console.error(e)}
  const title=ITEM?ITEM.t:'Audiolivro';
  $('#o-title').textContent=title;$('#o-author').textContent=(ITEM?ITEM.a+' · ':'')+'narrado '+(LANG[AUD.lang]||'');
  $('#o-cover').innerHTML=ITEM&&ITEM.cv?'<img alt="" src="https://covers.openlibrary.org/b/id/'+encodeURIComponent(ITEM.cv)+'-M.jpg">':'<span>🎧</span>';
  const img=$('#o-cover img');if(img)img.addEventListener('error',()=>{$('#o-cover').innerHTML='<span>🎧</span>'});
  msg('Abrindo o audiolivro…');
  try{tracks=await loadTracks()}catch(e){console.error(e);msg('Não consegui buscar os capítulos no Internet Archive. Verifique a internet e recarregue a página.');return}
  total=tracks.reduce((s,t)=>s+t.sec,0);
  $('#o-msg').hidden=true;$('#player').hidden=false;$('#chapters').hidden=false;
  const ids=AUD.ia.map(id=>'<a href="https://archive.org/details/'+encodeURIComponent(id)+'" target="_blank" rel="noopener">Internet Archive</a>');
  $('#o-credit').innerHTML='Gravação do <a href="https://librivox.org" target="_blank" rel="noopener">LibriVox</a>, lida por voluntários e em domínio público. Áudio servido pelo '+[...new Set(ids)][0]+'.'
    +(AUD.lang!=='pt'?' Este livro só tem gravação completa '+(LANG[AUD.lang]||'em outro idioma')+'.':'')+(user?'':' Entre no diário para guardar a posição em qualquer aparelho.');
  $('#o-credit').hidden=false;
  let i=0,at=0;const loc=await savedLoc().catch(()=>null);
  const m=loc&&/^t:(\d+):(\d+)$/.exec(loc);if(m){i=Math.min(+m[1],tracks.length-1);at=+m[2]}
  load(i,at,false);drawOpts();drawPlay();drawTime();
  if(m&&(i||at))toast('Continuando de onde você parou.')
})();
}
