/* ---------- read a class from a laserllama / GM Binder style PDF ----------
   pages: [{n, width, height, items:[{x, y (from top), h, w, s, f}]}]
   Headings are told apart by text size: chapter (19), section (15), feature (13). */
function pdfItems(textItems, pageHeight){
  const seen=new Set(), out=[];
  for(const it of textItems){
    // GM Binder heading fonts store their letters in the private use area (U+F0xx)
    const s=it.str.replace(/[\uf000-\uf0ff]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xf000));
    if(!s) continue;
    const x=it.transform[4], y=pageHeight-it.transform[5], k=Math.round(x)+','+Math.round(y)+s;
    if(seen.has(k)) continue; seen.add(k); // headings are often printed twice on top of each other
    out.push({x,y,h:it.height,w:it.width,s,f:it.fontName});
  }
  return out;
}
// "Additional Archetype" and "Warrior Archetype" are the same choice
// (also "Sacred Oath" and "Breaking an Oath", "Academies of War" and "Academy")
const singular=w=>w.replace(/ies$/i,'y').replace(/s$/i,'');
function sameChoice(a,b){ const k=v=>singular(v.toLowerCase().replace(/ of .*/,'').split(' ').pop()); return k(a)===k(b); }
const LEVELTAG=/-level .* fea?t?ure$/i; // one book spells it "feture"
const STATLINE=/^(Tiny|Small|Medium|Large|Huge|Gargantuan)( or \w+)? (aberration|beast|celestial|construct|dragon|elemental|fey|fiend|giant|humanoid|monstrosity|ooze|plant|undead)\b/i;
function parseClassPdf(pages, docTitle){
  const ORDRE=/^(\d{1,2})(st|nd|rd|th)$/, clean=s=>s.replace(/\s+/g,' ').trim();
  const join=its=>{ let s='',e=null; for(const a of its){ if(e!==null&&a.x-e>Math.max(a.h,7)*0.17&&!s.endsWith(' ')&&!a.s.startsWith(' ')) s+=' '; s+=a.s; e=a.x+a.w; } return clean(s); };
  const rows=(its,tol)=>{ const L=[]; its.slice().sort((a,b)=>a.y-b.y||a.x-b.x).forEach(a=>{ const l=L.find(l=>Math.abs(l.y-a.y)<tol); if(l) l.it.push(a); else L.push({y:a.y,it:[a]}); }); L.forEach(l=>l.it.sort((a,b)=>a.x-b.x)); return L.sort((a,b)=>a.y-b.y); };

  // 1. the level table spans the page, so take it out before splitting into columns
  let table=null; const skip=new Set();
  for(const p of pages){
    // the table can span the page or sit in one column of it
    let head=null, part=p.items;
    for(const half of [p.items,p.items.filter(a=>a.x<p.width/2-6),p.items.filter(a=>a.x>=p.width/2-6)]){
      head=rows(half,4).find(l=>/^Level\b.*\bFeatures\b/.test(join(l.it))); if(head){ part=half; break; }
    }
    if(!head) continue;
    if(head.it.every(a=>a.x>=p.width/2-6)) part=p.items.filter(a=>a.x>=p.width/2-6);
    else if(head.it.every(a=>a.x+a.w<p.width/2)) part=p.items.filter(a=>a.x<p.width/2-6);
    const firsts=part.filter(a=>ORDRE.test(a.s.trim())&&a.y>head.y&&a.x<head.it[0].x+20&&a.x>head.it[0].x-20).sort((a,b)=>a.y-b.y);
    const lv=firsts.filter(a=>+a.s.match(/\d+/)[0]<=20); if(lv.length<10) continue;
    const top=head.y-14, bottom=lv[lv.length-1].y+10;
    const all=part.filter(a=>a.y>=top&&a.y<=bottom); all.forEach(a=>skip.add(a));
    // header words, merged when they sit above each other ("Channel" / "Divinity")
    const cols=[];
    all.filter(a=>a.y<head.y+2&&a.s.trim()).sort((a,b)=>a.y-b.y).forEach(a=>{
      const parts=[]; const step=a.w/Math.max(1,a.s.length); const re=/\S+/g; let m;
      while((m=re.exec(a.s))) parts.push({s:m[0],c:a.x+step*(m.index+m[0].length/2)});
      parts.forEach(w=>{ const col=cols.find(k=>Math.abs(k.c-w.c)<9); if(col) col.t+=' '+w.s; else cols.push({t:w.s,c:w.c}); });
    });
    cols.sort((a,b)=>a.c-b.c);
    // "Class Features" is one column
    const stray=cols.findIndex((k,i)=>k.t==='Class'&&cols[i+1]&&cols[i+1].t==='Features'); if(stray>=0) cols.splice(stray,1);
    const data=lv.map((f,n)=>{ const cells={}; const words=[];
      // long feature lists wrap, so a row is everything closer to its level number than to the next
      const lo=n?(lv[n-1].y+f.y)/2:head.y+2, hi=lv[n+1]?(f.y+lv[n+1].y)/2:bottom+1;
      all.filter(a=>a.y>=lo&&a.y<hi).sort((a,b)=>Math.abs(a.y-b.y)<4?a.x-b.x:a.y-b.y).forEach(a=>{ const step=a.w/Math.max(1,a.s.length); const re=/\S+/g; let m; while((m=re.exec(a.s))) words.push({s:m[0],c:a.x+step*(m.index+m[0].length/2),x:a.x+step*m.index,e:a.x+step*(m.index+m[0].length)}); });
      const fi=cols.findIndex(k=>/^Features$/i.test(k.t)); const pb=words.findIndex(w=>/^\+\d$/.test(w.s));
      const after=cols[fi+1]?cols[fi+1].c-14:1e4;
      // a wrapped cell starts above its own row, so go by position rather than by order
      cells.features=words.filter((w,i)=>pb<0||(i!==pb&&w.x>words[pb].e-2)).filter(w=>w.c<after).map(w=>w.s).join(' ').replace(/─/g,'—');
      words.filter(w=>w.c>=after).forEach(w=>{ if(w.s==='─') w.s='—'; let best=fi+1; cols.forEach((k,i)=>{ if(i>fi&&Math.abs(k.c-w.c)<Math.abs(cols[best].c-w.c)) best=i; }); cells[cols[best].t]=cells[cols[best].t]?cells[cols[best].t]+' '+w.s:w.s; });
      return {lvl:+f.s.match(/\d+/)[0],cells};
    });
    // a word with nothing under it is the first half of the next column's name ("Tall Tales")
    for(let i=0;i<cols.length-1;i++){ const t=cols[i].t; if(/^(level|features|pb)$/i.test(t)||data.some(r=>r.cells[t])) continue;
      const next=cols[i+1].t, both=t+' '+next; data.forEach(r=>{ if(r.cells[next]){ r.cells[both]=r.cells[next]; delete r.cells[next]; } }); cols.splice(i,2,{t:both,c:cols[i+1].c}); i--; }
    table={cols:cols.map(k=>k.t),rows:data}; break;
  }

  // 2. every other line, in reading order: page by page, left column then right
  const lines=[];
  pages.forEach(p=>{ const mid=p.width/2-6;
    [0,1].forEach(col=>{
      const its=p.items.filter(a=>!skip.has(a)&&(a.x<mid?0:1)===col&&a.y<p.height-40); // columns can run almost to the page edge
      const left=col?mid+23:47;
      rows(its,4).forEach(l=>{ const t=join(l.it); if(!t) return; const h=Math.max(...l.it.map(a=>a.h));
        lines.push({t,h,y:l.y,x:l.it[0].x-left,f:l.it[0].f,it:l.it,page:p.n,col,left}); });
    });
  });
  // the back cover repeats the title in huge letters: everything from there on is credits
  const cover=lines.findIndex(l=>l.page>1&&l.h>=30); if(cover>=0) lines.splice(cover);
  const kind=l=>l.h>=17&&l.h<30?1:l.h>=13.6&&l.h<17?2:l.h>=12.2&&l.h<13.6?3:0;

  // 3. heading tree: chapter > section > feature
  const chapters=[]; let ch=null, sec=null, fe=null, prevKind=0;
  for(let i=0;i<lines.length;i++){
    const l=lines[i], k=kind(l);
    // a creature's stat block stays inside whatever introduces it
    if(k&&ch&&(/^(traits|actions|bonus actions|reactions|legendary actions)$/i.test(l.t)||lines.slice(i+1,i+3).some(n=>n.h<12.2&&STATLINE.test(n.t)))){
      (fe||sec||ch).lines.push(Object.assign({},l,{h:11.7})); prevKind=0; continue; }
    if(k&&k<3&&sec&&l.t.length>=3&&l.t===l.t.toUpperCase()){ (fe||sec).lines.push(Object.assign({},l,{h:11.7})); prevKind=0; continue; }
    if(k){
      const node={t:l.t,lines:[],kids:[]};
      const last=k===1?ch:k===2?sec:fe;
      if(prevKind===k&&last&&!last.lines.length) last.t+=' '+l.t; // heading wrapped onto two lines
      else if(k===1){ ch=node; chapters.push(ch); sec=fe=null; }
      else if(k===2&&ch){ sec=node; ch.kids.push(sec); fe=null; }
      else if(k===3&&ch){ fe=node; if(sec) sec.kids.push(fe); else ch.kids.push(Object.assign(fe,{loose:true})); }
      prevKind=k; continue;
    }
    prevKind=0;
    const to=fe||sec||ch; if(to) to.lines.push(l);
  }
  const feat=chapters.find(c=>/^class features$/i.test(c.t));
  // without "Class Features" it may be an expansion: extra subclasses and options for a class

  // lines back to paragraphs, small tables and italic sub-titles
  const toText=ls=>{
    const out=[]; let buf='', prev=null, tbl=null, colName='Spells';
    const push=()=>{ if(buf) out.push(buf); buf=''; if(tbl){ out.push(tbl.join('\n')); tbl=null; } };
    ls.forEach(l=>{
      let t=l.t.replace(/(\S) ?\bll\b/g,'$1 (LL)').replace(/\b(ST) (R)\b|\b(DE) (X)\b|\b(CO) (N)\b|\b(IN) (T)\b|\b(WI) (S)\b|\b(CH) (A)\b/g,m=>m.replace(' ',''));
      if(l.h<7) return;
      if(/^\d+\w\w-level .* fea?t?ure$/i.test(t)) return;
      if(l.h>=10.8&&l.h<12.2){ push(); out.push('**'+t+'**'); prev=null; return; } // box title
      if(l.h>=9.3&&l.h<10.2){ // table rows
        const m=t.match(/^(\d{1,2}(?:st|nd|rd|th))\s+(.+)$/);
        if(m){
          // rows of numbers become columns, anything else stays one column
          const nums=m[2].split(' '), cells=nums.length>1&&nums.every(v=>/^(\d+(st|nd|rd|th)?|d\d+|\+\d+|[—─-])$/.test(v))?nums:[m[2]];
          if(!tbl){ if(buf){ out.push(buf); buf=''; }
            const hw=(out[out.length-1]||'').split(' '); let names=cells.length>1&&hw[0]==='Level'&&hw.length===cells.length+1?hw.slice(1):null;
            if(names){ out.pop(); } else names=cells.length>1?cells.map(()=>' '):[colName];
            tbl=['| Level | '+names.join(' | ')+' |','|---|'+names.map(()=>'---|').join('')]; }
          tbl.push('| '+m[1]+' | '+cells.join(' | ')+' |'); }
        else if(!/level/i.test(t)){ if(tbl) push(); if(buf){ out.push(buf); buf=''; } out.push(t); }
        else { const head=t.match(/^(?:\w+ )?Level (\w+)$/i); if(head) colName=head[1]; else out.push(t); }
        prev=l; return;
      }
      if(tbl) push();
      const label=t.match(/^([A-Z][A-Za-z' ]{1,40}[.:])(\s|$)/);
      const starts=!buf||/[.!?:]$/.test(buf);
      const bold=starts&&label&&l.it[0].f!==(l.it[l.it.length-1].f)||/^(Hit Dice|Hit Points at|Armor:|Weapons:|Tools:|Saving Throws|Skills:|\(a\))/.test(t);
      const gap=prev&&(prev.col!==l.col||prev.page!==l.page?false:l.y-prev.y>l.h*1.5);
      const indent=l.x>5&&/[.!?:]$/.test(buf);
      if(buf&&(gap||indent||bold)){ out.push(buf); buf=''; }
      if(bold&&label) t='**'+label[1]+'**'+t.slice(label[1].length);
      buf+=(buf?' ':'')+t; prev=l;
    });
    push(); return out.join('\n\n');
  };
  const full=n=>[toText(n.lines)].concat(n.kids.map(k=>'**'+k.t+'**\n\n'+full(k))).filter(Boolean).join('\n\n');

  // a spell list: two narrow lists side by side in each column
  function spellList(body){
    const HEAD=/^(Cantrips|\d\w\w[- ]level)/i;
    const first=body.findIndex(l=>HEAD.test(l.t)&&l.h>=10.8);
    if(first<0) return null;
    // "School Spell" tables run across the whole page under one heading, so they go by height
    const wide=body.some(l=>/School Spell/i.test(l.t));
    const cells=[];
    body.slice(first).forEach(l=>{
      if(HEAD.test(l.t)&&kind(l)){ cells.push({t:l.t,k:wide?[l.page,l.y,0,0]:[l.page,l.col,0,l.y]}); return; }
      if(kind(l)) return;
      const mark=a=>a.h<8||a.s.trim()==='*';
      const big=l.it.filter(a=>!mark(a)), halves=[[],[]], side=a=>a.x-l.left<105?0:1;
      big.forEach(a=>halves[side(a)].push(a));
      // a raised mark belongs to the word before it
      l.it.filter(mark).forEach(a=>{ const before=big.filter(b=>b.x<a.x).pop(); if(before){ const h=halves[side(before)]; h.splice(h.indexOf(before)+1,0,a); } });
      halves.forEach((h,i)=>{ const t=join(h).replace(/(\S) ?\b(?:ll)+\b/g,'$1 (LL)').replace(/^(Abj|Con|Div|Enc|Evo|Ill|Ilu|Nec|Tra|Trs)\b\.? /,'').replace(/^[—─] ?/,'');
        if(t&&t.length<39&&!/^(School Spell ?)+$|^,|Guide to|Options|Spell List|tag\.$/i.test(t)&&!(t.length>20&&t.endsWith('.'))) // not a stray bit of the introduction
          cells.push({t,k:wide?[l.page,l.y,l.col,i]:[l.page,l.col,i,l.y]}); });
    });
    cells.sort((a,b)=>a.k[0]-b.k[0]||a.k[1]-b.k[1]||a.k[2]-b.k[2]||a.k[3]-b.k[3]);
    const lists={}, names=[]; let cur=null;
    cells.forEach(c=>{ const m=c.t.match(HEAD); if(m){ cur=m[1].replace(/[- ]level/i,'-Level'); lists[cur]=lists[cur]||[]; } else if(cur){ lists[cur].push(c.t); names.push(c.t.replace(/\s*(\(.*?\)|\*+)/g,'').trim().toLowerCase()); } });
    const order=Object.keys(lists).sort((a,b)=>(parseInt(a)||0)-(parseInt(b)||0));
    if(!order.length) return null;
    const intro=toText(body.slice(0,first));
    return {text:(intro?intro+'\n\n':'')+order.map(k=>'**'+k+':** '+lists[k].join(', ')).join('\n\n'),names};
  }

  // 4. features
  const addChoice=(label,opts)=>{ label=label.replace(/^(additional|alternate|new) /i,'');
    const have=choices.find(k=>sameChoice(k.label,label)); if(have) have.opts=have.opts.concat(opts); else choices.push({label,opts}); };
  const after=feat?chapters.slice(chapters.indexOf(feat)+1):chapters;
  const tableLevel=name=>{ if(!table) return 0; const plain=v=>v.toLowerCase().replace('score increase','score improvement'); const r=table.rows.find(r=>plain(r.cells.features).includes(plain(name))); return r?r.lvl:0; };
  const textLevel=s=>{ const m=s.match(/(\d{1,2})(?:st|nd|rd|th)[- ]level/i); return m?+m[1]:0; };
  const traits=[], ref=[], choices=[], options=[];
  const add=(n,lvl,x,opt,sub)=>{ if(!x) return; const t={n,lvl:lvl||1,x,opt:opt||'',sub:!!sub};
    if(/once you (?:have )?use[d]? this (?:feature|ability)[^.]*?(long rest|short or long rest)/i.test(x.replace(/\n/g,' '))){ t.max={[t.lvl]:1}; t.rest=/short or long rest/i.test(x)?'sr':'lr'; }
    traits.push(t); };
  (feat?feat.kids:[]).forEach(s=>{
    if(s.loose){ ref.push({n:s.t,x:full(s)}); return; }
    const intro=toText(s.lines);
    const isChoice=s.kids.length>1&&/\bchoose (?:a|an|one)\b/i.test(intro)&&/\b(below|following)\b/i.test(intro);
    if(isChoice){
      choices.push({label:s.t,opts:s.kids.map(k=>k.t)}); s.kids.forEach(k=>options.push(k.t));
      s.kids.forEach(k=>add(s.t+': '+k.t,tableLevel(s.t)||textLevel(intro),toText(k.lines),k.t));
      return;
    }
    const tied=s.kids.filter(k=>options.some(o=>k.t.includes(o)));
    if(tied.length>1){ const lvl=tableLevel(s.t)||textLevel(intro); tied.forEach(k=>add(k.t,lvl,toText(k.lines),options.find(o=>k.t.includes(o)))); return; }
    const x=full(s); add(s.t,tableLevel(s.t)||textLevel(x),x);
  });

  // 5. subclasses: any later chapter whose sections hold features
  const tagOf=k=>k.lines.slice(0,2).map(l=>l.t).find(t=>LEVELTAG.test(t));
  const isList=x=>/\b(beasts|spell list|spells)$/i.test(x.t); // lists belonging to the subclass above them
  const keep=x=>{ const list=/spell list$/i.test(x.t)&&!x.kids.length&&spellList(x.lines); const t=list?list.text:full(x); if(t) ref.push({n:x.t,x:t}); };
  const subSections=[]; // other sections of a subclass chapter, with the subclass they follow
  after.forEach(c=>{
    const subs=c.kids.filter(s=>!s.loose&&!isList(s)&&s.kids.some(tagOf));
    if(!subs.length) return;
    addChoice(singular(c.t),subs.map(s=>s.t));
    let last=null, owner='';
    c.kids.forEach(s=>{
      if(subs.includes(s)){ owner=s.t; last=null; }
      else{
        if(owner) subSections.push({owner,s});
        // other sections (mutagens, recipes, spell lists) are kept to read
        const own=Object.assign({},s,{kids:s.kids.filter(k=>!tagOf(k))});
        if(!s.loose&&(own.lines.length||own.kids.length)) keep(own);
        if(!isList(s)||!owner) return;
      }
      s.kids.forEach(k=>{
        const tag=tagOf(k);
        if(!subs.includes(s)&&!tag) return;
        // a heading without its own level line belongs to the feature above it
        if(!tag&&last){ last.x+='\n\n**'+k.t+'**\n\n'+toText(k.lines); return; }
        const n=traits.length; add(k.t,textLevel(tag||''),toText(k.lines),owner,true); if(traits.length>n) last=traits[traits.length-1];
      });
    });
  });

  // other chapters (lists of options the class learns) are kept for reference
  after.forEach(c=>{
    // an expansion's introduction is skipped, but not the feats and items listed under it
    if(!feat&&/expanded/i.test(c.t)){ c.kids.filter(s=>s.kids.length&&!s.kids.some(tagOf)).forEach(keep); return; }
    if(/spell list$/i.test(c.t)||choices.some(k=>sameChoice(k.label,singular(c.t)))) return;
    if(!feat&&!c.kids.length&&!c.lines.some(l=>STATLINE.test(l.t))) return;
    keep(c);
  });

  // option lists the class picks from over its levels (Knacks, Invocations, Exploits, Fighting Styles…)
  const listKey=t=>t.toLowerCase().replace(/^(additional|advanced|alternate|new) /,'').replace(/meta magic/,'metamagic').replace(/s$/,'');
  const ords=v=>(v.match(/\d+(?=st|nd|rd|th)/g)||[]).map(Number);
  const option=(node,min,group)=>{
    let n=0, req='';
    const first=node.lines[0];
    if(first&&/^Prerequisites?:/i.test(first.t)){
      // the requirement is set in its own type, so it ends where the type changes
      while(n<node.lines.length&&n<3&&node.lines[n].it[0].f===first.it[0].f) n++;
      if(n===node.lines.length) n=1;
      req=clean(node.lines.slice(0,n).map(l=>l.t).join(' ').replace(/^Prerequisites?:/i,''));
    }
    // Infusions print the item they go into right under the requirement
    const item=(req.match(/\s*(Item:.*)$/)||[])[1]||''; req=req.slice(0,req.length-item.length).trim();
    return {n:node.t,x:[item,full({lines:node.lines.slice(n),kids:node.kids})].filter(Boolean).join('\n\n'),req,min:min||0,group:group||''}; };
  const optionsOf=c=>{ const out=[];
    c.kids.forEach(k=>{ if(k.t===k.t.toUpperCase()) return;
      // Exploits are grouped by degree, and each degree says from which level it can be learned
      if(/degree/i.test(k.t)&&k.kids.length){ const min=ords(toText(k.lines).replace(/\d+\w\w-degree/gi,'')); k.kids.forEach(o=>out.push(option(o,min[0],k.t))); }
      else out.push(option(k)); });
    return out.filter(o=>o.x); };
  const isSubs=c=>c.kids.some(k=>k.kids.some(tagOf));
  const lists=[];
  if(!feat) after.concat(chapters.filter(c=>!after.includes(c))).forEach(c=>{
    if(isSubs(c)||/spell list$|expanded/i.test(c.t)||c.kids.length<2) return;
    const opts=optionsOf(c); if(opts.length) lists.push({key:listKey(c.t),label:c.t,opts,known:{},swap:false});
  });
  (feat?feat.kids:[]).forEach(f=>{
    if(f.loose) return;
    const text=full(f).replace(/\*\*/g,'').replace(/\s+/g,' '), lvl=tableLevel(f.t)||textLevel(text)||1;
    const chap=after.find(c=>listKey(c.t)===listKey(f.t)&&!isSubs(c));
    let opts=null, intro='';
    if(chap&&/of your choice|(?:learn|master|unlock|gain|know|bind|choose) (?:one|two|three)\b/i.test(text)){ opts=optionsOf(chap); intro=toText(chap.lines).replace(/\s+/g,' '); }
    else if(!chap&&f.kids.length>1&&/(?:chosen|choose) from the (?:following )?options/i.test(toText(f.lines))) opts=f.kids.map(k=>option(k));
    if(!opts||opts.length<2) return;
    // how many are known at each level: a column of the class table, or the levels named in the text
    let known={};
    if(table){
      // a column about how often something is used is not how many are known
      const named=text.split(/(?<=\.)\s+/).filter(v=>!/number of times|\buses?\b/i.test(v)).flatMap(v=>(v.match(/the [A-Z][A-Za-z ]+? column/g)||[]).map(m=>listKey(m.slice(4,-7))));
      // the text can name a die column too (Rite Die), so take one that counts something, "… Known" first
      const counts=c=>named.includes(listKey(c))&&table.rows.some(r=>/^\d+$/.test(r.cells[c]||''));
      const col=table.cols.find(c=>/ known$/i.test(c)&&counts(c))||table.cols.find(counts)||table.cols.find(c=>/ known$/i.test(c)&&listKey(f.t).includes(listKey(c.replace(/ known$/i,''))));
      if(col) table.rows.forEach(r=>{ const v=r.cells[col]; if(/^\d+$/.test(v||'')) known[r.lvl]=+v; });
    }
    if(!Object.keys(known).length){
      let n={one:1,two:2,three:3}[((text.match(/(?:learn|master|unlock|gain|choose|bind|know) (one|two|three)\b/i)||[])[1]||'one').toLowerCase()];
      known[lvl]=n;
      const more=text.match(/(?:one additional|an additional)[^.]*?(?:reach|at) ([^.]*?) level/i);
      if(more) ords(more[1]).forEach(l=>known[l]=++n);
    }
    const all=text+' '+intro;
    const swap=/\breplace (?:one|a single|a|an|this)\b/i.test(all)&&!/cannot be (?:unlearned or )?replaced/i.test(all);
    lists.push({key:listKey(f.t),label:chap?chap.t:f.t,opts,known,swap});
  });

  // lists that belong to a subclass (Runes, Enchanted Shots, Mutagens, Recipes…)
  const flatText=t=>t.x.replace(/\*\*/g,'').replace(/\s+/g,' ');
  const NUM={one:1,two:2,three:3,a:1,an:1,'a single':1};
  // options are either headings of their own or boxed titles inside the section
  const boxes=sec=>{ const out=[]; let cur=null;
    sec.lines.forEach(l=>{ if(l.h>=10.8&&l.h<12.2){ cur={t:l.t,lines:[],kids:[]}; out.push(cur); } else if(cur) cur.lines.push(l); });
    return out.filter(n=>n.lines.length&&!/[?&]|\bMore\b/.test(n.t)).map(n=>option(n)).filter(o=>o.x); };
  subSections.forEach(({owner,s:sec})=>{
    if(/spell/i.test(sec.t)) return;
    let word=sec.t.split(' ').pop().toLowerCase().replace(/s$/,'');
    const mine=traits.filter(t=>t.opt===owner).sort((a,b)=>a.lvl-b.lvl);
    // the list can go by another name than the things on it (Mutations lists Mutagens)
    if(word==='mutation'&&mine.some(t=>/mutagen/i.test(t.x))) word='mutagen';
    const rx=new RegExp('\\b(?:learn|know|gains?|choose|unlock|inoculate|modify)\\b[^.]{0,60}?\\b(one|two|three|a single|a|an)\\b[^.]{0,30}?\\b'+word+'s?\\b','i');
    const first=mine.find(t=>rx.test(flatText(t))); if(!first) return;
    // a number worked out each time (Bestial Traits) is not something you keep
    if(new RegExp('gains a number of [^.]{0,20}?'+word,'i').test(flatText(first))) return;
    const opts=sec.kids.length>1?optionsOf(sec):boxes(sec); if(opts.length<2) return;
    let n=NUM[flatText(first).match(rx)[1].toLowerCase()]; const known={[first.lvl]:n};
    const text=mine.map(flatText).join(' ');
    const more=new RegExp('\\b(one|an|two) (?:additional|more) (?:\\w+ ){0,2}?'+word+'[^.]*?(?:reach|at) ([^.]*?) level(?:,? and again at ([^.]*?) level)?','i'), m=text.match(more);
    if(m) ords(m[2]+' '+(m[3]||'')).forEach(l=>{ if(l>first.lvl) known[l]=n+=m[1].toLowerCase()==='two'?2:1; });
    // or the totals are spelled out: "at 5th level (3), 10th level (4)", or a later feature says two
    for(const q of text.matchAll(/(\d+)\w\w level \((\d+)\)/g)) if(+q[1]>first.lvl) known[+q[1]]=n=+q[2];
    mine.filter(t=>t.lvl>first.lvl&&n<2&&new RegExp('\\btwo '+word+'s of your choice','i').test(flatText(t))).forEach(t=>known[t.lvl]=n=2);
    const swap=new RegExp('\\breplace (?:one|a|an|this)\\b[^.]{0,30}?\\b'+word,'i').test(text);
    lists.push({key:'sub '+word+' '+owner.toLowerCase(),label:sec.t,sub:owner,opts,known,swap});
  });
  // features that hand out extra picks from a list
  traits.filter(t=>t.sub).forEach(t=>{
    const x=flatText(t), grant=[];
    const from=(x.match(/(?:from the Alternate|from those available to the(?: Alternate)?|available to the(?: Alternate)?) (Fighter|Barbarian|Rogue|Warlord)\b/)||[])[1]||'';
    if(/(?:learns?|gains?) (?:one|an additional|one additional|one of the following)(?: of the)? (?:additional )?Fighting Styles?\b/i.test(x)){
      const only=(x.match(/Fighting Styles? of your choice: ([^.]+)/i)||[])[1];
      grant.push({key:'fighting style',n:1,from,only:only?only.split(/,\s*(?:or )?|\s+or /).map(v=>v.trim()).filter(Boolean):[]}); }
    const ex=x.match(/\blearns? (one|two|an|one additional|two additional) (?:additional )?(1st-degree )?(?:(Martial|Savage|Devious|Tactical) )?Exploits?\b(?![^.]*any class)/i);
    if(ex) grant.push({key:((ex[3]||'')+' exploit').trim().toLowerCase(),n:/two/i.test(ex[1])?2:1,first:!!ex[2],from});
    // "you learn X. If you already know it/X, learn another"
    const known=x.match(/If you already (?:know|unlocked|have|knew) (?:the )?([A-Z][A-Za-z']+(?: (?:of )?[A-Z][A-Za-z']*)*|it),? [^.]{0,20}?(?:learn|unlock|gain) (?:another|a different|one other)(?: (Knack|Eldritch Invocation|Invocation|Metamagic|Chord|Unsealed Aspect|Aspect|Primal Surge))?/);
    if(known&&!ex){ const fixed=known[1]==='it'?'':known[1].replace(/ (?:Knack|Invocation|Metamagic|Aspect)$/,''), kind=(known[2]||'').toLowerCase();
      if(fixed||kind) grant.push({key:kind,n:1,fixed}); }
    if(grant.length) t.grant=grant;
  });

  // 6. spell list
  const spellNames=[];
  const start=lines.findIndex(l=>kind(l)===1&&/spell list$/i.test(l.t));
  if(start>=0){
    const end=lines.findIndex((l,i)=>i>start&&kind(l)===1);
    const found=spellList(lines.slice(start+1,end<0?lines.length:end));
    if(found){ ref.push({n:'Spell list',x:found.text}); spellNames.push(...found.names); }
  }

  // 7. numbers the sheet needs
  const everything=traits.map(t=>t.x).concat(ref.map(r=>r.x)).join('\n').replace(/\*\*/g,'');
  const flat=everything.replace(/\s+/g,' ');
  const name=(clean((docTitle||'').split('|')[0]).replace(/^(.+?)\1+$/,'$1')||(chapters[0]?chapters[0].t:'Imported class')).replace(/^The /i,'').replace(/ Class\b/i,'');
  const KEY={strength:'str',dexterity:'dex',constitution:'con',intelligence:'int',wisdom:'wis',charisma:'cha'};
  const sv=(flat.match(/Saving Throws:\s*(\w+),?\s*(?:and )?(\w+)?/i)||[]).slice(1).map(w=>KEY[(w||'').toLowerCase()]).filter(Boolean);
  const hd=+(flat.match(/Hit Dic?e:\s*1d(\d+)/i)||[])[1]||8;
  const own=traits.filter(t=>!t.sub).map(t=>t.x).concat(ref.map(r=>r.x)).join(' ').replace(/\*\*/g,'').replace(/\s+/g,' ');
  const ab=(own.match(/(Intelligence|Wisdom|Charisma) is (?:your|the) spellcasting ability/i)||[])[1];
  const has=c=>table&&table.cols.includes(c);
  const caster=has('9th')?'full':has('5th')?'half':has('4th')?'third':table&&table.cols.some(c=>/slot level/i.test(c))?'pact':'none';
  const prep=caster==='none'?'none':/level \+ your \w+ modifier/i.test(flat)?'modlevel':/half your \w+ level/i.test(flat)?'modhalf':'none';
  if(table){
    table.cols.forEach(c=>{ const col=c.toLowerCase().replace(/s$/,'');
      if(/style|known|spell|cantrip|talent|aspect|tale/.test(col)) return; // how many you know, not uses to spend
      const t=traits.find(t=>!t.sub&&t.n.toLowerCase().replace(/s$/,'')===col)||(col==='exploit dice'||col==='exploit dic'?traits.find(t=>!t.sub&&/ exploits$/i.test(t.n)):null); if(!t) return;
      const max={}; table.rows.forEach(r=>{ if(/^\d+$/.test(r.cells[c]||'')) max[r.lvl]=+r.cells[c]; });
      if(Object.keys(max).length){ t.max=max; t.rest=/all (?:expended )?uses when you finish a short or long rest/i.test(t.x)?'sr':'lr'; } });
    const cols=table.cols.filter(c=>!/^(level|features)$/i.test(c));
    ref.unshift({n:'Level table',x:'| Level | Features | '+cols.join(' | ')+' |\n|---|---|'+cols.map(()=>'---|').join('')+'\n'+table.rows.map(r=>'| '+r.lvl+' | '+r.cells.features+' | '+cols.map(c=>c==='PB'?'+'+(2+Math.floor((r.lvl-1)/4)):r.cells[c]||'—').join(' | ')+' |').join('\n')});
  }
  const known={}; const kc=table&&table.cols.find(c=>/^(spells|spells known)$/i.test(c));
  if(kc) table.rows.forEach(r=>{ if(/^\d+$/.test(r.cells[kc]||'')) known[r.lvl]=+r.cells[kc]; });
  traits.sort((a,b)=>a.lvl-b.lvl);
  if(!feat){
    const cls=clean(name.replace(/[:(\-–]?\s*\bexpanded\b\)?/i,''));
    if(!choices.length||!traits.length) return null;
    return {id:'cl-'+cls.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'-expanded',ext:true,n:cls+': Expanded',base:cls,var:cls+': Expanded',src:'PDF',cls,hd:8,caster:'none',abil:'',prep:'none',list:'',saves:[],skills:[],spellNames:[],known:{},choices,traits,ref,lists,intro:''};
  }
  if(!traits.length) return null;
  const base=name.replace(/^(Alternate|Revised) /i,'');
  return {id:'cl-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-'),n:name,base:name,var:name,src:'PDF',cls:name,hd,caster,abil:ab?KEY[ab.toLowerCase()]:'',prep,list:base,saves:sv,skills:[],spellNames,known,choices,traits,ref,lists,intro:''};
}
if(typeof module!=='undefined') module.exports={parseClassPdf,pdfItems};
