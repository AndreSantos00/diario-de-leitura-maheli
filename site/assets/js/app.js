"use strict";
{
/* =========================================================
   Diário de leitura: lógica do app.
   A configuração do Supabase fica em assets/js/config.js.
   ========================================================= */
const {SUPABASE_URL,SUPABASE_KEY}=window.APP_CONFIG;
const sb=supabase.createClient(SUPABASE_URL,SUPABASE_KEY);

/* ---------- utilidades ---------- */
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const parse=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const todayS=()=>ymd(new Date());
const uuid=()=>crypto.randomUUID?crypto.randomUUID():'10000000-1000-4000-8000-100000000000'.replace(/[018]/g,c=>(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16));
const MON=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const fmtLong=s=>parse(s).toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
const plural=(n,a,b)=>n+' '+(n===1?a:b);
const okImg=u=>typeof u==='string'&&/^(data:image\/|https:\/\/)/.test(u);
const PEN='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';

/* ---------- estado ---------- */
let S={books:[],logs:[],goal:30,lastBook:null};
let user=null,mode='pages',selDay=todayS(),viewM=new Date();viewM.setDate(1);
let editBook=null,pendCover=undefined,pendRating=null,editEnt=null,acCat='all',acQ='',acItem=null;
function note(t){$('#savenote').textContent=t}
const ACV=window.ACERVO||{categorias:[],livros:[]};
let EB={};fetch('livros/index.json').then(r=>r.ok?r.json():{}).then(j=>{EB=j||{};if($('#acdlg').open&&acItem)openAc(acItem.k)}).catch(()=>{});
const LANG={pt:'em português',en:'em inglês',fr:'em francês'};
const catName=id=>(ACV.categorias.find(c=>c.id===id)||{}).nome||'';
const olCover=(id,size)=>'https://covers.openlibrary.org/b/id/'+encodeURIComponent(id)+'-'+(size||'M')+'.jpg';

/* =========================================================
   Camada de dados (Supabase)
   ========================================================= */
const toBook=r=>({id:r.id,title:r.title,author:r.author||'',total:r.total_pages,base:r.start_page||0,cover:r.cover_url||null,
  status:r.status||'reading',fin:r.finished_on||null,rating:r.rating||null,key:r.catalog_key||null,pdf:r.pdf_path||null});
const fromBook=b=>({id:b.id,title:b.title,author:b.author||null,total_pages:b.total,start_page:b.base||0,cover_url:b.cover||null,
  status:b.status||'reading',finished_on:b.fin||null,rating:b.rating||null,catalog_key:b.key||null,pdf_path:b.pdf||null});
const toLog=r=>({id:r.id,book:r.book_id,date:r.read_on,pages:r.pages});
const fromLog=l=>({id:l.id,book_id:l.book,read_on:l.date,pages:l.pages});

async function run(p,msg){const {error}=await p;if(error){console.error(error);toast((msg||'Não consegui salvar')+'. Recarregando seus dados…');await loadAll();return false}
  note('Tudo salvo na nuvem. Conectada como '+user.email+'.');return true}
async function loadAll(){
  const [b,l,s]=await Promise.all([
    sb.from('books').select('*').order('created_at'),
    sb.from('reading_logs').select('id,book_id,read_on,pages').order('read_on'),
    sb.from('reading_settings').select('*').maybeSingle()]);
  if(b.error||l.error||s.error){note('Não consegui carregar seus dados. Verifique a internet e recarregue a página.');return}
  S.books=b.data.map(toBook);S.logs=l.data.map(toLog);
  S.goal=s.data?s.data.daily_goal:30;S.lastBook=s.data?s.data.last_book_id:null;
  note('Tudo salvo na nuvem. Conectada como '+user.email+'.');render();offerLocal()}
const saveSettings=()=>run(sb.from('reading_settings').upsert({user_id:user.id,daily_goal:S.goal,last_book_id:S.lastBook}));
const saveBook=b=>run(sb.from('books').update(fromBook(b)).eq('id',b.id));
async function uploadCover(bookId,dataUrl){
  const blob=await (await fetch(dataUrl)).blob();
  const path=user.id+'/'+bookId+'-'+Date.now()+'.jpg';
  const {error}=await sb.storage.from('covers').upload(path,blob,{contentType:'image/jpeg',upsert:true});
  if(error)throw error;return sb.storage.from('covers').getPublicUrl(path).data.publicUrl}

/* ---------- PDF próprio (bucket privado "pdfs") ---------- */
const PDF_MAX=50*1024*1024;
async function uploadPdf(b,file){const path=user.id+'/'+b.id+'.pdf';
  const {error}=await sb.storage.from('pdfs').upload(path,file,{contentType:'application/pdf',upsert:true});
  if(error)throw error;return path}
const removePdf=path=>path?sb.storage.from('pdfs').remove([path]):null;

/* ---------- onde ler (só fontes legais) ---------- */
const enc=encodeURIComponent;
const lnk=(href,txt)=>'<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(txt)+'</a>';
function readHTML(title,author,x,mine,noTop){const q=(title+' '+(author||'')).trim();let h='';
  const eb=x&&EB[x.k];
  if(x&&x.dp)h+='<span class="badge free">Domínio público: leitura gratuita</span><p>A obra é livre no Brasil porque o autor morreu há mais de 70 anos. Algumas traduções em português ainda são protegidas, então o texto gratuito pode estar no idioma original ou em inglês.</p>'
    +'<div class="links">'+lnk('https://pt.wikisource.org/w/index.php?search='+enc(q),'Wikisource (português)')
    +lnk('https://www.gutenberg.org/ebooks/search/?query='+enc(x.o||q),'Project Gutenberg')
    +lnk('https://openlibrary.org/search?q='+enc(q)+'&mode=ebooks','Ler na Open Library')+'</div>';
  else if(x)h+='<span class="badge paid">Protegido por direitos autorais</span><p>Dá para ler uma prévia, pegar emprestado on-line ou comprar. Se tiver o PDF ou e-book, anexe ao livro na estante.</p>'
    +'<div class="links">'+lnk('https://www.google.com/search?tbm=bks&q='+enc(q),'Prévia no Google Livros')
    +lnk('https://openlibrary.org/search?q='+enc(q)+'&mode=ebooks','Emprestar na Open Library')
    +lnk('https://www.amazon.com.br/s?k='+enc(q)+'&i=stripbooks','Comprar')+'</div>';
  else h+='<p>Procure uma versão on-line ou anexe o seu PDF.</p><div class="links">'+lnk('https://www.google.com/search?tbm=bks&q='+enc(q),'Google Livros')
    +lnk('https://openlibrary.org/search?q='+enc(q)+'&mode=ebooks','Open Library')+lnk('https://pt.wikisource.org/w/index.php?search='+enc(q),'Wikisource')+'</div>';
  let top='';if(eb)top+='<a class="readnow" href="ler.html?k='+esc(x.k)+'">📖 Ler agora no diário <small>'+esc(LANG[eb.lang]||'')+'</small></a>';
  const au=x&&window.AUDIO&&window.AUDIO[x.k];
  if(au)top+='<a class="readnow listen" href="ouvir.html?k='+esc(x.k)+'">🎧 Ouvir audiolivro <small>'+esc(LANG[au.lang]||'')+' · '+String(au.h).replace('.',',')+' h</small></a>';
  if(mine&&mine.pdf)top+='<a class="readnow alt" href="ler.html?b='+esc(mine.id)+'">📄 Abrir meu PDF no leitor</a>';
  if(top&&!noTop)h='<div class="links">'+top+'</div>'+h;
  return h}

/* ---------- cálculos ---------- */
function totals(){const m={};for(const l of S.logs)m[l.date]=(m[l.date]||0)+l.pages;return m}
function readOf(b){return (b.base||0)+S.logs.filter(l=>l.book===b.id).reduce((a,l)=>a+l.pages,0)}
const isDone=b=>!!b.fin;
const isReading=b=>!b.fin&&b.status!=='want';
const isWant=b=>!b.fin&&b.status==='want';
function prog(b){const r=isDone(b)?b.total:Math.min(readOf(b),b.total);return{r,p:Math.round(r/b.total*100)}}
function streaks(t){const g=S.goal;let cur=0,d=new Date();if((t[ymd(d)]||0)<g)d.setDate(d.getDate()-1);
  while((t[ymd(d)]||0)>=g){cur++;d.setDate(d.getDate()-1)}
  const days=Object.keys(t).filter(k=>t[k]>=g).sort();let best=0,run=0,prev=null;
  for(const k of days){const p=prev&&parse(prev);if(p)p.setDate(p.getDate()+1);run=(p&&ymd(p)===k)?run+1:1;best=Math.max(best,run);prev=k}
  return{cur,best:Math.max(best,cur)}}
function hue(s){let h=0;for(const c of String(s))h=(h*31+c.charCodeAt(0))%360;return h}
function genCover(title,author){const h=hue(title);return '<div class="gen" style="background:linear-gradient(160deg,hsl('+h+' 45% 38%),hsl('+((h+40)%360)+' 50% 22%))"><b>'+esc(title)+'</b><span>'+esc(author||'')+'</span></div>'}
function coverHTML(b,img){img=img===undefined?b.cover:img;
  if(okImg(img))return '<img alt="" loading="lazy" src="'+esc(img)+'" data-t="'+esc(b.title)+'" data-a="'+esc(b.author||'')+'">';
  return genCover(b.title,b.author)}
// Capa que não carrega vira capa desenhada (sem handlers inline, por causa da CSP)
document.addEventListener('error',e=>{const im=e.target;if(im.tagName==='IMG'&&im.dataset.t!==undefined)im.outerHTML=genCover(im.dataset.t,im.dataset.a)},true);
const stars=n=>n?'<div class="starline" aria-label="Nota '+n+' de 5">'+'★'.repeat(n)+'<span style="opacity:.3">'+'★'.repeat(5-n)+'</span></div>':'';
const fmtD=s=>parse(s).toLocaleDateString('pt-BR');

/* =========================================================
   Navegação entre as abas
   ========================================================= */
const VIEWS=['hoje','estante','acervo'];
function route(){const v=VIEWS.includes(location.hash.slice(1))?location.hash.slice(1):'hoje';
  for(const x of VIEWS)$('#v-'+x).hidden=x!==v;
  document.querySelectorAll('.navtabs a').forEach(a=>a.setAttribute('aria-selected',String(a.dataset.v===v)));
  window.scrollTo(0,0)}
window.addEventListener('hashchange',route);

/* =========================================================
   Desenho da tela
   ========================================================= */
function render(){const t=totals(),today=todayS(),tp=t[today]||0,g=S.goal;
  $('#today-label').textContent='Hoje é '+fmtLong(today);
  $('#today-pages').textContent=tp;$('#today-goal').textContent='de '+g+' páginas hoje';
  $('#arc').style.strokeDashoffset=326.7*(1-Math.min(tp/g,1));
  const {cur,best}=streaks(t);
  $('#msg').textContent=tp>=g?(tp>=g*2?'Que dia! Você leu o dobro da meta.':'Meta batida! Amanhã tem mais.'):tp>0?'Faltam só '+plural(g-tp,'página','páginas')+'. Você consegue!':cur>0?'Leia hoje para manter a sequência de '+plural(cur,'dia','dias')+'.':'Bora começar? Cada página conta.';
  $('#s-streak').textContent=plural(cur,'dia','dias');$('#s-best').textContent=plural(best,'dia','dias');
  const mk=today.slice(0,7);$('#s-month').textContent=Object.keys(t).filter(k=>k.startsWith(mk)).reduce((a,k)=>a+t[k],0);
  $('#s-done').textContent=S.books.filter(isDone).length;
  $('#goal').value=g;
  renderSelect();renderReading();renderCal(t);renderDay(t);renderShelves();renderAcervo()}
function renderSelect(){const sel=$('#l-book'),cur=sel.value;const list=S.books.filter(isReading).concat(S.books.filter(isWant),S.books.filter(isDone));
  sel.innerHTML=list.length?list.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.title)+(isDone(b)?' (lido)':isWant(b)?' (quero ler)':'')+'</option>').join(''):'<option value="">Adicione um livro primeiro</option>';
  if(list.some(b=>b.id===cur))sel.value=cur;else if(S.lastBook&&list.some(b=>b.id===S.lastBook))sel.value=S.lastBook;
  $('#e-book').innerHTML=S.books.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.title)+'</option>').join('');hint()}
