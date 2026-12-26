/* ---------- print: fill the blank character sheet PDF with this character ---------- */
let pdflibP=null;
function loadPdfLib(){ return pdflibP=pdflibP||new Promise((ok,no)=>{ const s=document.createElement('script'); s.src='pdf-lib.min.js'; s.onload=()=>ok(window.PDFLib); s.onerror=()=>{ pdflibP=null; s.remove(); no(new Error('pdf-lib')); }; document.head.appendChild(s); }); }
// the PDF fonts only hold Western European letters
const pdfText=v=>String(v??'').replace(/[−‐‑]/g,'-').replace(/→/g,'->').replace(/[✦★]/g,'*').replace(/\r/g,'').replace(/[^\n\x20-\x7e\xa0-\xff‘’“”–—…•€]/g,'');

// Features don't fit fixed boxes at high level: draw them on as many pages as they need, each box as tall as its text,
// in place of the four blank Class Features pages (2 to 5).
async function featurePages(lib,doc,form,font,c,list){
  const res=await fetch('sheet-features.pdf'); if(!res.ok) throw new Error('sheet-features.pdf');
  const [bg]=await doc.embedPdf(await res.arrayBuffer()), bold=await doc.embedFont(lib.StandardFonts.HelveticaBold);
  for(const f of form.getFields()) if(/^p(2|3|3b|3c)\./.test(f.getName())) form.removeField(f);
  for(let i=0;i<4;i++) doc.removePage(1);
  const ink=lib.rgb(.09,.1,.1), soft=lib.rgb(.36,.39,.37), line=lib.rgb(.29,.35,.33), gold=lib.rgb(.56,.42,.15);
  const W=264.5, IN=W-18, X=[30,300.8], TOP=776, END=28;
  const wrap=(text,f,size)=>{ const out=[]; for(const para of pdfText(text).split('\n')){ let cur='';
    for(let word of para.split(/\s+/).filter(Boolean)){
      while(f.widthOfTextAtSize(word,size)>IN){ let n=word.length; while(n>1&&f.widthOfTextAtSize(word.slice(0,n),size)>IN) n--; if(cur) out.push(cur); cur=''; out.push(word.slice(0,n)); word=word.slice(n); }
      const t=cur?cur+' '+word:word; if(f.widthOfTextAtSize(t,size)>IN){ out.push(cur); cur=word; } else cur=t; }
    if(cur) out.push(cur); } return out; };
  let page=null, col=1, y=END, pages=0;
  const nextColumn=()=>{ if(page&&col===0){ col=1; } else { page=doc.insertPage(1+pages++,[595.28,841.89]); page.drawPage(bg);
      page.drawText(pdfText(c.name),{x:373,y:792,size:11,font,color:ink}); col=0; } y=TOP; };
  const text=(t,x,ty,size,f,color)=>page.drawText(t,{x,y:ty,size,font:f,color});
  for(const f of list){
    const title=wrap(f.n,bold,10.5), src=[f.src,f.lvl?'level '+f.lvl:'',f.rest==='sr'?'refills on a Short or Long Rest':f.rest==='lr'?'refills on a Long Rest':''].filter(Boolean).join(' · ');
    let meta=wrap(src,font,7.5), body=wrap(String(f.x||'').replace(/\*\*/g,'').replace(/^\|[-|: ]+\|$\n?/gm,''),font,8.5), first=true;
    const max=Math.min(30,f.max||0), pipRows=Math.ceil(max/20);
    for(;;){
      const head=first?title.length*12.5+meta.length*9.5+pipRows*12+4:14, need=head+body.length*10+14;
      // keep a box in one piece when a column can hold it
      if(y-need<END&&(need<=TOP-END||y-head-40<END)) nextColumn();
      const fit=y-need>=END?body.length:Math.floor((y-END-head-14)/10);
      const h=head+fit*10+14, x=X[col];
      page.drawRectangle({x,y:y-h,width:W,height:h,borderColor:line,borderWidth:.8,color:lib.rgb(1,1,1)});
      let ty=y-15;
      if(first){
        for(const l of title){ text(l,x+9,ty,10.5,bold,gold); ty-=12.5; }
        for(const l of meta){ text(l,x+9,ty+1,7.5,font,soft); ty-=9.5; }
        for(let i=0;i<max;i++) page.drawCircle({x:x+13+(i%20)*11,y:ty+1-Math.floor(i/20)*12,size:4,borderColor:line,borderWidth:.8,color:i<(f.used||0)?ink:lib.rgb(1,1,1)});
        ty-=pipRows*12+4;
      } else { text(wrap(f.n+' (continued)',bold,9)[0],x+9,ty+1,9,bold,gold); ty-=14; }
      for(const l of body.slice(0,fit)){ if(l) text(l,x+9,ty,8.5,font,ink); ty-=10; }
      y-=h+7; body=body.slice(fit); first=false;
      if(!body.length) break;
      nextColumn();
    }
  }
}

