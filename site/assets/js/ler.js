"use strict";
{
/* =========================================================
   Leitor do diário: e-books de domínio público (EPUB) e PDFs
   próprios da leitora, com folha virando, marca-texto,
   anotações e posição salva no Supabase.
   ?k=<chave do acervo>  → livros/<chave>.epub
   ?b=<id do livro>      → PDF anexado ao livro (bucket privado)
   ========================================================= */
const {SUPABASE_URL,SUPABASE_KEY}=window.APP_CONFIG;
const sb=supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=()=>crypto.randomUUID();
const COLORS={amarelo:'#ffd54a',verde:'#8ee08a',azul:'#86c5ff',rosa:'#ff9ecb'};
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const params=new URLSearchParams(location.search);
const KEY=(params.get('k')||'').match(/^a\d{2}$/)?params.get('k'):null;
const BOOK=(params.get('b')||'').match(/^[0-9a-f-]{36}$/i)?params.get('b'):null;
const bookKey=KEY?'pg:'+KEY:BOOK?'pdf:'+BOOK:null;

let user=null,marks=[],pending=null,editing=null,engine=null,saveT=null;
let prefs={tema:'papel',fonte:100};
try{Object.assign(prefs,JSON.parse(localStorage.getItem('leitor-prefs')||'{}'))}catch(e){}

function msg(html){const m=$('#r-msg');m.innerHTML=html;m.hidden=false}
function toast(t){const el=$('#rtoast');el.textContent=t;el.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>el.hidden=true,2600)}
function setProgress(pct,where){$('#r-bar').style.width=(pct||0)+'%';$('#r-pct').textContent=pct!=null?Math.round(pct)+'%':'';$('#r-where').textContent=where||''}

/* ---------- dados ---------- */
async function loadMarks(){const {data,error}=await sb.from('reader_marks').select('id,loc,quote,color,note,created_at').eq('book_key',bookKey);
  if(error){console.error(error);return []}return data}
async function loadProgress(){const {data}=await sb.from('reader_progress').select('loc,percent').eq('book_key',bookKey).maybeSingle();return data}
function saveProgress(loc,percent){clearTimeout(saveT);saveT=setTimeout(async()=>{
  const {error}=await sb.from('reader_progress').upsert({user_id:user.id,book_key:bookKey,loc,percent:percent==null?null:Math.min(100,Math.max(0,+percent.toFixed(2)))},{onConflict:'user_id,book_key'});
  if(error)console.error(error)},1200)}
async function addMark(m){marks.push(m);drawMarksList();
  const {error}=await sb.from('reader_marks').insert({id:m.id,book_key:bookKey,loc:m.loc,quote:m.quote,color:m.color,note:m.note||null});
  if(error){console.error(error);toast('Não consegui salvar a marcação.');removeMarkLocal(m)}}
async function updateMark(m){const {error}=await sb.from('reader_marks').update({color:m.color,note:m.note||null}).eq('id',m.id);
  if(error){console.error(error);toast('Não consegui salvar a anotação.')}drawMarksList()}
async function deleteMark(m){removeMarkLocal(m);const {error}=await sb.from('reader_marks').delete().eq('id',m.id);
  if(error){console.error(error);toast('Não consegui apagar.')}}
function removeMarkLocal(m){marks=marks.filter(x=>x!==m);engine.unpaint(m);drawMarksList()}