function renderReading(){const bs=S.books.filter(isReading);
  $('#reading').innerHTML=bs.map(b=>{const {r,p}=prog(b);return '<button class="rcard" data-id="'+esc(b.id)+'"><div class="cv">'+coverHTML(b)+'</div><div><h3>'+esc(b.title)+'</h3><div class="au">'+esc(b.author)+'</div><div class="bar"><i style="width:'+p+'%"></i></div><div class="pc">Pág. '+r+' de '+b.total+' · '+p+'%</div></div></button>'}).join('')+
   (bs.length?'':'<div class="empty">Nenhum livro em leitura agora. Escolha o próximo no <a href="#acervo">acervo</a> ou adicione um livro seu.</div>')+
   '<button class="rcard" data-add="reading"><div class="cv add-cv">'+genCover('+','Adicionar livro')+'</div><div><h3>Adicionar livro</h3><div class="au">Com capa, páginas e onde você parou</div></div></button>'}
function bookCard(b){const {r,p}=prog(b);
  const info=isDone(b)?stars(b.rating)+'<div class="st">Lido em '+esc(fmtD(b.fin))+'</div>':isWant(b)?'<div class="st">'+b.total+' páginas</div>':'<div class="bar"><i style="width:'+p+'%"></i></div><div class="st">'+r+' de '+b.total+' · '+p+'%</div>';
  return '<button class="cvbtn bk" data-id="'+esc(b.id)+'"><div class="cv">'+coverHTML(b)+'</div><div class="ti">'+esc(b.title)+'</div><div class="au">'+esc(b.author)+'</div>'+info+'</button>'}
