"use strict";
const $=id=>document.getElementById(id);
let token="";
const isFramework=["127.0.0.1","localhost"].includes(location.hostname)&&new URLSearchParams(location.search).get("capture")!=="1";
if(!isFramework)$("vault-section").hidden=true;
const AAD=new TextEncoder().encode("ananta-second-brain-letter-v1");
const LIMIT=16*1024*1024;
function say(id,t,bad=false){const e=$(id);e.textContent=t;e.className=bad?"warn":"ok"}
function node(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e}
function card(parent,title){const e=node("div");e.className="card";if(title)e.append(node("strong",title));parent.append(e);return e}
function btn(parent,title,fn){const b=node("button",title);b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){say("vault-status",e.message,true)}finally{b.disabled=false}};parent.append(b);return b}
function b64(arr){let s="";for(let i=0;i<arr.length;i+=0x8000)s+=String.fromCharCode(...arr.subarray(i,i+0x8000));return btoa(s)}
const dbp=new Promise((resolve,reject)=>{const r=indexedDB.open("sb-ciphertext-queue",1);r.onupgradeneeded=()=>r.result.createObjectStore("q",{keyPath:"id"});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
async function tx(mode,fn){const db=await dbp;return new Promise((res,rej)=>{const t=db.transaction("q",mode);const r=fn(t.objectStore("q"));t.oncomplete=()=>res(r.result);t.onerror=()=>rej(t.error)})}
function download(file){const a=node("a");const u=URL.createObjectURL(file);a.href=u;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)}
const pendingPages=[];
function showPages(){const target=$("pages");target.replaceChildren();for(const [i,page] of pendingPages.entries()){const c=card(target,"Seite "+(i+1)+" · "+page.name);btn(c,"Entfernen",()=>{pendingPages.splice(i,1);showPages()})}}
function addSelected(){const files=[...$("capture").files];if(!files.length)return;for(const f of files){if(f.size<1||!["image/jpeg","image/png","image/webp","application/pdf"].includes(f.type))throw Error("Nur JPG/PNG/WEBP/PDF.");pendingPages.push(f)}$("capture").value="";if(pendingPages.length>10||pendingPages.reduce((n,f)=>n+f.size,0)>LIMIT||pendingPages.length>1&&pendingPages.some(f=>f.type==="application/pdf")){pendingPages.splice(-files.length);throw Error("Maximal 10 Fotoseiten / 16 MB insgesamt; PDF separat.");}showPages()}
$("add-page").onclick=()=>{try{addSelected();say("capture-status",pendingPages.length+" Seite(n) im Arbeitsspeicher, noch nicht verschlüsselt.")}catch(e){say("capture-status",e.message,true)}};
async function encryptFile(files,password){
 if(!isSecureContext||!crypto.subtle)throw Error("Sicherer Kontext (HTTPS oder localhost) erforderlich.");
 if(password.length<12)throw Error("Mindestens 12 Zeichen.");
 if(!files.length||files.length>10||files.reduce((n,f)=>n+f.size,0)>LIMIT)throw Error("1–10 Seiten, insgesamt bis 16 MB.");
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveKey"]);
 const key=await crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:600000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt"]);
 const pages=[];
 for(const file of files)pages.push({mime:file.type,data:b64(new Uint8Array(await file.arrayBuffer()))});
 const payload=new TextEncoder().encode(JSON.stringify({filename:files[0].name,pages}));
 const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:AAD},key,payload));
 return {v:1,kdf:"PBKDF2-SHA256",iterations:600000,cipher:"AES-256-GCM",salt:b64(salt),iv:b64(iv),ciphertext:b64(encrypted)};
}
function canon(v){return JSON.stringify(v,Object.keys(v).sort())}
async function hashPack(pack){return [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canon(pack))))].map(x=>x.toString(16).padStart(2,"0")).join("")}
function from64(s){return Uint8Array.from(atob(s),x=>x.charCodeAt(0))}
async function verifyReceipt(receipt){
 const body=receipt?.body;
 if(!body||Object.keys(body).sort().join(",")!=="envelope_sha256,indexed,pages,v"||body.v!==1||body.indexed!==true||!Number.isInteger(body.pages)||body.pages<1||body.pages>10||!/^([a-f0-9]{64})$/.test(body.envelope_sha256))throw Error("Importbeleg ungültig.");
 const r=await fetch("./receipt-key.json",{cache:"no-store"});
 if(!r.ok)throw Error("Öffentlicher Prüfschlüssel nicht verfügbar; später erneut prüfen.");
 const key=await crypto.subtle.importKey("spki",from64((await r.json()).spki),{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
 const ok=await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,from64(receipt.signature),new TextEncoder().encode(canon(body)));
 if(!ok)throw Error("Importbeleg nicht vom Framework signiert.");
 const rows=await tx("readonly",o=>o.getAll());
 const row=rows.find(x=>x.hash===body.envelope_sha256);
 if(!row)throw Error("Kein entsprechendes Paket in dieser Warteschlange.");
 row.received=true;row.receipt=receipt;
 await tx("readwrite",o=>o.put(row));await showQueue();
 say("capture-status","Importbeleg gültig: "+body.pages+" Seite(n) dauerhaft lokal indexiert. Warteschlange kann jetzt geleert werden.");
}
$("verify-receipt").onclick=async()=>{try{const f=$("receipt").files[0];if(!f||f.size>4096)throw Error("Gültigen Importbeleg wählen.");await verifyReceipt(JSON.parse(await f.text()))}catch(e){say("capture-status",e.message,true)}};
$("secure").textContent=isSecureContext&&crypto.subtle?"Sicherer Browserkontext · Ende-zu-Ende-Verschlüsselung bereit":"Kein sicherer Browserkontext. Nur HTTPS oder localhost verwenden.";
$("encrypt").onclick=async()=>{const pass=$("pass").value;const b=$("encrypt");b.disabled=true;try{addSelected();if(!pendingPages.length)throw Error("Datei auswählen.");if(pass!==$("repeat").value)throw Error("Passphrasen stimmen nicht überein.");say("capture-status","Verschlüssele lokal …");const pack=await encryptFile(pendingPages,pass);const id=crypto.randomUUID(),hash=await hashPack(pack);await tx("readwrite",s=>s.add({id,hash,pack,received:false}));pendingPages.length=0;showPages();$("capture").value="";$("pass").value="";$("repeat").value="";say("capture-status","Nur Chiffretext offline gespeichert · auf diesem Gerät eingereiht. Noch nicht empfangen/indexiert.");await showQueue()}catch(e){say("capture-status",e.message,true)}finally{b.disabled=false}};
async function showQueue(){const q=$("queue");q.replaceChildren();let all;try{all=await tx("readonly",s=>s.getAll())}catch{say("capture-status","Offline-Speicher nicht verfügbar.",true);return}if(!all.length)q.append(node("p","Keine verschlüsselten Pakete."));for(const row of all){if(!row.hash){row.hash=await hashPack(row.pack);await tx("readwrite",s=>s.put(row))}const c=card(q,"Paket "+row.id.slice(0,8));c.append(node("p",row.received?"Dauerhaft lokal indexiert · Importbeleg geprüft":row.exported?"Manuell exportiert · Empfang/Indexierung noch nicht bestätigt":"Auf diesem Gerät eingereiht · nicht empfangen"));const file=()=>new File([JSON.stringify(row.pack)],"brief-"+row.id+".sbpack",{type:"application/octet-stream"});const exported=async()=>{row.exported=true;await tx("readwrite",s=>s.put(row));await showQueue()};btn(c,"Herunterladen",async()=>{download(file());await exported()});if(navigator.share&&navigator.canShare?.({files:[file()]}))btn(c,"Teilen",async()=>{try{await navigator.share({files:[file()],title:"Verschlüsselter Brief"});await exported()}catch(e){if(e.name!=="AbortError")throw e}});const remove=btn(c,"Aus Warteschlange entfernen",async()=>{if(row.received&&confirm("Bestätigt indexiert. Nur das lokale Chiffretext-Paket entfernen?")){await tx("readwrite",s=>s.delete(row.id));await showQueue()}});remove.disabled=!row.received;if(token)btn(c,"Lokal importieren",()=>importPack(row.pack));}}
async function api(path,body){if(!token)throw Error("Tresor zuerst entsperren.");const r=await fetch("./api/"+path,{method:body===undefined?"GET":"POST",headers:{"X-SB-Token":token,...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});const j=await r.json();if(!r.ok)throw Error(j.error||"Anfrage fehlgeschlagen.");return j}
async function unlock(){token=$("token").value;try{const s=await api("status");$("token").value="";$("vault").hidden=false;say("vault-status",s.count+" Dokumente · "+(s.cloud_configured?"lokaler OneDrive-Ordner eingerichtet; Online-Sync separat prüfen":"kein Cloud-Ordner")+" · "+(s.lightrag_running?"LightRAG läuft":"LightRAG nicht gestartet"));await refreshDocs();await showQueue()}catch(e){token="";$("vault").hidden=true;say("vault-status",e.message,true)}}
$("unlock").onclick=unlock;
const frag=new URLSearchParams(location.hash.slice(1));if(isFramework&&frag.get("token")){$("token").value=frag.get("token");history.replaceState(null,"",location.pathname);unlock()}
async function importPack(pack,cloud){const password=$("decrypt-pass").value;if(!password)throw Error("Passphrase zur Entschlüsselung eingeben.");say("vault-status","OCR läuft ausschließlich auf dem Framework …");try{const j=await api(cloud?"cloud/import":"import",cloud?{name:cloud,password}:{package:pack,password});say("vault-status",j.duplicate?"Original bereits vorhanden, nicht doppelt importiert.":"Dokument erkannt und lokal indexiert. Metadaten/Fristen bitte prüfen.");await refreshDocs();if(j.receipt){
 const receiptFile=new File([JSON.stringify(j.receipt)],"importbeleg-"+j.receipt.body.envelope_sha256.slice(0,16)+".sbreceipt",{type:"application/json"});
 const b=btn($("cloud-list"),"Bestätigten Importbeleg herunterladen",()=>download(receiptFile));
 if(!cloud&&pack){const rows=await tx("readonly",o=>o.getAll());if(rows.some(x=>x.hash===j.receipt.body.envelope_sha256))await verifyReceipt(j.receipt)}
 }}catch(e){say("vault-status",e.message,true)}finally{$("decrypt-pass").value=""}}
$("import").onclick=async()=>{try{const f=$("package").files[0];if(!f)throw Error("Paket wählen.");if(f.size>48*1024*1024)throw Error("Paket zu groß.");await importPack(JSON.parse(await f.text()))}catch(e){say("vault-status",e.message,true)}};
$("cloud-refresh").onclick=async()=>{try{const j=await api("cloud");const target=$("cloud-list");target.replaceChildren();if(!j.files.length)target.append(node("p","Keine verschlüsselten Pakete im lokalen OneDrive-Eingang."));for(const n of j.files)btn(card(target,n),"Importieren",()=>importPack(null,n))}catch(e){say("vault-status",e.message,true)}};
function showMeta(p,m){p.append(node("small",m.ocr+" · Kategorie: "+m.category+" (Vorschlag)"));for(const [title,field] of [["Absender",m.sender],["Datum",m.date],["Betreff",m.subject]])if(field){p.append(node("p",title+": "+field.value));const q=node("small",field.evidence+" · "+field.confidence);p.append(q)}for(const d of m.deadline_candidates){const x=node("p","Mögliche Frist: "+d.value+" · "+d.evidence);x.className="warn";p.append(x)}}
async function refreshDocs(){const j=await api("documents"),target=$("docs");target.replaceChildren();if(!j.documents.length)target.append(node("p","Noch keine Briefe importiert."));for(const d of j.documents){const c=card(target,d.filename);showMeta(c,d.meta);btn(c,"OCR-Text & Quelle",()=>detail(d.id))}}
async function detail(id){const d=await api("document/"+id),target=$("detail");target.replaceChildren();const c=card(target,d.filename);c.append(node("small","SHA-256: "+id));showMeta(c,d.meta);const t=node("pre",d.text);t.className="quote";c.append(t);btn(c,"Original herunterladen",async()=>{const r=await fetch("./api/original/"+id,{headers:{"X-SB-Token":token}});if(!r.ok)throw Error("Original nicht verfügbar.");download(new File([await r.blob()],d.filename))});btn(c,"Explizit in LightRAG einreihen",async()=>{if(!confirm("Erkannten Text zusätzlich in deinen bereits vorhandenen isolierten lokalen LightRAG-Index importieren?"))return;const x=await api("lightrag/"+id,{});say("vault-status",x.status)});}
$("refresh-docs").onclick=()=>refreshDocs().catch(e=>say("vault-status",e.message,true));
for(const b of document.querySelectorAll("[data-agent]"))b.onclick=async()=>{try{const j=await api("search",{query:$("question").value});const target=$("results");target.replaceChildren();target.append(node("strong",b.dataset.agent+" · "+j.mode));if(b.dataset.agent==="Luna")target.append(node("p","OCR und abgeleitete Fristen sind unbestätigt. Prüfe jede Fundstelle am Original."));if(!j.sources.length)target.append(node("p","Keine Treffer, keine Antwort erzeugt."));for(const s of j.sources){const c=card(target,s.source+" · Abschnitt "+(s.part+1));const q=node("p",s.quote);q.className="quote";c.append(q);btn(c,"Quelle prüfen",()=>detail(s.id))}}catch(e){say("vault-status",e.message,true)}};
async function saveBackup(cloud){const password=$("backup-pass").value;try{if(password.length<12)throw Error("Sicherungs-Passphrase mindestens 12 Zeichen.");const j=await api("backup",{password,cloud});if(cloud)say("backup-status","Verschlüsselte Sicherung lokal im OneDrive-Ordner abgelegt: "+j.saved+" (Online-Sync separat prüfen).");else{download(new File([JSON.stringify(j)],"second-brain-"+new Date().toISOString().slice(0,10)+".sbbackup",{type:"application/octet-stream"}));say("backup-status","Verschlüsseltes Backup heruntergeladen.")}}catch(e){say("backup-status",e.message,true)}finally{$("backup-pass").value=""}}
$("backup").onclick=()=>saveBackup(false);$("backup-cloud").onclick=()=>saveBackup(true);
showQueue();if("serviceWorker" in navigator&&isSecureContext)navigator.serviceWorker.register("sw.js").catch(()=>{});