/* ---------- aparência ---------- */
function applyTheme(){document.body.className='tema-'+prefs.tema;$('#f-size').textContent=prefs.fonte+'%';
  document.querySelectorAll('[data-tema]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tema===prefs.tema));
  localStorage.setItem('leitor-prefs',JSON.stringify(prefs));if(engine&&engine.theme)engine.theme()}
document.querySelectorAll('[data-tema]').forEach(b=>b.onclick=()=>{prefs.tema=b.dataset.tema;applyTheme()});
$('#f-minus').onclick=()=>{prefs.fonte=Math.max(70,prefs.fonte-10);applyTheme()};
$('#f-plus').onclick=()=>{prefs.fonte=Math.min(200,prefs.fonte+10);applyTheme()};
function toggle(el,btn,force){const open=force!=null?force:el.hidden;el.hidden=!open;btn.setAttribute('aria-expanded',open)}
$('#r-aa').onclick=()=>{toggle($('#aa'),$('#r-aa'));toggle($('#drawer'),$('#r-toc'),false)};
$('#r-toc').onclick=()=>{toggle($('#drawer'),$('#r-toc'));toggle($('#aa'),$('#r-aa'),false)};
$('#r-dclose').onclick=()=>toggle($('#drawer'),$('#r-toc'),false);
document.querySelectorAll('.dtabs [role=tab]').forEach(t=>t.onclick=()=>{
  document.querySelectorAll('.dtabs [role=tab]').forEach(x=>x.setAttribute('aria-selected',x===t));
  $('#d-cap').hidden=t.dataset.tab!=='cap';$('#d-marks').hidden=t.dataset.tab!=='marks'});

/* ---------- folha virando ---------- */
function flip(dir,single){if(reduced)return;const s=$('#sheet');s.className='sheet';void s.offsetWidth;s.className='sheet '+(single?'single ':'')+(dir>0?'go-next':'go-prev')}
function go(dir){if(!engine)return;hideSel();dir>0?engine.next():engine.prev()}
$('#r-prev').onclick=()=>go(-1);$('#r-next').onclick=()=>go(1);
function onKey(e){if(e.target.closest&&e.target.closest('textarea,input,dialog'))return;
  if(e.key==='ArrowRight'||e.key==='PageDown')go(1);else if(e.key==='ArrowLeft'||e.key==='PageUp')go(-1)}
document.addEventListener('keyup',onKey);
function swipe(target){let x0=null,y0=null;
  target.addEventListener('touchstart',e=>{const t=e.changedTouches[0];x0=t.clientX;y0=t.clientY},{passive:true});
  target.addEventListener('touchend',e=>{if(x0==null)return;const t=e.changedTouches[0],dx=t.clientX-x0,dy=t.clientY-y0;x0=null;
    const sel=(target.defaultView||window).getSelection?(target.defaultView||window).getSelection():null;
    if(sel&&!sel.isCollapsed)return;if(Math.abs(dx)>50&&Math.abs(dy)<60)go(dx<0?1:-1)},{passive:true})}

/* ---------- seleção e marcações ---------- */
function showSel(p){pending=p;$('#selbar').hidden=false}
function hideSel(){pending=null;$('#selbar').hidden=true}
document.querySelectorAll('#selbar [data-color]').forEach(b=>b.onclick=()=>{if(!pending)return;const m=makeMark(pending,b.dataset.color);engine.clearSel();hideSel();addMark(m);engine.paint(m)});
$('#sel-note').onclick=()=>{if(!pending)return;const m=makeMark(pending,'amarelo');engine.clearSel();hideSel();addMark(m);engine.paint(m);openMark(m)};
const makeMark=(p,color)=>({id:uuid(),loc:p.loc,quote:(p.quote||'').slice(0,4000),color,note:'',created_at:new Date().toISOString()});
let mColor='amarelo';
function drawMColor(){document.querySelectorAll('[data-mc]').forEach(b=>b.setAttribute('aria-checked',b.dataset.mc===mColor))}
document.querySelectorAll('[data-mc]').forEach(b=>b.onclick=()=>{mColor=b.dataset.mc;drawMColor()});
function openMark(m){editing=m;mColor=m.color;drawMColor();$('#m-quote').textContent=m.quote||'';$('#m-note').value=m.note||'';$('#markdlg').showModal()}
$('#m-cancel').onclick=()=>$('#markdlg').close();
$('#markform').onsubmit=e=>{e.preventDefault();const m=editing;if(!m)return;$('#markdlg').close();
  const recolor=m.color!==mColor;m.color=mColor;m.note=$('#m-note').value.trim();if(recolor){engine.unpaint(m);engine.paint(m)}updateMark(m)};
$('#m-del').onclick=()=>{const m=editing;if(!m)return;$('#markdlg').close();deleteMark(m)};
function drawMarksList(){$('#r-nmarks').textContent=marks.length?'('+marks.length+')':'';
  const ms=engine&&engine.sortMarks?engine.sortMarks(marks):marks;
  $('#d-marks').innerHTML=ms.length?ms.map(m=>'<button type="button" class="mk '+esc(m.color)+'" data-mk="'+esc(m.id)+'"><q>'+esc((m.quote||'').slice(0,240))+'</q>'+(m.note?'<small>✎ '+esc(m.note)+'</small>':'')+'</button>').join('')
    :'<p class="empty">Selecione um trecho do livro para marcar ou anotar. As marcações ficam salvas só para você.</p>'}
$('#d-marks').addEventListener('click',e=>{const b=e.target.closest('[data-mk]');if(!b)return;const m=marks.find(x=>x.id===b.dataset.mk);if(!m)return;
  toggle($('#drawer'),$('#r-toc'),false);engine.goto(m.loc)});

/* =========================================================
   EPUB (epub.js)
   ========================================================= */
async function openEpub(){
  const x=(window.ACERVO&&window.ACERVO.livros||[]).find(v=>v.k===KEY);
  $('#r-title').textContent=x?x.t:'Livro';$('#r-sub').textContent=x?x.a:'';document.title=(x?x.t:'Livro')+' · Leitor';
  let buf;try{const r=await fetch('livros/'+KEY+'.epub');if(!r.ok)throw new Error(r.status);buf=await r.arrayBuffer()}
  catch(e){msg('Este livro ainda não está disponível para leitura aqui.<br><a href="./#acervo">Voltar ao acervo</a>');return}
  const book=ePub(buf);const stage=$('#stage');
  const wide=()=>stage.clientWidth>=900;stage.classList.toggle('spread',wide());
  const rendition=book.renderTo(stage,{width:'100%',height:'100%',flow:'paginated',spread:'auto',minSpreadWidth:900,allowScriptedContent:false});
  const ink={papel:'#2a2118',sepia:'#3b2a17',noite:'#e8e1d4'};
  const theme=()=>{rendition.themes.default({body:{color:ink[prefs.tema]+' !important',background:'transparent !important','line-height':'1.6'},
    'a':{color:(prefs.tema==='noite'?'#ffd27a':'#6b3fa0')+' !important'},'p':{'text-align':'justify'}});rendition.themes.fontSize(prefs.fonte+'%');
    clearTimeout(theme.t);theme.t=setTimeout(()=>marks.forEach(m=>{engine.unpaint(m);engine.paint(m)}),350)};
  theme();
  const labels={};let toc=[];
  book.loaded.navigation.then(nav=>{toc=nav.toc;const flat=(items,lvl)=>items.map(it=>{labels[it.href.split('#')[0]]=it.label.trim();
      return '<button type="button" class="cap'+(lvl?' sub':'')+'" data-href="'+esc(it.href)+'">'+esc(it.label.trim())+'</button>'+(it.subitems&&it.subitems.length?flat(it.subitems,lvl+1):'')}).join('');
    $('#d-cap').innerHTML=flat(toc,0)||'<p class="empty">Este livro não tem índice.</p>'});
  $('#d-cap').addEventListener('click',e=>{const b=e.target.closest('[data-href]');if(!b)return;toggle($('#drawer'),$('#r-toc'),false);rendition.display(b.dataset.href)});
  let haveLocs=false;
  rendition.on('relocated',loc=>{const href=(loc.start.href||'').split('#')[0];
    const pct=haveLocs?book.locations.percentageFromCfi(loc.start.cfi)*100:null;
    setProgress(pct,labels[href]||'');saveProgress(loc.start.cfi,pct)});
  rendition.on('selected',async(cfi,contents)=>{let quote='';try{quote=(await book.getRange(cfi)).toString()}catch(e){}
    if(quote.trim())showSel({loc:cfi,quote:quote.trim(),contents})});
  rendition.hooks.content.register(contents=>{const doc=contents.document;swipe(doc);doc.addEventListener('keyup',onKey);
    doc.addEventListener('selectionchange',()=>{const s=doc.getSelection();if(!s||s.isCollapsed)setTimeout(()=>{const s2=doc.getSelection();if((!s2||s2.isCollapsed)&&pending&&pending.contents===contents)hideSel()},150)});
    doc.addEventListener('click',e=>{if(e.target.closest('a')||!doc.getSelection().isCollapsed)return;
      const fr=contents.window.frameElement;if(!fr)return;const r=stage.getBoundingClientRect(),x=fr.getBoundingClientRect().left+e.clientX;
      if(x<r.left+r.width*.18)go(-1);else if(x>r.right-r.width*.18)go(1)})});
  const paint=m=>rendition.annotations.highlight(m.loc,{id:m.id},()=>openMark(m),'hl',{fill:COLORS[m.color],'fill-opacity':prefs.tema==='noite'?'0.3':'0.4','mix-blend-mode':prefs.tema==='noite'?'normal':'multiply'});
  engine={
    next(){flip(1,!wide());rendition.next()},prev(){flip(-1,!wide());rendition.prev()},
    goto(loc){rendition.display(loc)},theme,
    paint(m){try{paint(m)}catch(e){console.warn(e)}},unpaint(m){try{rendition.annotations.remove(m.loc,'highlight')}catch(e){}},
    clearSel(){try{const s=pending&&pending.contents&&pending.contents.window.getSelection();if(s)s.removeAllRanges()}catch(e){}},
    sortMarks(ms){const C=new ePub.CFI();return ms.slice().sort((a,b)=>{try{return C.compare(a.loc,b.loc)}catch(e){return 0}})}};
  new ResizeObserver(()=>stage.classList.toggle('spread',wide())).observe(stage);
  const [prog,ms]=await Promise.all([loadProgress(),loadMarks()]);marks=ms;
  await rendition.display(prog&&prog.loc||undefined).catch(()=>rendition.display());
  marks.forEach(m=>engine.paint(m));drawMarksList();
  // Porcentagem: posições do livro (guardadas no aparelho para abrir rápido da próxima vez)
  const lk='leitor-locs:'+KEY;
  try{const saved=localStorage.getItem(lk);if(saved){book.locations.load(saved);haveLocs=true}
    else{await book.ready;await book.locations.generate(1600);haveLocs=true;try{localStorage.setItem(lk,book.locations.save())}catch(e){}}
    const cur=rendition.currentLocation();if(cur&&cur.start){const pct=book.locations.percentageFromCfi(cur.start.cfi)*100;setProgress(pct,$('#r-where').textContent)}}catch(e){console.warn(e)}
}

/* =========================================================
   PDF (pdf.js + StPageFlip)
   ========================================================= */
async function openPdf(){
  $('#f-minus').closest('.prow').hidden=true;$('#f-minus').closest('.pop').querySelector('.plbl').hidden=true;
  const {data:b,error}=await sb.from('books').select('id,title,author,pdf_path').eq('id',BOOK).maybeSingle();
  if(error||!b||!b.pdf_path){msg('Não encontrei o PDF deste livro.<br><a href="./#estante">Voltar à estante</a>');return}
  $('#r-title').textContent=b.title;$('#r-sub').textContent=b.author||'';document.title=b.title+' · Leitor';
  const {data:su,error:se}=await sb.storage.from('pdfs').createSignedUrl(b.pdf_path,3600);
  if(se||!su){msg('Não consegui abrir o PDF agora. Tente de novo.');return}
  const pdfjs=await import('../../vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('vendor/pdfjs/pdf.worker.min.mjs',location.href).href;
  let doc;try{doc=await pdfjs.getDocument({url:su.signedUrl,isEvalSupported:false,standardFontDataUrl:new URL('vendor/pdfjs/standard_fonts/',location.href).href}).promise}
  catch(e){console.error(e);msg('Este arquivo não abriu como PDF.');return}
  const n=doc.numPages,first=await doc.getPage(1),vp1=first.getViewport({scale:1}),ratio=vp1.width/vp1.height;
  const stage=$('#stage');stage.classList.add('pdf');
  const W=stage.clientWidth,H=stage.clientHeight,spread=W>=900;
  let ph=H,pw=ph*ratio;if(pw*(spread?2:1)>W){pw=W/(spread?2:1);ph=pw/ratio}
  pw=Math.floor(pw);ph=Math.floor(ph);
  const box=document.createElement('div');box.className='pdfbook';stage.appendChild(box);
  const pages=[];for(let i=1;i<=n;i++){const d=document.createElement('div');d.className='pg';d.dataset.density='soft';d.dataset.p=i;
    d.innerHTML='<div class="loading">Página '+i+'</div><div class="hlLayer"></div><span class="pgn">'+i+'</span>';box.appendChild(d);pages.push(d)}
  const pf=new St.PageFlip(box,{width:pw,height:ph,size:'fixed',showCover:false,usePortrait:!spread,autoSize:false,drawShadow:true,maxShadowOpacity:.45,
    flippingTime:reduced?1:750,useMouseEvents:false,mobileScrollSupport:false,startZIndex:1});
  pf.loadFromHTML(pages);
  const state={};const cssScale=pw/vp1.width,dpr=Math.min(2,window.devicePixelRatio||1);
  async function render(i){if(i<1||i>n||state[i])return;state[i]='busy';const d=pages[i-1];
    try{const page=await doc.getPage(i),vp=page.getViewport({scale:cssScale*dpr}),cvp=page.getViewport({scale:cssScale});
      const c=document.createElement('canvas');c.width=Math.floor(vp.width);c.height=Math.floor(vp.height);
      await page.render({canvasContext:c.getContext('2d'),viewport:vp,canvas:c}).promise;
      const tl=document.createElement('div');tl.className='textLayer';for(const v of ['--scale-factor','--total-scale-factor'])tl.style.setProperty(v,cssScale);tl.style.setProperty('--user-unit','1');
      d.querySelector('.loading')?.remove();d.prepend(c);c.after(tl);
      await new pdfjs.TextLayer({textContentSource:page.streamTextContent(),container:tl,viewport:cvp}).render();
      state[i]='ok';paintPage(i)}catch(e){console.warn(e);state[i]=null}}
  function release(cur){for(const k of Object.keys(state)){const i=+k;if(Math.abs(i-cur)>6&&state[i]==='ok'){const d=pages[i-1];d.querySelector('canvas')?.remove();d.querySelector('.textLayer')?.remove();
      if(!d.querySelector('.loading'))d.insertAdjacentHTML('afterbegin','<div class="loading">Página '+i+'</div>');state[i]=null}}}
  function around(idx){const cur=idx+1;for(const i of [cur,cur+1,cur-1,cur+2,cur+3,cur-2])render(i);release(cur)}
  function paintPage(i){const layer=pages[i-1].querySelector('.hlLayer');layer.innerHTML='';
    for(const m of marks){let L;try{L=JSON.parse(m.loc)}catch(e){continue}if(L.p!==i)continue;
      for(const [x,y,w,h] of L.r){const el=document.createElement('i');el.style.cssText='left:'+x*100+'%;top:'+y*100+'%;width:'+w*100+'%;height:'+h*100+'%;background:'+COLORS[m.color];
        el.dataset.mid=m.id;el.title=m.note||'';layer.appendChild(el)}}}
  box.addEventListener('click',e=>{const t=e.target.closest('[data-mid]');if(!t)return;const m=marks.find(x=>x.id===t.dataset.mid);if(m)openMark(m)});
  const onFlip=idx=>{const cur=idx+1;around(idx);const pct=n>1?(cur-1)/(n-1)*100:100;setProgress(pct,'Página '+cur+' de '+n);saveProgress('p:'+cur,pct)};
  pf.on('flip',e=>onFlip(e.data));
  // seleção de texto dentro das páginas
  document.addEventListener('selectionchange',()=>{clearTimeout(openPdf.st);openPdf.st=setTimeout(()=>{const s=getSelection();
    if(!s||s.isCollapsed||!s.rangeCount){if(pending)hideSel();return}
    const r=s.getRangeAt(0),pg=(r.commonAncestorContainer.nodeType===1?r.commonAncestorContainer:r.commonAncestorContainer.parentElement).closest('.pg');
    if(!pg||!pg.querySelector('.textLayer'))return;const pr=pg.getBoundingClientRect();
    const rects=[...r.getClientRects()].filter(q=>q.width>1&&q.height>1).map(q=>[(q.left-pr.left)/pr.width,(q.top-pr.top)/pr.height,q.width/pr.width,q.height/pr.height].map(v=>+v.toFixed(4))).slice(0,60);
    const quote=s.toString().trim();if(!rects.length||!quote)return;showSel({loc:JSON.stringify({p:+pg.dataset.p,r:rects}),quote})},200)});
  swipe(stage);
  engine={next(){pf.flipNext()},prev(){pf.flipPrev()},
    goto(loc){let p=1;try{p=loc.startsWith('p:')?+loc.slice(2):JSON.parse(loc).p}catch(e){}pf.turnToPage(Math.max(0,Math.min(n-1,p-1)));onFlip(pf.getCurrentPageIndex())},
    paint(m){try{const p=JSON.parse(m.loc).p;if(state[p]==='ok')paintPage(p)}catch(e){}},unpaint(m){try{const p=JSON.parse(m.loc).p;if(state[p]==='ok')paintPage(p)}catch(e){}},
    clearSel(){getSelection().removeAllRanges()},
    sortMarks(ms){const k=m=>{try{const L=JSON.parse(m.loc);return L.p*10+L.r[0][1]}catch(e){return 0}};return ms.slice().sort((a,b)=>k(a)-k(b))}};
  $('#d-cap').innerHTML='';
  const outline=await doc.getOutline().catch(()=>null);
  if(outline&&outline.length){const items=[];const walk=(os,l)=>{for(const o of os){items.push([o,l]);if(o.items&&l<1)walk(o.items,l+1)}};walk(outline,0);
    $('#d-cap').innerHTML=items.map(([o,l],i)=>'<button type="button" class="cap'+(l?' sub':'')+'" data-oi="'+i+'">'+esc(o.title)+'</button>').join('');
    $('#d-cap').addEventListener('click',async e=>{const t=e.target.closest('[data-oi]');if(!t)return;const o=items[+t.dataset.oi][0];
      try{const dest=typeof o.dest==='string'?await doc.getDestination(o.dest):o.dest;const idx=await doc.getPageIndex(dest[0]);toggle($('#drawer'),$('#r-toc'),false);engine.goto('p:'+(idx+1))}catch(err){}})}
  else $('#d-cap').innerHTML='<p class="empty">Este PDF não tem índice. Use as setas ou deslize para folhear.</p>';
  const [prog,ms]=await Promise.all([loadProgress(),loadMarks()]);marks=ms;drawMarksList();
  const start=prog&&prog.loc&&prog.loc.startsWith('p:')?+prog.loc.slice(2):1;
  if(start>1)pf.turnToPage(Math.min(n-1,start-1));onFlip(pf.getCurrentPageIndex())
}

/* ---------- início ---------- */
applyTheme();
(async()=>{
  if(!bookKey){msg('Escolha um livro no <a href="./#acervo">acervo</a> ou na <a href="./#estante">estante</a>.');return}
  const {data:{session}}=await sb.auth.getSession();
  if(!session){msg('Entre no diário para ler e guardar suas marcações.<br><a href="./">Entrar</a>');return}
  user=session.user;
  try{KEY?await openEpub():await openPdf()}catch(e){console.error(e);msg('Algo deu errado ao abrir o livro. Recarregue a página.')}
})();
}
