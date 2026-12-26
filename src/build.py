import html,json,os,re,shutil,sys
src=sys.argv[1]; out=sys.argv[2]

# The setting's own species come from the Players' Guide: a chapter "New Species: the X"
# with an entry "X Traits" is built into the app's species list.
def plain(h):
  return html.unescape(re.sub(r'<[^>]+>','',h)).strip()
def ev_species(lore):
  out=[]
  for e in lore:
    if not e['ch'].startswith('New Species') or not e['t'].endswith(' Traits'): continue
    name=e['t'][:-len(' Traits')]
    about=[x for x in lore if x['ch']==e['ch'] and x is not e]
    stat={plain(k):plain(v) for k,v in re.findall(r'<dt>(.*?)</dt><dd>(.*?)</dd>',e['h'])}
    traits=[{'n':plain(n).rstrip('.'),'x':plain(x)} for n,x in re.findall(r'<div class="trait"><b>(.*?)</b>(.*?)</div>',e['h'],re.S)]
    assert stat.get('Size') and stat.get('Speed') and traits,'species traits not understood: '+name
    body=''.join(('' if i==0 else '<h3 class="sec">'+html.escape(x['t'],False)+'</h3>')+x['h'] for i,x in enumerate(about))
    out.append({'id':'sp-ev-'+name.lower(),'n':name,'base':'Eidolon Vhar','var':'','src':'EV','size':stat['Size'],'speed':stat['Speed'],'ab':'',
      'intro':' '.join(plain(x['h']) for x in about),'html':body,'img':next((x['img'] for x in about if x.get('img')),''),'traits':traits})
  assert out,'no species found in lore.json'
  return out
os.makedirs(out,exist_ok=True)
core=open(os.path.join(src,'core.html')).read()
core=core.replace('/*PDFCLASS*/',open(os.path.join(src,'pdfclass.js')).read())
core=core.replace('/*SHEETPDF*/',open(os.path.join(src,'sheetpdf.js')).read())
data='[]'  # rules spells removed 2026-11-09; only Eidolon Vhar and homebrew spells ship
core=core.replace('/*SPELLS*/[]',data)
camp=open(os.path.join(src,'campaign.json')).read().replace('</','<\\/')
core=core.replace('/*CAMPAIGN*/[]',camp.strip())
ver=sys.argv[3] if len(sys.argv)>3 else '1'
import base64
lore=open(os.path.join(src,'lore','lore.json')).read().replace('</','<\\/')
core=core.replace('/*LORE*/[]',lore.strip())
core=core.replace('/*EVSPECIES*/[]',json.dumps(ev_species(json.loads(lore)),ensure_ascii=False).replace('</','<\\/'))
imgs={}
imgdir=os.path.join(src,'lore','img')
for f in sorted(os.listdir(imgdir)):
  imgs[f]='data:image/jpeg;base64,'+base64.b64encode(open(os.path.join(imgdir,f),'rb').read()).decode()
core=core.replace('/*LOREIMG*/{}',json.dumps(imgs))
# artifact preview version: body content only
open(os.path.join(src,'artifact.html'),'w').write(core)
# icon: the Veil gate, pre-rendered from src/icon/icon.svg
for f in ('icon-192.png','icon-512.png','apple-touch-icon.png'):
  shutil.copyfile(os.path.join(src,'icon',f),os.path.join(out,f))
man={"name":"Eidolon Vhar","short_name":"Eidolon Vhar","start_url":"./","scope":"./","display":"standalone","background_color":"#0b0a0d","theme_color":"#0b0a0d","orientation":"any",
 "icons":[{"src":"icon-%d.png"%n,"sizes":"%dx%d"%(n,n),"type":"image/png","purpose":p} for n in (192,512) for p in ("any","maskable")]}
json.dump(man,open(os.path.join(out,'manifest.webmanifest'),'w'),indent=1)
head='''<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<meta name="mobile-web-app-capable" content="yes">
<style>:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:0}[hidden]{display:none!important}img{max-width:100%}</style>
'''
sw_reg='''<script>if('serviceWorker' in navigator){addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));}</script>
'''
html=head+core.replace('<header class="top">','</head><body>\n<header class="top">',1)+sw_reg+'</body></html>\n'
open(os.path.join(out,'index.html'),'w').write(html)
sw='''// Offline cache for the Eidolon Vhar app. Bump VERSION after changing the app.
const VERSION='ev-spellbook-'''+ver+'''';
const CORE=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png','sheet.pdf','sheet-features.pdf','pdf-lib.min.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(VERSION).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url);
  if(u.origin===location.origin){
    // app files: network first so updates arrive, cache when offline
    e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(VERSION).then(c=>c.put(e.request,cp));return r;}).catch(()=>caches.match(e.request).then(r=>r||caches.match('index.html'))));
  } else if(/fonts\\.(googleapis|gstatic)\\.com$/.test(u.hostname)){
    // fonts: cache first
    e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{const cp=res.clone();caches.open(VERSION).then(c=>c.put(e.request,cp));return res;})));
  }
});
'''
open(os.path.join(out,'sw.js'),'w').write(sw)
print('ok',os.path.getsize(os.path.join(out,'index.html')))