function shelf(title,sub,list,empty){return '<section class="shelfsec"><h2>'+title+' <small>'+plural(list.length,'livro','livros')+'</small></h2><p>'+sub+'</p><div class="case">'+
  (list.length?'<div class="row-books">'+list.map(bookCard).join('')+'</div>':'<div class="emptycase">'+empty+'</div><div class="row-books"></div>')+'</div></section>'}
function renderShelves(){const y=new Date().getFullYear(),done=S.books.filter(isDone).sort((a,b)=>b.fin.localeCompare(a.fin));
  $('#ls-year').textContent=done.filter(b=>b.fin.startsWith(String(y))).length;$('#ls-year-l').textContent='lidos em '+y;
  $('#ls-all').textContent=done.length;$('#ls-pages').textContent=S.logs.reduce((a,l)=>a+l.pages,0).toLocaleString('pt-BR');
  $('#ls-want').textContent=S.books.filter(isWant).length;
  $('#shelves').innerHTML=
    shelf('Lendo agora','Os livros abertos na sua mesa.',S.books.filter(isReading),'Nada em leitura agora. Que tal escolher um no <a href="#acervo">acervo</a>?')+
    shelf('Lidos','Cada livro terminado ganha seu lugar aqui, com data e nota.',done,'Quando você terminar um livro, ele aparece nesta prateleira.')+
    shelf('Quero ler','A fila dos próximos.',S.books.filter(isWant),'Toque em <b>Quero ler</b> num livro do <a href="#acervo">acervo</a> para guardar aqui.')}