async function fillSheet(c){
  const lib=await loadPdfLib(), res=await fetch('sheet.pdf'); if(!res.ok) throw new Error('sheet.pdf');
  const doc=await lib.PDFDocument.load(await res.arrayBuffer()), form=doc.getForm();
  // field names are page.label.number; group them by page.label, in number order
  const by={}; for(const f of form.getFields()){ const m=f.getName().match(/^(.*)\.(\d+)x?$/); if(m) (by[m[1]]=by[m[1]]||[]).push([+m[2],f]); }
  for(const k in by) by[k]=by[k].sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
  const T=(k,v,i=0,size)=>{ const f=by[k]?.[i], s=pdfText(v); if(!f||s==='') return; const h=f.acroField.getWidgets()[0].getRectangle().height, w=f.acroField.getWidgets()[0].getRectangle().width;
    const multi=f.isMultiline(); let fs=size||(multi?8:Math.min(11,Math.max(6,h*0.68)));
    if(!multi) fs=Math.max(4.5,Math.min(fs,(w-4)/Math.max(1,s.length*0.5)));
    else if(s.length*fs*fs*0.55>w*h) fs=Math.max(5,Math.sqrt(w*h/(s.length*0.55)));
    f.removeMaxLength(); f.acroField.setDefaultAppearance('/Helv '+fs.toFixed(1)+' Tf 0.09 0.1 0.1 rg'); f.setText(multi?s:s.replace(/\n/g,' ')); };
  const C=(k,on,i=0)=>{ const f=by[k]?.[i]; if(f&&on) f.check(); };
  const pips=(k,n,from=0)=>{ for(let i=0;i<n;i++) C(k,true,from+i); };

  const h=sheetOf(c), v=veilOf(h), g=gearOf(h), st=storyOf(h), pb=prof(c.level);
  const mod=k=>md5(h.ab[k]||10), sk=([n,k])=>mod(k)+(h.sk[n]===2?pb*2:h.sk[n]===1?pb:0);
  const dice=hitDice(c), cl=parts(c);
  for(const p of ['p1','p2','p3','p3b','p3c','p4','p5','p6','p7','p8','p9','p10']) T(p+(p==='p1'?'.Character_Name':'.name'),c.name);

  T('p1.Class_&_Level',c.cls+' '+cl[0].lv); T('p1.Multiclass_&_Level',cl.slice(1).map(p=>p.cls+' '+p.lv).join(' / ')); T('p1.Total_Level',c.level); T('p1.Species',h.species); T('p1.Background',h.bg);
  T('p1.Armor_Class',h.ac+(h.shield?2:0),0,16); C('p1.Shield',h.shield);
  T('p1.HP_Current',h.hp.cur,0,16); T('p1.HP_Temp',h.hp.tmp||''); T('p1.HP_Max',h.hp.max,0,14);
  T('p1.Hit_Dice_Spent',dice.reduce((a,d)=>a+d.spent,0)||''); T('p1.Hit_Dice_Max',dice.map(d=>d.total+'d'+d.die).join(' + '));
  pips('p1.Death_Successes',h.ds.s); pips('p1.Death_Failures',h.ds.f);
  T('p1.Proficiency_Bonus',sgn(pb)); C('p1.Heroic_Inspiration',h.insp);
  for(const [k,n] of AB){
    T(`p1.${n}_Score`,h.ab[k]); T(`p1.${n}_Modifier`,sgn(mod(k)),0,14);
    C(`p1.${n}_Saving_Throw_Prof`,h.sv[k]); T(`p1.${n}_Saving_Throw_Bonus`,sgn(mod(k)+(h.sv[k]?pb:0)));
  }
  for(const x of SKILLS){
    const full=AB.find(a=>a[0]===x[1])[1], key=`p1.${full}_${x[0].replace(/ /g,'_')}`;
    C(key+'_Prof',h.sk[x[0]]>=1); C(key+'_Expertise',h.sk[x[0]]===2); T(key+'_Bonus',sgn(sk(x)));
  }
  T('p1.Initiative',sgn(mod('dex')+(h.initAdj||0)),0,16); T('p1.Speed',h.speed,0,16); T('p1.Passive_Perception',10+sk(['Perception','wis'])+(h.passAdj||0),0,16);
  pips('p1.Exhaustion_1',h.exh>=1?1:0); for(let i=2;i<=6;i++) C('p1.Exhaustion_'+i,h.exh>=i);
  T('p1.Conditions',h.cond.join(', '));
  h.wpn.slice(0,6).forEach((w,i)=>{ const r='r'+(i+1); T('p1.Weapon_Name_'+r,w.n); T('p1.Weapon_Atk_/_DC_'+r,w.atk); T('p1.Weapon_Damage_&_Type_'+r,w.dmg); T('p1.Weapon_Notes_'+r,w.notes); });
  T('p1.Features_Overview',h.ft.map(f=>f.n).join(h.ft.length>12?' • ':'\n'));
  T('p1.Species_Traits',h.notes.traits); T('p1.Feats',h.notes.feats); T('p1.Training_Tools',h.notes.prof);

  // spellcasting
  const known=Object.keys(c.known).map(byId).filter(Boolean).sort(cmp), mx=maxSlots(c);
  if(known.length||mx.some(n=>n>0)||isPact(c)){
    const cs=castStats(c);
    T('p6.Spellcasting_Ability',ABIL[cs.a]); T('p6.Spellcasting_Modifier',sgn(md5(cs.sc))); T('p6.Spell_Save_DC',8+pb+md5(cs.sc)+(c.bonus||0)); T('p6.Spell_Attack_Bonus',sgn(pb+md5(cs.sc)+(c.bonus||0)));
    const slots=mx.map((n,i)=>[n,Math.min(c.spent[i]||0,n)]);
    if(isPact(c)){ const [n,l]=pactSlots(c); const [n0,u0]=isMulti(c)?slots[l-1]:[0,0]; slots[l-1]=[n0+n,u0+Math.min(c.pactSpent||0,n)]; }
    slots.forEach(([n,used],i)=>{ if(n>0){ T('p6.Slots_Total_L'+(i+1),n); pips('p6.Slot_used_L'+(i+1),used); } });
  }
  known.slice(0,69).forEach((s,i)=>{
    const p=i<30?'p6.':'p7.', j=i<30?i:i-30, r='r'+(j+1);
    C(p+'Spell_P',isPrep(c,s.id),j); T(p+'Spell_Lvl_'+r,s.l||'C'); T(p+'Spell_Name_'+r,s.n); T(p+'Spell_Casting_Time_'+r,s.t.split(',')[0]); T(p+'Spell_Range_'+r,s.r);
    C(p+'Spell_C',s.co,j); C(p+'Spell_R',s.ri,j); C(p+'Spell_M',/M/.test(s.k||''),j); T(p+'Spell_Notes_'+r,s.d);
  });

  // story and equipment
  T('p8.Appearance',st.look); T('p8.Backstory',st.back);
  T('p8.Personality',[['Personality',st.pers],['Ideals',st.ideals],['Bonds',st.bonds],['Flaws',st.flaws]].filter(x=>x[1]).map(x=>x[0]+': '+x[1]).join('\n'));
  T('p8.Equipment',[h.notes.equip,...g.items.map(x=>x.n+((+x.q||1)>1?' x'+x.q:'')+(x.x?' - '+x.x:''))].filter(Boolean).join('\n'));
  v.relics.filter(r=>r.a).slice(0,3).forEach((r,i)=>{ C('p8.Attuned',true,i); T('p8.Attuned_Item',r.n,i); });
  T('p8.Coins_CP',g.cp||''); T('p8.Coins_SP',g.sp||''); T('p8.Coins_GP',g.gp||'');

  // under the Veil
  v.mem.slice(-3).forEach((m,i)=>T('p9.Memories_lost',m,i));
  v.runes.slice(0,10).forEach((r,i)=>{ T('p10.Rune_Rune',r.n,i); T('p10.Rune_Slot',r.slot,i); T('p10.Rune_Effect',r.x,i); pips('p10.Rune_use',Math.min(4,r.used||0),i*4); C('p10.Rune_marked',r.m,i); });
  v.relics.slice(0,5).forEach((r,i)=>{ T('p10.Relic_Relic',r.n,i); T('p10.Relic_Effect',r.x,i); pips('p10.Relic_use',Math.min(4,r.used||0),i*4); C('p10.Relic_attuned',r.a,i); });
  if(v.dev||v.devC) T('p10.Devinum_shards',`${v.dev} clean, ${v.devC} corrupt`);
  if(v.stage) C('p10.Plague_stage_'+v.stage,true);
  pips('p10.Plague_save_success',v.ps); pips('p10.Plague_save_fail',v.pf);
  // draw the typed values now and list their fonts in the form, so every viewer shows them the same way
  const font=await doc.embedFont(lib.StandardFonts.Helvetica), dings=await doc.embedFont(lib.StandardFonts.ZapfDingbats);
  if(h.ft.length) await featurePages(lib,doc,form,font,c,h.ft);
  form.updateFieldAppearances(font);
  const N=lib.PDFName.of, acro=form.acroForm.dict, dr=acro.lookup(N('DR'),lib.PDFDict).lookup(N('Font'),lib.PDFDict);
  dr.set(N(font.name),font.ref); dr.set(N('Helv'),font.ref); dr.set(N('ZaDb'),dings.ref); acro.delete(N('NeedAppearances'));
  return doc.save({updateFieldAppearances:false});
}

let sheetUrl='';
async function printSheet(c,btn){
  btn.disabled=true; btn.textContent='Making PDF…';
  try{
    const bytes=await fillSheet(c);
    if(sheetUrl) URL.revokeObjectURL(sheetUrl);
    sheetUrl=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    const file=(c.name.replace(/[^\p{L}\p{N} _-]/gu,'').trim()||'Character')+' - character sheet.pdf';
    openSheet(`<div class="ph"><div><h2>Sheet ready</h2><div class="sub">${esc(c.name)}, A4</div></div><button class="x" type="button" aria-label="Close">×</button></div>
      <p>Open the PDF and choose Print. The fields stay editable, so you can still change them first.</p>
      <div class="actions"><a class="btn solid" href="${sheetUrl}" download="${esc(file)}">Save PDF</a><a class="btn quiet" href="${sheetUrl}" target="_blank" rel="noopener">Open to print</a><a class="btn quiet" href="sheet.pdf" download="Eidolon Vhar - blank character sheet.pdf">Blank sheet</a></div>
      <p class="note">Pages you don't use can be left out in the print window.</p>`);
  }catch(e){ console.error(e); toast('Could not make the PDF. Check your connection and try again.'); }
  btn.disabled=false; btn.textContent='Print sheet';
}
