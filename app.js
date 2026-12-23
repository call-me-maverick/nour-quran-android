'use strict';
const API = 'https://api.alquran.cloud/v1';
const AUDIO_BASE = 'https://raw.githubusercontent.com/aziz1media/minshawi-new-murattal-64/main/verses/';
const AUDIO_CACHE_NAME = 'nour-minshawy-audio-v1';
const $ = (id) => document.getElementById(id);
const store = {
  get(key, fallback) { try { const value = localStorage.getItem(key); return value === null ? fallback : JSON.parse(value); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { toast('تعذر حفظ البيانات على هذا الجهاز.'); } }
};
let surahs = [];
let currentSurah = 1;
let currentAyahs = [];
let currentAyah = 1;
let reviewIndex = 0;
let reviewVisible = false;
let installPrompt = null;
let audioSequenceRunning = false;
let audioRepeatProgress = 0;
let downloadedAudio = new Set();
let downloadController = null;
let audioObjectUrl = null;
let audioRepeatCount = [1,2,3,5,10].includes(Number(store.get('nour-audio-repeat', 3))) ? Number(store.get('nour-audio-repeat', 3)) : 3;
let toastTimer;
let bookmarks = store.get('nour-bookmarks', []);
let lastRead = store.get('nour-last-read', {surah:1, ayah:1});
let planDays = store.get('nour-plan-days', 30);
let daily = store.get('nour-daily', {date:todayKey(), pages:0});
if (!daily || daily.date !== todayKey()) daily = {date:todayKey(), pages:0};

function todayKey(){const d=new Date();return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;}
function arNum(n){return Number(n).toLocaleString('ar-EG');}
function toast(message){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2400);}
function showView(name){document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===`view-${name}`));document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.go===name));window.scrollTo({top:0,behavior:'smooth'});if(name==='reader'&&!currentAyahs.length)loadSurah(currentSurah);if(name==='review'&&!currentAyahs.length)loadSurah(Number($('reviewSurahSelect').value||1),true);}
function saveLastRead(surah,ayah){lastRead={surah,ayah};store.set('nour-last-read',lastRead);renderHome();}
function isBookmarked(surah,ayah){return bookmarks.some(b=>b.surah===surah&&b.ayah===ayah);}
function toggleBookmark(surah,ayah){if(isBookmarked(surah,ayah)){bookmarks=bookmarks.filter(b=>!(b.surah===surah&&b.ayah===ayah));toast('تمت إزالة العلامة المرجعية.');}else{bookmarks.push({surah,ayah});toast('تم حفظ موضع الآية.');}store.set('nour-bookmarks',bookmarks);renderHome();renderAyahs();}
function addPages(delta){daily.pages=Math.max(0,Math.min(604,daily.pages+delta));daily.date=todayKey();store.set('nour-daily',daily);renderDaily();if(delta>0)toast('تم تسجيل الصفحة، تقبّل الله منك.');}
function renderDaily(){const goal=Math.ceil(604/Number(planDays));const pct=Math.min(100,Math.round(daily.pages/goal*100));$('pagesReadText').innerHTML=`${arNum(daily.pages)} <small>/ ${arNum(goal)}</small>`;$('dailyProgressBar').style.width=`${pct}%`;$('dailyProgressLabel').textContent=daily.pages>=goal?'أحسنت! أتممت وردك اليوم.':`متبقي ${arNum(Math.max(0,goal-daily.pages))} صفحة لإكمال وردك.`;$('planPagesRead').textContent=arNum(daily.pages);$('planProgressBar').style.width=`${pct}%`;$('planRemaining').textContent=daily.pages>=goal?'أتممت ورد اليوم، بارك الله فيك.':`باقي لك ${arNum(goal-daily.pages)} صفحة لإكمال ورد اليوم.`;$('pagesPerDay').textContent=`${arNum(goal)} صفحة`;$('planDuration').innerHTML=`${arNum(planDays)} <small>يومًا</small>`;$('planDays').value=String(planDays);}
function renderHome(){ $('bookmarkCount').textContent=arNum(bookmarks.length);renderDaily();renderSavedBookmarks();const info=surahs.find(s=>s.number===Number(lastRead.surah));$('lastReadName').textContent=info?info.name:`السورة رقم ${arNum(lastRead.surah)}`;$('lastReadDetail').textContent=`الآية ${arNum(lastRead.ayah)} · اضغط للمتابعة`; }
function fillSurahSelects(){const opts=surahs.map(s=>`<option value="${s.number}">${arNum(s.number)}. ${escapeHtml(s.name)} (${arNum(s.numberOfAyahs)} آية)</option>`).join('');$('surahSelect').innerHTML=opts;$('reviewSurahSelect').innerHTML=opts;$('surahSelect').value=String(currentSurah);$('reviewSurahSelect').value=String(currentSurah);}
function renderSavedBookmarks(){const list=$('savedList');if(!list)return;$('savedCount').textContent=arNum(bookmarks.length);list.innerHTML='';if(!bookmarks.length){const empty=document.createElement('p');empty.className='saved-empty';empty.textContent='لا توجد مواضع محفوظة حتى الآن.';list.appendChild(empty);return;}bookmarks.forEach(b=>{const info=surahs.find(s=>s.number===b.surah);const item=document.createElement('button');item.type='button';item.className='saved-item';const label=document.createElement('span');label.textContent=`${info?.name||`السورة ${arNum(b.surah)}`} · الآية ${arNum(b.ayah)}`;const arrow=document.createElement('b');arrow.textContent='←';item.append(label,arrow);item.addEventListener('click',async()=>{showView('reader');if(currentSurah!==b.surah||!currentAyahs.length)await loadSurah(b.surah);currentAyah=b.ayah;saveLastRead(b.surah,b.ayah);renderAyahs();document.getElementById(`ayah-${b.ayah}`)?.scrollIntoView({behavior:'smooth',block:'center'});});list.appendChild(item);});}
function escapeHtml(text){return String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
async function fetchJson(url){const res=await fetch(url,{cache:'default'});if(!res.ok)throw new Error(`HTTP ${res.status}`);const data=await res.json();if(data.code!==200)throw new Error(data.status||'API error');return data.data;}
async function loadSurah(number,forReview=false){number=Math.max(1,Math.min(114,Number(number)||1));stopAudio(false);$('readerLoading').textContent='يتم تحميل الآيات...';$('ayahList').innerHTML='';try{let data=await fetchJson(`${API}/surah/${number}/quran-uthmani`);currentSurah=number;currentAyahs=data.ayahs||[];$('surahSelect').value=String(number);$('reviewSurahSelect').value=String(number);$('surahBanner').innerHTML=`<span>${escapeHtml(data.name)}</span><small>${data.revelationType==='Meccan'?'مكية':'مدنية'} · ${arNum(data.numberOfAyahs)} آيات</small>`;$('readerLoading').textContent=`${arNum(data.numberOfAyahs)} آيات`;$('reviewSurahName').textContent=data.name;const desired=forReview?1:(lastRead.surah===number?lastRead.ayah:1);currentAyah=Math.min(desired,currentAyahs.length);reviewIndex=Math.max(0,currentAyahs.findIndex(a=>a.numberInSurah===desired));renderAyahs();renderReview();refreshAudioDownloads();}catch(err){$('readerLoading').textContent='تعذر تحميل السورة. تحقق من اتصال الإنترنت ثم أعد المحاولة.';$('ayahList').innerHTML='<div class="empty-state">تعذر الاتصال بمصدر النص القرآني. يرجى إعادة المحاولة عند توفر الإنترنت.</div>';toast('لم نتمكن من تحميل الآيات.');if(forReview)$('reviewAyahText').textContent='تعذر تحميل الآية؛ تحقق من اتصال الإنترنت.';}}
function renderAyahs(){
  const root=$('ayahList');root.innerHTML='';if(!currentAyahs.length)return;
  currentAyahs.forEach(a=>{
    const row=document.createElement('article');
    row.className='ayah-item'+(a.numberInSurah===currentAyah?' current':'')+(audioSequenceRunning&&a.numberInSurah===currentAyah?' audio-current':'');
    row.id=`ayah-${a.numberInSurah}`;
    const num=document.createElement('span');num.className='ayah-number';num.textContent=arNum(a.numberInSurah);
    const text=document.createElement('div');text.className='ayah-text';text.textContent=a.text;
    const actions=document.createElement('div');actions.className='ayah-buttons';
    const play=document.createElement('button');play.type='button';play.className='ayah-action ayah-play';play.textContent='▶';play.title='استمع إلى هذه الآية';play.setAttribute('aria-label',`تشغيل الآية ${arNum(a.numberInSurah)} بصوت المنشاوي`);play.addEventListener('click',()=>{currentAyah=a.numberInSurah;saveLastRead(currentSurah,currentAyah);renderAyahs();startAudioSequence(true);});
    const save=document.createElement('button');save.type='button';save.className='ayah-action'+(isBookmarked(currentSurah,a.numberInSurah)?' saved':'');save.textContent=isBookmarked(currentSurah,a.numberInSurah)?'★':'☆';save.title='حفظ الآية';save.setAttribute('aria-label','حفظ الآية');save.addEventListener('click',()=>toggleBookmark(currentSurah,a.numberInSurah));
    const download=document.createElement('button');download.type='button';download.className='ayah-action ayah-download'+(downloadedAudio.has(`${currentSurah}:${a.numberInSurah}`)?' downloaded':'');download.textContent=downloadedAudio.has(`${currentSurah}:${a.numberInSurah}`)?'✓':'↓';download.title=downloadedAudio.has(`${currentSurah}:${a.numberInSurah}`)?'الصوت محفوظ على هذا الجهاز':'تنزيل صوت الآية للاستماع دون إنترنت';download.setAttribute('aria-label',`تنزيل صوت الآية ${arNum(a.numberInSurah)} دون إنترنت`);download.addEventListener('click',()=>downloadSingleAyah(currentSurah,a.numberInSurah,download));
    const select=document.createElement('button');select.type='button';select.className='ayah-action';select.textContent='↳';select.title='اجعلها آخر موضع وصلت إليه';select.setAttribute('aria-label','حفظ موضع القراءة');select.addEventListener('click',()=>{currentAyah=a.numberInSurah;saveLastRead(currentSurah,currentAyah);renderAyahs();toast('تم حفظ آخر موضع قراءة.');});
    actions.append(play,download,save,select);row.append(num,text,actions);
    row.addEventListener('click',e=>{if(e.target.closest('button'))return;currentAyah=a.numberInSurah;saveLastRead(currentSurah,currentAyah);renderAyahs();});
    root.appendChild(row);
  });
}

function padded3(value){return String(value).padStart(3,'0');}
function getAyahAudioUrl(surah,ayah){return `${AUDIO_BASE}${padded3(surah)}${padded3(ayah)}.mp3`;}
function setAudioStatus(message){$('audioStatus').textContent=message;}
function syncAudioButton(){
  const audio=$('audioPlayer');const button=$('playAudioBtn');
  if(audioSequenceRunning&&!audio.paused){button.textContent='Ⅱ إيقاف مؤقت';}
  else if(audioSequenceRunning&&audio.paused){button.textContent='▶ استئناف التلاوة';}
  else{button.textContent='▶ تشغيل من الآية المحددة';}
}
async function getAudioCache(){
  if(!('caches' in window))throw new Error('المتصفح لا يدعم التخزين المحلي للصوت.');
  return caches.open(AUDIO_CACHE_NAME);
}
async function isAyahAudioCached(surah,ayah){
  if(!('caches' in window))return false;
  try{return !!(await (await getAudioCache()).match(getAyahAudioUrl(surah,ayah)));}catch{return false;}
}
async function refreshAudioDownloads(){
  if(!currentAyahs.length)return;
  const cache=await getAudioCache().catch(()=>null);
  if(!cache)return;
  const checks=await Promise.all(currentAyahs.map(async a=>({key:`${currentSurah}:${a.numberInSurah}`,yes:!!(await cache.match(getAyahAudioUrl(currentSurah,a.numberInSurah)))})));
  checks.forEach(x=>x.yes?downloadedAudio.add(x.key):downloadedAudio.delete(x.key));
  renderAyahs();updateDownloadSummary();
}
function updateDownloadSummary(){
  const total=currentAyahs.length;
  const count=currentAyahs.reduce((n,a)=>n+(downloadedAudio.has(`${currentSurah}:${a.numberInSurah}`)?1:0),0);
  $('audioDownloadCount').textContent=`${arNum(count)} / ${arNum(total)} محفوظة`;
  $('downloadSurahBtn').disabled=!total||count===total||!!downloadController;
  $('deleteSurahAudioBtn').disabled=count===0||!!downloadController;
  updateStorageEstimate();
}
async function updateStorageEstimate(){
  const el=$('audioStorageText');
  if(!navigator.storage||!navigator.storage.estimate){el.textContent='';return;}
  try{const info=await navigator.storage.estimate();const used=Number(info.usage||0);el.textContent=used?`مساحة الموقع المستخدمة: ${formatBytes(used)}`:'';}catch{el.textContent='';}
}
function formatBytes(bytes){if(!Number.isFinite(bytes)||bytes<=0)return '٠ بايت';const units=['بايت','KB','MB','GB'];let value=bytes,index=0;while(value>=1024&&index<units.length-1){value/=1024;index++;}return `${value.toFixed(index===0?0:1)} ${units[index]}`;}
async function keepStoragePersistent(){
  try{if(navigator.storage&&navigator.storage.persist&&!await navigator.storage.persisted())await navigator.storage.persist();}catch{/* Browser may decide automatically. */}
}
async function cacheAyahAudio(surah,ayah,signal){
  const url=getAyahAudioUrl(surah,ayah);const cache=await getAudioCache();
  if(await cache.match(url))return;
  let response;
  try{
    response=await fetch(url,{mode:'cors',cache:'no-store',signal});
    if(!response.ok)throw new Error(`تعذر تنزيل الملف (${response.status}).`);
  }catch(error){
    if(signal?.aborted)throw error;
    // Opaque fallback: still cacheable and playable through the service worker,
    // although the browser does not expose its byte count to JavaScript.
    response=await fetch(url,{mode:'no-cors',cache:'no-store',signal});
    if(response.type!=='opaque'&&!response.ok)throw error;
  }
  await cache.put(url,response.clone());
}
function setDownloadProgress(done,total,label){
  const track=$('downloadProgressTrack');track.hidden=false;
  $('downloadProgressBar').style.width=`${total?Math.round(done/total*100):0}%`;
  $('downloadProgressText').textContent=label||`تم تنزيل ${arNum(done)} من ${arNum(total)} آية`;
}
async function downloadSingleAyah(surah,ayah,button){
  if(downloadController){toast('يوجد تنزيل جارٍ بالفعل.');return;}
  if(await isAyahAudioCached(surah,ayah)){toast('صوت هذه الآية محفوظ بالفعل على الجهاز.');return;}
  downloadController=new AbortController();$('cancelAudioDownloadBtn').hidden=false;updateDownloadSummary();
  const key=`${surah}:${ayah}`;
  if(button){button.disabled=true;button.textContent='…';}
  $('downloadProgressTrack').hidden=false;setDownloadProgress(0,1,`جارٍ تنزيل الآية ${arNum(ayah)}...`);
  try{
    await keepStoragePersistent();await cacheAyahAudio(surah,ayah,downloadController.signal);downloadedAudio.add(key);toast('تم حفظ صوت الآية، ويمكن تشغيلها دون إنترنت.');
    if(button){button.textContent='✓';button.classList.add('downloaded');button.title='الصوت محفوظ على هذا الجهاز';}
    setDownloadProgress(1,1,`تم تنزيل الآية ${arNum(ayah)} بنجاح.`);
  }catch(error){if(error.name==='AbortError')setDownloadProgress(0,1,'أُلغي التنزيل.');else{setDownloadProgress(0,1,'تعذر تنزيل الملف. تحقق من الاتصال أو مساحة التخزين.');toast(error.name==='QuotaExceededError'?'مساحة التخزين غير كافية. احذف بعض الملفات أولًا.':'تعذر تنزيل صوت الآية.');}}
  finally{downloadController=null;$('cancelAudioDownloadBtn').hidden=true;$('cancelAudioDownloadBtn').disabled=false;updateDownloadSummary();renderAyahs();}
}
async function downloadCurrentSurah(){
  if(downloadController||!currentAyahs.length)return;
  downloadController=new AbortController();const signal=downloadController.signal;const surahAtStart=currentSurah;const ayahs=[...currentAyahs];
  $('cancelAudioDownloadBtn').hidden=false;updateDownloadSummary();$('downloadProgressTrack').hidden=false;
  let done=0;const already=await Promise.all(ayahs.map(a=>isAyahAudioCached(surahAtStart,a.numberInSurah)));done=already.filter(Boolean).length;
  setDownloadProgress(done,ayahs.length,`تم حفظ ${arNum(done)} من ${arNum(ayahs.length)} آية. جارٍ استكمال الباقي...`);
  try{
    await keepStoragePersistent();
    for(let i=0;i<ayahs.length;i++){
      if(signal.aborted)throw new DOMException('Download cancelled','AbortError');
      const a=ayahs[i];if(already[i])continue;
      await cacheAyahAudio(surahAtStart,a.numberInSurah,signal);downloadedAudio.add(`${surahAtStart}:${a.numberInSurah}`);done++;
      setDownloadProgress(done,ayahs.length,`جارٍ تنزيل سورة ${surahs.find(s=>s.number===surahAtStart)?.name||''}: ${arNum(done)} من ${arNum(ayahs.length)} آية`);
      if(surahAtStart===currentSurah){const row=$(`ayah-${a.numberInSurah}`);const btn=row?.querySelector('.ayah-download');if(btn){btn.textContent='✓';btn.classList.add('downloaded');}}
    }
    setDownloadProgress(done,ayahs.length,`اكتمل تنزيل السورة: ${arNum(done)} آية محفوظة على الجهاز.`);toast('أصبحت السورة متاحة دون إنترنت.');
  }catch(error){if(error.name==='AbortError'){setDownloadProgress(done,ayahs.length,`أُلغي التنزيل. تم الاحتفاظ بـ ${arNum(done)} آية تم تنزيلها بالفعل.`);}else{setDownloadProgress(done,ayahs.length,'توقف التنزيل بسبب مشكلة في الاتصال أو مساحة التخزين.');toast(error.name==='QuotaExceededError'?'مساحة التخزين غير كافية. احذف تنزيلات قديمة.':'تعذر إكمال تنزيل السورة.');}}
  finally{downloadController=null;$('cancelAudioDownloadBtn').hidden=true;$('cancelAudioDownloadBtn').disabled=false;updateDownloadSummary();renderAyahs();}
}
async function deleteCurrentSurahAudio(){
  if(downloadController||!currentAyahs.length)return;
  const cache=await getAudioCache();let deleted=0;
  for(const a of currentAyahs){if(await cache.delete(getAyahAudioUrl(currentSurah,a.numberInSurah))){downloadedAudio.delete(`${currentSurah}:${a.numberInSurah}`);deleted++;}}
  $('downloadProgressTrack').hidden=true;setAudioStatus('تم حذف الملفات المحفوظة لهذه السورة.');updateDownloadSummary();renderAyahs();toast(deleted?`تم حذف ${arNum(deleted)} ملف صوتي لتوفير المساحة.`:'لا توجد ملفات لهذه السورة لحذفها.');
}
async function playCurrentAyahAudio(){
  if(!currentAyahs.length)return;
  const audio=$('audioPlayer');const url=getAyahAudioUrl(currentSurah,currentAyah);
  const cached=await isAyahAudioCached(currentSurah,currentAyah);
  if(!cached&&!navigator.onLine){audioSequenceRunning=false;syncAudioButton();setAudioStatus('هذه الآية غير محفوظة بعد. اتصل بالإنترنت ونزّلها أولًا.');toast('نزّل الآية لتشغيلها دون إنترنت.');return;}
  if(audioObjectUrl){URL.revokeObjectURL(audioObjectUrl);audioObjectUrl=null;}
  if(cached){
    const response=await (await getAudioCache()).match(url);
    if(response&&response.type!=='opaque'){
      const blob=await response.blob();audioObjectUrl=URL.createObjectURL(blob);audio.src=audioObjectUrl;
    }else{
      // The service worker returns the cached opaque response for this URL.
      audio.src=url;
    }
  }else audio.src=url;
  audio.load();
  setAudioStatus(`${cached?'من الذاكرة المحلية · ':''}سورة ${surahs.find(s=>s.number===currentSurah)?.name||''} · الآية ${arNum(currentAyah)} · التكرار ${arNum(audioRepeatProgress+1)} من ${arNum(audioRepeatCount)}`);
  try{await audio.play();syncAudioButton();}
  catch(error){audioSequenceRunning=false;syncAudioButton();setAudioStatus(cached?'تعذر تشغيل الملف المحفوظ. جرّب حذف تنزيل هذه الآية وإعادة تنزيلها.':'تعذر تشغيل الصوت. تحقق من اتصال الإنترنت أو نزّل الآية أولًا.');toast('تعذر تشغيل التلاوة الصوتية.');}
}
function startAudioSequence(resetRepeat=true){
  if(!currentAyahs.length){toast('حمّل السورة أولًا لتشغيل التلاوة.');return;}
  if(resetRepeat)audioRepeatProgress=0;
  audioSequenceRunning=true;
  saveLastRead(currentSurah,currentAyah);
  renderAyahs();
  playCurrentAyahAudio();
  $('ayah-'+currentAyah)?.scrollIntoView({behavior:'smooth',block:'center'});
}
function stopAudio(showStatus=true){
  const audio=$('audioPlayer');
  if(audio){audio.pause();audio.removeAttribute('src');audio.load();}
  if(audioObjectUrl){URL.revokeObjectURL(audioObjectUrl);audioObjectUrl=null;}
  audioSequenceRunning=false;audioRepeatProgress=0;syncAudioButton();
  if(showStatus)setAudioStatus('تم إيقاف التلاوة.');
}
function toggleAudioPlayback(){
  const audio=$('audioPlayer');
  if(audioSequenceRunning&&!audio.paused){audio.pause();setAudioStatus('التلاوة متوقفة مؤقتًا.');syncAudioButton();return;}
  if(audioSequenceRunning&&audio.paused&&audio.src){audio.play().then(syncAudioButton).catch(()=>{setAudioStatus('تعذر استئناف الصوت.');});return;}
  startAudioSequence(true);
}
function moveAudioAyah(delta){
  if(!currentAyahs.length)return;
  const next=currentAyah+delta;
  if(next<1||next>currentAyahs.length){toast(delta<0?'أنت عند أول آية في السورة.':'وصلت إلى آخر آية في السورة.');return;}
  currentAyah=next;audioRepeatProgress=0;startAudioSequence(true);
}
function handleAudioEnded(){
  if(!audioSequenceRunning)return;
  audioRepeatProgress++;
  if(audioRepeatProgress<audioRepeatCount){playCurrentAyahAudio();return;}
  if(currentAyah<currentAyahs.length){currentAyah++;audioRepeatProgress=0;saveLastRead(currentSurah,currentAyah);renderAyahs();$('ayah-'+currentAyah)?.scrollIntoView({behavior:'smooth',block:'center'});playCurrentAyahAudio();return;}
  audioSequenceRunning=false;syncAudioButton();setAudioStatus('اكتملت تلاوة السورة. تقبّل الله منك.');toast('اكتملت السورة.');
}

function renderReview(){if(!currentAyahs.length){$('reviewAyahText').textContent='اختر سورة لبدء المراجعة.';return;}reviewIndex=Math.max(0,Math.min(currentAyahs.length-1,reviewIndex));const a=currentAyahs[reviewIndex];$('reviewSurahName').textContent=surahs.find(s=>s.number===currentSurah)?.name||'السورة المختارة';$('reviewAyahPosition').textContent=`الآية ${arNum(a.numberInSurah)} من ${arNum(currentAyahs.length)}`;$('reviewAyahText').textContent=a.text;$('reviewAyahText').classList.toggle('hidden-ayah',!reviewVisible);$('revealPlaceholder').hidden=reviewVisible;$('revealBtn').textContent=reviewVisible?'إخفاء الآية':'إظهار الآية';}
function setPlanDays(value){planDays=[10,15,20,30,60].includes(Number(value))?Number(value):30;store.set('nour-plan-days',planDays);renderDaily();}

// Navigation
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.go)));
document.querySelectorAll('[data-view-link]').forEach(b=>b.addEventListener('click',e=>{e.preventDefault();showView(b.dataset.viewLink);}));
$('continueBtn').addEventListener('click',()=>{showView('reader');setTimeout(()=>{currentSurah=Number(lastRead.surah)||1;if(Number($('surahSelect').value)!==currentSurah)loadSurah(currentSurah);else{currentAyah=lastRead.ayah||1;const target=$(`ayah-${currentAyah}`);target?.scrollIntoView({behavior:'smooth',block:'center'});}},120);});
$('lastReadBtn').addEventListener('click',()=>{$('continueBtn').click();});
$('addPageBtn').addEventListener('click',()=>addPages(1));$('planAddPageBtn').addEventListener('click',()=>addPages(1));$('removePageBtn').addEventListener('click',()=>addPages(-1));
$('planDays').addEventListener('change',e=>setPlanDays(e.target.value));
$('surahSelect').addEventListener('change',e=>loadSurah(Number(e.target.value)));
$('reviewSurahSelect').addEventListener('change',e=>{reviewVisible=false;loadSurah(Number(e.target.value),true);});
$('prevSurahBtn').addEventListener('click',()=>loadSurah(Math.max(1,currentSurah-1)));
$('nextSurahBtn').addEventListener('click',()=>loadSurah(Math.min(114,currentSurah+1)));
$('bookmarkCurrentBtn').addEventListener('click',()=>toggleBookmark(currentSurah,currentAyah));
$('repeatCountSelect').value=String([1,2,3,5,10].includes(audioRepeatCount)?audioRepeatCount:3);
$('repeatCountSelect').addEventListener('change',e=>{audioRepeatCount=Number(e.target.value)||3;store.set('nour-audio-repeat',audioRepeatCount);audioRepeatProgress=0;setAudioStatus(`سيتم تكرار كل آية ${arNum(audioRepeatCount)} مرات.`);});
$('playAudioBtn').addEventListener('click',toggleAudioPlayback);
$('stopAudioBtn').addEventListener('click',()=>stopAudio(true));
$('downloadSurahBtn').addEventListener('click',downloadCurrentSurah);
$('deleteSurahAudioBtn').addEventListener('click',deleteCurrentSurahAudio);
$('cancelAudioDownloadBtn').addEventListener('click',()=>{if(downloadController){downloadController.abort();$('cancelAudioDownloadBtn').disabled=true;}});
$('prevAyahAudioBtn').addEventListener('click',()=>moveAudioAyah(-1));
$('nextAyahAudioBtn').addEventListener('click',()=>moveAudioAyah(1));
$('audioPlayer').addEventListener('ended',handleAudioEnded);
$('audioPlayer').addEventListener('play',syncAudioButton);
$('audioPlayer').addEventListener('pause',syncAudioButton);
$('audioPlayer').addEventListener('error',()=>{if(audioSequenceRunning){audioSequenceRunning=false;syncAudioButton();setAudioStatus('لم يتوفر ملف الصوت لهذه الآية حاليًا. تحقق من الإنترنت أو حاول لاحقًا.');}});
$('revealBtn').addEventListener('click',()=>{reviewVisible=!reviewVisible;renderReview();});
$('nextReviewBtn').addEventListener('click',()=>{if(!currentAyahs.length)return;reviewIndex=(reviewIndex+1)%currentAyahs.length;reviewVisible=false;renderReview();});
$('randomReviewBtn').addEventListener('click',()=>{if(!currentAyahs.length)return;reviewIndex=Math.floor(Math.random()*currentAyahs.length);reviewVisible=false;renderReview();});
$('themeBtn').addEventListener('click',()=>{document.body.classList.toggle('dark');store.set('nour-dark',document.body.classList.contains('dark'));});
if(store.get('nour-dark',false))document.body.classList.add('dark');

function updateNetwork(){const el=$('networkStatus');const online=navigator.onLine;el.classList.toggle('offline',!online);el.lastChild.textContent=online?' متصل':' غير متصل';}
window.addEventListener('online',updateNetwork);window.addEventListener('offline',updateNetwork);updateNetwork();
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('installBtn').hidden=false;});
$('installBtn').addEventListener('click',async()=>{if(!installPrompt){toast('استخدم قائمة المتصفح ثم اختر «إضافة إلى الشاشة الرئيسية».');return;}installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$('installBtn').hidden=true;});
window.addEventListener('appinstalled',()=>toast('تم تثبيت نور على جهازك.'));

async function init(){renderHome();try{surahs=await fetchJson(`${API}/surah`);fillSurahSelects();$('reviewSurahSelect').value=String(lastRead.surah||1);await loadSurah(lastRead.surah||1);renderHome();}catch(err){$('readerLoading').textContent='يلزم الاتصال بالإنترنت لتحميل قائمة السور.';$('ayahList').innerHTML='<div class="empty-state">افتح التطبيق مع اتصال بالإنترنت لأول مرة لتحميل السور والآيات.</div>';toast('تعذر الاتصال بمصدر القرآن.');}}
if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js').catch(()=>{}));}
init();
