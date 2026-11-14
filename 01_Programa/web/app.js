/*
 * SIRO Móviles · Dashboard de subestaciones móviles (SEM 1 a SEM 7) y Sala 12
 * Minera Los Pelambres · Operación: Bbosch S.A.
 *
 * (c) 2026 SIRO Móviles. Todos los derechos reservados.
 * Diseño y desarrollo: Manuel Aguilar Jara y Cristóbal Navea Valdes.
 *
 * Cliente de solo lectura. Consume la API local del programa lector (SIRO_Moviles.ps1):
 *   GET  /api/bd, /api/historial, /api/estados, /api/eventos, /api/reconocimientos, /api/estado
 *   POST /api/reconocer  (registro de reconocimiento de alarmas, con cabecera X-SIRO)
 *   POST /api/leer       (adelanta la lectura completa; el lector sigue siendo de solo lectura)
 * Requiere Edge o Chrome (variables CSS, grid); probado contra las limitaciones de Chrome 74. Sin dependencias externas.
 * Modo demostración: se activa solo si existe window.SIRO_DEMO (ver 03_Demo).
 */
(function(){
"use strict";
var REFRESCO_MS = 5000;
var UMBRAL_I = 2;          // A: corriente que se considera real (si hay mas con el 52 abierto se advierte)
var SALA_ID = "Sala 12";
/* Version de la web (pie de pagina). Subir WEB_VERSION y WEB_FECHA en CADA cambio de la web y anotarlo en 02_Documentacion\CAMBIOS.md. */
var WEB_VERSION = "9.1", WEB_FECHA = "14-11-2026";
var SALA_INC = ["52-03","52-05"], SALA_FD = ["52-06","52-09","52-10"];
var DEMO = !!window.SIRO_DEMO, fallosSeg = 0, caida = false;
var selected = null, cmp = false, volt = {}, acks = {}, kioskOn = false;
var datos = {bd:[], hist:[], estado:null, estados:[], eventos:[], moviles:[], sala:null, etq:{}};
var rango = {t0:null, t1:null, auto:true, cache:{}};
var zoom = null;
var cmpSel = {m:{}, v:{v69:true, iIn:true}, f:{ab:true, bc:true, ca:true}};
var VARS = [
  {k:"v23", ph:true, t:"Tensión lado 23 kV", u:"kV", d:2, ax:{title:"kV (23)", minSpan:.4, lim:[21.85,24.15]}},
  {k:"v69", ph:true, t:"Tensión barra 6,9 kV", u:"kV", d:2, ax:{title:"kV (6,9)", minSpan:.2, lim:[6.555,7.245]}},
  {k:"iIn", t:"Corriente de entrada", u:"A", d:1, ax:{title:"A", zero:true, minSpan:1}},
  {k:"sIn", t:"Potencia aparente de entrada", u:"kVA", d:0, ax:{title:"kVA", zero:true, minSpan:10}}
];
var FASES = [{k:"vab", n:"VAB", dash:""}, {k:"vbc", n:"VBC", dash:"6 3"}, {k:"vca", n:"VCA", dash:"2 3"}];

/* ====================== Utilidades ====================== */
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function num(v){if(v==null||v==="")return null;var x=parseFloat(String(v).replace(",","."));return isNaN(x)?null:x;}
function fmt(v,d){
  if(v==null||isNaN(v))return "—";
  var s=Math.abs(v).toFixed(d),a=s.split("."),ent=a[0].replace(/\B(?=(\d{3})+(?!\d))/g,".");
  return (v<0?"-":"")+ent+(a[1]?","+a[1]:"");
}
function splitCsv(l,sep){
  if(l.indexOf('"')<0)return l.split(sep);
  var out=[],cur="",q=false,i;
  for(i=0;i<l.length;i++){var ch=l.charAt(i);
    if(q){if(ch==='"'){if(l.charAt(i+1)==='"'){cur+='"';i++;}else q=false;}else cur+=ch;}
    else if(ch==='"')q=true;else if(ch===sep){out.push(cur);cur="";}else cur+=ch;}
  out.push(cur);return out;
}
function parseCsv(t){
  var lines=String(t||"").replace(/^﻿/,"").split(/\r?\n/).filter(function(l){return l.trim()&&l.indexOf("sep=")!==0;});
  if(!lines.length)return [];
  var sep=lines[0].indexOf(";")>=0?";":",";
  var h=splitCsv(lines[0],sep).map(function(s){return s.trim();});
  return lines.slice(1).map(function(l){var c=splitCsv(l,sep),o={};h.forEach(function(k,i){o[k]=(c[i]||"").trim();});return o;});
}
function fechaDe(s){
  var m=/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):?(\d{2})?/.exec(s||"");if(!m)return null;
  return new Date(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+(m[6]||0));
}
function p2(n){return (n<10?"0":"")+n;}
function hhmm(d){return d?p2(d.getHours())+":"+p2(d.getMinutes()):"—";}
function hhmmss(d){return d?hhmm(d)+":"+p2(d.getSeconds()):"—";}
function ddmm(d){return p2(d.getDate())+"-"+p2(d.getMonth()+1);}
function fh(x){var d=(x instanceof Date)?x:new Date(x);return ddmm(d)+" "+hhmmss(d);}
function cuando(d){if(!d)return "—";var h=new Date(),hoy=d.getDate()===h.getDate()&&d.getMonth()===h.getMonth()&&d.getFullYear()===h.getFullYear();return (hoy?"":ddmm(d)+" ")+hhmmss(d);}
function prom(a){var t=0,i;for(i=0;i<a.length;i++)t+=a[i];return t/a.length;}
function ahoraMs(){return new Date().getTime();}
function el(id){return document.getElementById(id);}
function tag(kind,txt,sm){return '<span class="tag '+kind+(sm?" sm":"")+'">'+txt+'</span>';}
function haceTxt(ms){var s=Math.max(0,Math.round(ms/1000));if(s<90)return s+" s";var mi=Math.round(s/60);if(mi<90)return mi+" min";return Math.round(mi/60)+" h";}
function durTxt(ms){var s=Math.max(0,Math.round(ms/1000));if(s<90)return s+" s";var m=Math.round(s/60);if(m<90)return m+" min";var h=Math.floor(m/60),mm=m%60;if(h<48)return h+" h"+(mm?" "+mm+" min":"");var d=Math.floor(h/24);return d+" d "+(h%24)+" h";}
function nomKv(s){return String(s||"").replace(/(\d)[.,](\d)\s*[kK][vV](?![a-zA-Z])/g,"$1,$2 kV").replace(/(\d)\s*[kK][vV](?![a-zA-Z])/g,"$1 kV");}   // "6.9 Kv" o "6,9KV" de la BD se muestran "6,9 kV"
function etqDe(r){return nomKv((r&&(r.etiqueta||r.interruptor))||"");}
function fechaSrv(d){return d.getFullYear()+"-"+p2(d.getMonth()+1)+"-"+p2(d.getDate())+" "+p2(d.getHours())+":"+p2(d.getMinutes());}
function numId(m){return parseInt(String(m.id).replace(/\D+/g,""),10)||0;}
var IC_ERR='<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM7.25 4h1.5v5h-1.5zm0 6.25h1.5v1.5h-1.5z"/></svg>';
var IC_INFO='<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM7.25 4h1.5v1.5h-1.5zm0 3h1.5v5h-1.5z"/></svg>';
var IC_COM='<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2.5 2.5l11 11"/><path d="M2.6 7.2a7.6 7.6 0 0 1 2.6-1.7M8 4.6a7.6 7.6 0 0 1 5.4 2.6M5.1 9.9a4.1 4.1 0 0 1 2-1.1"/></g><circle cx="8" cy="12.6" r="1.3"/></svg>';
var IC_GRAF='<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 2v12h12"/><path d="M4.5 10.5l3-3.5 2.5 2L13.5 4"/></g></svg>';
var IC_OK='<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M6.3 11.6 2.7 8l1.1-1.1 2.5 2.5 5.9-5.9 1.1 1.1z"/></svg>';
var IC_FLIP='<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2a6 6 0 1 0 5.7 7.9l-1.4-.5A4.5 4.5 0 1 1 8 3.5V6l4-3-4-3z"/></svg>';
var toastT=null;
function toast(txt,err){var t=el("toast");t.textContent=txt;t.className="toast show"+(err?" err":"");clearTimeout(toastT);toastT=setTimeout(function(){t.className="toast";},4500);}

/* ====================== Construcción del modelo ====================== */
function construir(){
  var moviles=[],byId={};
  datos.etq={};
  datos.bd.forEach(function(r){
    if(!r.movil)return;
    if(!byId[r.movil]){byId[r.movil]={id:r.movil,parron:r.parron||"Por definir",estado:(r.estado||"").toLowerCase().trim(),reles:[]};moviles.push(byId[r.movil]);}
    var med=(r.medicion||"VI").toUpperCase();
    datos.etq[r.movil+"|"+r.interruptor]=nomKv(r.etiqueta||r.interruptor);
    byId[r.movil].reles.push({interruptor:r.interruptor,etiqueta:r.etiqueta||r.interruptor,tapKv:r.tap_kv,tapPos:r.tap_pos,nivel:r.nivel,modelo:r.modelo,ip:r.ip,kvRef:num(r.kv_ref)||23,
      normal:(r.normal||"CERRADO").toUpperCase(),mideV:med.indexOf("V")>=0,mideI:med.indexOf("I")>=0,mapa:r.mapa||"",alimenta:r.alimenta||"",activo:(r.estado||"").toLowerCase().trim()==="activo"});
  });
  var last={},lastOk={};
  datos.hist.forEach(function(h){var k=h.movil+"|"+h.interruptor;if(!last[k]||h.fecha_hora>last[k].fecha_hora)last[k]=h;if(h.comunicacion==="OK"&&(!lastOk[k]||h.fecha_hora>lastOk[k]))lastOk[k]=h.fecha_hora;});
  var cada=(datos.estado&&num(datos.estado.cada))||15;
  var cadaEst=(datos.estado&&num(datos.estado.cada_estados))||15;
  var srvAhora=(datos.estado&&fechaDe(datos.estado.ahora))||new Date();
  // Durante una lectura completa el lector no consulta estados: la demora no debe verse como perdida de comunicacion
  var leyendoSrv=!!(datos.estado&&datos.estado.leyendo);
  var est={};datos.estados.forEach(function(e){est[e.movil+"|"+e.interruptor]=e;});
  moviles.forEach(function(m){
    m.reles.forEach(function(r){
      r.last=last[m.id+"|"+r.interruptor]||null;r.ok=!!(r.last&&r.last.comunicacion==="OK");
      var f=est[m.id+"|"+r.interruptor]||null;
      var fc=f&&fechaDe(f.consulta);
      r.fast=(f&&f.com!=="0"&&f.estado&&fc&&(leyendoSrv||(srvAhora.getTime()-fc.getTime())<=Math.max(4*cadaEst,60)*1000))?f:null;
      r.sincom=!!f&&!r.fast;
      // Comunicacion AHORA: manda la consulta rapida (cada pocos segundos); sin ella, la ultima lectura completa
      r.com=f?!!r.fast:r.ok;
      // Ultimo contacto con el rele: la consulta rapida da la hora con segundos; el historial, la ultima lectura completa con datos
      var tOk=fechaDe(lastOk[m.id+"|"+r.interruptor]);
      r.ultCom=(fc&&(!tOk||fc.getTime()>tOk.getTime()))?fc:(tOk||null);
      r.est=r.fast?r.fast.estado:(!f&&r.ok?r.last.estado_52:null);
      r.alerta=!!r.est&&r.est!==r.normal&&!!r.fast&&r.fast.cambio==="1";
      r.desde=r.fast?fechaDe(r.fast.desde):null;
      r.medido=r.ok&&r.last.estado_52==="CERRADO";
      r.iMed=(r.ok&&r.mideI)?num(r.last.i_prom):null;
      r.vMed=(r.ok&&r.mideV)?num(r.last.v_prom_kv):null;
      r.coh=f?(f.coherencia||""):"";
      r.incoh=!!(r.ok&&r.mideI&&r.last.estado_52==="ABIERTO"&&r.iMed!=null&&r.iMed>UMBRAL_I);
    });
    m.alertas=m.reles.filter(function(r){return r.alerta;});
    m.activa=m.estado==="activo";
    m.okCount=m.reles.filter(function(r){return r.ok;}).length;
    m.comCount=m.reles.filter(function(r){return r.com;}).length;
    m.comunica=m.activa&&m.comCount>0;
    m.sinCom=m.activa&&m.comCount===0;   // activa en la BD pero ningun rele responde (por ejemplo, la movil quedo sin energia y sin respaldo)
    m.ultCom=null;m.reles.forEach(function(r){if(r.ultCom&&(!m.ultCom||r.ultCom.getTime()>m.ultCom.getTime()))m.ultCom=r.ultCom;});
    var ts=m.reles.map(function(r){return r.last?r.last.fecha_hora:"";}).sort().pop();
    m.ts=fechaDe(ts);
    m.desact=m.ts?((ahoraMs()-m.ts.getTime())>cada*2.5*60000):false;
    if(m.id===SALA_ID)return;
    var mn=m.reles.filter(function(r){return r.interruptor==="52-00";})[0]||m.reles[0];
    m.main=mn;
    m.gen69=m.reles.filter(function(r){return r.interruptor==="52-01";})[0]||null;
    m.feeders=m.reles.filter(function(r){return r!==m.main&&r!==m.gen69;});
    m.v23=(mn&&mn.ok&&mn.mideV&&mn.kvRef>=20)?num(mn.last.v_prom_kv):null;
    var busR=m.reles.filter(function(r){return r.ok&&r.mideV&&r.kvRef<20&&num(r.last.v_prom_kv)!=null;});
    var bus=busR.map(function(r){return num(r.last.v_prom_kv);});
    m.v69=bus.length?prom(bus):null;
    m.fp=(mn&&mn.ok&&mn.mideI)?num(mn.last.fp):null;
    m.e69=m.v69==null?null:m.v69>=0.8*6.9;
    m.tapKv=mn?num(mn.tapKv):null;m.tapPos=mn?mn.tapPos:"";
    m.v23d=(m.v23==null&&m.v69!=null&&m.tapKv&&mn&&mn.est==="CERRADO")?m.v69*m.tapKv/6.9:null;
    m.e23=m.v23!=null?m.v23>=0.8*23:(m.v23d!=null?m.v23d>=0.8*23:((m.e69===true&&mn&&mn.est==="CERRADO")?true:null));
    m.e23inferida=m.v23==null&&m.e23===true;
    // Sin comunicacion ahora: los valores de la ultima lectura completa ya no describen el presente
    if(m.sinCom){m.v23=null;m.v69=null;m.v23d=null;m.fp=null;m.e23=null;m.e69=null;m.e23inferida=false;}
    m.perdida=null;
  });
  var sala=byId[SALA_ID]||null;
  datos.moviles=moviles.filter(function(m){return m.id!==SALA_ID;});
  datos.sala=sala?construirSala(sala):null;
  // Perdida de suministro: la movil que cuelga de un alimentador de la Sala 12 que queda sin tension
  if(datos.sala){
    datos.sala.fd.forEach(function(f){
      if(f.en!==false)return;
      // Solo cuentan las alarmas que causan ESTA perdida (el alimentador y, con la barra sin tension, los incoming):
      // una alarma sin reconocer de otro alimentador no debe dejar en rojo a una movil cuya perdida ya se reconocio
      var barra=datos.sala.bus===false,causa=[f.r].concat(barra?datos.sala.inc.map(function(x){return x.r;}):[]);
      var pend=causa.some(function(r){return !!r&&r.alerta&&!acks[claveAlarma(datos.sala,r)];});
      var desde=f.r&&f.est==="ABIERTO"?f.r.desde:null;
      if(barra)datos.sala.inc.forEach(function(x){if(x.r&&x.r.desde&&(!desde||x.r.desde.getTime()>desde.getTime()))desde=x.r.desde;});
      movilesDe(f.dest).forEach(function(id){
        var m=byId[id];
        if(!m||m.id===SALA_ID||!m.activa)return;
        m.perdida={q:f.q,desde:desde,sinAck:pend,barra:barra};
        m.e23=false;m.e69=false;
      });
    });
  }
  // La seleccion se conserva aunque la movil pierda la comunicacion: sus graficos muestran hasta que hora hubo datos
  if(!selected||!byId[selected]||selected===SALA_ID){
    var primera=datos.moviles.filter(function(m){return m.comunica;})[0];
    selected=primera?primera.id:(datos.moviles[0]&&datos.moviles[0].id);
  }
  datos.moviles.forEach(function(m){if(cmpSel.m[m.id]===undefined)cmpSel.m[m.id]=m.activa;});
}
function movilesDe(txt){var out=[],re=/SEM\s*(\d+)/gi,m;while((m=re.exec(txt||""))){var id="SEM "+m[1];if(out.indexOf(id)<0)out.push(id);}return out;}
function construirSala(m){
  function rel(q){return m.reles.filter(function(r){return r.interruptor===q;})[0]||null;}
  function cer(r){return r?(r.est==="CERRADO"?true:(r.est==="ABIERTO"?false:null)):null;}
  var S={id:SALA_ID,parron:"Topología general · 23 kV",reles:m.reles,alertas:m.alertas,activa:m.activa,comunica:m.comunica};
  S.inc=SALA_INC.map(function(q){var r=rel(q);return {q:q,r:r,est:r?r.est:null,iv:r?r.iMed:null,mod:r?(r.modelo||""):"L90"};});
  var a=cer(S.inc[0].r),b=cer(S.inc[1].r);
  // El acoplador no tiene rele: se considera siempre cerrado (barra unica)
  S.bus=(a===true||b===true)?true:((a===false&&b===false)?false:null);
  S.fd=SALA_FD.map(function(q){
    var r=rel(q),c=cer(r),en=(c===false||S.bus===false)?false:((c===true&&S.bus===true)?true:null);
    return {q:q,r:r,est:r?r.est:null,en:en,iv:r?r.iMed:null,dest:r?(r.alimenta||""):""};
  });
  var vs=S.inc.concat(S.fd).map(function(x){return x.r?x.r.vMed:null;}).filter(function(v){return v!=null;});
  S.v=vs.length?Math.max.apply(null,vs):null;   // la mayor lectura: un alimentador abierto lee 0 V y no debe bajar el promedio
  S.e23=S.bus;
  return S;
}

/* ====================== Alarmas ====================== */
function claveAlarma(m,r){return m.id+"|"+r.interruptor+"|"+(r.fast?r.fast.desde:"");}
/* Modo mantenimiento: desactiva los avisos y alarmas mientras se hacen maniobras. Los estados, el unifilar y la bitacora
   de maniobras siguen igual (la lectura de los reles no cambia). Se apaga solo a las 4 h para no dejarlo olvidado. */
var MANT_MAX=4*3600000,mant=0,mantT=null,mantDur=MANT_MAX;
function mantOn(){return mant>0&&ahoraMs()-mant<mantDur;}
function mantSet(on,dur){
  mant=on?ahoraMs():0;mantDur=on?Math.min(dur||MANT_MAX,MANT_MAX):MANT_MAX;
  try{if(on){localStorage.setItem("siro_mant",String(mant));localStorage.setItem("siro_mant_dur",String(mantDur));}else{localStorage.removeItem("siro_mant");localStorage.removeItem("siro_mant_dur");}}catch(e){}
}
(function(){var v=0,d=0;try{v=+localStorage.getItem("siro_mant");d=+localStorage.getItem("siro_mant_dur");}catch(e){}mantDur=d>0?Math.min(d,MANT_MAX):MANT_MAX;if(v&&ahoraMs()-v<mantDur)mant=v;})();
function mantResta(){var r=mantOn()?Math.max(0,mantDur-(ahoraMs()-mant)):0,h=Math.floor(r/3600000),mi=Math.ceil((r%3600000)/60000);if(mi===60){h++;mi=0;}return (h?h+" h ":"")+mi+" min";}
function alertasSinAck(m){if(mantOn())return [];return (m.alertas||[]).filter(function(r){return !acks[claveAlarma(m,r)];});}
function sinAckDe(m,r){return !mantOn()&&!!r&&r.alerta&&!acks[claveAlarma(m,r)];}
function perdSinAck(m){return !mantOn()&&!!m.perdida&&m.perdida.sinAck;}
function todosItems(){return datos.moviles.concat(datos.sala?[datos.sala]:[]);}
var avisoHasta=0;
function avisar(txt){var b=el("banner");b.style.display="";b.className="notif err";b.innerHTML=IC_ERR+'<div><span>'+esc(txt)+'</span></div>';avisoHasta=ahoraMs()+12000;}
function post(url,cuerpo,cb){
  if(DEMO){if(window.SIRO_DEMO.post)return window.SIRO_DEMO.post(url,cuerpo,cb);setTimeout(function(){cb(200,"{}");},url==="/api/leer"?200:0);return;}
  var x=new XMLHttpRequest();
  x.open("POST",url,true);
  x.setRequestHeader("Content-Type","application/x-www-form-urlencoded");
  x.setRequestHeader("X-SIRO","1");
  x.onreadystatechange=function(){if(x.readyState===4)cb(x.status,x.responseText);};
  x.send(cuerpo);
}
/* Dialogo de confirmacion (acciones que no se pueden deshacer). El primer boton es el seguro y recibe el foco. */
var dlgPrev=null;
function dialogo(o){
  cerrarDlg();dlgPrev=document.activeElement;
  var d=document.createElement("div");d.className="dlg";d.id="dlg";
  d.innerHTML='<div class="dlg-in" role="alertdialog" aria-modal="true" aria-labelledby="dlgt" aria-describedby="dlgx"><h3 id="dlgt">'+esc(o.tit)+'</h3><p id="dlgx">'+o.txt+'</p>'+
    (o.items&&o.items.length?'<ul>'+o.items.map(function(i){return '<li>'+esc(i)+'</li>';}).join("")+'</ul>':'')+
    '<div class="dlg-b">'+o.botones.map(function(b,i){return '<button type="button" class="btn '+(b.cls||"")+'" data-dv="'+i+'">'+esc(b.t)+'</button>';}).join("")+'</div></div>';
  document.body.appendChild(d);
  d.addEventListener("click",function(e){
    if(e.target===d){cerrarDlg();return;}
    var b=e.target.closest?e.target.closest("[data-dv]"):null;if(!b)return;
    var v=o.botones[+b.getAttribute("data-dv")].v;cerrarDlg();if(v!=null&&o.cb)o.cb(v);
  });
  var f=d.querySelector('[data-dv="0"]');if(f)f.focus();
}
function cerrarDlg(){var d=el("dlg");if(!d)return;d.parentNode.removeChild(d);if(dlgPrev&&dlgPrev.focus){try{dlgPrev.focus();}catch(e){}}dlgPrev=null;}
function descAlarma(m,r){return (m.id===SALA_ID?"Sala 12":m.id)+" · "+etqDe(r)+" "+(r.est||"").toLowerCase()+(r.desde?" desde "+hhmm(r.desde):"");}
function reconocer(clave){
  var lista=[];
  todosItems().forEach(function(m){alertasSinAck(m).forEach(function(r){
    var k=claveAlarma(m,r);if((clave==="*")||(clave===k)||(clave==="SALA"&&m.id===SALA_ID))lista.push(descAlarma(m,r));
  });});
  if(!lista.length)return;
  dialogo({tit:lista.length===1?"¿Reconocer la alarma?":"¿Reconocer "+lista.length+" alarmas?",
    txt:"Queda registrado como reconocida por «Sala de control». La alarma sigue visible en la tarjeta como reconocida hasta que el interruptor vuelva a su posición normal.",
    items:lista,botones:[{t:"Cancelar",v:null,cls:"sec"},{t:lista.length===1?"Reconocer":"Reconocer "+lista.length,v:1,cls:"danger"}],
    cb:function(){reconocerYa(clave);}});
}
function reconocerYa(clave){
  var por="Sala de control",pendientes=[],ahora=new Date(),hora=ddmm(ahora)+" "+hhmmss(ahora);
  todosItems().forEach(function(m){(m.alertas||[]).forEach(function(r){
    var k=claveAlarma(m,r),propia=(clave==="*")||(clave===k)||(clave==="SALA"&&m.id===SALA_ID);
    if(propia&&!acks[k])pendientes.push({k:k,movil:m.id,interruptor:r.interruptor,desde:r.fast?r.fast.desde:""});
  });});
  pendientes.forEach(function(p){
    post("/api/reconocer","movil="+encodeURIComponent(p.movil)+"&interruptor="+encodeURIComponent(p.interruptor)+"&desde="+encodeURIComponent(p.desde)+"&operador="+encodeURIComponent(por),function(st){
      if(st===200){acks[p.k]={por:por,hora:hora,t:fechaSrv(ahora)+":"+p2(ahora.getSeconds())};render();cargar();}
      else avisar(st===404||st===405||st===501?"El programa lector está desactualizado y no admite el reconocimiento. Ciérrelo e inícielo de nuevo con Iniciar_SIRO_Moviles.bat.":"No se pudo registrar el reconocimiento (código "+st+"). Verifique la ventana del programa lector.");
    });
  });
}
function cargarAcks(texto){
  var o={};
  parseCsv(texto||"").forEach(function(r){
    var d=fechaDe(r.fecha_hora);
    o[r.movil+"|"+r.interruptor+"|"+r.desde]={por:r.operador,t:r.fecha_hora,hora:d?ddmm(d)+" "+hhmmss(d):r.fecha_hora};
  });
  if(DEMO){for(var k in acks)if(!o[k])o[k]=acks[k];}
  acks=o;
}

/* ====================== Tema y modo pantalla ====================== */
/* Tema claro (identidad MLP) por defecto; el oscuro queda para la sala de control. La preferencia usa una clave nueva
   (siro_tema_v8): la anterior quedaba siempre en "noche" y habria ocultado el diseno nuevo. */
function temaActual(){var t=null;try{t=localStorage.getItem("siro_tema_v8");}catch(e){}return t==="noche"?"g100":"white";}
var temaT=null;
function setTema(t,anim){
  var de=document.documentElement;
  if(anim){de.classList.add("tema-anim");clearTimeout(temaT);temaT=setTimeout(function(){de.classList.remove("tema-anim");},450);}
  de.setAttribute("data-theme",t);
  el("temalb").textContent=t==="white"?"Tema oscuro":"Tema claro";el("tema").setAttribute("aria-label",t==="white"?"Cambiar al tema oscuro":"Cambiar al tema claro");
  el("tema").setAttribute("title",t==="white"?"Cambiar al tema oscuro (sala de control)":"Cambiar al tema claro");
  try{localStorage.setItem("siro_tema_v8",t==="white"?"dia":"noche");}catch(e){}
}
el("tema").onclick=function(){setTema(document.documentElement.getAttribute("data-theme")==="white"?"g100":"white",true);};
(function(){var prev=null;
  window.addEventListener("beforeprint",function(){prev=document.documentElement.getAttribute("data-theme");document.documentElement.setAttribute("data-theme","white");});
  window.addEventListener("afterprint",function(){if(prev)document.documentElement.setAttribute("data-theme",prev);});
})();
el("rep").onclick=function(){window.open(DEMO?"demo_reporte.html":"reporte.html","_blank");};

function ajustarKiosk(){
  // Ajuste fino segun el ancho de pantalla (referencia 1920 px): la grilla 4 x 2 ocupa exactamente el alto disponible
  var pg=document.querySelector(".page");
  pg.style.zoom="";
  if(!kioskOn)return;
  var z=Math.max(1,Math.min(1.3,window.innerWidth/1700));
  if(z>1.02)pg.style.zoom=String(Math.round(z*100)/100);
}
function setKiosk(on){
  if(on===kioskOn)return;
  kioskOn=on;if(on)cerrarDw(true);
  document.body.classList.toggle("kiosk",on);
  el("kio").setAttribute("aria-pressed",on);
  el("kiolb").textContent=on?"Salir de modo pantalla":"Modo pantalla";
  el("kio").setAttribute("aria-label",on?"Salir de modo pantalla":"Modo pantalla");
  try{if(history.replaceState)history.replaceState(null,"",on?"#pantalla":location.pathname+location.search);}catch(e){}
  var de=document.documentElement,fs=document.fullscreenElement||document.webkitFullscreenElement,p;
  try{
    if(on){var rq=de.requestFullscreen||de.webkitRequestFullscreen;if(rq&&!fs){p=rq.call(de);if(p&&p.catch)p.catch(function(){});}}
    else if(fs){var ex=document.exitFullscreen||document.webkitExitFullscreen;if(ex){p=ex.call(document);if(p&&p.catch)p.catch(function(){});}}
  }catch(e){}
  render();
}
el("kio").onclick=function(){setKiosk(!kioskOn);};
el("kexit").onclick=function(){setKiosk(false);};
el("kack").onclick=function(){reconocer("*");};
document.addEventListener("keydown",function(e){if(e.key==="Escape"&&kioskOn)setKiosk(false);});
document.addEventListener("fullscreenchange",function(){if(kioskOn&&!document.fullscreenElement)setKiosk(false);});
window.addEventListener("resize",function(){if(kioskOn)ajustarKiosk();});
setInterval(function(){el("kclock").textContent=hhmmss(new Date());},1000);
el("kclock").textContent=hhmmss(new Date());

/* ====================== Tarjetas ====================== */
function chip(on){return on===true?tag("on","Energizada"):(on===false?tag("gray","Sin tensión"):tag("dash","Sin datos"));}
function relesTxt(m){
  var mods={},vistos={};m.reles.forEach(function(r,i){var k=r.ip?(r.ip+"|"+r.modelo):("#"+i);if(vistos[k])return;vistos[k]=1;mods[r.modelo]=(mods[r.modelo]||0)+1;});
  return Object.keys(mods).map(function(k){return (mods[k]>1?mods[k]+"× ":"")+k;}).join(" · ");
}
function edad(m){
  var cada=(datos.estado&&num(datos.estado.cada))||15,ahora=ahoraMs(),tL=m.ts?m.ts.getTime():null,cls="",txt="sin lectura";
  var dot="var(--err)";
  if(tL!=null){var mi=(ahora-tL)/60000;dot=mi<=cada*1.5?"var(--ok)":(mi<=cada*2.5?"var(--warn)":"var(--err)");txt="lectura completa hace "+haceTxt(ahora-tL);}
  var fe=m.main&&m.main.fast&&fechaDe(m.main.fast.consulta);
  return '<div class="age"><span class="dot" style="background:'+dot+'"></span>'+txt+(fe?" · estados hace "+haceTxt(ahora-fe.getTime()):" · sin estado rápido")+'</div>';
}
function notaAlerta(m,r){
  var nom=r.interruptor==="52-00"?"Interruptor":(r.interruptor==="52-01"?"General 6,9 kV":"Alimentador");
  var cu="desde "+cuando(r.desde)+(r.desde?" (hace "+haceTxt(ahoraMs()-r.desde.getTime())+")":"");
  return '<div class="note err">'+IC_ERR+'<div class="nt"><b>'+nom+' '+esc(etqDe(r))+' '+esc((r.est||"").toLowerCase())+'</b><span>'+cu+(r.normal!=="CERRADO"?" · normal: "+esc(r.normal.toLowerCase()):"")+'</span></div><button type="button" class="btn danger sm" data-ack="'+esc(claveAlarma(m,r))+'">Reconocer</button></div>';
}
/* Alarma reconocida que sigue activa: queda a la vista (neutra) hasta que el interruptor vuelve a su posicion normal */
function notasAck(m){
  if(mantOn())return "";
  return (m.alertas||[]).filter(function(r){return !!acks[claveAlarma(m,r)];}).map(function(r){
    var a=acks[claveAlarma(m,r)];
    return '<div class="note ack">'+IC_OK+'<div class="nt"><span><b>'+esc(etqDe(r))+' '+esc((r.est||"").toLowerCase())+'</b> · reconocida '+esc(a.hora||"")+'</span></div></div>';
  }).join("");
}
/* Franja superior de la tarjeta: el estado se lee de lejos sin leer etiquetas */
function estCls(m){
  if(alertasSinAck(m).length||perdSinAck(m))return "st-a";
  if(!m.activa)return m.estado==="pendiente"?"st-p":"st-n";
  if(m.sinCom)return "st-n";
  return (m.e23===true||m.e69===true)?"st-e":((m.e23===false||m.e69===false)?"st-o":"st-x");
}
/* ---- Series de las ultimas 24 h por movil (mini graficos, linea de tiempo y panel de detalle).
   Se calculan una vez por lectura completa nueva (histVer), no en cada refresco de 5 s. ---- */
var histVer=0,histPrev=null,serieC={ver:-1,m:{}};
function serieDe(m){
  if(serieC.ver!==histVer)serieC={ver:histVer,m:{}};
  var o=serieC.m[m.id]||(serieC.m[m.id]=datosMovil(m,datos.hist));
  o.bandas=bandasDe(o.g,m);
  return o;
}
function ventQ(){var t1=Math.ceil(ahoraMs()/300000)*300000;return {t0:t1-86400000,t1:t1};}   // ventana de 24 h en pasos de 5 min: el dibujo no cambia en cada consulta
function spark(series,bandas,t0,t1,W,H,minSpan){
  var mn=Infinity,mx=-Infinity,hueco=huecoMs(),sp=t1-t0;
  series.forEach(function(s){s.pts.forEach(function(p){if(p.t<t0||p.t>t1)return;if(p.v<mn)mn=p.v;if(p.v>mx)mx=p.v;});});
  if(mn===Infinity){mn=0;mx=1;}
  minSpan=minSpan||0.3;
  if(mx-mn<minSpan){var c=(mx+mn)/2;mn=c-minSpan/2;mx=c+minSpan/2;}
  var pad=(mx-mn)*0.12;mn-=pad;mx+=pad;
  function X(t){return (t-t0)/sp*W;}
  function Y(v){return H-1.5-(v-mn)/(mx-mn)*(H-3);}
  var o='<svg class="spk" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" aria-hidden="true">';
  (bandas||[]).forEach(function(b){
    var b1=b.vigente?t1:b.t1;if(b1<t0||b.t0>t1)return;
    var x0=X(Math.max(b.t0,t0)),x1=Math.max(X(Math.min(b1,t1)),x0+1.5);
    o+='<rect class="'+(b.tipo==="sc"?"sb":"sn")+'" x="'+x0.toFixed(1)+'" y="0" width="'+(x1-x0).toFixed(1)+'" height="'+H+'"/>';
    if(b.tipo==="sc")o+='<rect class="sbb" x="'+x0.toFixed(1)+'" y="'+(H-3)+'" width="'+(x1-x0).toFixed(1)+'" height="3"/>';
  });
  series.forEach(function(s){
    var d="",prev=null;
    s.pts.forEach(function(p){if(p.t<t0||p.t>t1)return;d+=((prev==null||p.t-prev>hueco)?"M":"L")+X(p.t).toFixed(1)+" "+Y(p.v).toFixed(1);prev=p.t;});
    if(d)o+='<path style="stroke:var(--c'+s.c+')" d="'+d+'"/>';
  });
  return o+'</svg>';
}
function ptsV(d){return d.v69[0].length?{pts:d.v69[0],t:"6,9 kV"}:{pts:(d.medido?d.v23[0]:[]),t:"23 kV"};}
function sparkDe(m){
  var d=serieDe(m),w=ventQ(),v=ptsV(d);
  if(!v.pts.length&&!d.bandas.length)return "";
  return '<div class="spkw" title="Tensión '+v.t+' (VAB) · últimas 24 h. La zona ámbar es un período sin comunicación."><span>'+v.t+' · 24 h'+(d.bandas.some(function(b){return b.tipo==="sc"&&(b.vigente?w.t1:b.t1)>=w.t0;})?' · <i class="sbk"></i>sin com.':'')+'</span>'+spark([{pts:v.pts,c:1}],d.bandas,w.t0,w.t1,300,30,0.25)+'</div>';
}
function notaSinCom(m){
  var u=m.ultCom;
  return '<div class="note com">'+IC_COM+'<div class="nt"><b>Sin comunicación'+(u?' desde '+cuando(u):'')+'</b><span>'+(u?'Último contacto con los relés hace '+haceTxt(ahoraMs()-u.getTime())+'. ':'Sin contacto registrado con los relés. ')+'Si la móvil no tiene respaldo, es la hora probable del corte de energía.</span></div><button type="button" class="btn tert sm" data-graf="'+esc(m.id)+'">Ver gráfico</button></div>';
}
function tarjeta(m){
  var sel=m.id===selected;
  var head='<div class="se-head"><div class="hl"><b>'+esc(m.id)+'</b><span class="pm">'+esc(m.parron)+(m.main&&m.tapPos?' · TAP '+esc(m.tapPos):'')+'</span></div><div class="hr">'+
    '<button type="button" class="btn ghost sm" data-graf="'+esc(m.id)+'" title="Ver los gráficos de '+esc(m.id)+'" aria-label="Gráficos de '+esc(m.id)+'">Gráficos'+IC_GRAF+'</button>'+
    '<button type="button" class="btn ghost sm" data-flip="'+esc(m.id)+'"'+(m.activa?"":" disabled")+' title="'+(m.activa?"Girar la tarjeta y ver el diagrama unifilar":(m.estado==="pendiente"?"No disponible: pendiente de integrar":"No disponible: sin comunicación con los relés"))+'">Unifilar'+IC_FLIP+'</button></div></div>';
  var relN='<div class="relnote">Relés: '+esc(relesTxt(m))+'</div>';
  var attrs='data-id="'+esc(m.id)+'" tabindex="0" aria-label="'+esc(m.id)+': abrir el detalle"';
  if(!m.activa){
    var pend=m.estado==="pendiente";
    return '<div class="se nc '+estCls(m)+(sel?" sel":"")+'" '+attrs+'>'+head+
      '<div class="lvl"><div class="kv"><b>23 kV</b><small>'+esc(etqDe(m.main))+' · '+esc(m.main.modelo)+'</small></div>'+tag("dash","Sin datos")+'<span class="meas">—</span></div>'+
      '<div class="lvl"><div class="kv"><b>6,9 kV</b><small>barra</small></div>'+tag("dash","Sin datos")+'<span class="meas">—</span></div>'+
      '<div class="note'+(pend?"":" ncw")+'"><div class="nt"><span>'+(pend?"Pendiente de integrar: "+esc(relesTxt(m)):"Sin comunicación con los relés")+'</span></div></div>'+relN+'</div>';
  }
  var mn=m.main,l=mn.last,g=m.gen69,perd=m.perdida;
  var i00=(mn.ok&&mn.mideI&&!m.sinCom)?num(l.i_prom):null,s00=(mn.ok&&!m.sinCom)?num(l.s_kva):null;
  if(perd){i00=0;s00=0;}   // sin suministro: la ultima lectura completa puede ser anterior a la perdida de tension
  var e52=mn.est||(mn.sincom?"sin com.":""),e01=g?(g.est||(g.sincom?"sin com.":"")):"";
  var fpTxt=(m.fp!=null&&((i00||0)>0||(s00||0)>0))?fmt(m.fp,2):"—";
  var nul=function(a){return perd?0:a;};
  var fd=m.feeders.map(function(r){
    if(!r.est)return '<div class="fd"><span class="sq n"></span><span class="t">'+esc(etqDe(r))+'</span><span class="e">sin com.</span><span class="m">—</span></div>';
    var cer=r.est==="CERRADO",ral=sinAckDe(m,r),sq=cer?"":(ral?"a":"o"),ec=cer?" c":(ral?" a":"");
    return '<div class="fd"><span class="sq '+sq+'"></span><span class="t">'+esc(etqDe(r))+'</span><span class="e'+ec+'">'+(cer?"cerrado":"abierto")+'</span><span class="m num">'+(r.iMed!=null?fmt(nul(r.iMed),1)+" A":"—")+((r.incoh||r.coh==="DISCREPANCIA")?' <b title="Revisar contacto 52a/52b" style="color:var(--warn)">!</b>':'')+'</span></div>';
  }).join("");
  var notas="";
  alertasSinAck(m).forEach(function(r){notas+=notaAlerta(m,r);});
  notas+=notasAck(m);
  if(perd&&!mantOn()){
    var psa=perdSinAck(m);
    notas+='<div class="note '+(psa?"err":"")+'">'+(psa?IC_ERR:"")+'<div class="nt"><b>Pérdida de suministro 23 kV</b><span>'+(perd.barra?'Barra de 23 kV de la Sala 12 sin tensión (incoming abiertos)':'Alimentador '+esc(perd.q)+' de la Sala 12 sin tensión')+(perd.desde?' · desde '+cuando(perd.desde):'')+'. La móvil no tiene tensión en 23 kV ni en 6,9 kV.'+(psa?' La alarma se reconoce en la Sala 12.':'')+'</span></div>'+(psa?'<button type="button" class="btn sec sm" data-gosala="1">Ver Sala 12</button>':'')+'</div>';
  }
  m.reles.forEach(function(r){
    if(r.incoh)notas+='<div class="note warn"><div class="nt"><span>'+esc(etqDe(r))+': '+fmt(r.iMed,1)+' A con el 52 abierto en la última lectura. Revisar el contacto 52a/52b.</span></div></div>';
    else if(r.coh==="DISCREPANCIA")notas+='<div class="note warn"><div class="nt"><span>'+esc(etqDe(r))+': el 52a y el 52b indican estados distintos. Revisar el cableado.</span></div></div>';
  });
  var nSin=m.reles.length-m.comCount;
  if(m.sinCom)notas+=notaSinCom(m);
  else if(nSin>0)notas+='<div class="note ncw"><div class="nt"><span>'+nSin+' de '+m.reles.length+' relés sin comunicación</span></div></div>';
  if(m.desact)notas+='<div class="note warn"><div class="nt"><span>Datos desactualizados: última lectura '+hhmm(m.ts)+'</span></div></div>';
  var v23,v69t;
  if(perd){v23='0,00<em>kV</em>';v69t='0,00<em>kV</em>';}
  else{
    v23=m.v23!=null?fmt(m.v23,2)+'<em>kV</em>':(m.v23d!=null?fmt(m.v23d,2)+'<em>kV</em><span class="cal">calculado <span title="'+esc("Valor calculado, no medido: tensión de la barra de 6,9 kV × kV del tap en servicio (TAP "+(m.tapPos||"?")+" = "+fmt(m.tapKv,2)+" kV) / 6,9. Solo se calcula con el interruptor de 23 kV cerrado.")+'">'+IC_INFO+'</span></span>':(m.e23inferida?'<em>calculado · sin TP en 23 kV</em>':'<em>sin TP</em>'));
    v69t=m.v69!=null?fmt(m.v69,2)+'<em>kV</em>':'—';
    if(m.sinCom){v23='—';v69t='—';}
  }
  var chipM=function(on){return (m.sinCom&&!perd)?tag("dash","Sin comunicación"):chip(on);};
  var ralM=sinAckDe(m,mn),ralG=sinAckDe(m,g);
  return '<div class="se '+estCls(m)+(sel?" sel":"")+(m.sinCom?" sc":"")+((alertasSinAck(m).length||perdSinAck(m))?" al nr":"")+'" '+attrs+'>'+head+
    '<div class="lvl"><div class="kv"><b>23 kV</b><small'+(ralM?' class="a"':'')+'>'+esc(etqDe(mn))+' '+esc(e52.toLowerCase())+'</small></div>'+chipM(m.e23)+'<span class="meas">'+v23+'</span></div>'+
    '<div class="lvl"><div class="kv"><b>6,9 kV</b><small'+(ralG?' class="a"':'')+'>'+(g?esc(etqDe(g))+' '+esc(e01.toLowerCase()):'barra')+'</small></div>'+chipM(m.e69)+'<span class="meas">'+v69t+'</span></div>'+
    '<div class="pwr"><span>Entrada '+esc(etqDe(mn))+'</span><b class="num">'+fmt(i00,1)+' A · '+fmt(s00,0)+' kVA · FP '+fpTxt+'</b></div>'+
    '<div class="feeders">'+fd+'</div>'+notas+sparkDe(m)+edad(m)+'</div>';
}
function unifilarSvg(m){
  var cx=130,mn=m.main,g=m.gen69,fs=m.feeders.slice(0,4),e1=m.e23===true,e2=m.e69===true;
  function ln(x1,y1,x2,y2,e,c){return '<line class="ul'+(e?" e":"")+(c?" "+c:"")+'" x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'"/>';}
  function bcls(r){if(!r||!r.est)return "ub n";if(sinAckDe(m,r))return "ub a";return r.est==="CERRADO"?"ub c":"ub o";}
  function bk(x,y,r){return '<rect class="'+bcls(r)+'" x="'+(x-8)+'" y="'+y+'" width="16" height="16"><title>'+esc(r?etqDe(r):"")+' · '+esc((r&&r.est)||"sin com.")+'</title></rect>';}
  function es(r){return r&&r.est?r.est.toLowerCase():"sin com.";}
  var v23=m.v23!=null?m.v23:m.v23d,s='<svg viewBox="0 0 260 300" role="img" aria-label="Diagrama unifilar de '+esc(m.id)+'">';
  s+='<text class="ax" x="'+cx+'" y="11" font-size="11" text-anchor="middle">Red 23 kV'+(v23!=null&&!m.perdida?" · "+fmt(v23,2)+" kV"+(m.v23==null?" (calculado)":""):(m.perdida?" · sin suministro":""))+'</text>';
  s+=ln(cx,16,cx,36,e1)+bk(cx,36,mn);
  s+='<text class="tg" x="'+(cx+16)+'" y="47" font-size="12">'+esc(etqDe(mn))+'</text><text class="ax'+(sinAckDe(m,mn)?" al":"")+'" x="'+(cx+16)+'" y="58" font-size="10">'+es(mn)+'</text>';
  s+=ln(cx,52,cx,78,e1)+'<circle class="ut" cx="'+cx+'" cy="90" r="12"/><circle class="ut" cx="'+cx+'" cy="106" r="12"/>';
  s+='<text class="ax" x="'+(cx+22)+'" y="88" font-size="10">Transformador</text><text class="ax" x="'+(cx+22)+'" y="100" font-size="10">23 / 6,9 kV</text>'+(m.tapPos?'<text class="ax" x="'+(cx+22)+'" y="112" font-size="10">TAP '+esc(m.tapPos)+(m.tapKv?' · '+fmt(m.tapKv,2)+' kV':'')+'</text>':'');
  s+=ln(cx,118,cx,140,e2)+bk(cx,140,g);
  s+='<text class="tg" x="'+(cx+16)+'" y="151" font-size="12">'+esc(g?etqDe(g):"6,9 kV")+'</text><text class="ax'+(sinAckDe(m,g)?" al":"")+'" x="'+(cx+16)+'" y="162" font-size="10">'+es(g)+'</text>';
  s+=ln(cx,156,cx,178,e2)+ln(20,178,240,178,e2,"bus")+'<text class="ax" x="20" y="170" font-size="10">Barra 6,9 kV</text><text class="ax" x="240" y="170" font-size="10" text-anchor="end">'+(m.perdida?"0,00 kV":(m.v69!=null?fmt(m.v69,2)+" kV":"—"))+'</text>';
  var n=fs.length;
  fs.forEach(function(r,i){
    var x=Math.round(20+(220/n)*(i+0.5)),cer=r.est==="CERRADO",ral=sinAckDe(m,r);
    s+=ln(x,178,x,200,e2)+bk(x,200,r)+ln(x,216,x,246,e2&&cer);
    s+='<path class="ut" d="M'+(x-5)+' 246L'+(x+5)+' 246L'+x+' 254Z"/>';
    s+='<text class="tg" x="'+x+'" y="270" font-size="12" text-anchor="middle">'+esc(etqDe(r))+'</text>';
    s+='<text class="ax'+(ral?" al":"")+'" x="'+x+'" y="282" font-size="10" text-anchor="middle">'+es(r)+'</text>';
    s+='<text class="ax" x="'+x+'" y="294" font-size="10" text-anchor="middle">'+(r.iMed!=null?fmt(r.iMed,1)+" A":"—")+'</text>';
  });
  return s+'</svg>';
}
function dorso(m){
  return '<div class="se '+estCls(m)+(m.id===selected?" sel":"")+((alertasSinAck(m).length)?" al":"")+'" data-id="'+esc(m.id)+'" tabindex="0" aria-label="'+esc(m.id)+', unifilar: abrir el detalle">'+
    '<div class="se-head"><div class="hl"><b>'+esc(m.id)+'</b><span class="pm">Unifilar · '+esc(m.parron)+'</span></div><div class="hr"><button type="button" class="btn ghost sm" data-flip="'+esc(m.id)+'">Volver'+IC_FLIP+'</button></div></div><div class="uv">'+unifilarSvg(m)+'</div></div>';
}

/* ---- Sala 12: topologia general ---- */
function salaSvg(S){
  var s='<svg viewBox="0 0 260 226" role="img" aria-label="Topología de la Sala 12">';
  function ln(x1,y1,x2,y2,e,c){return '<line class="ul'+(e?" e":"")+(c?" "+c:"")+'" x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'"/>';}
  function bcls(x,r){if(!r||!r.est)return "ub n";if(sinAckDe(S,r))return "ub a";return r.est==="CERRADO"?"ub c":"ub o";}
  function bk(x,y,it){return '<rect class="'+bcls(x,it.r)+'" x="'+(x-8)+'" y="'+y+'" width="16" height="16"><title>'+esc(it.q)+' · '+esc((it.est||"sin com.").toLowerCase())+'</title></rect>';}
  S.inc.forEach(function(f,i){
    var x=i?190:45,cer=f.est==="CERRADO",ral=sinAckDe(S,f.r);
    s+='<text class="ax" x="'+x+'" y="11" font-size="10" text-anchor="middle">Red 23 kV</text>';
    s+=ln(x,16,x,40,true)+bk(x,40,f);
    s+='<text class="tg" x="'+(x+12)+'" y="51" font-size="12">'+f.q+'</text><text class="ax'+(ral?" al":"")+'" x="'+(x+12)+'" y="63" font-size="10">'+(f.est?f.est.toLowerCase():"sin com.")+'</text><text class="ax" x="'+(x+12)+'" y="75" font-size="10">'+esc(f.mod)+' · '+(f.iv!=null?fmt(f.iv,0)+" A":"—")+'</text>';
    s+=ln(x,56,x,110,cer);
  });
  var vtxt=S.bus===false?"0,0 kV":(S.v!=null?fmt(S.v,1)+" kV":"");
  s+='<text class="ax" x="130" y="96" font-size="10" text-anchor="middle">Barra 23 kV'+(vtxt?" · "+vtxt:"")+'</text>';
  s+=ln(10,110,87,110,S.bus,"bus")+ln(103,110,250,110,S.bus,"bus");
  s+='<rect class="ub c" x="87" y="102" width="16" height="16"><title>Acoplador · cerrado (sin relé: se muestra siempre cerrado)</title></rect>';
  s+='<text class="ax" x="100" y="131" font-size="9" text-anchor="end">Acoplador cerrado</text>';
  S.fd.forEach(function(f,i){
    var x=[118,168,218][i],ral=sinAckDe(S,f.r);
    s+=ln(x,110,x,134,S.bus)+bk(x,134,f)+ln(x,150,x,184,f.en===true);
    s+='<path class="ld'+(f.en===true?" e":"")+'" d="M'+(x-5)+' 184L'+(x+5)+' 184L'+x+' 192Z"/>';
    s+='<text class="tg'+(ral?" al":"")+'" x="'+x+'" y="210" font-size="13" text-anchor="middle">'+f.q+'</text>';
  });
  return s+'</svg>';
}
function salaCard(S){
  var al=alertasSinAck(S),notas="";
  var head='<div class="se-head"><div class="hl"><b>Sala 12</b><span class="pm">'+esc(S.parron)+'</span></div><div class="hr">'+(S.bus===true?tag("on","Barra energizada",true):(S.bus===false?tag("gray","Barra sin tensión",true):tag("dash","Sin datos",true)))+'</div></div>';
  if(!S.activa||!S.comunica){
    return '<div class="se sala nc" tabindex="0" aria-label="Sala 12">'+head+'<div class="uv">'+salaSvg(S)+'</div><div class="note'+(S.activa?" ncw":"")+'"><div class="nt"><span>'+(S.activa?"Sin comunicación con los relés de la Sala 12":"Integración en curso")+'</span></div></div><div class="relnote">Relés: 2× L90 · 760</div></div>';
  }
  al.forEach(function(r){
    var f=S.fd.filter(function(x){return x.q===r.interruptor;})[0];
    var extra=f&&f.dest&&!/^sin carga$/i.test(f.dest)?" · alimenta "+f.dest:"";
    notas+='<div class="note err">'+IC_ERR+'<div class="nt"><b>Interruptor '+esc(r.interruptor)+' '+esc((r.est||"").toLowerCase())+'</b><span>desde '+cuando(r.desde)+' (hace '+haceTxt(ahoraMs()-(r.desde?r.desde.getTime():ahoraMs()))+')'+esc(extra)+'</span></div><button type="button" class="btn danger sm" data-ack="'+esc(claveAlarma(S,r))+'">Reconocer</button></div>';
  });
  notas+=notasAck(S);
  if(S.bus===false&&!mantOn())notas+='<div class="note err">'+IC_ERR+'<div class="nt"><b>Barra de 23 kV sin tensión</b><span>Ambos incoming abiertos.</span></div></div>';
  var rows=S.fd.map(function(f){
    var sinC=f.dest===""||/^sin carga$/i.test(f.dest);
    var txt=sinC?(f.est==="CERRADO"?"en espera"+(f.iv!=null?" · "+fmt(f.iv,1)+" A":""):(f.est?"abierto":"sin com.")):(f.en===true?"energizado"+(f.iv!=null?" · "+fmt(f.iv,1)+" A":""):(f.en===false?"sin tensión":"sin datos"));
    return '<div class="d'+((f.en===false&&!sinC&&sinAckDe(S,f.r))?" bad":"")+'"><span><b>'+f.q+'</b> → '+esc(sinC?"sin carga":f.dest)+'</span><span>'+txt+'</span></div>';
  }).join("");
  return '<div class="se sala'+(al.length?" al nr":"")+'" tabindex="0" aria-label="Sala 12'+(al.length?', '+al.length+' alarma(s) sin reconocer':'')+'">'+head+'<div class="uv">'+salaSvg(S)+'</div><div class="dest">'+rows+'</div>'+notas+edad({main:null,ts:S.reles.map(function(r){return r.last?r.last.fecha_hora:"";}).sort().pop()?fechaDe(S.reles.map(function(r){return r.last?r.last.fecha_hora:"";}).sort().pop()):null})+'<div class="relnote">Relés: 2× L90 · 760</div></div>';
}

/* Las tarjetas se actualizan en el lugar: solo se reemplaza la que cambio. Asi el cursor encima, las transiciones y el
   parpadeo de alarma no se reinician cada 5 s (antes se reconstruia toda la grilla en cada consulta). */
var gridH={},iniciado=false;
function animar(n,cls,ms){n.classList.add(cls);setTimeout(function(){n.classList.remove(cls);},ms);}
function sinEdad(h){return h.replace(/<div class="age">[\s\S]*?<\/div>/,"");}
function pintarGrid(lista){
  var g=el("grid"),prev={},i,tmp=document.createElement("div"),nodos=[];
  [].slice.call(g.children).forEach(function(n){var k=n.getAttribute("data-k");if(k)prev[k]=n;});
  if(!lista.length){gridH={};g.innerHTML='<div class="notif" style="grid-column:1/-1;margin:0"><div><b>Sin resultados</b><span>Ninguna móvil cumple el filtro.</span></div></div>';return;}
  lista.forEach(function(m){
    var cara=(m.id!==SALA_ID&&volt[m.id]&&m.activa)?"d":"f";
    var html=m.id===SALA_ID?salaCard(m):(cara==="d"?dorso(m):tarjeta(m));
    var n=prev[m.id],h0=gridH[m.id];
    if(n&&h0&&h0.html===html){nodos.push(n);return;}
    tmp.innerHTML=html;var nu=tmp.firstChild;
    if(n&&h0&&h0.cara===cara&&sinEdad(h0.html)===sinEdad(html)){   // solo cambio la antiguedad del dato
      var a0=n.querySelector(".age"),a1=nu.querySelector(".age");
      if(a0&&a1)a0.innerHTML=a1.innerHTML;
      gridH[m.id]={html:html,cara:cara};nodos.push(n);return;
    }
    nu.setAttribute("data-k",m.id);
    if(n&&h0&&h0.cara!==cara)animar(nu,"giro",500);else if(!n&&iniciado)animar(nu,"nueva",500);
    if(n)g.replaceChild(nu,n);
    gridH[m.id]={html:html,cara:cara};nodos.push(nu);
  });
  for(i=0;i<nodos.length;i++){if(g.children[i]!==nodos[i])g.insertBefore(nodos[i],g.children[i]||null);}
  while(g.children.length>nodos.length)g.removeChild(g.lastChild);
}
function pintarVersion(){
  var e=el("footver");if(!e)return;
  var lv=datos.estado&&datos.estado.version,nube=!!(datos.estado&&datos.estado.nube);
  e.textContent="Web v"+WEB_VERSION+" · "+WEB_FECHA+" · Lector v"+(lv||"—")+(nube?" · en Azure":"");
}
function render(){
  pintarVersion();
  var todos=datos.moviles.concat(datos.sala?[datos.sala]:[]);
  var fil=kioskOn?"todas":el("fTarj").value,alPrim=!kioskOn&&el("chkAl").checked;   // en la pantalla de sala el orden es fijo (ISA-101): una alarma no mueve las tarjetas
  function sinAck(m){return alertasSinAck(m).length>0||perdSinAck(m);}
  var lista=todos.filter(function(m){
    if(fil==="alarma")return sinAck(m);
    if(fil==="sincom")return !m.comunica;
    if(fil==="energ")return m.id===SALA_ID?m.bus===true:(m.e23===true||m.e69===true);
    return true;
  }).sort(function(x,y){
    if(alPrim){var ax=sinAck(x)?0:1,ay=sinAck(y)?0:1;if(ax!==ay)return ax-ay;}
    return numId(x)-numId(y);
  });
  pintarGrid(lista);
  renderKpis();llenarFiltrosEv();renderEventos();renderAlarmas();
  renderTabs();graficos(true);renderTl();renderDw();
  if(!iniciado){iniciado=true;document.body.classList.add("inicio");setTimeout(function(){document.body.classList.remove("inicio");},1300);}
  ajustarKiosk(); // al salir del modo pantalla quita el zoom (con zoom, Chrome 74 desplaza el cursor de los gráficos)
}
function renderKpis(){
  var ms=datos.moviles,com=ms.filter(function(m){return m.comunica;});
  el("kcom").innerHTML=com.length+'<small>/ '+ms.length+'</small>';
  el("dcom").innerHTML=ms.map(function(m){return '<i class="'+(m.comunica?"c":(m.estado==="pendiente"?"p":"n"))+'"></i>';}).join("");
  var e23=com.filter(function(m){return m.e23===true;}).length,e69=com.filter(function(m){return m.e69===true;}).length;
  el("k23").innerHTML=e23+'<small>/ '+com.length+' comunicadas</small>';
  el("k69").innerHTML=e69+'<small>/ '+com.length+' comunicadas</small>';
  function dotsDe(key){return ms.map(function(m){if(!m.comunica)return '<i class="'+(m.estado==="pendiente"?"p":"n")+'"></i>';return '<i class="'+(m[key]===true?"":"o")+'"></i>';}).join("");}
  el("d23").innerHTML=dotsDe("e23");el("d69").innerHTML=dotsDe("e69");
  var items=todosItems(),sin=0;
  items.forEach(function(m){sin+=alertasSinAck(m).length;});
  // Una alarma reconocida deja de contar: con todas reconocidas el contador queda en 0
  el("kal").innerHTML=sin+'<small>sin reconocer</small>';
  el("kalbox").className="kpi"+(sin?" bad":"");
  el("dal").innerHTML=items.map(function(m){if(!m.comunica)return '<i class="'+(m.estado==="pendiente"?"p":"n")+'"></i>';return '<i class="'+(alertasSinAck(m).length?"r":"o")+'"></i>';}).join("");
  el("kbar").className="kbar"+(sin?" al":(mantOn()?" mt":""));
  var resumen=[];
  items.forEach(function(m){alertasSinAck(m).forEach(function(r){resumen.push(descAlarma(m,r).replace(/ desde .*$/,""));});if(m.id!==SALA_ID&&perdSinAck(m))resumen.push(m.id+" · pérdida de suministro");});
  el("kst").textContent=mantOn()?"Mantenimiento · alarmas desactivadas · quedan "+mantResta():(sin?(sin===1?"1 alarma":sin+" alarmas")+" · "+resumen.slice(0,3).join(" · ")+(resumen.length>3?" · y "+(resumen.length-3)+" más":""):"Sin alarmas pendientes");
  el("kack").style.display=sin?"":"none";
  var ku=datos.estado&&fechaDe(datos.estado.ultima);el("kul").textContent=ku?"Última lectura "+hhmmss(ku):"";
  var nc=el("navcnt");if(nc){nc.style.display=sin?"":"none";nc.textContent=sin;}
  renderMant();
}
function renderMant(){
  var on=mantOn(),b=el("mant"),bar=el("mantbar");
  b.className="hbtn"+(on?" on":"");b.setAttribute("aria-pressed",on?"true":"false");
  bar.style.display=on?"":"none";
  if(on)bar.innerHTML='<div><b>Modo mantenimiento</b><span>Las alarmas y avisos están desactivados. Los estados y la bitácora de maniobras siguen registrándose. Se desactiva solo en '+mantResta()+'.</span></div><button type="button" class="btn sec sm" id="mantoff">Desactivar</button>';
}
el("mant").onclick=function(){
  if(mantOn()){mantSet(false);render();toast("Modo mantenimiento desactivado: las alarmas vuelven a funcionar.");return;}
  // Silenciar la supervision es la accion mas delicada del dashboard: se confirma y se elige la duracion
  dialogo({tit:"¿Activar el modo mantenimiento?",txt:"Mientras dure, <b>no se mostrarán alarmas ni avisos</b> en ninguna móvil ni en la Sala 12. Los estados, el unifilar y el registro de maniobras siguen funcionando. Elija por cuánto tiempo:",
    botones:[{t:"Cancelar",v:null,cls:"sec"},{t:"1 hora",v:1,cls:"warn"},{t:"2 horas",v:2,cls:"warn"},{t:"4 horas",v:4,cls:"warn"}],
    cb:function(h){mantSet(true,h*3600000);render();toast("Modo mantenimiento activado por "+h+(h===1?" hora":" horas")+": alarmas desactivadas.");}});
};
el("mantbar").onclick=function(e){var t=e.target||e.srcElement;if(t&&t.id==="mantoff")el("mant").onclick();};
setInterval(function(){if(mant&&!mantOn()){mantSet(false);render();toast("Modo mantenimiento terminado: las alarmas vuelven a funcionar.");}else if(mantOn())renderMant();},30000);

/* ====================== Tablas ====================== */
var htmlDe={};
function ponerHtml(box,html){   // reescribe solo si cambio (conserva el desplazamiento y la seleccion de texto)
  if(htmlDe[box.id]===html)return;
  var top0=box.scrollTop;htmlDe[box.id]=html;box.innerHTML=html;box.scrollTop=top0;
}
function ordenEventos(){return datos.eventos.slice().sort(function(a,b){return a.fecha_hora<b.fecha_hora?-1:(a.fecha_hora>b.fecha_hora?1:0);});}
function normalDe(movil,int_){
  var m=null,i;for(i=0;i<datos.moviles.length;i++){if(datos.moviles[i].id===movil)m=datos.moviles[i];}
  if(!m&&datos.sala&&movil===SALA_ID)m=datos.sala;
  var r=m&&m.reles.filter(function(x){return x.interruptor===int_;})[0];
  return r?r.normal:"CERRADO";
}
function reconocimientoDe(movil,int_,ini){
  var t0=fechaDe(ini),mejor=null,dmin=121000,k,pre=movil+"|"+int_+"|";
  if(!t0)return null;
  for(k in acks){if(k.indexOf(pre)!==0)continue;var d=fechaDe(k.substr(pre.length));if(!d)continue;var dif=Math.abs(d.getTime()-t0.getTime());if(dif<dmin){dmin=dif;mejor=acks[k];}}
  return mejor;
}
function episodiosAlarma(){
  var porK={},out=[];
  ordenEventos().forEach(function(e){var k=e.movil+"|"+e.interruptor;(porK[k]=porK[k]||[]).push(e);});
  Object.keys(porK).forEach(function(k){
    var p=k.split("|"),norm=normalDe(p[0],p[1]),cur=null;
    porK[k].forEach(function(e){
      if(e.a!==norm){if(!cur)cur={movil:p[0],interruptor:p[1],estado:e.a,ini:e.fecha_hora,fin:null};}
      else if(cur){cur.fin=e.fecha_hora;out.push(cur);cur=null;}
    });
    if(cur)out.push(cur);
  });
  var ahora=ahoraMs();
  out.forEach(function(x){
    var a=reconocimientoDe(x.movil,x.interruptor,x.ini),di=fechaDe(x.ini),df=x.fin?fechaDe(x.fin):null;
    x.ack=a;x.est=x.fin?"Normalizada":(a?"Reconocida":"Activa");
    x.durMs=di?((df?df.getTime():ahora)-di.getTime()):null;
  });
  return out.sort(function(a,b){return a.ini<b.ini?1:-1;});
}
function llenarFiltrosEv(){
  var sel=el("fMov"),ids=datos.moviles.map(function(m){return m.id;}).concat(datos.sala?[SALA_ID]:[]);
  var act=[].slice.call(sel.options).map(function(o){return o.value;}).slice(1);
  if(act.join("|")===ids.join("|")&&sel.options.length)return;
  var v=sel.value;sel.innerHTML='<option value="">Todas las móviles y Sala 12</option>'+ids.map(function(i){return '<option value="'+esc(i)+'">'+esc(i)+'</option>';}).join("");sel.value=v;
}
function renderEventos(){
  var fm=el("fMov").value,fa=el("fAcc").value;
  var ev=datos.eventos.filter(function(e){return (!fm||e.movil===fm)&&(!fa||e.a===fa);}).sort(function(a,b){return a.fecha_hora<b.fecha_hora?1:-1;}).slice(0,300);
  var box=el("eventos"),durs={},sig={},ahoraMsv=ahoraMs();
  ordenEventos().forEach(function(e){var k=e.movil+"|"+e.interruptor;if(sig[k])durs[sig[k].fecha_hora+"|"+k]=e.fecha_hora;sig[k]=e;});
  function durDe(e){ // solo importa cuanto tiempo estuvo el interruptor fuera de su posicion normal (apertura -> cierre)
    if(e.a===normalDe(e.movil,e.interruptor))return "—";
    var k=e.movil+"|"+e.interruptor,d0=fechaDe(e.fecha_hora),fin=durs[e.fecha_hora+"|"+k];if(!d0)return "—";if(fin){var d1=fechaDe(fin);return d1?durTxt(d1.getTime()-d0.getTime()):"—";}return durTxt(ahoraMsv-d0.getTime())+" (en curso)";}
  var rows=ev.map(function(e){var d=fechaDe(e.fecha_hora);return '<tr><td class="mono num">'+(d?fh(d):esc(e.fecha_hora))+'</td><td>'+esc(e.movil)+'</td><td>'+esc(datos.etq[e.movil+"|"+e.interruptor]||e.interruptor)+'</td><td>'+cambioTxt(e.de,e.a)+'</td><td class="num">'+durDe(e)+'</td></tr>';}).join("");
  ponerHtml(box,'<table><thead><tr><th>Fecha y hora</th><th>Móvil / Sala</th><th>Interruptor</th><th>Cambio</th><th>Tiempo fuera de servicio</th></tr></thead><tbody>'+(rows||'<tr class="empty"><td colspan="5">Sin maniobras registradas. Cada apertura o cierre de un interruptor aparecerá aquí con su hora.</td></tr>')+'</tbody></table>');
  var ce=(datos.estado&&num(datos.estado.cada_estados))||15;
  if(regTab==="man")el("evsub").textContent="Cada apertura muestra cuánto tiempo quedó el interruptor fuera de servicio, hasta su cierre (hasta 7 días). Consulta cada "+ce+" s.";
  el("nman").textContent=datos.eventos.length||"";
}
function cambioTxt(de,a){return '<span class="chg"><i class="sq'+(a==="CERRADO"?" c":"")+'"></i>'+esc(String(de||"").toLowerCase())+' → '+esc(String(a||"").toLowerCase())+'</span>';}
var regTab="man";
function setReg(k){
  regTab=k;
  [].slice.call(el("regtabs").children).forEach(function(b){var on=b.getAttribute("data-reg")===k;b.className="tab"+(on?" on":"");b.setAttribute("aria-pressed",on);});
  el("eventos").style.display=k==="man"?"":"none";el("alarmas").style.display=k==="al"?"":"none";
  el("tools-man").style.display=k==="man"?"":"none";el("tools-al").style.display=k==="al"?"":"none";
  if(k==="al")el("evsub").textContent="Cada vez que un interruptor sale de su posición normal: inicio, reconocimiento, normalización y duración (hasta 7 días).";
  else renderEventos();
}
el("regtabs").addEventListener("click",function(e){var b=e.target.closest?e.target.closest("[data-reg]"):null;if(b)setReg(b.getAttribute("data-reg"));});
function filasAlarmas(){var f=el("fAl").value;return episodiosAlarma().filter(function(x){return !f||x.est===f;});}
function renderAlarmas(){
  var box=el("alarmas"),nAct=episodiosAlarma().filter(function(x){return x.est==="Activa";}).length;
  el("nal").textContent=nAct||"";el("nal").className="tn"+(nAct?" r":"");
  var rows=filasAlarmas().map(function(x){
    var k=x.est==="Activa"?"red":(x.est==="Reconocida"?"gray":"dash"),ak=x.ack&&x.ack.t?fechaDe(x.ack.t):null;
    return '<tr><td>'+tag(k,x.est,true)+'</td><td class="mono num">'+fh(fechaDe(x.ini)||x.ini)+'</td><td>'+esc(x.movil)+'</td><td>'+esc(datos.etq[x.movil+"|"+x.interruptor]||x.interruptor)+'</td><td>'+esc(String(x.estado||"").toLowerCase())+'</td>'+
      '<td class="'+(x.ack?"":"dim")+'">'+(x.ack?esc(x.ack.por)+' · '+(ak?hhmmss(ak):esc(x.ack.hora)):"Sin reconocer")+'</td><td class="mono num'+(x.fin?"":" dim")+'">'+(x.fin?fh(fechaDe(x.fin)||x.fin):"—")+'</td><td class="num">'+(x.durMs!=null?durTxt(x.durMs)+(x.fin?"":" (en curso)"):"—")+'</td></tr>';
  }).join("");
  ponerHtml(box,'<table><thead><tr><th>Estado</th><th>Inicio</th><th>Móvil / Sala</th><th>Interruptor</th><th>Posición</th><th>Reconocimiento</th><th>Normalización</th><th>Duración</th></tr></thead><tbody>'+(rows||'<tr class="empty"><td colspan="8">Sin alarmas en el período. Se registran cuando un interruptor queda fuera de su posición normal.</td></tr>')+'</tbody></table>');
}

/* ====================== Exportar CSV ====================== */
function descargar(nombre,filas){
  var txt="﻿"+filas.map(function(f){return f.map(function(c){return String(c==null?"":c).replace(/;/g,",");}).join(";");}).join("\r\n");
  var b=new Blob([txt],{type:"text/csv;charset=utf-8"}),a=document.createElement("a");
  a.href=URL.createObjectURL(b);a.download=nombre;document.body.appendChild(a);a.click();document.body.removeChild(a);
  setTimeout(function(){URL.revokeObjectURL(a.href);},1000);
}
function stamp(){return fechaSrv(new Date()).replace(/[: ]/g,"-");}
el("csvev").onclick=function(){
  var fm=el("fMov").value,fa=el("fAcc").value;
  var ev=datos.eventos.filter(function(e){return (!fm||e.movil===fm)&&(!fa||e.a===fa);}).sort(function(a,b){return a.fecha_hora<b.fecha_hora?1:-1;});
  if(!ev.length)return;
  descargar("maniobras_"+stamp()+".csv",[["fecha_hora","movil_o_sala","interruptor","de","a"]].concat(ev.map(function(e){return [e.fecha_hora,e.movil,datos.etq[e.movil+"|"+e.interruptor]||e.interruptor,e.de,e.a];})));
};
el("csval").onclick=function(){
  var l=filasAlarmas();if(!l.length)return;
  descargar("alarmas_"+stamp()+".csv",[["estado","inicio","movil_o_sala","interruptor","posicion","reconocida","normalizada","duracion_s"]].concat(l.map(function(x){return [x.est,x.ini,x.movil,datos.etq[x.movil+"|"+x.interruptor]||x.interruptor,x.estado,x.ack?(x.ack.t||x.ack.hora):"",x.fin||"",x.durMs!=null?Math.round(x.durMs/1000):""];})));
};
el("csvg").onclick=function(){
  if(!ultCfg.length)return;
  var rows=[["serie","unidad","fecha_hora","valor"]];
  ultCfg.forEach(function(c){c.series.forEach(function(s){s.pts.forEach(function(p){rows.push([s.n,s.u,fh(p.t),fmt(p.v,s.d)]);});});});
  descargar("graficos_"+stamp()+".csv",rows);
};

/* ====================== Gráficos ====================== */
function agrupar(filas,m){
  var porTs={},todo={};   // todo: cuantos reles respondieron en cada lectura completa (0 = movil sin comunicacion)
  filas.forEach(function(h){
    if(h.movil!==m.id)return;
    todo[h.fecha_hora]=todo[h.fecha_hora]||0;
    if(h.comunicacion==="OK"){todo[h.fecha_hora]++;(porTs[h.fecha_hora]=porTs[h.fecha_hora]||[]).push(h);}
  });
  return {porTs:porTs,tss:Object.keys(porTs).sort(),todo:todo,tsTodo:Object.keys(todo).sort()};
}
function huecoMs(){return (((datos.estado&&num(datos.estado.cada))||15)*2.5)*60000;}
/* Franjas del grafico. "sc": ningun rele de la movil respondio (de la ultima lectura con datos a la primera que vuelve a tenerlos);
   si la movil sigue sin comunicacion, el inicio se afina con la hora del ultimo contacto de la consulta rapida (segundos).
   "nr": no hay registros porque el programa lector estuvo detenido. */
function bandasDe(g,m){
  var out=[],hueco=huecoMs(),prevT=null,prevOk=null,cur=null,ahora=ahoraMs();
  g.tsTodo.forEach(function(ts){
    var d=fechaDe(ts);if(!d)return;
    var t=d.getTime(),ok=g.todo[ts]>0;
    if(prevT!=null&&t-prevT>hueco&&!cur){out.push({tipo:"nr",t0:prevT,t1:t});prevOk=null;}
    if(!ok){if(!cur)cur={tipo:"sc",t0:prevOk!=null?prevOk:t,ini:t,t1:t};else cur.t1=t;}
    else{if(cur){cur.t1=t;out.push(cur);cur=null;}prevOk=t;}
    prevT=t;
  });
  if(cur){cur.abierta=true;out.push(cur);}
  var reciente=prevT!=null&&ahora-prevT<=hueco;
  if(m.sinCom&&reciente){
    var u=m.ultCom?m.ultCom.getTime():null;
    if(!cur){cur={tipo:"sc",t0:u!=null?u:prevT,ini:ahora,t1:ahora,abierta:true,preciso:u!=null};out.push(cur);}
    else if(u!=null&&u>=cur.t0&&u<=cur.ini){cur.t0=u;cur.preciso=true;}
    cur.t1=ahora;cur.vigente=true;
  }
  return out;
}
function bandaTxt(b){
  if(b.tipo!=="sc")return "Sin registros (programa lector detenido): "+fh(b.t0)+" a "+fh(b.t1);
  return "Sin comunicación desde "+fh(b.t0)+(b.preciso?"":" (última lectura con datos)")+(b.vigente?" · continúa":(b.abierta?"":" hasta "+fh(b.t1)+" · "+durTxt(b.t1-b.t0)));
}
function filasPara(movil){ // devuelve {filas} o {cargando:true}
  if(rango.auto)return {filas:datos.hist};
  var key=movil||"*",c=rango.cache[key];
  if(c&&c.filas)return {filas:c.filas,err:c.err};
  if(!c||!c.cargando){
    rango.cache[key]=c={cargando:true,filas:null,err:false};
    var url="/api/historial?"+(movil?"movil="+encodeURIComponent(movil)+"&":"")+"desde="+encodeURIComponent(fechaSrv(new Date(rango.t0)))+"&hasta="+encodeURIComponent(fechaSrv(new Date(rango.t1)));
    get(url,function(e,t){c.cargando=false;c.err=!!e;c.filas=e?[]:parseCsv(t);sigGraf="";graficos();});
  }
  return {cargando:true};
}
function datosMovil(m,filas){
  var g=agrupar(filas,m),kv={};m.reles.forEach(function(r){kv[r.interruptor]=r.kvRef;});
  var mainQ=m.main?m.main.interruptor:"52-00";
  var o={v23:[[],[],[]],v23c:[[],[],[]],v69:[[],[],[]],iIn:[],sIn:[],cur:{}};
  g.tss.forEach(function(ts){
    var t=fechaDe(ts).getTime(),rows=g.porTs[ts],bus=[[],[],[]];
    rows.forEach(function(h){
      var k=kv[h.interruptor]||23;
      FASES.forEach(function(f,i){var v=num(h[f.k]);if(v==null)return;v=v/1000;if(k>=20){if(h.interruptor===mainQ)o.v23[i].push({t:t,v:v});}else bus[i].push(v);});
      if(h.interruptor===mainQ){var s=num(h.s_kva);if(s!=null)o.sIn.push({t:t,v:s});}
      var a=num(h.i_prom);if(a!=null){(o.cur[h.interruptor]=o.cur[h.interruptor]||[]).push({t:t,v:a});if(h.interruptor===mainQ)o.iIn.push({t:t,v:a});}
    });
    bus.forEach(function(b,i){
      if(!b.length)return;var vb=prom(b);o.v69[i].push({t:t,v:vb});
      if(m.tapKv){var q0=rows.filter(function(h){return h.interruptor===mainQ;})[0];if(q0&&q0.estado_52==="CERRADO")o.v23c[i].push({t:t,v:vb*m.tapKv/6.9});}
    });
  });
  o.medido=o.v23[0].length>0;o.calc=!o.medido&&o.v23c[0].length>0;
  o.g=g;o.bandas=bandasDe(g,m);o.lecturas=g.tsTodo.length;
  return o;
}
function enVentana(pts,t0,t1){return pts.filter(function(p){return p.t>=t0&&p.t<=t1;});}
function vent(){var t1=rango.auto?ahoraMs():rango.t1,t0=rango.auto?t1-(rango.h||24)*3600000:rango.t0;return zoom?{t0:zoom.t0,t1:zoom.t1,full0:t0,full1:t1}:{t0:t0,t1:t1,full0:t0,full1:t1};}
function marcasDe(m,t0,t1){
  if(!el("chkMk").checked||cmp)return [];
  // Tambien las maniobras de la Sala 12 que dejan sin suministro a esta movil (sus incoming y el alimentador del que cuelga)
  var deSala={};
  if(datos.sala)datos.sala.reles.forEach(function(r){if(SALA_INC.indexOf(r.interruptor)>=0||movilesDe(r.alimenta).indexOf(m.id)>=0)deSala[r.interruptor]=1;});
  return datos.eventos.filter(function(e){return e.movil===m.id||(e.movil===SALA_ID&&deSala[e.interruptor]);}).map(function(e){var d=fechaDe(e.fecha_hora);return d?{t:d.getTime(),txt:(e.movil===SALA_ID?"Sala 12 · ":"")+(datos.etq[e.movil+"|"+e.interruptor]||e.interruptor)+": "+e.de+" a "+e.a+" ("+hhmmss(d)+")"}:null;}).filter(function(x){return x&&x.t>=t0&&x.t<=t1;});
}
var DRAG=null;
document.addEventListener("mousemove",function(e){
  if(!DRAG)return;
  var r=DRAG.svg.getBoundingClientRect(),k=DRAG.W/(r.width||DRAG.W),x=(e.clientX-r.left)*k;
  x=Math.max(DRAG.ml,Math.min(DRAG.ml+DRAG.pw,x));DRAG.x1=x;
  DRAG.selr.setAttribute("x",Math.min(DRAG.x0,x));DRAG.selr.setAttribute("width",Math.abs(x-DRAG.x0));
});
document.addEventListener("mouseup",function(){
  if(!DRAG)return;
  var d=DRAG;DRAG=null;d.selr.style.display="none";
  if(d.x1==null||Math.abs(d.x1-d.x0)<8)return;
  setZoom(d.t0+(Math.min(d.x0,d.x1)-d.ml)/d.pw*(d.t1-d.t0),d.t0+(Math.max(d.x0,d.x1)-d.ml)/d.pw*(d.t1-d.t0));
});
function setZoom(a,b){
  var MIN=3600000,w=vent();
  if(b-a<MIN){var c=(a+b)/2;a=c-MIN/2;b=c+MIN/2;}
  if(b-a>=(w.full1-w.full0)*0.999){zoom=null;sigGraf="";graficos();return;}
  if(a<w.full0){b+=w.full0-a;a=w.full0;}
  if(b>w.full1){a-=b-w.full1;b=w.full1;}
  zoom={t0:a,t1:b};sigGraf="";graficos();
}
function ticks(min,max,n){
  if(min===max){min-=1;max+=1;}
  var span=max-min,raw=span/n,mag=Math.pow(10,Math.floor(Math.log(raw)/Math.LN10)),f=raw/mag,st=(f<1.5?1:(f<3?2:(f<7?5:10)))*mag;
  var a=Math.floor(min/st+1e-9)*st,b=Math.ceil(max/st-1e-9)*st,l=[],v;
  for(v=a;v<=b+st/1000;v+=st)l.push(+v.toFixed(10));
  return {min:a,max:b,list:l,dec:Math.max(0,Math.min(4,-Math.floor(Math.log(st)/Math.LN10+1e-9)))};
}
function etqT(t,span){var d=new Date(t);return span>36*3600000?ddmm(d)+" "+hhmm(d):hhmm(d);}
function dibujar(box,leg,st,cfg){
  var W=Math.max(300,box.clientWidth||620),H=270,ml=cfg.axes.L?54:16,mr=cfg.axes.R?58:16,mt=24,mb=28,pw=W-ml-mr,ph=H-mt-mb,t0=cfg.t0,t1=cfg.t1,span=t1-t0;
  var sc={},hueco=huecoMs(),uid=++grafId,bandas=(cfg.bands||[]).filter(function(b){return b.t1>=t0&&b.t0<=t1;});
  ["L","R"].forEach(function(k){
    var a=cfg.axes[k];if(!a)return;
    var mn=Infinity,mx=-Infinity;
    cfg.series.forEach(function(s){if(s.axis!==k)return;s.pts.forEach(function(p){if(p.v<mn)mn=p.v;if(p.v>mx)mx=p.v;});});
    if(cfg.lim&&a.lim){mn=Math.min(mn,a.lim[0]);mx=Math.max(mx,a.lim[1]);}
    if(mn===Infinity){mn=0;mx=1;}
    if(a.zero){mn=Math.min(0,mn);if(mx<a.minSpan)mx=a.minSpan;var tk0=ticks(mn,mx*1.06,5);sc[k]={a:tk0.min,b:tk0.max,t:tk0.list,dec:tk0.dec};return;}
    if(mx-mn<a.minSpan){var c=(mx+mn)/2;mn=c-a.minSpan/2;mx=c+a.minSpan/2;}
    var pad=(mx-mn)*.08,tk=ticks(mn-pad,mx+pad,5);
    sc[k]={a:tk.min,b:tk.max,t:tk.list,dec:tk.dec};
  });
  function X(t){return ml+(t-t0)/span*pw;}
  function Y(v,k){var s=sc[k];return mt+ph-(v-s.a)/(s.b-s.a)*ph;}
  var o='<svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" role="img" aria-label="Gráfico de series de tiempo">';
  var base=cfg.axes.L?"L":"R";
  sc[base].t.forEach(function(v){var y=Y(v,base);o+='<line class="gl" x1="'+ml+'" x2="'+(W-mr)+'" y1="'+y+'" y2="'+y+'"/>';});
  ["L","R"].forEach(function(k){
    if(!sc[k])return;
    sc[k].t.forEach(function(v){var y=Y(v,k);o+='<text x="'+(k==="L"?ml-8:W-mr+8)+'" y="'+(y+4)+'" text-anchor="'+(k==="L"?"end":"start")+'">'+fmt(v,sc[k].dec)+'</text>';});
    o+='<text x="'+(k==="L"?4:W-4)+'" y="11" text-anchor="'+(k==="L"?"start":"end")+'">'+esc(cfg.axes[k].title)+'</text>';
  });
  o+='<line class="bl" x1="'+ml+'" x2="'+(W-mr)+'" y1="'+(mt+ph)+'" y2="'+(mt+ph)+'"/>';
  var i;
  // Franjas sin comunicacion / sin registros: van detras de las series
  if(bandas.length){
    o+='<defs><pattern id="hs'+uid+'" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="sch" x1="0" y1="0" x2="0" y2="7"/></pattern><pattern id="hn'+uid+'" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="nrh" x1="0" y1="0" x2="0" y2="7"/></pattern></defs>';
    bandas.forEach(function(b){
      var esSc=b.tipo==="sc",x0=X(Math.max(b.t0,t0)),x1=Math.max(X(Math.min(b.t1,t1)),x0+2),w=x1-x0;
      o+='<rect class="'+(esSc?"scb":"nrb")+'" x="'+x0.toFixed(1)+'" y="'+mt+'" width="'+w.toFixed(1)+'" height="'+ph+'"/><rect x="'+x0.toFixed(1)+'" y="'+mt+'" width="'+w.toFixed(1)+'" height="'+ph+'" fill="url(#'+(esSc?"hs":"hn")+uid+')"/>';
      if(esSc&&b.t0>=t0)o+='<line class="scl" x1="'+x0.toFixed(1)+'" x2="'+x0.toFixed(1)+'" y1="'+mt+'" y2="'+(mt+ph)+'"/>';
      if(esSc&&!b.abierta&&b.t1<=t1)o+='<line class="scl" x1="'+x1.toFixed(1)+'" x2="'+x1.toFixed(1)+'" y1="'+mt+'" y2="'+(mt+ph)+'"/>';
      if(w>=58)o+='<text class="'+(esSc?"sct":"nrt")+'" x="'+(x0+6).toFixed(1)+'" y="'+(mt+14)+'">'+(esSc?(w>=150?"Sin comunicación · "+hhmm(new Date(b.t0)):(w>=104?"Sin comunicación":"Sin com.")):(w>=92?"Sin registros":"s/reg."))+'</text>';
    });
  }
  for(i=0;i<=6;i++){var tt=t0+span*i/6;o+='<text x="'+X(tt)+'" y="'+(H-8)+'" text-anchor="'+(i===0?"start":(i===6?"end":"middle"))+'">'+etqT(tt,span)+'</text>';}
  if(cfg.lim){["L","R"].forEach(function(k){var a=cfg.axes[k];if(!a||!a.lim||!sc[k])return;a.lim.forEach(function(v){var y=Y(v,k);o+='<line class="lim" x1="'+ml+'" x2="'+(W-mr)+'" y1="'+y+'" y2="'+y+'"/>';});});}
  (cfg.marks||[]).forEach(function(mk){var x=X(mk.t);o+='<line class="mk" x1="'+x+'" x2="'+x+'" y1="'+mt+'" y2="'+(mt+ph)+'"/><polygon class="mt" points="'+(x-5)+','+mt+' '+(x+5)+','+mt+' '+x+','+(mt+8)+'"><title>'+esc(mk.txt)+'</title></polygon>';});
  // Las series se dibujan dentro de un recorte: al cambiar de movil o de rango se revelan de izquierda a derecha (solo CSS)
  o+='<clipPath id="cp'+uid+'"><rect class="rev" x="'+(ml-6)+'" y="0" width="'+(pw+12)+'" height="'+H+'"/></clipPath><g clip-path="url(#cp'+uid+')">';
  cfg.series.forEach(function(s){
    var d="",sueltos="";
    s.pts.forEach(function(p,j){
      var nuevo=!j||(p.t-s.pts[j-1].t)>hueco,solo=nuevo&&(j===s.pts.length-1||(s.pts[j+1].t-p.t)>hueco);
      d+=(nuevo?"M":"L")+X(p.t).toFixed(1)+" "+Y(p.v,s.axis).toFixed(1);
      if(solo)sueltos+='<circle cx="'+X(p.t).toFixed(1)+'" cy="'+Y(p.v,s.axis).toFixed(1)+'" r="2.5" style="fill:var(--c'+s.c+')"/>';   // lectura aislada entre dos cortes: un punto, no una linea invisible
    });
    o+='<path class="ln" style="stroke:var(--c'+s.c+')'+(s.dash?';stroke-dasharray:'+s.dash:'')+(s.w?';stroke-width:'+s.w:'')+'" d="'+d+'"/>'+sueltos;
  });
  o+='</g>';
  o+='<line class="cur" x1="0" x2="0" y1="'+mt+'" y2="'+(mt+ph)+'" style="display:none"/>';
  cfg.series.forEach(function(s){o+='<circle class="hd" r="4" style="fill:var(--c'+s.c+');display:none"/>';});
  o+='<rect class="selr" x="0" y="'+mt+'" width="0" height="'+ph+'" style="display:none"/>';
  o+='<rect class="ov" x="'+ml+'" y="'+mt+'" width="'+pw+'" height="'+ph+'" fill="transparent"/></svg><div class="tt"></div>';
  box.innerHTML=o;
  leg.innerHTML=cfg.series.map(function(s){return '<span><i style="background:'+(s.dash?'repeating-linear-gradient(90deg,var(--c'+s.c+') 0 6px,transparent 6px 9px)':'var(--c'+s.c+')')+'"></i>'+esc(s.n)+'</span>';}).join("")+
    (bandas.some(function(b){return b.tipo==="sc";})?'<span><i class="sq"></i>Sin comunicación</span>':'')+(bandas.some(function(b){return b.tipo!=="sc";})?'<span><i class="sqn"></i>Sin registros (lector detenido)</span>':'');
  var svg=box.querySelector("svg"),cur=svg.querySelector(".cur"),tt=box.querySelector(".tt"),hd=svg.querySelectorAll(".hd"),ov=svg.querySelector(".ov"),selr=svg.querySelector(".selr");
  function cerca(pts,t){var lo=0,hi=pts.length-1;while(hi-lo>1){var md=(lo+hi)>>1;if(pts[md].t<t)lo=md;else hi=md;}return Math.abs(pts[lo].t-t)<=Math.abs(pts[hi].t-t)?pts[lo]:pts[hi];}
  function salir(){cur.style.display="none";tt.style.display="none";var j;for(j=0;j<hd.length;j++)hd[j].style.display="none";box.setAttribute("data-hover","");}
  // Cursor sincronizado: al pasar por un grafico, los demas marcan el mismo instante (sin su cuadro de valores)
  function eco(t){
    var tref=null;
    cfg.series.forEach(function(s,j){
      if(!s.pts.length){hd[j].style.display="none";return;}
      var p=cerca(s.pts,t);
      if(Math.abs(p.t-t)>hueco){hd[j].style.display="none";return;}
      if(tref==null)tref=p.t;
      hd[j].setAttribute("cx",X(p.t));hd[j].setAttribute("cy",Y(p.v,s.axis));hd[j].style.display="";
    });
    var xs=X(tref==null?t:tref);cur.setAttribute("x1",xs);cur.setAttribute("x2",xs);cur.style.display="";
  }
  function salirTodos(){SINC.forEach(function(o){o.salir();});}
  SINC.push({box:box,eco:eco,salir:salir});
  function mover(cx){
    var r=svg.getBoundingClientRect(),k=W/(r.width||W),f=((cx-r.left)*k-ml)/pw;f=f<0?0:(f>1?1:f);
    var t=t0+f*span,h="",tref=null;
    cfg.series.forEach(function(s,j){
      if(!s.pts.length){hd[j].style.display="none";return;}
      var p=cerca(s.pts,t);if(tref==null)tref=p.t;
      hd[j].setAttribute("cx",X(p.t));hd[j].setAttribute("cy",Y(p.v,s.axis));hd[j].style.display="";
      h+='<div><span style="font-family:inherit"><i style="background:'+(s.dash?'transparent;border-top:2px dashed var(--c'+s.c+');height:0;width:10px':'var(--c'+s.c+')')+'"></i>'+esc(s.short||s.n)+'</span><span>'+fmt(p.v,s.d)+' '+s.u+'</span></div>';
    });
    var enB=null;bandas.forEach(function(b){if(t>=b.t0&&t<=b.t1)enB=b;});
    if(tref==null&&!enB){salir();return;}
    if(enB&&(tref==null||tref<enB.t0||tref>enB.t1)){tref=t;h="";var j2;for(j2=0;j2<hd.length;j2++)hd[j2].style.display="none";}   // dentro de la franja no hay valores que mostrar
    var xs=X(tref);cur.setAttribute("x1",xs);cur.setAttribute("x2",xs);cur.style.display="";
    tt.innerHTML='<b>'+fh(tref)+'</b>'+h+(enB?'<span class="tsc">'+esc(bandaTxt(enB))+'</span>':'');tt.style.display="block";
    var px=xs/k,w=tt.offsetWidth||180;tt.style.left=(px+14+w>r.width?Math.max(0,px-14-w):px+14)+"px";
    box.setAttribute("data-hover","1");
    SINC.forEach(function(o){if(o.box!==box)o.eco(t);});
  }
  ov.addEventListener("mousemove",function(e){mover(e.clientX);});
  ov.addEventListener("mouseleave",salirTodos);
  ov.addEventListener("touchmove",function(e){if(e.touches[0])mover(e.touches[0].clientX);},{passive:true});
  ov.addEventListener("touchend",salirTodos);
  ov.addEventListener("mousedown",function(e){
    if(e.button!==0)return;
    var r=svg.getBoundingClientRect(),k=W/(r.width||W),x=(e.clientX-r.left)*k;
    DRAG={svg:svg,selr:selr,W:W,ml:ml,pw:pw,t0:t0,t1:t1,x0:x,x1:null};
    selr.setAttribute("x",x);selr.setAttribute("width",0);selr.style.display="";e.preventDefault();
  });
  ov.addEventListener("dblclick",function(){zoom=null;sigGraf="";graficos();});
  ov.addEventListener("wheel",function(e){
    if(!e.ctrlKey)return;e.preventDefault();
    var r=svg.getBoundingClientRect(),k=W/(r.width||W),f=Math.max(0,Math.min(1,((e.clientX-r.left)*k-ml)/pw)),c=t0+f*span,ns=span*(e.deltaY<0?0.7:1.43);
    setZoom(c-ns*f,c+ns*(1-f));
  },{passive:false});
}
var ultCfg=[],sigGraf="",grafId=0,animarGraf=true,SINC=[];
function renderCmpBar(){
  var b=el("cmpbar");
  if(!cmp){b.style.display="none";return;}
  b.style.display="";
  var act=datos.moviles.filter(function(m){return m.activa;});
  var html='<div class="row"><span class="rl">Móviles</span>'+act.map(function(m,i){return '<button type="button" class="selb" data-cm="'+esc(m.id)+'" aria-pressed="'+(!!cmpSel.m[m.id])+'"><i style="background:var(--c'+(i+1)+')"></i>'+esc(m.id)+'</button>';}).join("")+
    '<button type="button" class="btn ghost sm" data-call="m1">Todas</button><button type="button" class="btn ghost sm" data-call="m0">Ninguna</button></div>'+
    '<div class="row"><span class="rl">Variables</span>'+VARS.map(function(v){return '<button type="button" class="selb" data-cv="'+v.k+'" aria-pressed="'+(!!cmpSel.v[v.k])+'">'+esc(v.t)+'</button>';}).join("")+'</div>'+
    '<div class="row"><span class="rl">Fases (tensión)</span>'+FASES.map(function(f,i){return '<button type="button" class="selb" data-cf="'+f.k+'" aria-pressed="'+(!!cmpSel.f[["ab","bc","ca"][i]])+'">'+f.n+'</button>';}).join("")+'<span style="font-size:12px;color:var(--text3)">Trazo: VAB continuo · VBC rayado · VCA punteado</span></div>';
  if(b.getAttribute("data-h")!==html){b.innerHTML=html;b.setAttribute("data-h",html);}
}
function graficos(auto){
  var w=vent(),t0=w.t0,t1=w.t1,lim=el("chkLim").checked,cfgs=[];
  var m=datos.moviles.filter(function(x){return x.id===selected;})[0];
  var rv=function(a){return a;};
  if(!cmp&&!m){el("charts").innerHTML="";el("charts").style.minHeight="";el("gstat").style.display="none";return;}
  var verSc=el("chkSc").checked;
  var sig=[cmp,selected,t0,t1,lim,el("chkMk").checked,verSc,m?m.sinCom:0,datos.hist.length,datos.eventos.length,JSON.stringify(cmpSel),rango.auto,rango.h||24,zoom?1:0].join("|")+"|"+(datos.hist.length?datos.hist[datos.hist.length-1].fecha_hora:"");
  var hov=false;[].slice.call(document.querySelectorAll("#charts .cbox")).forEach(function(b){if(b.getAttribute("data-hover")==="1")hov=true;});
  if(auto&&sigGraf!==""&&(sig===sigGraf||hov||DRAG))return;   // sigGraf vacio = cambio pedido por el usuario: se redibuja siempre
  sigGraf=sig;
  // Mantiene el alto de la seccion mientras se reconstruye: al medir el ancho de cada grafico (clientWidth) el navegador
  // recalcula la pagina con los graficos vacios, la pagina se acorta y quien estaba al final saltaba a los graficos.
  var chs0=el("charts");if(chs0.offsetHeight)chs0.style.minHeight=chs0.offsetHeight+"px";
  renderCmpBar();
  if(cmp)el("gstat").style.display="none";
  var vacio=null;
  if(cmp){
    var act=datos.moviles.filter(function(x){return x.activa;}),src=filasPara(null);
    el("ctitle").textContent="Gráficos — comparación de móviles";
    if(src.cargando){el("charts").innerHTML='<div class="chart sk"><i></i><i></i></div><div class="chart sk"><i></i><i></i></div>';return;}
    var dm={};act.forEach(function(x){dm[x.id]=datosMovil(x,src.filas);});
    VARS.forEach(function(v){
      if(!cmpSel.v[v.k])return;
      var ser=[];
      act.forEach(function(x,i){
        if(!cmpSel.m[x.id])return;var d=dm[x.id];
        if(v.ph){FASES.forEach(function(f,fi){if(!cmpSel.f[["ab","bc","ca"][fi]])return;var arr=v.k==="v23"?(d.medido?d.v23[fi]:d.v23c[fi]):d.v69[fi];ser.push({n:x.id+" · "+f.n,short:x.id+" "+f.n,c:i+1,dash:f.dash,axis:"L",u:v.u,d:v.d,pts:enVentana(arr,t0,t1)});});}
        else ser.push({n:x.id,short:x.id,c:i+1,axis:"L",u:v.u,d:v.d,pts:enVentana(v.k==="iIn"?d.iIn:d.sIn,t0,t1)});
      });
      cfgs.push({title:(v.ph?v.t+" entre fases":v.t)+" ["+v.u+"]",t0:t0,t1:t1,lim:lim&&!!v.ax.lim,axes:{L:v.ax},series:ser.filter(function(s){return s.pts.length;}),sinSel:!ser.length});
    });
    vacio=rango.auto?null:(src.err?"No se pudo leer el histórico.":null);
    el("gstat").style.display="none";
  }else{
    el("ctitle").textContent="Gráficos — "+m.id+" · "+m.parron;
    var s1=filasPara(m.id);
    if(s1.cargando){el("charts").innerHTML='<div class="chart sk"><i></i><i></i></div><div class="chart sk"><i></i><i></i></div>';return;}
    var d1=datosMovil(m,s1.filas),mk=marcasDe(m,t0,t1),con23=d1.medido||d1.calc,a23=d1.medido?d1.v23:d1.v23c,bd=verSc?d1.bandas:[];
    estadoGraf(m,d1,t0,t1);
    var FC=[{c:1,w:3},{c:2,w:2.2,dash:"8 4"},{c:4,w:1.8,dash:"2 3"}];   // VAB, VBC y VCA: color y grosor distintos para distinguirlas aunque se superpongan
    var fases=function(arr,nivel){return FASES.map(function(f,i){return {n:f.n,short:nivel+" "+f.n,c:FC[i].c,w:FC[i].w,dash:FC[i].dash,axis:"L",u:"kV",d:2,pts:enVentana(arr[i],t0,t1)};}).filter(function(s){return s.pts.length;});};
    if(con23)cfgs.push({title:"Tensi\u00f3n lado 23 kV"+(d1.calc?" (calculada)":"")+" \u00b7 entre fases [kV]",t0:t0,t1:t1,lim:lim,marks:mk,bands:bd,axes:{L:{title:"kV",minSpan:.4,lim:[21.85,24.15]}},series:fases(a23,"23 kV")});
    cfgs.push({title:"Tensi\u00f3n barra 6,9 kV \u00b7 entre fases [kV]",t0:t0,t1:t1,lim:lim,marks:mk,bands:bd,axes:{L:{title:"kV",minSpan:.1,lim:[6.555,7.245]}},series:fases(d1.v69,"6,9 kV")});
    var serI=m.reles.map(function(r,i){return {n:etqDe(r)+(r.interruptor===(m.main&&m.main.interruptor)?" (23 kV)":""),short:etqDe(r),c:(i%7)+1,axis:"L",u:"A",d:1,pts:enVentana(d1.cur[r.interruptor]||[],t0,t1)};}).filter(function(s){return s.pts.length;});
    cfgs.push({title:"Corrientes [A]",t0:t0,t1:t1,lim:false,marks:mk,bands:bd,axes:{L:{title:"A",zero:true,minSpan:1}},series:serI,full:con23});
    vacio=s1.err?"No se pudo leer el histórico (¿el programa lector está actualizado?).":(!d1.lecturas?(m.activa?"Sin lecturas de "+m.id+" en esta ventana de tiempo.":m.id+" aún no está integrada: no hay lecturas registradas."):(rango.auto?null:"Sin lecturas en el rango seleccionado."));
  }
  var chs=el("charts");
  chs.innerHTML=cfgs.map(function(c,i){return '<div class="chart'+(c.full?" full":"")+'"><h3>'+esc(c.title)+'</h3><div class="cbox" id="cb'+i+'"></div><div class="cleg" id="cl'+i+'"></div></div>';}).join("")||'<div class="notif" style="grid-column:1/-1"><div><b>Sin variables</b><span>Seleccione al menos una variable.</span></div></div>';
  SINC=[];
  cfgs.forEach(function(c,i){
    var hayB=(c.bands||[]).some(function(b){return b.t1>=t0&&b.t0<=t1;});
    if(!c.series.length&&!hayB){el("cb"+i).innerHTML='<div class="empty">'+(c.sinSel?"Seleccione al menos una móvil.":esc(vacio||"Aún no hay lecturas en esta ventana de tiempo."))+'</div>';return;}
    dibujar(el("cb"+i),el("cl"+i),null,c);
  });
  ultCfg=cfgs.filter(function(c){return c.series.length;});
  chs.style.minHeight="";   // ya dibujados: la seccion vuelve a su alto natural
  // Entrada animada solo cuando el usuario cambia de movil, de pestana o de rango; nunca en el refresco automatico
  if(animarGraf){animarGraf=false;chs.classList.remove("entra");void chs.offsetWidth;chs.classList.add("entra");clearTimeout(entraT);entraT=setTimeout(function(){chs.classList.remove("entra");},1500);}
  el("zlab").textContent=(zoom?"Zoom: ":"Vista completa: ")+fh(t0)+" – "+fh(t1);
  ["zrst","zout","zl","zr"].forEach(function(id){el(id).disabled=!zoom;});
}
var entraT=null;
/* Franja de estado sobre los graficos: a que hora se perdio la comunicacion (hora probable del corte de energia) y los cortes de la ventana */
function estadoGraf(m,d1,t0,t1){
  var g=el("gstat"),bs=d1.bandas.filter(function(b){return b.tipo==="sc"&&b.t1>=t0&&b.t0<=t1;});
  if(m.activa&&!m.sinCom&&!bs.length){g.style.display="none";return;}
  var h=IC_COM+'<div>';
  if(!m.activa)h+='<b>'+esc(m.id)+' no está integrada al lector</b><span>'+(m.estado==="pendiente"?"Integración en curso.":"La base de datos la marca «sin comunicación», por lo que el programa lector no la consulta.")+' Se muestran las lecturas que existan en el historial.</span>';
  else if(m.sinCom)h+='<b>'+esc(m.id)+' sin comunicación'+(m.ultCom?' desde '+fh(m.ultCom)+' (hace '+haceTxt(ahoraMs()-m.ultCom.getTime())+')':'')+'</b><span>Los gráficos muestran lo registrado hasta ese momento. Si la móvil no tiene respaldo y sus relés se apagaron, esa es la hora probable del corte de energía.</span>';
  else h+='<b>'+esc(m.id)+' tuvo períodos sin comunicación en esta ventana</b><span>Hoy comunica con normalidad. Los cortes están marcados con una franja ámbar en cada gráfico.</span>';
  if(bs.length)h+='<ul>'+bs.slice(-6).map(function(b){return '<li><i></i>'+fh(b.t0)+' → '+(b.vigente?'continúa':(b.abierta?'fin de los datos':fh(b.t1)))+' · '+durTxt(b.t1-b.t0)+'</li>';}).join("")+'</ul>';
  ponerHtml(g,h+'</div>');
  g.style.display="";
}
function puntoTab(m){
  if(m.sinCom)return '<i class="td n" title="Sin comunicación"></i>';
  if(!m.activa)return '<i class="td '+(m.estado==="pendiente"?"p":"n")+'"></i>';
  return (alertasSinAck(m).length||perdSinAck(m))?'<i class="td r"></i>':'';
}
function renderTabs(){
  // Todas las moviles se pueden abrir, tambien las que estan sin comunicacion: el grafico muestra hasta que hora hubo datos
  var h='<button class="tab'+(cmp?" on":"")+'" aria-pressed="'+cmp+'" data-cmp="1" type="button">Comparar</button>'+
    datos.moviles.map(function(m){return '<button class="tab'+(!cmp&&m.id===selected?" on":"")+'" aria-pressed="'+(!cmp&&m.id===selected)+'" data-id="'+esc(m.id)+'" type="button">'+puntoTab(m)+esc(m.id)+'</button>';}).join("");
  var t=el("tabs");if(t.getAttribute("data-h")!==h){t.innerHTML=h;t.setAttribute("data-h",h);}
}

/* ====================== Rango de fechas ====================== */
var TIPO_FH=(function(){try{var i=document.createElement("input");i.type="datetime-local";return i.type==="datetime-local"?"datetime-local":"text";}catch(e){return "text";}})();
function fhInput(d){return d.getFullYear()+"-"+p2(d.getMonth()+1)+"-"+p2(d.getDate())+"T"+p2(d.getHours())+":"+p2(d.getMinutes());}
function valoresRango(){
  var t1=rango.auto?ahoraMs():rango.t1,t0=rango.auto?t1-(rango.h||24)*3600000:rango.t0;
  el("fd").value=fhInput(new Date(t0));el("fh").value=fhInput(new Date(t1));
  var act=rango.auto?(rango.h||24):(rango.chip||0);
  [].slice.call(el("rchips").children).forEach(function(b){b.className="tab"+(+b.getAttribute("data-rg")===act?" on":"");});
}
el("rchips").addEventListener("click",function(e){
  var b=e.target.closest?e.target.closest("[data-rg]"):null;if(!b)return;
  var h=+b.getAttribute("data-rg"),t1=ahoraMs();
  if(h<=24)rango={t0:null,t1:null,auto:true,h:h,cache:{}};
  else{
    if(cmp&&h>336){h=336;toast("En la comparación el máximo es 14 días: se muestran los últimos 14.");}
    rango={t0:t1-h*3600000,t1:t1,auto:false,chip:+b.getAttribute("data-rg"),cache:{}};
  }
  zoom=null;valoresRango();sigGraf="";animarGraf=true;graficos();
});
el("rgo").onclick=function(){
  var a=new Date(el("fd").value),b=new Date(el("fh").value);
  if(isNaN(a.getTime())||isNaN(b.getTime())||b.getTime()<=a.getTime()){toast("Fecha u hora no válida: 'Hasta' debe ser posterior a 'Desde'.",true);return;}
  var max=cmp?14:62;
  if(b.getTime()-a.getTime()>max*86400000){a=new Date(b.getTime()-max*86400000);toast("Máximo "+max+" días por consulta"+(cmp?" en la comparación":"")+": se ajustó el inicio.");}
  rango={t0:a.getTime(),t1:b.getTime(),auto:false,cache:{}};zoom=null;valoresRango();sigGraf="";animarGraf=true;graficos();
};
el("zrst").onclick=function(){zoom=null;sigGraf="";graficos();};
el("zin").onclick=function(){var w=vent(),c=(w.t0+w.t1)/2,s=(w.t1-w.t0)*0.35;setZoom(c-s,c+s);};
el("zout").onclick=function(){var w=vent(),c=(w.t0+w.t1)/2,s=(w.t1-w.t0)*1.0;setZoom(c-s,c+s);};
el("zl").onclick=function(){var w=vent(),d=(w.t1-w.t0)*0.25;if(zoom)setZoom(w.t0-d,w.t1-d);};
el("zr").onclick=function(){var w=vent(),d=(w.t1-w.t0)*0.25;if(zoom)setZoom(w.t0+d,w.t1+d);};

/* ====================== Actualizar lecturas ====================== */
var leyendo=false,ultManual=0;
function setBusy(on,txt){
  ["refreshH","krefresh"].forEach(function(id){var b=el(id);b.classList.toggle("busy",on);b.disabled=on;});
  el("refreshlb").textContent=el("krefreshlb").textContent=txt||"Actualizar lecturas";
}
function finLectura(){leyendo=false;setBusy(false);}
function leerAhora(){
  if(leyendo)return;
  if(ahoraMs()-ultManual<10000){toast("Espere unos segundos entre lecturas para no sobrecargar los relés.",true);return;}
  leyendo=true;ultManual=ahoraMs();setBusy(true,"Solicitando lectura…");
  var u0=datos.estado&&datos.estado.ultima;
  post("/api/leer","x=1",function(st){
    if(st===429){toast("Espere unos segundos entre lecturas para no sobrecargar los relés.",true);finLectura();return;}
    if(st!==200){toast(st===404||st===405||st===501?"El programa lector está desactualizado y no admite la lectura manual. Ciérrelo e inícielo de nuevo.":"No se pudo solicitar la lectura (código "+st+").",true);finLectura();return;}
    setBusy(true,"Leyendo relés…");
    var intentos=0;
    (function sondeo(){
      get("/api/estado",function(e,t){
        var es=null;try{es=e?null:JSON.parse(t);}catch(x){}
        intentos++;
        if(es&&es.ultima!==u0&&!es.leyendo){finLectura();cargar(function(){toast("Lecturas actualizadas a las "+hhmmss(new Date())+" (tensiones y corrientes de todos los relés).");});return;}
        if(intentos>90){finLectura();toast("La lectura tarda más de lo normal. Los datos se actualizarán cuando termine.",true);return;}
        setTimeout(sondeo,1000);
      });
    })();
  });
}
el("refreshH").onclick=el("krefresh").onclick=leerAhora;

/* ====================== Carga y eventos ====================== */
function setLive(cls,txt){var l=el("live");l.className="tag "+cls;l.innerHTML='<span class="dot" style="background:currentColor;margin-right:6px;width:6px;height:6px"></span>'+esc(txt);}
function get(url,cb,ms){
  if(DEMO)return window.SIRO_DEMO.get(url,cb);
  var x=new XMLHttpRequest(),hecho=false;
  function fin(e){if(hecho)return;hecho=true;cb(e,x.responseText);}
  x.open("GET",url+(url.indexOf("?")<0?"?":"&")+"_="+ahoraMs(),true);
  if(ms)x.timeout=ms;   // sin limite, una consulta colgada dejaba el dashboard esperando para siempre
  x.onreadystatechange=function(){if(x.readyState===4)fin(x.status===200?null:new Error(url));};
  x.ontimeout=function(){fin(new Error(url));};
  x.send();
}
/* Carga de datos. Dos mejoras respecto de la v7:
   - no se apilan consultas: si el lector esta ocupado (lectura completa en curso) se espera a que responda la anterior;
   - el historial de 24 h (el archivo mas pesado) se vuelve a pedir solo cuando hay una lectura completa nueva, no cada 5 s. */
var cargaEn=0,cargaFin=[],cargaOtra=false,histC={txt:null,ult:null,t:0};
function cargar(fin){
  if(fin)cargaFin.push(fin);
  if(cargaEn&&ahoraMs()-cargaEn<40000){if(fin)cargaOtra=true;return;}
  cargaEn=ahoraMs();
  var res={},pend=5,fallo=false;
  function terminar(){
    cargaEn=0;
    if(cargaOtra){cargaOtra=false;cargar();return;}   // alguien pidio datos frescos mientras se cargaba
    var fs=cargaFin;cargaFin=[];fs.forEach(function(f){f();});
  }
  function listo(){
    var b=el("banner");
    if(fallo){
      fallosSeg++;caida=fallosSeg>=3;
      setLive("red","SIN CONEXIÓN");
      b.style.display="";b.className="notif err"+(caida?" big":"");
      b.innerHTML=IC_ERR+'<div><b>'+(caida?"Sin conexión con el programa lector":"No hay conexión con el programa lector")+'</b><span>'+(caida?"desde hace unos "+(fallosSeg*5)+" s. Los datos mostrados NO están actualizados. ":"")+'Verifique que la ventana del programa lector siga abierta en este PC.</span></div>';
      terminar();return;
    }
    fallosSeg=0;caida=false;
    datos.bd=parseCsv(res.bd);
    if(res.hist!==histPrev){histPrev=res.hist;datos.hist=parseCsv(res.hist);histVer++;}   // el historial se analiza solo cuando cambia
    datos.estados=parseCsv(res.estados||"");datos.eventos=parseCsv(res.eventos||"");cargarAcks(res.acks);
    try{datos.estado=res.estado?JSON.parse(res.estado):null;}catch(e){datos.estado=null;}
    construir();render();
    if(ahoraMs()>avisoHasta)b.style.display="none";
    var u=datos.estado&&fechaDe(datos.estado.ultima),p=datos.estado&&fechaDe(datos.estado.proxima);
    el("ult").textContent=u?ddmm(u)+"-"+u.getFullYear()+" "+hhmm(u):"—";
    el("prox").textContent=p?hhmm(p):"—";
    var cada=(datos.estado&&num(datos.estado.cada))||15;
    // En Azure: edad real del dato (hora de la sala vs hora actual), no el tiempo desde que llego a la nube. Con OneDrive de por medio hay minutos de demora normal.
    var nube=!!(datos.estado&&datos.estado.nube),rh=nube?(num(datos.estado.edad_dato_s!=null?datos.estado.edad_dato_s:datos.estado.recibido_hace)||0)*1000:0;
    document.body.classList.toggle("ro",!!(datos.estado&&datos.estado.solo_lectura));   // en Azure solo se consulta: sin reconocer ni lectura manual
    if(nube&&datos.estado.carga_manual)setLive("blue","CARGA MANUAL · DATOS DE LAS "+hhmm(fechaDe(datos.estado.ahora)||new Date()));
    else if(nube&&rh>1500000)setLive("red","SIN ENVÍO DESDE LA SALA · ÚLTIMO DATO HACE "+durTxt(rh).toUpperCase());
    else if(nube&&rh>720000)setLive("yellow","ENVÍO RETRASADO · ÚLTIMO DATO HACE "+haceTxt(rh));
    else if(nube)setLive("green","EN LÍNEA · DATO DE HACE "+haceTxt(rh));
    else if(u&&ahoraMs()-u.getTime()>cada*2.5*60000)setLive("yellow","DATOS DESACTUALIZADOS");else setLive("green","EN LÍNEA · RED OT");
    var dm=el("demo");
    if(DEMO){setLive("yellow","DEMOSTRACIÓN · LECTURAS DE EJEMPLO");dm.style.display="";ponerHtml(dm,IC_INFO+'<div><b>Demostración</b><span>Vista con lecturas reales de ejemplo, con las fechas desplazadas al momento actual. Los datos reales se ven al abrir el dashboard desde el programa lector (http://localhost:8080).</span></div>');}
    else dm.style.display="none";
    terminar();
  }
  function fase2(){
    if(--pend>0)return;
    if(fallo){listo();return;}
    var ult=null;try{ult=res.estado?JSON.parse(res.estado).ultima:null;}catch(e){}
    if(!DEMO&&histC.txt!=null&&ult&&ult===histC.ult&&ahoraMs()-histC.t<120000){res.hist=histC.txt;listo();return;}
    get("/api/historial",function(e,t){if(e)fallo=true;else histC={txt:t,ult:ult,t:ahoraMs()};res.hist=t;listo();},30000);
  }
  get("/api/bd",function(e,t){if(e)fallo=true;res.bd=t;fase2();},12000);
  get("/api/estado",function(e,t){res.estado=e?null:t;fase2();},12000);
  get("/api/estados",function(e,t){res.estados=e?"":t;fase2();},12000);
  get("/api/eventos",function(e,t){res.eventos=e?"":t;fase2();},12000);
  get("/api/reconocimientos",function(e,t){res.acks=e?"":t;fase2();},12000);
}
/* Desplazamiento suave a una seccion (descuenta la cabecera fija) */
function irA(id){
  var s=el(id);if(!s)return;
  var y=s.getBoundingClientRect().top+(window.pageYOffset||document.documentElement.scrollTop||0)-78;
  try{window.scrollTo({top:y,behavior:"smooth"});}catch(e){window.scrollTo(0,y);}
}
/* Lleva a la tarjeta de la Sala 12 y la destaca un momento (atajo 8 y boton «Ver Sala 12») */
function irSala(){
  var n=document.querySelector("#grid .se.sala");if(!n)return;
  if(!kioskOn){var y=n.getBoundingClientRect().top+(window.pageYOffset||0)-90;try{window.scrollTo({top:y,behavior:"smooth"});}catch(e){window.scrollTo(0,y);}}
  n.classList.remove("flash");void n.offsetWidth;n.classList.add("flash");setTimeout(function(){n.classList.remove("flash");},1700);
  try{n.focus({preventScroll:true});}catch(e){n.focus();}
}
function verGraficos(id){cerrarDw(true);selected=id;cmp=false;zoom=null;sigGraf="";animarGraf=true;render();irA("sec-graf");}

/* ====================== Linea de tiempo de 24 h ====================== */
function eventosDe(m){
  var deSala={};
  if(datos.sala)datos.sala.reles.forEach(function(r){if(SALA_INC.indexOf(r.interruptor)>=0||movilesDe(r.alimenta).indexOf(m.id)>=0)deSala[r.interruptor]=1;});
  return datos.eventos.filter(function(e){return e.movil===m.id||(e.movil===SALA_ID&&deSala[e.interruptor]);});
}
function renderTl(){
  var box=el("tl");if(!box)return;
  var w=ventQ(),t0=w.t0,t1=w.t1,sp=t1-t0,hueco=huecoMs(),cada=((datos.estado&&num(datos.estado.cada))||15)*60000,W=1000,H=20;
  function X(t){return Math.max(0,Math.min(W,(t-t0)/sp*W));}
  function rect(cls,a,b,tit){var x0=X(a),x1=Math.max(X(b),x0+1.5);return '<rect class="'+cls+'" x="'+x0.toFixed(1)+'" y="0" width="'+(x1-x0).toFixed(1)+'" height="'+H+'"><title>'+esc(tit)+'</title></rect>';}
  var rows=datos.moviles.map(function(m){
    var s='<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" aria-hidden="true"><rect class="tb" x="0" y="0" width="'+W+'" height="'+H+'"/>',res='<span class="dim">'+(m.estado==="pendiente"?"pendiente de integrar":"sin comunicación")+'</span>';
    if(m.activa){
      var d=serieDe(m),est={},segs=[],seg=null,tSin=0,tSc=0,nSc=0,vig=null;
      d.v23[0].forEach(function(p){est[p.t]=p.v>=0.8*23;});
      d.v69[0].forEach(function(p){est[p.t]=p.v>=0.8*6.9;});   // la barra de 6,9 kV es la que alimenta la carga
      var ts=d.g.tss.map(function(x){var f=fechaDe(x);return f?f.getTime():0;});
      ts.forEach(function(t,i){
        var st=est[t],fin=(i+1<ts.length&&ts[i+1]-t<=hueco)?ts[i+1]:Math.min(t+cada,t1);
        if(st===undefined){seg=null;return;}
        if(seg&&seg.st===st&&Math.abs(seg.t1-t)<1000)seg.t1=fin;else{seg={st:st,t0:t,t1:fin};segs.push(seg);}
      });
      segs.forEach(function(g){if(g.t1<t0)return;var a=Math.max(g.t0,t0);if(!g.st)tSin+=g.t1-a;s+=rect(g.st?"te":"to",a,g.t1,(g.st?"Energizada":"Sin tensión")+": "+fh(a)+" a "+fh(g.t1)+" · "+durTxt(g.t1-a));});
      d.bandas.forEach(function(b){
        var b1=b.vigente?t1:b.t1;if(b1<t0||b.t0>t1)return;
        s+=rect(b.tipo==="sc"?"ts":"tg",Math.max(b.t0,t0),b1,bandaTxt(b));
        if(b.tipo==="sc"){nSc++;tSc+=Math.min(b.vigente?ahoraMs():b.t1,t1)-Math.max(b.t0,t0);if(b.vigente)vig=b;}
      });
      eventosDe(m).forEach(function(e){
        var f=fechaDe(e.fecha_hora);if(!f||e.a!=="ABIERTO"||f.getTime()<t0||f.getTime()>t1)return;
        var x=X(f.getTime());s+='<path class="tm" d="M'+(x-4).toFixed(1)+' 0L'+(x+4).toFixed(1)+' 0L'+x.toFixed(1)+' 8Z"><title>'+esc((e.movil===SALA_ID?"Sala 12 · ":"")+(datos.etq[e.movil+"|"+e.interruptor]||e.interruptor)+" abierto · "+fh(f))+'</title></path>';
      });
      res=vig?'<span class="p">sin com. desde '+hhmm(new Date(vig.t0))+'</span>':(nSc?'<span class="p">'+nSc+(nSc===1?" corte":" cortes")+' · '+durTxt(tSc)+'</span>':(tSin>0?'<span>sin tensión '+durTxt(tSin)+'</span>':'<span class="dim">sin novedad</span>'));
    }
    return '<button type="button" class="tlr'+(m.id===selected?" on":"")+'" data-dw="'+esc(m.id)+'" title="Abrir el detalle de '+esc(m.id)+'"><span class="tln">'+esc(m.id)+'</span><span class="tlb">'+s+'</svg></span><span class="tlx">'+res+'</span></button>';
  }).join("");
  var ax="",i;for(i=0;i<=6;i++){var tt=t0+sp*i/6;ax+='<span style="left:'+(i/6*100).toFixed(2)+'%">'+hhmm(new Date(tt))+'</span>';}
  ponerHtml(box,rows+'<div class="tlr tla"><span class="tln"></span><span class="tlb">'+ax+'</span><span class="tlx"></span></div>');
}
el("tl").addEventListener("click",function(e){var b=e.target.closest?e.target.closest("[data-dw]"):null;if(b)abrirDw(b.getAttribute("data-dw"));});

/* ====================== Panel lateral de detalle ====================== */
var dwId=null,dwT=null;
function redibujarTras(){clearTimeout(dwT);dwT=setTimeout(function(){sigGraf="";graficos();},340);}   // el ancho de los graficos cambia al abrir o cerrar el panel
function abrirDw(id){
  var nuevo=!dwId;dwId=id;selected=id;cmp=false;zoom=null;sigGraf="";animarGraf=true;
  var d=el("drawer");d.classList.add("on");d.setAttribute("aria-hidden","false");document.body.classList.add("dw");
  render();el("dwin").scrollTop=0;if(nuevo)redibujarTras();
  setTimeout(function(){var b=el("dwin").querySelector("[data-dwx]");if(b)b.focus();},60);   // el foco entra al panel
}
function cerrarDw(sinRedibujo){
  if(!dwId)return;var de=dwId;dwId=null;
  var d=el("drawer");d.classList.remove("on");d.setAttribute("aria-hidden","true");document.body.classList.remove("dw");
  if(!sinRedibujo){redibujarTras();var c=document.querySelector('#grid .se[data-id="'+de+'"]');if(c){try{c.focus({preventScroll:true});}catch(e){c.focus();}}}   // el foco vuelve a la tarjeta
}
function tendencia(tit,pts,u,dec,bandas,w,c,minSpan,ult){
  var en=pts.filter(function(p){return p.t>=w.t0&&p.t<=w.t1;});
  if(!en.length)return "";
  var mn=Infinity,mx=-Infinity;en.forEach(function(p){if(p.v<mn)mn=p.v;if(p.v>mx)mx=p.v;});
  return '<div class="trd"><div class="trh"><span>'+tit+'</span><b class="num">'+(ult?'<em>último dato '+hhmm(new Date(en[en.length-1].t))+' · </em>':'')+fmt(en[en.length-1].v,dec)+' <em>'+u+'</em></b></div>'+spark([{pts:pts,c:c}],bandas,w.t0,w.t1,400,56,minSpan)+
    '<div class="trf num"><span>mín '+fmt(mn,dec)+'</span><span>'+hhmm(new Date(w.t0))+' – '+hhmm(new Date(w.t1))+'</span><span>máx '+fmt(mx,dec)+'</span></div></div>';
}
function renderDw(){
  if(!dwId)return;
  var m=datos.moviles.filter(function(x){return x.id===dwId;})[0];
  if(!m){cerrarDw();return;}
  var w=ventQ(),h='<div class="dwh '+estCls(m)+'"><div><b>'+esc(m.id)+'</b><span>'+esc(m.parron)+(m.tapPos?' · TAP '+esc(m.tapPos):'')+'</span></div><button type="button" class="btn ghost sm" data-dwx="1" aria-label="Cerrar el detalle" title="Cerrar (Esc)">Cerrar &#10005;</button></div>';
  h+='<div class="dwt">'+(m.activa?(m.sinCom&&!m.perdida?tag("dash","Sin comunicación"):'<span>23 kV '+chip(m.e23)+'</span><span>6,9 kV '+chip(m.e69)+'</span>'):tag("dash",m.estado==="pendiente"?"Pendiente de integrar":"Sin comunicación"))+
    (alertasSinAck(m).length?tag("red",alertasSinAck(m).length+" alarma(s) sin reconocer"):"")+'</div>';
  alertasSinAck(m).forEach(function(r){h+=notaAlerta(m,r);});
  if(m.perdida&&!mantOn())h+='<div class="note'+(perdSinAck(m)?" err":"")+'"><div class="nt"><b>Pérdida de suministro 23 kV</b><span>'+(m.perdida.barra?'Barra de 23 kV de la Sala 12 sin tensión':'Alimentador '+esc(m.perdida.q)+' de la Sala 12 sin tensión')+(m.perdida.desde?' · desde '+cuando(m.perdida.desde):'')+'</span></div></div>';
  if(m.sinCom)h+=notaSinCom(m);
  if(m.activa){
    var d=serieDe(m);
    h+='<h4>Unifilar</h4><div class="uv">'+unifilarSvg(m)+'</div>';
    var u=m.sinCom,tr=(d.medido?tendencia("Tensión 23 kV (VAB)",d.v23[0],"kV",2,d.bandas,w,1,0.4,u):"")+tendencia("Tensión barra 6,9 kV (VAB)",d.v69[0],"kV",2,d.bandas,w,1,0.2,u)+tendencia("Corriente de entrada",d.iIn,"A",1,d.bandas,w,2,2,u)+tendencia("Potencia aparente",d.sIn,"kVA",0,d.bandas,w,3,20,u);
    h+='<h4>Tendencia · últimas 24 h</h4>'+(tr||'<p class="dwv">Sin lecturas en las últimas 24 h.</p>');
  }
  h+='<h4>Interruptores y relés</h4><table class="dwtb"><thead><tr><th>Interruptor</th><th>Relé · nivel</th><th>Estado</th><th class="num">Corriente</th></tr></thead><tbody>'+m.reles.map(function(r){
    var e=r.est?r.est.toLowerCase():(m.activa?"sin com.":"—");
    return '<tr><td><b>'+esc(etqDe(r))+'</b></td><td class="dim">'+esc(r.modelo||"")+' · '+esc(r.nivel||"")+'</td><td class="'+(sinAckDe(m,r)?"a":(r.est==="CERRADO"?"c":""))+'">'+e+'</td><td class="num">'+(r.iMed!=null&&r.com?fmt(r.iMed,1)+" A":"—")+'</td></tr>';
  }).join("")+'</tbody></table>';
  var ev=eventosDe(m).sort(function(a,b){return a.fecha_hora<b.fecha_hora?1:-1;}).slice(0,6);
  h+='<h4>Últimas maniobras</h4>'+(ev.length?'<ul class="dwe">'+ev.map(function(e){var f=fechaDe(e.fecha_hora);return '<li><span class="num">'+(f?fh(f):esc(e.fecha_hora))+'</span><span>'+esc((e.movil===SALA_ID?"Sala 12 · ":"")+(datos.etq[e.movil+"|"+e.interruptor]||e.interruptor))+'</span>'+tag("gray",esc(e.a.toLowerCase()),true)+'</li>';}).join("")+'</ul>':'<p class="dwv">Sin maniobras en los últimos 7 días.</p>');
  h+='<div class="dwf"><button type="button" class="btn" data-graf="'+esc(m.id)+'">Abrir gráficos completos'+IC_GRAF+'</button><span>Zoom, comparación, rangos de hasta 62 días y exportación.</span></div>';
  ponerHtml(el("dwin"),h);
}
el("drawer").addEventListener("click",function(e){
  var t=e.target,c=function(s){return t.closest?t.closest(s):null;},ak=c("[data-ack]"),gf=c("[data-graf]");
  if(c("[data-dwx]")){cerrarDw();return;}
  if(ak){reconocer(ak.getAttribute("data-ack"));return;}
  if(gf)verGraficos(gf.getAttribute("data-graf"));
});
/* Foco visible solo cuando se navega con el teclado (Chrome 74 no tiene :focus-visible) */
document.addEventListener("keydown",function(e){if(e.key==="Tab")document.body.classList.add("kbd");});
document.addEventListener("mousedown",function(){document.body.classList.remove("kbd");});
/* Atajos de teclado (no actuan mientras se escribe en un campo) */
document.addEventListener("keydown",function(e){
  var t=e.target,tn=t&&t.tagName,k=e.key;
  if(el("dlg")){   // con un dialogo abierto: Esc cancela y Tab no sale de el
    if(k==="Escape"){e.preventDefault();cerrarDlg();}
    else if(k==="Tab"){var bs=[].slice.call(el("dlg").querySelectorAll("button")),i=bs.indexOf(document.activeElement);e.preventDefault();bs[(i+(e.shiftKey?-1:1)+bs.length)%bs.length].focus();}
    return;
  }
  if(e.ctrlKey||e.metaKey||e.altKey||tn==="INPUT"||tn==="SELECT"||tn==="TEXTAREA")return;
  if((k==="Enter"||k===" ")&&t&&t.classList&&t.classList.contains("se")){   // tarjeta con el foco: abre su detalle
    e.preventDefault();var id=t.getAttribute("data-id");if(id&&!kioskOn)abrirDw(id);else if(!id)irSala();return;
  }
  if(k==="Escape"){if(!kioskOn&&dwId)cerrarDw();return;}
  if(k==="8"||k==="s"||k==="S"){irSala();return;}
  if(k>="1"&&k<="9"){var id="SEM "+k;if(!kioskOn&&datos.moviles.some(function(m){return m.id===id;}))abrirDw(id);return;}
  if(k==="g"||k==="G"){if(!kioskOn)irA("sec-graf");}
  else if(k==="p"||k==="P")setKiosk(!kioskOn);
  else if(k==="t"||k==="T")el("tema").onclick();
});
el("grid").addEventListener("click",function(e){
  var t=e.target,fl=t.closest?t.closest("[data-flip]"):null,ak=t.closest?t.closest("[data-ack]"):null,gf=t.closest?t.closest("[data-graf]"):null;
  if(t.closest&&t.closest("[data-gosala]")){irSala();return;}
  if(ak){reconocer(ak.getAttribute("data-ack"));return;}
  if(gf){verGraficos(gf.getAttribute("data-graf"));return;}
  if(fl){var id=fl.getAttribute("data-flip");volt[id]=!volt[id];render();return;}
  var c=t.closest?t.closest("[data-id]"):null;
  // Cualquier movil se puede seleccionar, tambien sin comunicacion: su grafico muestra a que hora dejo de haber datos
  if(c){var m=datos.moviles.filter(function(x){return x.id===c.getAttribute("data-id");})[0];if(!m)return;
    if(!kioskOn){abrirDw(m.id);return;}
    if(selected!==m.id||cmp){selected=m.id;cmp=false;zoom=null;sigGraf="";animarGraf=true;render();}}
});
el("tabs").addEventListener("click",function(e){
  var b=e.target.closest?e.target.closest(".tab"):null;if(!b||b.disabled)return;
  if(b.getAttribute("data-cmp")){cmp=!cmp;}else{selected=b.getAttribute("data-id");cmp=false;}
  zoom=null;sigGraf="";animarGraf=true;render();
});
el("cmpbar").addEventListener("click",function(e){
  var t=e.target.closest?e.target.closest("button"):null;if(!t)return;
  var cm=t.getAttribute("data-cm"),cv=t.getAttribute("data-cv"),ca=t.getAttribute("data-call"),cf=t.getAttribute("data-cf");
  if(cf)cmpSel.f[{vab:"ab",vbc:"bc",vca:"ca"}[cf]]=!cmpSel.f[{vab:"ab",vbc:"bc",vca:"ca"}[cf]];
  else if(cm)cmpSel.m[cm]=!cmpSel.m[cm];
  else if(cv)cmpSel.v[cv]=!cmpSel.v[cv];
  else if(ca){datos.moviles.forEach(function(m){if(m.activa)cmpSel.m[m.id]=(ca==="m1");});}
  else return;
  sigGraf="";graficos();
});
["fTarj","chkAl"].forEach(function(i){el(i).addEventListener("change",render);});
["fMov","fAcc"].forEach(function(i){el(i).addEventListener("change",renderEventos);});
el("fAl").addEventListener("change",renderAlarmas);
["chkMk","chkLim","chkSc"].forEach(function(i){el(i).addEventListener("change",function(){sigGraf="";graficos();});});
(function(){var tm=null;window.addEventListener("resize",function(){clearTimeout(tm);tm=setTimeout(function(){sigGraf="";graficos();},150);});})();
el("legalbtn").onclick=function(){var t=el("legaltxt"),ab=t.hasAttribute("hidden");if(ab)t.removeAttribute("hidden");else t.setAttribute("hidden","");this.setAttribute("aria-expanded",ab?"true":"false");this.textContent=ab?"Ocultar aviso legal":"Aviso legal";};
/* Navegacion por secciones: desplazamiento suave y seccion activa segun la posicion */
(function(){
  var nav=el("snav");if(!nav)return;
  var as=[].slice.call(nav.querySelectorAll("a")),pend=false;
  nav.addEventListener("click",function(e){var a=e.target.closest?e.target.closest("a"):null;if(!a)return;e.preventDefault();irA(a.getAttribute("href").substr(1));});
  function marcar(){
    pend=false;var act=as[0],i;
    for(i=0;i<as.length;i++){var s=el(as[i].getAttribute("href").substr(1));if(s&&s.getBoundingClientRect().top<=140)act=as[i];}
    for(i=0;i<as.length;i++){var on=as[i]===act;if(as[i].classList.contains("on")!==on)as[i].classList.toggle("on",on);}
  }
  window.addEventListener("scroll",function(){if(pend)return;pend=true;if(window.requestAnimationFrame)window.requestAnimationFrame(marcar);else setTimeout(marcar,50);},{passive:true});
})();
setTema(temaActual());valoresRango();
if(location.hash==="#pantalla")setKiosk(true);   // el enlace http://localhost:8080/#pantalla abre directo el modo pantalla
cargar();setInterval(cargar,REFRESCO_MS);
})();