function acCard(x){const mine=S.books.find(b=>b.key===x.k);
  const st=mine?'<div class="mine">'+(isDone(mine)?'✓ Lido':isWant(mine)?'Na lista quero ler':'Lendo agora')+'</div>':'';
  return '<button class="cvbtn ac" data-ac="'+esc(x.k)+'"><div class="cv">'+coverHTML({title:x.t,author:x.a},olCover(x.cv,'M'))+'</div><div class="ti">'+esc(x.t)+'</div><div class="au">'+esc(x.a)+'</div>'+st+'</button>'}
function renderAcervo(){
  $('#ac-cats').innerHTML=[{id:'all',nome:'Todos'}].concat(ACV.categorias).map(c=>'<button type="button" data-cat="'+esc(c.id)+'" class="'+(c.id===acCat?'on':'')+'">'+esc(c.nome)+'</button>').join('');
  const q=acQ.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
  const norm=s=>s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
  let list=ACV.livros.filter(x=>(acCat==='all'||x.c===acCat)&&(!q||norm(x.t+' '+x.a).includes(q)));
  let h;
  if(acCat==='all'&&!q)h=ACV.categorias.map(c=>{const ls=list.filter(x=>x.c===c.id);return '<section class="acsec wrap"><div class="head"><h2>'+esc(c.nome)+'</h2><div class="rownav"><button type="button" data-scroll="-1" aria-label="Voltar">‹</button><button type="button" data-scroll="1" aria-label="Avançar">›</button></div></div><div class="acrow">'+ls.map(acCard).join('')+'</div></section>'}).join('');
  else h='<div class="wrap"><p class="sub2">'+plural(list.length,'livro encontrado','livros encontrados')+'</p><div class="acgrid mt14">'+list.map(acCard).join('')+'</div></div>';
  $('#acervo').innerHTML=h}
function openAc(k){const x=ACV.livros.find(v=>v.k===k);if(!x)return;acItem=x;const mine=S.books.find(b=>b.key===x.k);
  $('#acd-cv').innerHTML='<div class="cv">'+coverHTML({title:x.t,author:x.a},olCover(x.cv,'L'))+'</div>';
  $('#acd-cat').textContent=catName(x.c);$('#acd-t').textContent=x.t;$('#acd-a').textContent=x.a;$('#acd-d').textContent=x.d;
  $('#acd-m').textContent='Cerca de '+x.p+' páginas'+(x.y?' · publicado em '+x.y:'');
  $('#acd-st').textContent=mine?(isDone(mine)?'Você já leu este livro.':isWant(mine)?'Está na sua lista quero ler.':'Você está lendo este livro.'):'';
  $('#acd-want').hidden=!!mine;$('#acd-start').textContent=mine?'Ver na estante':'Começar a ler';
  $('#acd-read').innerHTML='<h3>Onde ler</h3>'+readHTML(x.t,x.a,x,mine);
  $('#acdlg').showModal()}
async function addFromAc(status){const x=acItem;if(!x)return;$('#acdlg').close();
  const mine=S.books.find(b=>b.key===x.k);if(mine){openBook(mine);return}
  const b={id:uuid(),title:x.t,author:x.a,total:x.p,base:0,cover:olCover(x.cv,'L'),status,fin:null,rating:null,key:x.k};
  S.books.push(b);if(status==='reading')S.lastBook=b.id;render();
  toast(status==='want'?'"'+x.t+'" foi para a lista quero ler.':'"'+x.t+'" está em leitura. Boa leitura!',async()=>{S.books=S.books.filter(v=>v!==b);render();await run(sb.from('books').delete().eq('id',b.id))});
  if(await run(sb.from('books').insert(fromBook(b)))&&status==='reading')saveSettings()}
function renderCal(t){const y=viewM.getFullYear(),m=viewM.getMonth();$('#mlabel').textContent=cap(MON[m])+' de '+y;
  const first=new Date(y,m,1).getDay(),n=new Date(y,m+1,0).getDate(),g=S.goal,today=todayS();
  let h=['D','S','T','Q','Q','S','S'].map(d=>'<div class="dow">'+d+'</div>').join('');
  for(let i=0;i<first;i++)h+='<div class="day blank"></div>';
  for(let d=1;d<=n;d++){const k=y+'-'+pad(m+1)+'-'+pad(d),v=t[k]||0,lv=v>=g?3:v>=g/2?2:v>0?1:0;
    h+='<button class="day'+(lv?' l'+lv:'')+(k===today?' today':'')+(k===selDay?' sel':'')+'" data-d="'+k+'" aria-label="'+d+' de '+MON[m]+': '+v+' páginas">'+d+(v?'<small>'+v+'</small>':'')+'</button>'}
  $('#cal').innerHTML=h}
function renderDay(t){const es=S.logs.filter(l=>l.date===selDay),v=t[selDay]||0,g=S.goal;
  const bk=id=>S.books.find(b=>b.id===id);
  $('#daypanel').innerHTML='<h3>'+esc(cap(fmtLong(selDay)))+'</h3><p class="daysum">'+(v>=g?'Meta batida com '+v+' páginas.':v?v+' de '+g+' páginas.':'Nenhuma leitura registrada.')+'</p>'+
   es.map(l=>{const b=bk(l.book);return '<div class="entry"><div class="t">'+esc(b?b.title:'Livro removido')+'<div>'+esc(b&&b.author||'')+'</div></div><b>'+l.pages+' págs</b><button class="ico" data-e="'+esc(l.id)+'" aria-label="Editar">'+PEN+'</button></div>'}).join('')+
   '<button class="btn ghost full" id="logday">Registrar leitura neste dia</button>'}
function hint(){const b=S.books.find(x=>x.id===$('#l-book').value);const n=+$('#l-num').value;
  if(!b){$('#l-hint').textContent='';return}const r=readOf(b);
  $('#l-hint').textContent=mode==='upto'&&n>r?'Vai contar '+plural(n-r,'página','páginas')+' (você estava na pág. '+r+').':'Você está na pág. '+Math.min(r,b.total)+' de '+b.total+'.'}

/* ---------- aviso com desfazer ---------- */
let tt,undoFn=null;
function toast(msg,undo){$('#toast-t').textContent=msg;undoFn=undo||null;$('#toast-u').hidden=!undo;$('#toast').hidden=false;clearTimeout(tt);tt=setTimeout(()=>{$('#toast').hidden=true;undoFn=null},6000)}
$('#toast-u').onclick=()=>{if(undoFn)undoFn();undoFn=null;$('#toast').hidden=true};

/* =========================================================
   Registrar leitura
   ========================================================= */
$('#l-date').value=todayS();
document.querySelectorAll('.seg button').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;document.querySelectorAll('.seg button').forEach(x=>x.classList.toggle('on',x===b));$('#l-num-lab').textContent=mode==='upto'?'Parei na página':'Páginas lidas';hint()});
$('#l-book').onchange=hint;$('#l-num').oninput=hint;
$('#logform').onsubmit=async e=>{e.preventDefault();const b=S.books.find(x=>x.id===$('#l-book').value);if(!b){openBook();return}
  let n=Math.round(+$('#l-num').value);if(mode==='upto')n=n-readOf(b);
  if(!(n>0)){toast(mode==='upto'?'Essa página é antes de onde você estava.':'Coloque quantas páginas leu.');return}
  const date=$('#l-date').value||todayS();const before=streaks(totals()).cur;
  const prevStatus=b.status,prevFin=b.fin;
  const ent={id:uuid(),book:b.id,date,pages:n};S.logs.push(ent);const changedBook=S.lastBook!==b.id;S.lastBook=b.id;
  if(b.status==='want')b.status='reading';
  const finished=!b.fin&&readOf(b)>=b.total;if(finished)b.fin=date;
  $('#l-num').value='';selDay=date;viewM=parse(date);viewM.setDate(1);render();
  const after=streaks(totals()).cur;
  toast(finished?'Você terminou "'+b.title+'"! Ele foi para a prateleira de lidos.':after>before?'Sequência de '+plural(after,'dia','dias')+'!':'+'+n+' páginas registradas.',async()=>{
    S.logs=S.logs.filter(l=>l.id!==ent.id);const ch=b.status!==prevStatus||b.fin!==prevFin;b.status=prevStatus;b.fin=prevFin;render();
    await run(sb.from('reading_logs').delete().eq('id',ent.id));if(ch)await saveBook(b)});
  if(!await run(sb.from('reading_logs').insert(fromLog(ent))))return;
  if(b.status!==prevStatus||b.fin!==prevFin)await saveBook(b);
  if(changedBook)saveSettings();
  if(finished)setTimeout(()=>openBook(b),900)};

/* =========================================================
   Livro: adicionar, editar, remover, capa
   ========================================================= */
function pv(){const b={title:$('#bk-name').value||'Título',author:$('#bk-author').value};
  const img=pendCover!==undefined?pendCover:(editBook&&editBook.cover);$('#bk-pv').innerHTML='<div class="cv">'+coverHTML(b,img||null)+'</div>'}
function drawStars(){$('#bk-stars').innerHTML=[1,2,3,4,5].map(i=>'<button type="button" role="radio" aria-checked="'+(pendRating===i)+'" aria-label="'+i+' de 5" data-star="'+i+'" class="'+(pendRating>=i?'on':'')+'">★</button>').join('')}
function syncStatus(){const done=$('#bk-status').value==='done';$('#bk-donebox').hidden=!done;if(done&&!$('#bk-fin').value)$('#bk-fin').value=todayS()}
function openBook(b,preStatus){editBook=b||null;pendCover=undefined;pendRating=b?b.rating:null;$('#bk-title').textContent=b?'Editar livro':'Novo livro';
  $('#bk-name').value=b?b.title:'';$('#bk-author').value=b?b.author||'':'';$('#bk-total').value=b?b.total:'';$('#bk-base').value=b&&b.base?b.base:'';
  $('#bk-status').value=b?(isDone(b)?'done':b.status):(preStatus||'reading');$('#bk-fin').value=b&&b.fin?b.fin:'';syncStatus();drawStars();
  $('#bk-olbox').hidden=!!b;$('#bk-olq').value='';$('#bk-olres').innerHTML='';
  $('#bk-del').hidden=!b;$('#bk-file').value='';$('#bk-url').value='';drawRead();
  const hs=b?S.logs.filter(l=>l.book===b.id).sort((a,c)=>c.date.localeCompare(a.date)):[];
  $('#bk-hist').innerHTML=hs.length?'<h3>Histórico</h3>'+hs.map(l=>'<div class="entry"><div class="t">'+esc(fmtD(l.date))+'</div><b>'+l.pages+' págs</b><button type="button" class="ico" data-e="'+esc(l.id)+'" aria-label="Editar">'+PEN+'</button></div>').join(''):'';
  pv();$('#bookdlg').showModal()}
function drawRead(){const b=editBook;$('#bk-readbox').hidden=!b;if(!b)return;
  const x=b.key?ACV.livros.find(v=>v.k===b.key):null;
  $('#bk-pdfst').textContent=b.pdf?'PDF anexado a este livro (só você vê).':'Nenhum PDF anexado. Ele fica guardado só para você.';
  $('#bk-pdfopen').hidden=!b.pdf;$('#bk-pdfdel').hidden=!b.pdf;$('#bk-pdflbl').firstChild.textContent=b.pdf?'Trocar PDF':'Anexar PDF';$('#bk-pdf').value='';
  $('#bk-read').innerHTML=readHTML(b.title,b.author,x,null,true);
  $('#bk-ebook').hidden=!(x&&EB[x.k]);$('#bk-ebook').href=x?'ler.html?k='+x.k:'#';
  const au=x&&window.AUDIO&&window.AUDIO[x.k];$('#bk-audio').hidden=!au;$('#bk-audio').href=au?'ouvir.html?k='+x.k:'#'}
$('#bk-pdf').onchange=async e=>{const b=editBook,f=e.target.files[0];e.target.value='';if(!b||!f)return;
  if(f.type!=='application/pdf'){toast('Escolha um arquivo PDF.');return}
  if(f.size>PDF_MAX){toast('O PDF passa de 50 MB. Tente uma versão menor.');return}
  $('#bk-pdfst').textContent='Enviando o PDF…';
  try{b.pdf=await uploadPdf(b,f);await saveBook(b);toast('PDF anexado a "'+b.title+'".')}catch(err){console.error(err);toast('Não consegui enviar o PDF. Tente de novo.')}
  if(editBook===b)drawRead()};
$('#bk-pdfopen').onclick=()=>{if(editBook&&editBook.pdf)location.href='ler.html?b='+encodeURIComponent(editBook.id)};
$('#bk-pdfdel').onclick=async()=>{const b=editBook;if(!b||!b.pdf)return;const path=b.pdf;b.pdf=null;drawRead();
  const {error}=await removePdf(path);if(error){console.error(error);b.pdf=path;drawRead();toast('Não consegui tirar o PDF.');return}
  await saveBook(b);toast('PDF removido.')};
$('#bk-status').onchange=syncStatus;
$('#bk-stars').addEventListener('click',e=>{const s=e.target.closest('[data-star]');if(!s)return;const n=+s.dataset.star;pendRating=pendRating===n?null:n;drawStars()});
/* Busca automática na Open Library */
async function olSearch(){const q=$('#bk-olq').value.trim();if(!q)return;const box=$('#bk-olres');box.innerHTML='<p>Buscando…</p>';
  try{const r=await fetch('https://openlibrary.org/search.json?q='+encodeURIComponent(q)+'&limit=12&fields=key,title,author_name,cover_i,number_of_pages_median');
    const j=await r.json();const ds=(j.docs||[]).filter(d=>d.cover_i).slice(0,8);
    box.innerHTML=ds.length?ds.map((d,i)=>'<button type="button" data-ol="'+i+'"><div class="cv">'+coverHTML({title:d.title,author:''},olCover(d.cover_i,'M'))+'</div>'+esc(d.title)+'</button>').join('')+'<p>Toque na capa certa para preencher.</p>':'<p>Não encontrei. Tente outro título ou use uma foto.</p>';
    box._docs=ds}catch(err){box.innerHTML='<p>A busca não respondeu agora. Use uma foto ou o link da capa.</p>'}}
$('#bk-olgo').onclick=olSearch;
$('#bk-olq').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();olSearch()}});
$('#bk-olres').addEventListener('click',e=>{const t=e.target.closest('[data-ol]');if(!t)return;const d=$('#bk-olres')._docs[+t.dataset.ol];if(!d)return;
  $('#bk-name').value=d.title||'';$('#bk-author').value=(d.author_name||[])[0]||'';if(d.number_of_pages_median)$('#bk-total').value=d.number_of_pages_median;
  pendCover=olCover(d.cover_i,'L');$('#bk-url').value='';pv()});
$('#bk-url').oninput=()=>{const u=$('#bk-url').value.trim();if(/^https:\/\/\S+$/.test(u)){pendCover=u;pv()}else if(!u&&typeof pendCover==='string'&&pendCover.startsWith('https://')){pendCover=undefined;pv()}};
$('#bk-name').oninput=pv;$('#bk-author').oninput=pv;
$('#bk-cancel').onclick=()=>$('#bookdlg').close();
$('#bk-nocover').onclick=()=>{pendCover=null;$('#bk-url').value='';pv()};
async function toDataURL(file){const url=URL.createObjectURL(file);try{const img=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=url});
  const W=400,s=Math.min(1,W/img.naturalWidth),c=document.createElement('canvas');c.width=Math.round(img.naturalWidth*s);c.height=Math.round(img.naturalHeight*s);
  c.getContext('2d').drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.82)}finally{URL.revokeObjectURL(url)}}
async function takeFile(f){if(!f||!/^image\//.test(f.type))return;try{pendCover=await toDataURL(f);$('#bk-url').value='';pv()}catch(e){toast('Não consegui abrir essa imagem.')}}
$('#bk-file').onchange=e=>takeFile(e.target.files[0]);
document.addEventListener('paste',e=>{if(!$('#bookdlg').open)return;for(const it of e.clipboardData.items)if(it.type.startsWith('image/')){takeFile(it.getAsFile());e.preventDefault();break}});
$('#bookdlg').addEventListener('dragover',e=>e.preventDefault());
$('#bookdlg').addEventListener('drop',e=>{e.preventDefault();takeFile(e.dataTransfer.files[0])});
$('#bookform').onsubmit=async e=>{e.preventDefault();const title=$('#bk-name').value.trim(),total=Math.round(+$('#bk-total').value);if(!title||!(total>0))return;
  const isNew=!editBook,b=editBook||{id:uuid(),cover:null,key:null};
  b.title=title;b.author=$('#bk-author').value.trim();b.total=total;b.base=Math.max(0,Math.round(+$('#bk-base').value||0));
  const st=$('#bk-status').value;b.status=st==='want'?'want':'reading';b.fin=st==='done'?($('#bk-fin').value||todayS()):null;b.rating=st==='done'?pendRating:b.rating||null;
  const pc=pendCover;$('#bookdlg').close();
  if(pc!==undefined)b.cover=pc||null; // uma imagem nova (data URL) é enviada ao Storage logo abaixo
  if(isNew){S.books.push(b);if(b.status==='reading'&&!b.fin)S.lastBook=b.id}render();
  if(pc&&pc.startsWith('data:')){note('Enviando a capa…');try{b.cover=await uploadCover(b.id,pc)}catch(err){console.error(err);b.cover=null;toast('Não consegui enviar a capa. Tente de novo.')}render()}
  const ok=await run(isNew?sb.from('books').insert(fromBook(b)):sb.from('books').update(fromBook(b)).eq('id',b.id));
  if(ok&&isNew){saveSettings();toast('"'+title+'" está na estante.')}};
$('#bk-del').onclick=async()=>{const b=editBook;if(!b)return;const logs=S.logs.filter(l=>l.book===b.id),idx=S.books.indexOf(b);
  S.books.splice(idx,1);S.logs=S.logs.filter(l=>l.book!==b.id);if(S.lastBook===b.id)S.lastBook=null;$('#bookdlg').close();render();
  toast('"'+b.title+'" foi removido.',async()=>{S.books.splice(idx,0,b);S.logs.push(...logs);render();
    if(await run(sb.from('books').insert(fromBook(b)))&&logs.length)await run(sb.from('reading_logs').insert(logs.map(fromLog)))});
  if(await run(sb.from('books').delete().eq('id',b.id))&&b.pdf)setTimeout(()=>{if(!S.books.includes(b))removePdf(b.pdf)},7000)};

/* ---------- editar um registro ---------- */
function openEnt(id){const l=S.logs.find(x=>x.id===id);if(!l)return;editEnt=l;$('#e-book').value=l.book;$('#e-pages').value=l.pages;$('#e-date').value=l.date;if($('#bookdlg').open)$('#bookdlg').close();$('#entdlg').showModal()}
$('#e-cancel').onclick=()=>$('#entdlg').close();
$('#entform').onsubmit=async e=>{e.preventDefault();const n=Math.round(+$('#e-pages').value);if(!editEnt||!(n>0))return;const l=editEnt;
  l.book=$('#e-book').value;l.pages=n;l.date=$('#e-date').value||l.date;$('#entdlg').close();render();
  await run(sb.from('reading_logs').update({book_id:l.book,pages:l.pages,read_on:l.date}).eq('id',l.id))};
$('#e-del').onclick=async()=>{const l=editEnt;if(!l)return;S.logs=S.logs.filter(x=>x!==l);$('#entdlg').close();render();
  toast('Leitura apagada.',async()=>{S.logs.push(l);render();await run(sb.from('reading_logs').insert(fromLog(l)))});
  await run(sb.from('reading_logs').delete().eq('id',l.id))};

/* ---------- cliques gerais ---------- */
document.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;
  if(t.dataset.add)openBook(null,t.dataset.add);
  else if(t.id==='addbook2')openBook();
  else if(t.dataset.id)openBook(S.books.find(b=>b.id===t.dataset.id));
  else if(t.dataset.ac)openAc(t.dataset.ac);
  else if(t.dataset.cat){acCat=t.dataset.cat;renderAcervo()}
  else if(t.dataset.scroll){const row=t.closest('.acsec').querySelector('.acrow');row.scrollBy({left:+t.dataset.scroll*row.clientWidth*.8,behavior:'smooth'})}
  else if(t.dataset.e)openEnt(t.dataset.e);
  else if(t.dataset.d){selDay=t.dataset.d;render()}
  else if(t.id==='logday'){$('#l-date').value=selDay;$('#l-num').focus();$('#logform').scrollIntoView({behavior:'smooth',block:'center'})}});
$('#ac-q').addEventListener('input',e=>{acQ=e.target.value;renderAcervo()});
$('#acd-close').onclick=()=>$('#acdlg').close();
$('#acd-want').onclick=()=>addFromAc('want');
$('#acd-start').onclick=()=>addFromAc('reading');
$('#prev').onclick=()=>{viewM.setMonth(viewM.getMonth()-1);render()};
$('#next').onclick=()=>{viewM.setMonth(viewM.getMonth()+1);render()};
$('#goal').onchange=()=>{const g=Math.round(+$('#goal').value);if(g>0&&g!==S.goal){S.goal=g;render();saveSettings()}};

/* =========================================================
   Backup: baixar e restaurar (também traz dados da versão antiga)
   ========================================================= */
$('#bk-export').onclick=()=>{const blob=new Blob([JSON.stringify({app:'diario-leitura',v:2,S},null,1)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='diario-de-leitura-'+todayS()+'.json';document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);toast('Backup baixado.')};
async function importData(j){
  if(!j||!j.S||!Array.isArray(j.S.books)||!Array.isArray(j.S.logs))throw new Error('formato');
  const oldCovers=j.covers||{},map={},books=[];
  note('Importando…');
  for(const ob of j.S.books){const total=Math.round(+ob.total);if(!ob.title||!(total>0))continue;
    const b={id:uuid(),title:String(ob.title).slice(0,300),author:String(ob.author||'').slice(0,300),total,base:Math.max(0,Math.round(+ob.base||0)),cover:null,
      status:ob.status==='want'?'want':'reading',fin:/^\d{4}-\d\d-\d\d$/.test(ob.fin||'')?ob.fin:null,rating:ob.rating>=1&&ob.rating<=5?Math.round(ob.rating):null,key:typeof ob.key==='string'?ob.key.slice(0,40):null};
    const c=ob.cover||oldCovers[ob.id];
    if(okImg(c))b.cover=c.startsWith('https://')?c:await uploadCover(b.id,c).catch(()=>null);
    map[ob.id]=b.id;books.push(b)}
  const logs=j.S.logs.filter(l=>map[l.book]&&+l.pages>0&&/^\d{4}-\d\d-\d\d$/.test(l.date)).map(l=>({id:uuid(),book:map[l.book],date:l.date,pages:Math.round(+l.pages)}));
  if(books.length&&!await run(sb.from('books').insert(books.map(fromBook)),'Não consegui importar os livros'))return;
  if(logs.length&&!await run(sb.from('reading_logs').insert(logs.map(fromLog)),'Não consegui importar as leituras'))return;
  if(+j.S.goal>0){S.goal=Math.round(+j.S.goal);await saveSettings()}
  await loadAll();toast(plural(books.length,'livro importado','livros importados')+' e '+plural(logs.length,'leitura','leituras')+'.')}
$('#bk-import').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  try{await importData(JSON.parse(await f.text()))}catch(err){toast('Esse arquivo não parece um backup do diário.')}};
const LS='maheli-leitura-v1';
function offerLocal(){let j=null;try{j=JSON.parse(localStorage.getItem(LS)||'null')}catch(e){}
  const has=j&&j.S&&j.S.books&&j.S.books.length&&!S.books.length;$('#localbox').hidden=!has;
  $('#localbtn').onclick=async()=>{$('#localbox').hidden=true;try{await importData(j);localStorage.removeItem(LS)}catch(e){toast('Não consegui trazer os dados deste aparelho.')}}}

/* =========================================================
   Login
   ========================================================= */
function showAuth(on){$('#auth').hidden=!on;$('#app').hidden=on}
async function authSubmit(signup){const email=$('#a-email').value.trim(),password=$('#a-pass').value;
  if(!email||password.length<6){$('#a-msg').textContent='Coloque seu email e uma senha com pelo menos 6 caracteres.';return}
  $('#a-msg').textContent=signup?'Criando sua conta…':'Entrando…';
  const r=signup?await sb.auth.signUp({email,password,options:{emailRedirectTo:location.href.split('#')[0]}}):await sb.auth.signInWithPassword({email,password});
  if(r.error){$('#a-msg').textContent=/Invalid login/i.test(r.error.message)?'Email ou senha incorretos.':/not confirmed/i.test(r.error.message)?'Confirme seu email pelo link que enviamos e tente de novo.':/already registered/i.test(r.error.message)?'Esse email já tem conta. Use "Entrar".':'Não deu certo: '+r.error.message;return}
  if(signup&&!r.data.session)$('#a-msg').textContent='Conta criada! Abra o email que enviamos, confirme e depois entre aqui.'}
$('#authform').onsubmit=e=>{e.preventDefault();authSubmit(false)};
$('#a-signup').onclick=()=>authSubmit(true);
$('#logout').onclick=()=>sb.auth.signOut();

sb.auth.onAuthStateChange((ev,session)=>{const u=session&&session.user;
  if(u&&(!user||user.id!==u.id)){user=u;showAuth(false);note('Carregando seus dados…');setTimeout(loadAll,0)}
  else if(!u){user=null;S={books:[],logs:[],goal:30,lastBook:null};showAuth(true);$('#a-msg').textContent=''}});

route();
let lastDay=todayS();setInterval(()=>{if(todayS()!==lastDay){lastDay=todayS();$('#l-date').value=lastDay;if(user)render()}},60000);
}
