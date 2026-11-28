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
var WEB_VERSION = "10.2", WEB_FECHA = "16-11-2026";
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
/* Tension de barra (web v10.0): con comunicacion intermitente un rele puede responder 0 kV mientras los demas de la misma
   barra miden tension normal (SEM 6, 14-11 y 16-11-2026). Ese 0 no es real: se descartan los valores bajo la mitad del
   mayor de la misma lectura. Si todos marcan 0 (corte real), se conservan. */
function promBarra(a){var mx=Math.max.apply(null,a),b=a.filter(function(v){return v>=mx*0.5;});return prom(b.length?b:a);}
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
  var cadaEst=cadaEstado();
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
    var deStmg=esStmg(m.id);
    m.alertas=m.reles.filter(function(r){   // el 52-01 de la Sala 12 alarma en la vista STMG, no en el Loop Mina
      if(!r.alerta)return false;
      if(deStmg)return alarmaStmg(m.id,r.interruptor);
      return !(m.id===SALA_ID&&SALA_STMG.indexOf(r.interruptor)>=0);
    });
    m.activa=m.estado==="activo";
    var rv=m.id===SALA_ID?m.reles.filter(function(r){return SALA_STMG.indexOf(r.interruptor)<0;}):m.reles;   // el 52-01 es de la vista STMG
    m.okCount=rv.filter(function(r){return r.ok;}).length;
    m.comCount=rv.filter(function(r){return r.com;}).length;
    m.comunica=m.activa&&m.comCount>0;
    m.sinCom=m.activa&&m.comCount===0;   // activa en la BD pero ningun rele responde (por ejemplo, la movil quedo sin energia y sin respaldo)
    m.ultCom=null;rv.forEach(function(r){if(r.ultCom&&(!m.ultCom||r.ultCom.getTime()>m.ultCom.getTime()))m.ultCom=r.ultCom;});
    var ts=rv.map(function(r){return r.last?r.last.fecha_hora:"";}).sort().pop();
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
    m.v69=bus.length?promBarra(bus):null;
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
  datos.byId=byId;
  datos.moviles=moviles.filter(function(m){return m.id!==SALA_ID&&!esStmg(m.id);});   // las estaciones del STMG van en su propia vista
  datos.sala=sala?construirSala(sala):null;
  // Alarmas de la vista STMG: sus estaciones y, aparte, el 52-01 de la Sala 12 (item propio, marcado stmg)
  datos.stmgItems=moviles.filter(function(m){return esStmg(m.id);}).map(function(m){m.stmg=true;return m;});
  if(sala)datos.stmgItems.push({id:SALA_ID,stmg:true,activa:sala.activa,comunica:sala.comunica,reles:sala.reles,
    alertas:sala.reles.filter(function(r){return r.alerta&&alarmaStmg(SALA_ID,r.interruptor);})});
  // Perdida de suministro: la movil que cuelga de un alimentador de la Sala 12 que queda sin tension
  if(datos.sala){
    datos.sala.fd.forEach(function(f){
      if(f.en!==false)return;
      // Solo cuentan las alarmas que causan ESTA perdida (el alimentador y, con la barra sin tension, los incoming):
      // una alarma sin reconocer de otro alimentador no debe dejar en rojo a una movil cuya perdida ya se reconocio
      var barra=datos.sala.bus===false,causa=[f.r].concat(barra?datos.sala.inc.map(function(x){return x.r;}):[]);
      var pend=causa.some(function(r){return !!r&&r.alerta&&!acks[claveAlarma(datos.sala,r)];}),arriba=[];
      // Sin alimentacion desde el STMG: tambien cuentan las alarmas de la ruta aguas arriba (Sala 1 52-02/52-18 y J02 a J05 de TP2 y TP1)
      if(barra&&datos.sala.sinFeed)datos.stmgItems.forEach(function(it){
        var ru=RUTA_ARRIBA[it.id];
        if(ru)(it.alertas||[]).forEach(function(r){if(ru.indexOf(r.interruptor)<0)return;arriba.push(r);if(!acks[claveAlarma(it,r)])pend=true;});
      });
      var desde=f.r&&f.est==="ABIERTO"?f.r.desde:null;
      if(barra)datos.sala.inc.map(function(x){return x.r;}).concat(arriba).forEach(function(r){if(r&&r.desde&&(!desde||r.desde.getTime()>desde.getTime()))desde=r.desde;});
      movilesDe(f.dest).forEach(function(id){
        var m=byId[id];
        if(!m||m.id===SALA_ID||!m.activa)return;
        m.perdida={q:f.q,desde:desde,sinAck:pend,barra:barra,stmg:barra&&datos.sala.sinFeed};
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
/* ====================== Alimentación desde la Sala 1 ======================
   La energía entra por la Sala 1 y baja: Sala 1 52-02 / 52-18 -> TP2 -> TP1 -> Sala 12 -> (EM por el 52-01 y Loop Mina por
   los alimentadores). Si se abren el 52-02 y el 52-18, todo el STMG y la mina quedan sin energía.
   Cada tramo vale true (energizado), false (sin tensión) o null (sin dato). Solo un tramo CONFIRMADO sin tensión corta la
   propagación: sin dato aguas arriba (relés pendientes o sin comunicación) mandan los interruptores, como antes.
   La barra de la Sala 1 es el origen: se toma energizada (aguas arriba no se supervisa). */
function cerDe(x){return x?(x.est==="CERRADO"?true:(x.est==="ABIERTO"?false:null)):null;}   // true cerrado, false abierto, null sin dato
function releDe(m,q){return m?m.reles.filter(function(x){return x.interruptor===q;})[0]||null:null;}
function cerQ(id,q){   // estado leído de un interruptor de cualquier estacion (null si no esta activo o no comunica)
  var r=releDe((datos.byId||{})[id],q);
  return r&&r.activo&&r.com?cerDe(r):null;
}
function aguasAbajo(orig,cer){return (orig===false||cer===false)?false:(cer===true?true:null);}
function barraDe(lls){   // lls: [[tramo que llega, interruptor de llegada], ...]
  var v=lls.map(function(l){return aguasAbajo(l[0],l[1]);});
  return v.some(function(x){return x===true;})?true:((v.length&&v.every(function(x){return x===false;}))?false:null);
}
function alimentacion(){
  var A={s1:true};
  A.cabS1=[aguasAbajo(true,cerQ("Sala 1","52-02")),aguasAbajo(true,cerQ("Sala 1","52-18"))];
  A.tp2=barraDe([[A.cabS1[0],cerQ("TP2","J02")],[A.cabS1[1],cerQ("TP2","J03")]]);
  A.cabTP2=[aguasAbajo(A.tp2,cerQ("TP2","J04")),aguasAbajo(A.tp2,cerQ("TP2","J05"))];
  A.tp1=barraDe([[A.cabTP2[0],cerQ("TP1","J02")],[A.cabTP2[1],cerQ("TP1","J03")]]);
  A.cabTP1=[aguasAbajo(A.tp1,cerQ("TP1","J04")),aguasAbajo(A.tp1,cerQ("TP1","J05"))];
  A.s12=barraDe([[A.cabTP1[0],cerQ(SALA_ID,"52-03")],[A.cabTP1[1],cerQ(SALA_ID,"52-05")]]);
  A.cab01=aguasAbajo(A.s12,cerQ(SALA_ID,"52-01"));
  A.em=barraDe([[A.cab01,cerQ("EM","J02")]]);
  return A;
}
function construirSala(m){
  function rel(q){return releDe(m,q);}
  var cer=cerDe;
  var S={id:SALA_ID,parron:"Topología general · 23 kV",reles:m.reles,alertas:m.alertas,activa:m.activa,comunica:m.comunica};
  S.inc=SALA_INC.map(function(q){var r=rel(q);return {q:q,r:r,est:r?r.est:null,iv:r?r.iMed:null,mod:r?(r.modelo||""):"L90"};});
  var a=cer(S.inc[0].r),b=cer(S.inc[1].r);
  // El acoplador no tiene rele: se considera siempre cerrado (barra unica). La barra se energiza si una llegada cierra y
  // su cable desde TP1 tiene tension (ver alimentacion()); sinFeed = sin tension por falta de alimentacion aguas arriba
  S.busInc=(a===true||b===true)?true:((a===false&&b===false)?false:null);
  S.alim=alimentacion();
  S.bus=S.alim.s12;
  S.feed=S.alim.cabTP1;
  S.sinFeed=S.bus===false&&S.busInc!==false;
  S.fd=SALA_FD.map(function(q){
    var r=rel(q),c=cer(r),en=(c===false||S.bus===false)?false:((c===true&&S.bus===true)?true:null);
    return {q:q,r:r,est:r?r.est:null,en:en,iv:r?r.iMed:null,dest:r?(r.alimenta||""):""};
  });
  var vs=S.inc.concat(S.fd).map(function(x){return x.r?x.r.vMed:null;}).filter(function(v){return v!=null;});
  S.v=vs.length?Math.max.apply(null,vs):null;   // la mayor lectura: un alimentador abierto lee 0 V y no debe bajar el promedio
  S.e23=S.bus;
  return S;
}

/* ====================== STMG: unilineal interconectado (solo estados de interruptores) ======================
   Dos circuitos en paralelo (el k-esimo interruptor de salida de una estacion llega al k-esimo de llegada de la siguiente):
     A: Sala 1 52-02 -> TP2 J02 / J04 -> TP1 J02 / J04 -> Sala 12 52-03
     B: Sala 1 52-18 -> TP2 J03 / J05 -> TP1 J03 / J05 -> Sala 12 52-05
     Sala 12 52-01 -> EM J02 (Estacion Motriz)
   TP2, TP1 y EM: seccion 1 (J01 a J06) -> J07 seccionador (CI11 "89B-J7" del 850 de J08/J09; sin dato se toma cerrado) -> J08 y J09 en PARALELO
   (J09 normalmente cerrado; J08 respaldo normalmente abierto, se cierra si falla J09) -> seccion 2 (motores J10 a J13 y puesta a tierra J14).
   Sala 12: barra 1 (52-01, 52-03) -> acoplador 52-04 (sin rele: cerrado) -> barra 2 (52-05 a 52-10).
   Confirmado con los unilineales as built 1001-04-ID-CI-006-0125/0123/0121-E-DW-00001 (TP2, TP1 y EM).
   En la base SUMELEC las celdas J se llaman 52-E1 a 52-E14 (Jnn = 52-Enn). Cada estacion toma sus reles de
   BD_Moviles.csv (columna movil = bd, columna interruptor = el nombre de la lista). Un interruptor sin fila «activo» se
   dibuja «pendiente de integrar». mod = rele segun el inventario (se reemplaza por el de la BD). */
function celdasSTMG(est){   // est: "TP2", "TP1" o "EM". Relés: J02 a J06 L90; J01 y J08 a J14 850 (J08 y J09 comparten un 850, que también trae el estado de J07)
  var em=est==="EM";
  return [{q:"J01",f:"SS/AA",t:"aux",mod:"850"},
    {q:"J02",f:em?"Llegada desde Sala 12":"Llegada 52-02",t:"lleg",mod:"L90"},
    {q:"J03",f:em?"Reserva":"Llegada 52-18",t:em?"libre":"lleg",mod:"L90"},
    {q:"J04",f:em?"Reserva":"Salida 52-02",t:em?"libre":"sal",mod:"L90"},
    {q:"J05",f:em?"Reserva":"Salida 52-18",t:em?"libre":"sal",mod:"L90"},
    {q:"J06",f:em?"Reserva":(est==="TP1"?"Hotel Mina AUX":"Reserva"),t:est==="TP1"?"sal":"libre",mod:"L90"},
    {q:"J07",f:"Seccionador",t:"secc",mod:"850"},
    {q:"J08",f:"Respaldo · NA",t:"acop",mod:"850"},{q:"J09",f:"Normal · NC",t:"acop",mod:"850"},
    {q:"J10",f:"Motor 1",t:"motor",mod:"850"},{q:"J11",f:"Motor 2",t:"motor",mod:"850"},{q:"J12",f:"Motor 3",t:"motor",mod:"850"},
    est==="TP2"?{q:"J13",f:"Reserva",t:"libre",mod:"850"}:{q:"J13",f:"Motor 4",t:"motor",mod:"850"},
    {q:"J14",f:"Puesta a tierra",t:"tierra",mod:"850"}];
}
var CELDAS_S12=[{q:"52-01",f:"EM · Chancador 2",t:"sal",mod:"760"},{q:"52-03",f:"Llegada 1",t:"lleg",mod:"L90"},{q:"52-05",f:"Llegada 2",t:"lleg",mod:"L90"},
  {q:"52-06",f:"Fondo Mina · SEM 1 y 3",t:"sal",mod:"760"},{q:"52-07",f:"Por definir",t:"sal",mod:"760"},{q:"52-08",f:"Por definir",t:"sal",mod:"760"},
  {q:"52-09",f:"SEM 7",t:"sal",mod:"760"},{q:"52-10",f:"Loop SEM 2, 5 y 6",t:"sal",mod:"760"}];
var STMG_RUTA=[
  {id:"Sala 1",nombre:"Sala 1",rol:"Origen",bd:"Sala 1",entra:[],sale:["52-02","52-18"]},
  {id:"TP2",nombre:"TP2",rol:"Estación de paso · correa CV 007",bd:"TP2",entra:["J02","J03"],sale:["J04","J05"],celdas:celdasSTMG("TP2")},
  {id:"TP1",nombre:"TP1",rol:"Estación de paso · correa CV 006",bd:"TP1",entra:["J02","J03"],sale:["J04","J05"],celdas:celdasSTMG("TP1")},
  {id:"Sala 12",nombre:"Sala 12",rol:"Barra 23 kV · acoplador 52-04",bd:SALA_ID,entra:SALA_INC,sale:["52-01"],celdas:CELDAS_S12},
  {id:"EM",nombre:"EM",rol:"Estación Motriz · correa CV 005",bd:"EM",entra:["J02"],sale:[],celdas:celdasSTMG("EM")}
];
function esStmg(id){return STMG_RUTA.some(function(e){return e.bd&&e.bd!==SALA_ID&&e.bd===id;});}
var SALA_STMG=["52-01"];   // interruptores de la Sala 12 que pertenecen a la vista STMG (el 52-01 alimenta EM)
function esEvStmg(e){return esStmg(e.movil)||(e.movil===SALA_ID&&SALA_STMG.indexOf(e.interruptor)>=0);}
/* Interruptores del STMG que generan alarma al salir de su posicion normal (desde la web v10.0): TODOS los de cada
   estacion (llegadas, salidas, acopladores J08/J09, motores, SS/AA, Hotel Mina, reservas, J07 y J14), ademas de
   la ruta de la Sala 1. La posicion normal es la de BD_Moviles.csv (por ejemplo, J08 y J14 normalmente abiertos). */
var STMG_ALARMA={},RUTA_ARRIBA={};   // se derivan de STMG_RUTA: todas las celdas y la ruta de cada estacion
STMG_RUTA.forEach(function(e,i){
  if(e.bd===SALA_ID)return;   // en la Sala 12 solo el 52-01 es del STMG (SALA_STMG); sus incoming alarman en el Loop Mina
  var todas=e.entra.concat(e.sale);
  (e.celdas||[]).forEach(function(c){if(todas.indexOf(c.q)<0)todas.push(c.q);});
  STMG_ALARMA[e.bd]=todas;
  if(i<STMG_RUTA.map(function(x){return x.bd;}).indexOf(SALA_ID))RUTA_ARRIBA[e.bd]=e.entra.concat(e.sale);   // Sala 1, TP2 y TP1
});
STMG_ALARMA[SALA_ID]=SALA_STMG;
function alarmaStmg(id,q){var l=STMG_ALARMA[id];return !!l&&l.indexOf(q)>=0;}
var vista="loop";
try{if(localStorage.getItem("siro_vista")==="stmg")vista="stmg";}catch(e){}
function setVista(v){
  vista=v==="stmg"?"stmg":"loop";
  try{localStorage.setItem("siro_vista",vista);}catch(e){}
  document.body.classList.toggle("v-stmg",vista==="stmg");
  [].slice.call(document.querySelectorAll("#vtabs .vt")).forEach(function(b){var on=b.getAttribute("data-vista")===vista;b.classList.toggle("on",on);b.setAttribute("aria-selected",on?"true":"false");});
  el("h1t").textContent=vista==="stmg"?"STMG":"Loop Mina";
  el("h1s").textContent=vista==="stmg"?"Sala 1 · TP2 · TP1 · Sala 12 · EM · estados de interruptores en solo lectura":"SEM 1 a SEM 7 y Sala 12 · supervisión en solo lectura";
  if(vista!=="stmg")sigGraf="";
  el("kvistalb").textContent=vista==="stmg"?"Ver Loop Mina":"Ver STMG";
  if(datos.stmgItems)render();   // con datos: redibuja la vista elegida (KPIs y barra del modo pantalla de esa vista)
}
function stmgEstaciones(){
  var by=datos.byId||{};
  return STMG_RUTA.map(function(e){
    var src=e.bd?by[e.bd]:null,reles=src?src.reles:[],cfg={};
    (e.celdas||[]).forEach(function(c){cfg[c.q]=c;});
    var memo={};
    function it(q){
      if(memo[q])return memo[q];
      var r=reles.filter(function(x){return x.interruptor===q;})[0]||null,c=cfg[q]||{};
      return memo[q]={q:q,etq:r?nomKv(r.etiqueta||q):q,f:c.f||"",t:c.t||"",r:r,pend:!r||!r.activo,est:r&&r.activo&&r.com?r.est:null,mod:r&&r.modelo?r.modelo:(c.mod||""),
        al:!!r&&r.activo&&alarmaStmg(e.bd,q)&&sinAckDe({id:e.bd},r)};   // alarma sin reconocer (solo los interruptores de STMG_ALARMA)
    }
    var celdas=(e.celdas||[]).map(function(c){return it(c.q);});
    return {e:e,ent:e.entra.map(it),sal:e.sale.map(it),celdas:celdas,todos:celdas.length?celdas:e.sale.map(it)};   // todos: cada interruptor una vez
  });
}
function stmgEst(x){return x.pend?"pendiente":(x.est?x.est.toLowerCase():"sin com.");}
function stmgBcls(x){if(x.pend)return "ub p";if(!x.est)return "ub n";return (x.est==="CERRADO"?"ub c":"ub o")+(x.al?" al":"");}
function stmgEcls(x){return "ax"+(x&&x.al?" al":"");}   // texto del estado: rojo si el interruptor tiene una alarma sin reconocer
function stmgLn(x1,y1,x2,y2,c){return '<line class="ul'+(c?" "+c:"")+'" x1="'+(+x1).toFixed(1)+'" y1="'+y1+'" x2="'+(+x2).toFixed(1)+'" y2="'+y2+'"/>';}
var stmgCer=cerDe;
function stmgTit(x){return esc(x.q+(x.f?" · "+x.f:"")+(/^J\d\d$/.test(x.q)?" (52-E"+(+x.q.substr(1))+")":"")+" · "+(x.pend?"pendiente de integrar":(x.est?x.est.toLowerCase():"sin comunicación")));}
/* Barras de TP2, TP1 o EM: la seccion 1 viene de alimentacion() (llegada cerrada con su cable energizado desde la Sala 1);
   J07 (850 de J08/J09) se toma cerrado salvo que se lea abierto; la seccion 2 se energiza si ademas cierra J08 o J09 (en paralelo) */
function stmgBarras(st,izq){
  var sc=st.celdas.filter(function(c){return c.t==="secc";})[0],scAb=!!sc&&stmgCer(sc)===false;
  var nodo=izq===false||scAb?false:(izq===true?true:null);
  var ac=st.celdas.filter(function(c){return c.t==="acop";}),der=null;
  if(nodo===false)der=false;
  else if(nodo===true&&ac.some(function(c){return stmgCer(c)===true;}))der=true;
  else if(ac.length&&ac.every(function(c){return stmgCer(c)===false;}))der=false;
  return {izq:izq,nodo:nodo,der:der};
}
function stmgBc(b){return b===true?"e":(b===false?"":"p");}
/* Unilineal interconectado del STMG (un solo SVG). Cada estacion es una barra; las llegadas entran por arriba y el
   resto de las celdas cuelga abajo. Los cables de salida bajan por un canal y entran a la estacion siguiente:
   Sala 1 -> TP2 -> TP1 -> Sala 12 (centrada) -> EM. La energizacion de cada barra sale de alimentacion() (la energia
   baja desde la Sala 1); los tramos se pintan teal si el interruptor de origen esta cerrado y su barra energizada,
   gris punteado si falta el dato (pendiente de integrar). */
function stmgDiagrama(L){
  var W=1660,H=984,S=datos.sala,s='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Unilineal del STMG: Sala 1, TP2, TP1, Sala 12 y EM">';
  var by={};L.forEach(function(st){by[st.e.id]=st;});
  var S1=by["Sala 1"],T2=by["TP2"],T1=by["TP1"],SD=by["Sala 12"],EM=by["EM"];
  var Y={S1:58,TP2:206,TP1:416,S12:626,EM:846};   // separacion compacta: el unilineal completo entra en la pantalla de sala
  function X(q){var n=+q.substr(1);return n<=6?200+(n-1)*92:(n===7?752:(n<=9?842:960+(n-10)*92));}
  var B0=150,B1=1366,XJ={sc:752,a:812,p:842,b:872};   // barras de TP2, TP1 y EM; seccionador y ramas en paralelo
  var XS={"52-01":390,"52-03":490,"52-04":580,"52-05":670,"52-06":760,"52-07":850,"52-08":940,"52-09":1030,"52-10":1120},XS0=340,XS1=1170;
  function busCls(b){return "bus "+stmgBc(b);}
  function lin(it,bus){return it.pend?"p":((stmgCer(it)===true&&bus===true)?"e":"");}   // tramo aguas abajo de un interruptor
  function rect(it,x,y,w){w=w||16;var h=it.al?'<rect class="uh" x="'+(x-w/2-6)+'" y="'+(y-w/2-6)+'" width="'+(w+12)+'" height="'+(w+12)+'" rx="3"/>':'';   // marco rojo: alarma sin reconocer
    return h+'<rect class="'+stmgBcls(it)+'" x="'+(x-w/2)+'" y="'+(y-w/2)+'" width="'+w+'" height="'+w+'"><title>'+stmgTit(it)+(it.al?esc(" · ALARMA sin reconocer"):"")+'</title></rect>';}
  function txt(x,y,t,cls,anc,fs){return '<text class="'+cls+'" x="'+x+'" y="'+y+'"'+(fs?' font-size="'+fs+'"':'')+(anc?' text-anchor="'+anc+'"':'')+'>'+esc(t)+'</text>';}
  function etq(it,x,y,lado){   // nombre, funcion y estado al lado del interruptor ("i" a la izquierda, "d" a la derecha)
    var a=lado==="i"?"end":"start",xx=lado==="i"?x-14:x+14;
    return txt(xx,y-4,it.etq,"tg",a,13)+(it.f?txt(xx,y+9,it.f,"ax",a,10.5):"")+txt(xx,y+(it.f?22:9),(it.mod?it.mod+" · ":"")+stmgEst(it),stmgEcls(it),a,10);
  }
  function titulo(x,yb,nom,sub){   // columna de titulos: nombre a la altura de la barra y rol debajo
    var p=String(sub||"").split(" · ");
    return txt(x,yb+7,nom,"tg st","",22)+p.map(function(t,i){return txt(x,yb+25+i*14,t,"ax","",11);}).join("");
  }
  /* celda que cuelga de la barra: interruptor, simbolo de la carga y etiquetas debajo */
  function abajo(c,x,yb,bus){
    var eb=lin(c,bus),y1=yb+34,y2=yb+62,o=stmgLn(x,yb,x,y1-8,stmgBc(bus))+rect(c,x,y1);
    if(c.t!=="libre")o+=stmgLn(x,y1+8,x,y2,eb);
    if(c.t==="sal")o+='<path class="ld'+(eb==="e"?" e":"")+'" d="M'+(x-5)+' '+y2+'H'+(x+5)+'L'+x+' '+(y2+8)+'Z"/>';
    else if(c.t==="motor")o+='<circle class="ld'+(eb==="e"?" e":"")+'" cx="'+x+'" cy="'+(y2+9)+'" r="9"/>'+txt(x,y2+13,"M","ax","middle",10);
    else if(c.t==="tierra")o+='<path class="ld" d="M'+(x-8)+' '+y2+'H'+(x+8)+'M'+(x-5)+' '+(y2+4)+'H'+(x+5)+'M'+(x-2)+' '+(y2+8)+'H'+(x+2)+'"/>';
    else if(c.t==="aux")o+='<circle class="ld'+(eb==="e"?" e":"")+'" cx="'+x+'" cy="'+(y2+5)+'" r="5"/><circle class="ld'+(eb==="e"?" e":"")+'" cx="'+x+'" cy="'+(y2+12)+'" r="5"/>';
    return o+txt(x,y2+38,c.etq,"tg","middle",13)+txt(x,y2+51,c.f,"ax","middle",10.5)+txt(x,y2+64,(c.mod?c.mod+" · ":"")+stmgEst(c),stmgEcls(c),"middle",10);
  }
  /* salida que sigue por un cable hacia otra estacion: solo el interruptor y sus etiquetas a la derecha */
  function salida(c,x,yb,bus){return stmgLn(x,yb,x,yb+26,stmgBc(bus))+rect(c,x,yb+34)+etq(c,x,yb+40,"d");}
  /* TP2, TP1 o EM */
  function estacion(st,yb,izq){
    var b=stmgBarras(st,izq),o="",sc=st.celdas.filter(function(c){return c.t==="secc";})[0],ac=st.celdas.filter(function(c){return c.t==="acop";});
    o+=stmgLn(B0,yb,XJ.sc-12,yb,busCls(b.izq));
    // J07 seccionador en la barra (dos bornes y la cuchilla: horizontal si esta cerrado o sin dato, levantada si se lee abierto)
    var scAb=!!sc&&stmgCer(sc)===false,cs=stmgBc(b.nodo),ci=stmgBc(b.izq);
    if(sc&&sc.al)o+='<rect class="uh" x="'+(XJ.sc-19)+'" y="'+(yb-19)+'" width="38" height="30" rx="3"/>';   // marco rojo: alarma sin reconocer
    o+='<g><title>'+(sc?stmgTit(sc):esc("J07 · seccionador"))+(sc&&sc.pend?esc(" (sin dato: se toma cerrado)"):"")+'</title><circle class="ld'+(ci==="e"?" e":"")+'" cx="'+(XJ.sc-10)+'" cy="'+yb+'" r="3"/><circle class="ld'+(cs==="e"?" e":"")+'" cx="'+(XJ.sc+10)+'" cy="'+yb+'" r="3"/>'+(scAb?stmgLn(XJ.sc-7,yb,XJ.sc+5,yb-11,ci):stmgLn(XJ.sc-7,yb,XJ.sc+7,yb-1,cs))+'</g>';
    o+=txt(XJ.sc,yb-14,"J07","tg","middle",12)+txt(XJ.sc,yb+20,"seccionador","ax","middle",10)+txt(XJ.sc,yb+32,(sc&&sc.mod?sc.mod+" · ":"")+(sc?stmgEst(sc):"sin dato"),"ax","middle",10);
    // J08 y J09 en paralelo entre el seccionador y la seccion 2
    o+=stmgLn(XJ.sc+13,yb,XJ.a,yb,busCls(b.nodo))+stmgLn(XJ.a,yb-22,XJ.a,yb+22,busCls(b.nodo))+stmgLn(XJ.b,yb-22,XJ.b,yb+22,busCls(b.der))+stmgLn(XJ.b,yb,B1,yb,busCls(b.der));
    ac.forEach(function(c,k){
      var y=k?yb+22:yb-22,cr=lin(c,b.nodo);
      o+=stmgLn(XJ.a,y,XJ.p-9,y,stmgBc(b.nodo))+rect(c,XJ.p,y,16)+stmgLn(XJ.p+9,y,XJ.b,y,cr);
      var nm=c.q+" · "+(k?"NC":"NA");
      o+=k?txt(XJ.p,y+24,nm,"tg","middle",12)+txt(XJ.p,y+36,stmgEst(c),stmgEcls(c),"middle",10):txt(XJ.p,y-26,nm,"tg","middle",12)+txt(XJ.p,y-14,stmgEst(c),stmgEcls(c),"middle",10);
    });
    o+=txt(B0+4,yb-8,"Sección 1","ax","",10)+txt(B1-4,yb-8,"Sección 2 · motores","ax","end",10);
    st.celdas.forEach(function(c){
      if(c.t==="acop"||c.t==="lleg"||c.t==="secc"||(c.t==="sal"&&(c.q==="J04"||c.q==="J05")))return;   // en la barra, arriba o con su cable
      o+=abajo(c,X(c.q),yb,+c.q.substr(1)>9?b.der:b.izq);
    });
    return {o:o,b:b};
  }
  function cel(st,q){return st.celdas.filter(function(c){return c.q===q;})[0];}
  /* llegada (arriba de la barra) alimentada por un cable de color cc */
  function llegada(it,x,yb,cc,lado,bus){
    var y=yb-38,eb=it.pend?"p":((stmgCer(it)===true&&(cc==="e"||bus===true))?"e":"");
    return stmgLn(x,y+8,x,yb,eb)+rect(it,x,y)+etq(it,x,y,lado);
  }
  /* cable ortogonal: baja desde (x1,y1) hasta yc, cruza a x2 y baja hasta y2 */
  function cable(x1,y1,yc,x2,y2,c){return '<path class="ul'+(c?" "+c:"")+'" d="M'+x1+' '+y1+'V'+yc+'H'+x2+'V'+y2+'" fill="none"/>';}

  var A=S&&S.alim?S.alim:alimentacion();
  var t2=estacion(T2,Y.TP2,A.tp2),t1=estacion(T1,Y.TP1,A.tp1),em=estacion(EM,Y.EM,A.em),sb=A.s12;
  /* ---- Sala 1 (origen, se toma energizada): barra corta y salidas 52-02 / 52-18 ---- */
  var s1bus=A.s1;
  s+=titulo(24,Y.S1,"Sala 1","Origen · línea 23 kV")+'<g><title>Sala 1 · barra de origen: se toma energizada (aguas arriba no se supervisa)</title>'+stmgLn(X("J02")-50,Y.S1,X("J03")+50,Y.S1,busCls(s1bus))+'</g>';
  S1.sal.forEach(function(it,k){
    var x=k?X("J03"):X("J02"),c=lin(it,s1bus);
    s+=stmgLn(x,Y.S1,x,Y.S1+26,stmgBc(s1bus))+rect(it,x,Y.S1+34)+etq(it,x,Y.S1+34,k?"d":"i")+stmgLn(x,Y.S1+42,x,Y.TP2-46,c);
    s+=llegada(cel(T2,k?"J03":"J02"),x,Y.TP2,c,k?"d":"i",t2.b.izq);
  });
  /* ---- TP2 y su salida a TP1 (J05 cruza mas abajo para no cortar el cable de J04) ---- */
  s+=titulo(24,Y.TP2,"TP2",T2.e.rol)+t2.o;
  [["J04","J02",Y.TP2+134],["J05","J03",Y.TP2+146]].forEach(function(p,k){
    var o=cel(T2,p[0]),c=lin(o,t2.b.izq);
    s+=salida(o,X(p[0]),Y.TP2,t2.b.izq)+cable(X(p[0]),Y.TP2+42,p[2],X(p[1]),Y.TP1-46,c)+llegada(cel(T1,p[1]),X(p[1]),Y.TP1,c,k?"d":"i",t1.b.izq);
  });
  /* ---- TP1 y su salida a la Sala 12 ---- */
  s+=titulo(24,Y.TP1,"TP1",T1.e.rol)+t1.o;
  [["J04","52-03",Y.TP1+134,"i"],["J05","52-05",Y.TP1+146,"d"]].forEach(function(p){
    var o=cel(T1,p[0]),c=lin(o,t1.b.izq);
    s+=salida(o,X(p[0]),Y.TP1,t1.b.izq)+cable(X(p[0]),Y.TP1+42,p[2],XS[p[1]],Y.S12-46,c)+llegada(cel(SD,p[1]),XS[p[1]],Y.S12,c,p[3],sb);
  });
  /* ---- Sala 12 (centrada): barra 1, acoplador 52-04, barra 2 ---- */
  s+=titulo(24,Y.S12,"Sala 12",SD.e.rol);
  s+=stmgLn(XS0,Y.S12,XS["52-04"]-10,Y.S12,busCls(sb))+stmgLn(XS["52-04"]+10,Y.S12,XS1,Y.S12,busCls(sb));
  s+='<rect class="ub c" x="'+(XS["52-04"]-9)+'" y="'+(Y.S12-9)+'" width="18" height="18"><title>52-04 · acoplador · sin relé: se muestra siempre cerrado</title></rect>';
  s+=txt(XS["52-04"],Y.S12-15,"52-04","tg","middle",12)+txt(XS["52-04"],Y.S12+24,"acoplador","ax","middle",10);
  s+=txt(XS0+4,Y.S12-8,"Barra 1","ax","",10)+txt(XS1-4,Y.S12-8,"Barra 2","ax","end",10);
  SD.celdas.forEach(function(c){if(c.t==="sal"&&c.q!=="52-01")s+=abajo(c,XS[c.q],Y.S12,sb);});
  var f1=cel(SD,"52-01"),cf=lin(f1,sb);
  s+=salida(f1,XS["52-01"],Y.S12,sb)+cable(XS["52-01"],Y.S12+42,Y.S12+150,X("J02"),Y.EM-46,cf)+llegada(cel(EM,"J02"),X("J02"),Y.EM,cf,"i",em.b.izq);
  /* ---- EM ---- */
  s+=titulo(24,Y.EM,"EM",EM.e.rol)+em.o;
  /* ---- resumen por estacion (a la derecha de cada barra) ---- */
  function fila(y,a,b,cl){return txt(1392,y,a,"ax","",11)+txt(1476,y,b,"tg"+(cl?" "+cl:""),"",13.5);}
  function filaBarra(y,b){return fila(y,"Barra",b===true?"energizada":(b===false?"sin tensión":"sin datos"),b===true?"on":"");}
  function resumen(st,b,y){
    var mot=st.celdas.filter(function(c){return c.t==="motor";}),con=mot.filter(function(c){return !c.pend&&c.est;}),on=mot.filter(function(c){return c.est==="CERRADO";});
    var ac=st.celdas.filter(function(c){return c.t==="acop";}),acTxt=ac.some(function(c){return c.pend;})?"pendiente":ac.map(function(c){return c.q+" "+stmgEst(c);}).join(" · ");
    return '<g class="srs">'+filaBarra(y-14,b.izq)+
      fila(y+6,"Motores",!con.length?"pendiente":(b.der===false?"sección 2 sin tensión":on.length+" de "+mot.length+" en servicio"))+fila(y+26,"J08 / J09",acTxt)+'</g>';
  }
  var al=SD.celdas.filter(function(c){return c.t==="sal";}),alOk=al.filter(function(c){return !c.pend&&c.est;}),alOn=al.filter(function(c){return c.est==="CERRADO";});
  var ll=SD.celdas.filter(function(c){return c.t==="lleg";}),llOn=ll.filter(function(c){return c.est==="CERRADO";});
  s+=resumen(T2,t2.b,Y.TP2)+resumen(T1,t1.b,Y.TP1)+resumen(EM,em.b,Y.EM);
  s+='<g class="srs">'+filaBarra(Y.S12-14,sb)+fila(Y.S12+6,"Llegadas",llOn.length+" de "+ll.length+" cerradas")+fila(Y.S12+26,"Alimentadores",alOk.length?alOn.length+" de "+al.length+" cerrados":"pendiente")+'</g>';
  return s+'</svg>';
}
/* Registro de maniobras del STMG (solo sus eventos; el Loop Mina tiene el suyo) */
function stmgRegistro(L){
  var info={};
  L.forEach(function(st){st.todos.forEach(function(c){info[st.e.bd+"|"+c.q]={est:st.e.nombre,f:c.f};});});
  var ev=(datos.eventosStmg||[]).slice().sort(function(a,b){return a.fecha_hora<b.fecha_hora?-1:1;}),fin=finesManiobras(ev);
  var rows=ev.slice().reverse().slice(0,200).map(function(e){
    var k=e.movil+"|"+e.interruptor,x=info[k]||{est:e.movil,f:""},nor=normalDe(e.movil,e.interruptor),d=fechaDe(e.fecha_hora),dur=durFuera(e,nor,fin);
    var f=fin[e.fecha_hora+"|"+k],fuera=e.a!==nor;
    // Alarma: solo los interruptores de STMG_ALARMA al salir de su posicion normal
    var alc='<span class="dim">—</span>';
    if(fuera&&alarmaStmg(e.movil,e.interruptor)){
      var ak=reconocimientoDe(e.movil,e.interruptor,e.fecha_hora);
      alc=ak?'Reconocida · '+esc(ak.por)+' · '+esc(ak.hora):(f?'<span class="dim">No reconocida</span>':'<b class="ale">Sin reconocer</b>');
    }
    return '<tr><td class="mono num">'+(d?fh(d):esc(e.fecha_hora))+aproxTag(e.movil,e.interruptor,e.fecha_hora)+'</td><td>'+esc(x.est)+'</td><td><b>'+esc(e.interruptor)+'</b>'+(x.f?' <span class="dim">'+esc(x.f)+'</span>':'')+'</td><td>'+cambioTxt(e.de,e.a)+'</td><td class="num">'+dur+'</td><td>'+alc+'</td></tr>';
  }).join("");
  var ce=cadaEstado();
  return '<div class="sechead stmgreg"><div><h2>Registro de maniobras · STMG</h2><span class="help">Solo Sala 1, TP2, TP1, EM y el 52-01 de la Sala 12 (las maniobras de las SEM están en Loop Mina). Hasta 7 días; consulta cada '+ce+' s. Todo interruptor que sale de su posición normal genera alarma (queda con un marco rojo hasta reconocerla).</span></div></div>'+
    '<div class="tablewrap h7 stmgtbl" tabindex="0" role="region" aria-label="Registro de maniobras del STMG"><table><thead><tr><th>Fecha y hora</th><th>Estación</th><th>Interruptor</th><th>Cambio</th><th>Tiempo fuera de su posición normal</th><th>Alarma</th></tr></thead><tbody>'+
    (rows||'<tr class="empty"><td colspan="6">Sin maniobras registradas en el STMG. Cada apertura o cierre de sus interruptores aparecerá aquí cuando sus relés estén integrados.</td></tr>')+'</tbody></table></div>';
}
function pintarStmg(){
  var c=el("stmg");if(!c||vista!=="stmg")return;
  var L=stmgEstaciones(),pend=L.filter(function(st){return st.celdas.length&&st.celdas.every(function(x){return x.pend;});}).map(function(st){return st.e.nombre;});
  var al=[];
  L.forEach(function(st){st.todos.forEach(function(x){if(x.al)al.push({h:notaAlerta({id:st.e.bd},x.r,st.e.nombre+" "+x.q+(x.f?" ("+x.f+")":""))});});});
  if(!el("stmgd")){c.innerHTML='<div id="stmgd"></div><div id="stmgr"></div>';}
  ponerHtml(el("stmgd"),(al.length?'<div class="stmgal" role="alert">'+al.map(function(a){return a.h;}).join("")+'</div>':'')+'<div class="se stmgc'+(al.length?" al nr":"")+'"><div class="uv">'+stmgDiagrama(L)+'</div>'+
    (pend.length?'<p class="sn">'+esc(pend.join(", "))+': relés cargados en BD_Moviles.csv como «pendiente». Verificar la entrada del 52a con el diagnóstico (-Movil "TP2", "TP1" o "EM") y cambiarlos a «activo».</p>':'')+'</div>');
  // el registro se reescribe solo si cambio y conserva el desplazamiento de su tabla (el texto «en curso» cambia cada minuto)
  var tw=c.querySelector(".stmgtbl"),top0=tw?tw.scrollTop:0;
  ponerHtml(el("stmgr"),stmgRegistro(L));
  tw=c.querySelector(".stmgtbl");if(tw&&tw.scrollTop!==top0)tw.scrollTop=top0;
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
function stmgItems(){return datos.stmgItems||[];}
function itemsVista(){return vista==="stmg"?stmgItems():todosItems();}   // «Reconocer todas» y la barra del modo pantalla actuan sobre la vista visible
function nSinAck(l){var n=0;l.forEach(function(m){n+=alertasSinAck(m).length;});return n;}
function itemsAck(clave){return clave==="*"?itemsVista():todosItems().concat(stmgItems());}   // el dialogo y el registro usan la misma lista
function coincideAck(clave,m,k){return clave==="*"||clave===k||(clave==="SALA"&&m.id===SALA_ID&&!m.stmg);}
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
  itemsAck(clave).forEach(function(m){alertasSinAck(m).forEach(function(r){
    var k=claveAlarma(m,r);if(coincideAck(clave,m,k))lista.push(descAlarma(m,r));
  });});
  if(!lista.length)return;
  dialogo({tit:lista.length===1?"¿Reconocer la alarma?":"¿Reconocer "+lista.length+" alarmas?",
    txt:"Queda registrado como reconocida por «Sala de control». Deja de mostrarse en las tarjetas y queda en Registro › Alarmas como reconocida.",
    items:lista,botones:[{t:"Cancelar",v:null,cls:"sec"},{t:lista.length===1?"Reconocer":"Reconocer "+lista.length,v:1,cls:"danger"}],
    cb:function(){reconocerYa(clave);}});
}
function reconocerYa(clave){
  var por="Sala de control",pendientes=[],ahora=new Date(),hora=ddmm(ahora)+" "+hhmmss(ahora);
  itemsAck(clave).forEach(function(m){(m.alertas||[]).forEach(function(r){
    var k=claveAlarma(m,r),propia=coincideAck(clave,m,k);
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
el("kvista").onclick=function(){setVista(vista==="stmg"?"loop":"stmg");};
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
  var fe=null;   // la Sala 12 no tiene interruptor principal: se usa la consulta rapida mas reciente de sus reles
  (m.main?[m.main]:(m.reles||[])).forEach(function(r){var f=r.fast&&fechaDe(r.fast.consulta);if(f&&(!fe||f.getTime()>fe.getTime()))fe=f;});
  return '<div class="age"><span class="dot" style="background:'+dot+'"></span>'+txt+(fe?" · estados hace "+haceTxt(ahora-fe.getTime()):" · sin estado rápido")+'</div>';
}
/* Texto de una perdida de suministro (tarjeta y detalle): conIncoming agrega «(incoming abiertos)» cuando corresponde */
function perdTxt(p,conIncoming){
  return (p.barra?(p.stmg?'Sin alimentación desde la Sala 1 (STMG): barra de 23 kV de la Sala 12 sin tensión':'Barra de 23 kV de la Sala 12 sin tensión'+(conIncoming?' (incoming abiertos)':'')):'Alimentador '+esc(p.q)+' de la Sala 12 sin tensión')+(p.desde?' · desde '+cuando(p.desde):'');
}
function notaAlerta(m,r,titulo){   // titulo: nombre propio (vista STMG); ahi la posicion normal se muestra siempre
  var nom=r.interruptor==="52-00"?"Interruptor":(r.interruptor==="52-01"?"General 6,9 kV":"Alimentador");
  var cu="desde "+cuando(r.desde)+(r.desde?" (hace "+haceTxt(ahoraMs()-r.desde.getTime())+")":"");
  if(r.fast&&iniDe(m.id,r.interruptor,r.fast.desde))cu="detectado al iniciar el lector a las "+cuando(r.desde)+" (ocurrió con el sistema apagado; hora real desconocida)";
  return '<div class="note err">'+IC_ERR+'<div class="nt"><b>'+esc(titulo||(nom+' '+etqDe(r)))+' '+esc((r.est||"").toLowerCase())+'</b><span>'+cu+(titulo||r.normal!=="CERRADO"?" · normal: "+esc(r.normal.toLowerCase()):"")+'</span></div><button type="button" class="btn danger sm" data-ack="'+esc(claveAlarma(m,r))+'">Reconocer</button></div>';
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
var histVer=0,histPrev=null,evPrev=null,serieC={ver:-1,m:{}};
function serieDe(m){
  if(serieC.ver!==histVer)serieC={ver:histVer,m:{}};
  var o=serieC.m[m.id]||(serieC.m[m.id]=datosMovil(m,datos.hist));
  o.bandas=bandasDe(o.g,m);
  return o;
}
/* Tension (web v10.1): en un corte real la tension cae a 0 kV y, si ese 0 entra en la escala, las curvas normales quedan
   aplastadas (SEM 6, 18-10-2026). Los puntos bajo la mitad del maximo de la ventana no definen la escala ni se unen con la
   linea: el tramo se marca con una franja gris «Sin tension». El cursor sigue mostrando el valor medido (0 kV). */
function umbralSt(series,t0,t1){var mx=-Infinity;series.forEach(function(s){s.pts.forEach(function(p){if(p.t>=t0&&p.t<=t1&&p.v>mx)mx=p.v;});});return mx>0?mx*0.5:null;}
function tramosSt(series,u,t0,t1){   // intervalos sin tension (unidos entre series), de la primera lectura baja a la siguiente con tension
  var l=[];
  if(u==null)return l;
  series.forEach(function(s){var ini=null,ult=null;s.pts.forEach(function(p){if(p.t<t0||p.t>t1)return;if(p.v<u){if(ini==null)ini=p.t;ult=p.t;}else if(ini!=null){l.push({t0:ini,t1:p.t});ini=null;}});if(ini!=null)l.push({t0:ini,t1:ult});});
  l.sort(function(a,b){return a.t0-b.t0;});
  var o=[];l.forEach(function(x){var u0=o[o.length-1];if(u0&&x.t0<=u0.t1)u0.t1=Math.max(u0.t1,x.t1);else o.push({t0:x.t0,t1:x.t1});});
  return o;
}
function ventQ(){var t1=Math.ceil(ahoraMs()/300000)*300000;return {t0:t1-86400000,t1:t1};}   // ventana de 24 h en pasos de 5 min: el dibujo no cambia en cada consulta
function spark(series,bandas,t0,t1,W,H,minSpan,tension){
  var mn=Infinity,mx=-Infinity,hueco=huecoMs(),sp=t1-t0,u=tension?umbralSt(series,t0,t1):null;
  function bajo(p){return u!=null&&p.v<u;}
  series.forEach(function(s){s.pts.forEach(function(p){if(p.t<t0||p.t>t1||bajo(p))return;if(p.v<mn)mn=p.v;if(p.v>mx)mx=p.v;});});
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
  tramosSt(series,u,t0,t1).forEach(function(b){var x0=X(b.t0);o+='<rect class="sv" x="'+x0.toFixed(1)+'" y="0" width="'+Math.max(X(b.t1)-x0,1.5).toFixed(1)+'" height="'+H+'"/>';});
  series.forEach(function(s){
    var d="",prev=null,brk=false;
    s.pts.forEach(function(p){if(p.t<t0||p.t>t1)return;if(bajo(p)){brk=true;return;}d+=((prev==null||brk||p.t-prev>hueco)?"M":"L")+X(p.t).toFixed(1)+" "+Y(p.v).toFixed(1);prev=p.t;brk=false;});
    if(d)o+='<path style="stroke:var(--c'+s.c+')" d="'+d+'"/>';
  });
  return o+'</svg>';
}
function ptsV(d){return d.v69[0].length?{pts:d.v69[0],t:"6,9 kV"}:{pts:(d.medido?d.v23[0]:[]),t:"23 kV"};}
function sparkDe(m){
  var d=serieDe(m),w=ventQ(),v=ptsV(d);
  if(!v.pts.length&&!d.bandas.length)return "";
  // sin rotulo sobre el grafico (ensuciaba la tarjeta): la explicacion queda en el title y la franja ambar en la leyenda general
  return '<div class="spkw" title="Tensión '+v.t+' (VAB) · últimas 24 h. La franja ámbar es un período sin comunicación.">'+spark([{pts:v.pts,c:1}],d.bandas,w.t0,w.t1,300,30,0.25,true)+'</div>';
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
  if(perd&&!mantOn()){
    var psa=perdSinAck(m);
    notas+='<div class="note '+(psa?"err":"")+'">'+(psa?IC_ERR:"")+'<div class="nt"><b>Pérdida de suministro 23 kV</b><span>'+perdTxt(perd,true)+'. La móvil no tiene tensión en 23 kV ni en 6,9 kV.'+(psa?(perd.stmg?' La alarma se reconoce en la vista STMG.':' La alarma se reconoce en la Sala 12.'):'')+'</span></div>'+(psa?(perd.stmg?'<button type="button" class="btn sec sm" data-gostmg="1">Ver STMG</button>':'<button type="button" class="btn sec sm" data-gosala="1">Ver Sala 12</button>'):'')+'</div>';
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
    s+='<text class="ax" x="'+x+'" y="11" font-size="10" text-anchor="middle">Desde TP1 '+(i?"J05":"J04")+'</text>';
    s+=ln(x,16,x,40,!S.feed||S.feed[i]!==false)+bk(x,40,f);   // tramo desde TP1: sin color si se confirma sin tension
    s+='<text class="tg" x="'+(x+12)+'" y="51" font-size="12">'+f.q+'</text><text class="ax'+(ral?" al":"")+'" x="'+(x+12)+'" y="63" font-size="10">'+(f.est?f.est.toLowerCase():"sin com.")+'</text><text class="ax" x="'+(x+12)+'" y="75" font-size="10">'+esc(f.mod)+' · '+(f.iv!=null?fmt(f.iv,0)+" A":"—")+'</text>';
    s+=ln(x,56,x,110,cer&&S.bus!==false);   // aguas abajo del incoming: energizado solo si ademas llega tension desde TP1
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
  if(S.bus===false&&!mantOn())notas+='<div class="note err">'+IC_ERR+'<div class="nt"><b>Barra de 23 kV sin tensión</b><span>'+(S.sinFeed?'Sin alimentación desde la Sala 1 (STMG): revisar la vista STMG.':'Ambos incoming abiertos.')+'</span></div></div>';
  var rows=S.fd.map(function(f){
    var sinC=f.dest===""||/^sin carga$/i.test(f.dest);
    var txt=sinC?(f.est==="CERRADO"?"en espera"+(f.iv!=null?" · "+fmt(f.iv,1)+" A":""):(f.est?"abierto":"sin com.")):(f.en===true?"energizado"+(f.iv!=null?" · "+fmt(f.iv,1)+" A":""):(f.en===false?"sin tensión":"sin datos"));
    return '<div class="d'+((f.en===false&&!sinC&&sinAckDe(S,f.r))?" bad":"")+'"><span><b>'+f.q+'</b> → '+esc(sinC?"sin carga":f.dest)+'</span><span>'+txt+'</span></div>';
  }).join("");
  return '<div class="se sala'+(al.length?" al nr":"")+'" tabindex="0" aria-label="Sala 12'+(al.length?', '+al.length+' alarma(s) sin reconocer':'')+'">'+head+'<div class="uv">'+salaSvg(S)+'</div><div class="dest">'+rows+'</div>'+notas+edad({main:null,reles:S.reles.filter(function(r){return SALA_STMG.indexOf(r.interruptor)<0;}),ts:fechaDe(S.reles.map(function(r){return r.last?r.last.fecha_hora:"";}).sort().pop())})+'<div class="relnote">Relés: 2× L90 · 760</div></div>';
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
  if(vista==="stmg"){pintarStmg();renderKpis();}   // el Loop Mina queda oculto: no se recalculan sus tarjetas, registro ni gráficos
  else{
    pintarGrid(lista);
    renderKpis();llenarFiltrosEv();renderEventos();renderAlarmas();
    renderTabs();graficos(true);renderTl();renderDw();
  }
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
  var items=todosItems(),sinLoop=nSinAck(items),sinStmg=nSinAck(stmgItems());
  // Una alarma reconocida deja de contar: con todas reconocidas el contador queda en 0
  el("kal").innerHTML=sinLoop+'<small>sin reconocer</small>';
  el("kalbox").className="kpi"+(sinLoop?" bad":"");
  el("dal").innerHTML=items.map(function(m){if(!m.comunica)return '<i class="'+(m.estado==="pendiente"?"p":"n")+'"></i>';return '<i class="'+(alertasSinAck(m).length?"r":"o")+'"></i>';}).join("");
  // Pestañas y botón de vista: cada vista muestra sus alarmas, pero la otra avisa con un contador para que ninguna pase inadvertida
  function badge(id,n){var b=el(id);if(!b)return;b.textContent=n?n:"";b.style.display=n?"":"none";}
  badge("vtb-loop",sinLoop);badge("vtb-stmg",sinStmg);
  var otra=vista==="stmg"?sinLoop:sinStmg;
  el("kvistalb").textContent=(vista==="stmg"?"Ver Loop Mina":"Ver STMG")+(otra?" · "+otra+(otra===1?" alarma":" alarmas"):"");
  el("kvista").className="btn "+(otra?"danger":"sec");
  var otrosItems=vista==="stmg"?items:stmgItems(),otraNom=vista==="stmg"?"Loop Mina":"STMG";
  if(vista==="stmg")items=stmgItems();
  var sin=nSinAck(items);
  // La barra se pone roja con cualquier alarma sin reconocer, también si está en la otra vista (por ejemplo, el STMG mirando el Loop Mina)
  el("kbar").className="kbar"+(sin||otra?" al":(mantOn()?" mt":""));
  var resumen=[],resOtra=[];
  items.forEach(function(m){alertasSinAck(m).forEach(function(r){resumen.push(descAlarma(m,r).replace(/ desde .*$/,""));});if(m.id!==SALA_ID&&!m.stmg&&perdSinAck(m))resumen.push(m.id+" · pérdida de suministro");});
  otrosItems.forEach(function(m){alertasSinAck(m).forEach(function(r){resOtra.push(descAlarma(m,r).replace(/ desde .*$/,""));});});
  function corto(l,n){return l.slice(0,n).join(" · ")+(l.length>n?" · y "+(l.length-n)+" más":"");}
  el("kst").textContent=mantOn()?"Mantenimiento · alarmas desactivadas · quedan "+mantResta():
    (sin?(sin===1?"1 alarma":sin+" alarmas")+" · "+corto(resumen,3)+(otra?" · "+otraNom+": "+otra:""):
    (otra?otraNom+" · "+(otra===1?"1 alarma":otra+" alarmas")+" · "+corto(resOtra,3):"Sin alarmas pendientes"));
  var oa=el("otraal");
  if(oa){
    oa.style.display=otra&&!mantOn()?"":"none";
    if(otra&&!mantOn())ponerHtml(oa,IC_ERR+'<div><b>Alarma en '+otraNom+'</b><span>'+esc(corto(resOtra,4))+'</span></div><button type="button" class="btn danger sm" data-govista="1">Ver '+otraNom+'</button>');
  }
  el("kack").style.display=sin?"":"none";
  var ku=datos.estado&&fechaDe(datos.estado.ultima);el("kul").textContent=ku?"Última lectura "+hhmmss(ku):"";
  var nc=el("navcnt");if(nc){nc.style.display=sinLoop?"":"none";nc.textContent=sinLoop;}
  renderMant();
  sonar();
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

/* ====================== Sonido de alarma (web v10.0) ======================
   Suena mientras haya una alarma sin reconocer en cualquiera de las dos vistas (Loop Mina o STMG) y deja de sonar al
   reconocerla. «Silenciar» calla las alarmas actuales sin reconocerlas (una alarma nueva vuelve a sonar) y siempre
   pide confirmación, igual que apagar el sonido. El tono se genera con Web Audio (sin archivos ni recursos externos).
   El navegador solo deja sonar despues de un clic o una tecla en la pagina: hasta entonces el boton pide activarlo. */
var AC=window.AudioContext||window.webkitAudioContext,actx=null,sonidoOn=true,silenciadas={},sonT=null,sonando=false;
try{sonidoOn=localStorage.getItem("siro_sonido")!=="0";}catch(e){}
function audioCtx(){
  if(!AC)return null;
  if(!actx){try{actx=new AC();}catch(e){return null;}}
  if(actx.state==="suspended"&&actx.resume){try{var p=actx.resume();if(p&&p.then)p.then(pintarSonido,function(){});}catch(e){}}
  return actx;
}
function audioListo(){return !!actx&&actx.state==="running";}
function tono(){
  var c=audioCtx();if(!c||c.state!=="running")return false;
  var t=c.currentTime+0.02;
  [0,0.3,0.6].forEach(function(d,i){   // tres pulsos alternados (880/660/880 Hz), unos 0,9 s
    var o=c.createOscillator(),g=c.createGain();
    o.type="square";o.frequency.value=i===1?660:880;
    g.gain.setValueAtTime(0.0001,t+d);g.gain.exponentialRampToValueAtTime(0.22,t+d+0.02);g.gain.exponentialRampToValueAtTime(0.0001,t+d+0.25);
    o.connect(g);g.connect(c.destination);o.start(t+d);o.stop(t+d+0.27);
  });
  return true;
}
function clavesSonoras(){
  var l=[];
  todosItems().concat(stmgItems()).forEach(function(m){alertasSinAck(m).forEach(function(r){var k=claveAlarma(m,r);if(l.indexOf(k)<0)l.push(k);});});
  return l;
}
function sonar(){   // se llama en cada render (cada lectura y cada reconocimiento)
  var ks=clavesSonoras(),s={};
  ks.forEach(function(k){if(silenciadas[k])s[k]=1;});silenciadas=s;   // olvida las silenciadas que ya se reconocieron
  sonando=ks.some(function(k){return !silenciadas[k];});
  var debe=sonidoOn&&sonando;
  if(debe&&!sonT){tono();sonT=setInterval(tono,4000);}
  else if(!debe&&sonT){clearInterval(sonT);sonT=null;}
  pintarSonido();
}
function pintarSonido(){
  var b=el("son"),lb=el("sonlb"),kb=el("kson"),kl=el("ksonlb");if(!b||!kb)return;
  var bloq=sonidoOn&&!!AC&&!audioListo(),txt;
  if(!AC)txt="Sin sonido (navegador)";
  else if(!sonidoOn)txt="Sonido apagado";
  else if(sonando&&!bloq)txt="Silenciar alarma";
  else if(bloq)txt="Activar sonido";
  else txt="Sonido activado";
  lb.textContent=txt;kl.textContent=txt;
  b.className="hbtn"+(sonidoOn&&sonando?" al":(!sonidoOn||bloq?" off":""));
  b.setAttribute("aria-pressed",sonidoOn?"true":"false");b.setAttribute("aria-label",txt);
  b.title=bloq?"El navegador necesita un clic en la página para poder sonar":(sonidoOn?"Sonido de alarma activado (pide confirmación para silenciar o apagar)":"Sonido de alarma apagado: clic para activarlo");
  kb.className="btn "+(sonidoOn&&sonando?"danger":"sec")+" kson"+(bloq||!sonidoOn?" off":"");
}
function menuSonido(){
  audioCtx();
  if(!AC){toast("Este navegador no permite generar el sonido de alarma.",true);return;}
  if(!sonidoOn){
    sonidoOn=true;try{localStorage.setItem("siro_sonido","1");}catch(e){}
    setTimeout(function(){tono();},150);sonar();toast("Sonido de alarma activado.");return;
  }
  if(!audioListo()){setTimeout(function(){tono();sonar();},150);toast("Sonido de alarma habilitado en este navegador.");return;}
  var bt=[{t:"Cancelar",v:null,cls:"sec"}];
  if(sonando)bt.push({t:"Silenciar estas alarmas",v:"sil",cls:"warn"});
  bt.push({t:"Apagar el sonido",v:"off",cls:"danger"});
  dialogo({tit:sonando?"¿Silenciar la alarma sonora?":"¿Apagar el sonido de alarma?",
    txt:(sonando?"«Silenciar» calla las alarmas actuales <b>sin reconocerlas</b>: siguen en rojo y una alarma nueva vuelve a sonar. ":"")+
      "«Apagar el sonido» deja <b>todas</b> las alarmas sin sonido en este navegador hasta que se vuelva a activar.",
    botones:bt,cb:function(v){
      if(v==="sil"){clavesSonoras().forEach(function(k){silenciadas[k]=1;});sonar();toast("Alarma sonora silenciada. Las alarmas siguen sin reconocer.");}
      else if(v==="off"){sonidoOn=false;try{localStorage.setItem("siro_sonido","0");}catch(e){}sonar();toast("Sonido de alarma apagado.");}
    }});
}
el("son").onclick=menuSonido;el("kson").onclick=menuSonido;
// El navegador habilita el audio con el primer gesto en la pagina (clic o tecla)
function desbloquearAudio(){if(!sonidoOn||audioListo())return;audioCtx();setTimeout(function(){if(audioListo()){sonar();if(sonT)tono();}},120);}
document.addEventListener("click",desbloquearAudio,true);document.addEventListener("keydown",desbloquearAudio,true);
el("otraal").onclick=function(e){var t=e.target||e.srcElement;if(t&&t.closest&&t.closest("[data-govista]")){setVista(vista==="stmg"?"loop":"stmg");window.scrollTo(0,0);}};

/* ====================== Tablas ====================== */
var htmlDe={};
function ponerHtml(box,html){   // reescribe solo si cambio (conserva el desplazamiento y la seleccion de texto)
  if(htmlDe[box.id]===html)return;
  var top0=box.scrollTop;htmlDe[box.id]=html;box.innerHTML=html;box.scrollTop=top0;
}
function ordenEventos(){return datos.eventos.slice().sort(function(a,b){return a.fecha_hora<b.fecha_hora?-1:(a.fecha_hora>b.fecha_hora?1:0);});}
function normalDe(movil,int_){var r=releDe((datos.byId||{})[movil],int_);return r?r.normal:"CERRADO";}   // SEM, Sala 12 y estaciones del STMG
function reconocimientoDe(movil,int_,ini){
  var t0=fechaDe(ini),mejor=null,dmin=121000,k,pre=movil+"|"+int_+"|";
  if(!t0)return null;
  var tA=null;
  for(k in acks){if(k.indexOf(pre)!==0)continue;var d=fechaDe(k.substr(pre.length));if(!d)continue;var dif=Math.abs(d.getTime()-t0.getTime());if(dif<dmin){dmin=dif;mejor=acks[k];tA=d.getTime();}}
  if(!mejor)return null;
  // Un reconocimiento es de una sola alarma: si otra salida de su posicion normal del mismo interruptor esta mas cerca de
  // su inicio, es de esa (SEM 5 L04, 13-11-2026: dos aperturas en 85 s se mostraban reconocidas con el mismo registro)
  var nor=normalDe(movil,int_);
  var otra=datos.eventos.concat(datos.eventosStmg||[]).some(function(e){
    if(e.movil!==movil||e.interruptor!==int_||e.a===nor||e.fecha_hora===ini)return false;
    var d=fechaDe(e.fecha_hora);return !!d&&Math.abs(d.getTime()-tA)<dmin;
  });
  return otra?null:mejor;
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
    x.cota=cotaDur(x.movil,x.interruptor,x.ini,x.fin);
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
  var box=el("eventos"),fin=finesManiobras(datos.eventos);
  function durDe(e){return durFuera(e,normalDe(e.movil,e.interruptor),fin);}   // tiempo fuera de su posicion normal (apertura -> cierre)
  var rows=ev.map(function(e){var d=fechaDe(e.fecha_hora);return '<tr><td class="mono num">'+(d?fh(d):esc(e.fecha_hora))+aproxTag(e.movil,e.interruptor,e.fecha_hora)+'</td><td>'+esc(e.movil)+'</td><td>'+esc(datos.etq[e.movil+"|"+e.interruptor]||e.interruptor)+'</td><td>'+cambioTxt(e.de,e.a)+'</td><td class="num">'+durDe(e)+'</td></tr>';}).join("");
  ponerHtml(box,'<table><thead><tr><th>Fecha y hora</th><th>Móvil / Sala</th><th>Interruptor</th><th>Cambio</th><th>Tiempo fuera de servicio</th></tr></thead><tbody>'+(rows||'<tr class="empty"><td colspan="5">Sin maniobras registradas. Cada apertura o cierre de un interruptor aparecerá aquí con su hora.</td></tr>')+'</tbody></table>');
  var ce=cadaEstado();
  if(regTab==="man")el("evsub").textContent="Cada apertura muestra cuánto tiempo quedó el interruptor fuera de servicio, hasta su cierre (hasta 7 días). Consulta cada "+ce+" s.";
  el("nman").textContent=datos.eventos.length||"";
}
/* Fin de cada maniobra (la siguiente del mismo interruptor), para los dos registros: clave "fecha|movil|interruptor" */
function finesManiobras(lista){
  var fin={},sig={};
  lista.slice().sort(function(a,b){return a.fecha_hora<b.fecha_hora?-1:(a.fecha_hora>b.fecha_hora?1:0);}).forEach(function(e){var k=e.movil+"|"+e.interruptor;if(sig[k])fin[sig[k].fecha_hora+"|"+k]=e.fecha_hora;sig[k]=e;});
  return fin;
}
/* Tiempo fuera de la posicion normal: de la maniobra que lo saca hasta la siguiente (o "en curso") */
function durFuera(e,normal,fin){
  if(!normal||e.a===normal)return "—";
  var d0=fechaDe(e.fecha_hora),f=fin[e.fecha_hora+"|"+e.movil+"|"+e.interruptor];if(!d0)return "—";
  var c=cotaDur(e.movil,e.interruptor,e.fecha_hora,f);
  if(f){var d1=fechaDe(f);return d1?c+durTxt(d1.getTime()-d0.getTime()):"—";}
  return c+durTxt(ahoraMs()-d0.getTime())+" (en curso)";
}
var CADA_EST_DEF=30;   // s: consulta de estados del lector por defecto (desde la v7.2)
function cadaEstado(){return (datos.estado&&num(datos.estado.cada_estados))||CADA_EST_DEF;}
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
    return '<tr><td>'+tag(k,x.est,true)+'</td><td class="mono num">'+fh(fechaDe(x.ini)||x.ini)+aproxTag(x.movil,x.interruptor,x.ini)+'</td><td>'+esc(x.movil)+'</td><td>'+esc(datos.etq[x.movil+"|"+x.interruptor]||x.interruptor)+'</td><td>'+esc(String(x.estado||"").toLowerCase())+'</td>'+
      '<td class="'+(x.ack?"":"dim")+'">'+(x.ack?esc(x.ack.por)+' · '+(ak?hhmmss(ak):esc(x.ack.hora)):"Sin reconocer")+'</td><td class="mono num'+(x.fin?"":" dim")+'">'+(x.fin?fh(fechaDe(x.fin)||x.fin)+aproxTag(x.movil,x.interruptor,x.fin):"—")+'</td><td class="num">'+(x.durMs!=null?x.cota+durTxt(x.durMs)+(x.fin?"":" (en curso)"):"—")+'</td></tr>';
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
  descargar("maniobras_"+stamp()+".csv",[["fecha_hora","movil_o_sala","interruptor","de","a","hora_aproximada"]].concat(ev.map(function(e){return [e.fecha_hora,e.movil,datos.etq[e.movil+"|"+e.interruptor]||e.interruptor,e.de,e.a,iniDe(e.movil,e.interruptor,e.fecha_hora)?"si (detectado al iniciar el lector)":""];})));
};
el("csval").onclick=function(){
  var l=filasAlarmas();if(!l.length)return;
  descargar("alarmas_"+stamp()+".csv",[["estado","inicio","movil_o_sala","interruptor","posicion","reconocida","normalizada","duracion_s","duracion_cota"]].concat(l.map(function(x){return [x.est,x.ini,x.movil,datos.etq[x.movil+"|"+x.interruptor]||x.interruptor,x.estado,x.ack?(x.ack.t||x.ack.hora):"",x.fin||"",x.durMs!=null?Math.round(x.durMs/1000):"",x.cota==="≥ "?"al menos (inicio detectado al iniciar el lector)":(x.cota==="≤ "?"como maximo (fin detectado al iniciar el lector)":(x.cota?"aproximada":""))];})));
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
      if(!b.length)return;var vb=promBarra(b);o.v69[i].push({t:t,v:vb});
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
  return datos.eventos.filter(function(e){return e.movil===m.id||(e.movil===SALA_ID&&deSala[e.interruptor]);}).map(function(e){var d=fechaDe(e.fecha_hora);return d?{t:d.getTime(),txt:(e.movil===SALA_ID?"Sala 12 · ":"")+(datos.etq[e.movil+"|"+e.interruptor]||e.interruptor)+": "+e.de+" a "+e.a+" ("+hhmmss(d)+")"+(iniDe(e.movil,e.interruptor,e.fecha_hora)?" · detectado al iniciar el lector (hora aprox.)":"")}:null;}).filter(function(x){return x&&x.t>=t0&&x.t<=t1;});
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
  var umb={},stb=[];   // ejes de tension: puntos sin tension fuera de la escala (ver umbralSt)
  ["L","R"].forEach(function(k){var a=cfg.axes[k];if(!a||a.zero||!a.lim)return;var ss=cfg.series.filter(function(s){return s.axis===k;});umb[k]=umbralSt(ss,t0,t1);stb=stb.concat(tramosSt(ss,umb[k],t0,t1));});
  function bajo(p,s){var u=umb[s.axis];return u!=null&&p.v<u;}
  ["L","R"].forEach(function(k){
    var a=cfg.axes[k];if(!a)return;
    var mn=Infinity,mx=-Infinity;
    cfg.series.forEach(function(s){if(s.axis!==k)return;s.pts.forEach(function(p){if(bajo(p,s))return;if(p.v<mn)mn=p.v;if(p.v>mx)mx=p.v;});});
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
  stb.forEach(function(b){
    var x0=X(Math.max(b.t0,t0)),w=Math.max(X(Math.min(b.t1,t1))-x0,3);
    o+='<rect class="stb" x="'+x0.toFixed(1)+'" y="'+mt+'" width="'+w.toFixed(1)+'" height="'+ph+'"><title>Sin tensión: '+fh(b.t0)+' a '+fh(b.t1)+'</title></rect>';
    if(w>=70)o+='<text class="stt" x="'+(x0+6).toFixed(1)+'" y="'+(mt+ph-8)+'">'+(w>=150?"Sin tensión · "+hhmm(new Date(b.t0)):"Sin tensión")+'</text>';
  });
  for(i=0;i<=6;i++){var tt=t0+span*i/6;o+='<text x="'+X(tt)+'" y="'+(H-8)+'" text-anchor="'+(i===0?"start":(i===6?"end":"middle"))+'">'+etqT(tt,span)+'</text>';}
  if(cfg.lim){["L","R"].forEach(function(k){var a=cfg.axes[k];if(!a||!a.lim||!sc[k])return;a.lim.forEach(function(v){var y=Y(v,k);o+='<line class="lim" x1="'+ml+'" x2="'+(W-mr)+'" y1="'+y+'" y2="'+y+'"/>';});});}
  (cfg.marks||[]).forEach(function(mk){var x=X(mk.t);o+='<line class="mk" x1="'+x+'" x2="'+x+'" y1="'+mt+'" y2="'+(mt+ph)+'"/><polygon class="mt" points="'+(x-5)+','+mt+' '+(x+5)+','+mt+' '+x+','+(mt+8)+'"><title>'+esc(mk.txt)+'</title></polygon>';});
  // Las series se dibujan dentro de un recorte: al cambiar de movil o de rango se revelan de izquierda a derecha (solo CSS)
  o+='<clipPath id="cp'+uid+'"><rect class="rev" x="'+(ml-6)+'" y="0" width="'+(pw+12)+'" height="'+H+'"/></clipPath><g clip-path="url(#cp'+uid+')">';
  cfg.series.forEach(function(s){
    var d="",sueltos="",prevT=null,brk=false;
    s.pts.forEach(function(p,j){
      if(bajo(p,s)){brk=true;return;}   // sin tension: corta la linea (el tramo va en la franja gris)
      var sig=s.pts[j+1],nuevo=prevT==null||brk||(p.t-prevT)>hueco,solo=nuevo&&(!sig||bajo(sig,s)||(sig.t-p.t)>hueco);
      prevT=p.t;brk=false;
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
    (bandas.some(function(b){return b.tipo==="sc";})?'<span><i class="sq"></i>Sin comunicación</span>':'')+(bandas.some(function(b){return b.tipo!=="sc";})?'<span><i class="sqn"></i>Sin registros (lector detenido)</span>':'')+(stb.length?'<span><i class="sqv"></i>Sin tensión (0 kV, fuera de escala)</span>':'');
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
    datos.estados=parseCsv(res.estados||"");cargarAcks(res.acks);
    // Pantallas separadas: el Loop Mina no ve eventos del STMG y la vista STMG tiene su propio registro
    if(res.eventos!==evPrev){   // las maniobras se analizan y separan por vista solo cuando cambian
      evPrev=res.eventos;datos.eventos=[];datos.eventosStmg=[];
      parseCsv(res.eventos||"").forEach(function(e){(esEvStmg(e)?datos.eventosStmg:datos.eventos).push(e);});
    }
    try{datos.estado=res.estado?JSON.parse(res.estado):null;}catch(e){datos.estado=null;}
    var iniV=(datos.estado&&datos.estado.inicio)||"";
    if(res.eventos!==iniEv||iniV!==iniVer){iniEv=res.eventos;iniVer=iniV;cargarInicios();}   // solo cuando hay maniobras nuevas o el lector se reinicio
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
/* Inicios del lector (lector v7.4, /api/inicios). El sistema se apaga entre turnos (7x7): un interruptor que cambio con el
   sistema apagado queda registrado con la hora en que el lector lo vuelve a ver. Esos cambios (CAMBIO_AL_INICIAR) se
   marcan «hora aprox.» y su duracion se muestra como cota (≥ / ≤). Con un lector anterior la consulta falla y no se marca nada. */
var iniEv=null,iniVer=null;
function cargarInicios(){
  get("/api/inicios",function(e,t){
    var al={},ini=[];
    if(!e)parseCsv(t||"").forEach(function(r){
      if(r.tipo==="INICIO")ini.push({t:r.fecha_hora,desde:r.detalle||""});
      else if(r.tipo==="CAMBIO_AL_INICIAR")al[r.movil+"|"+r.interruptor+"|"+r.fecha_hora]={desde:r.detalle||""};
    });
    datos.alIni=al;datos.inicios=ini;render();
  },12000);
}
function iniDe(movil,int_,fecha){return (datos.alIni&&datos.alIni[movil+"|"+int_+"|"+fecha])||null;}
function aproxTxt(a,fecha){var d0=fechaDe(a.desde),d1=fechaDe(fecha);return "Detectado al iniciar el lector: el cambio ocurrió con el sistema apagado"+(d0&&d1?", entre "+fh(d0)+" y "+fh(d1):"")+". La hora registrada es la de detección, no la real.";}
function aproxTag(movil,int_,fecha){var a=iniDe(movil,int_,fecha);return a?' <span class="tag sm aprox" title="'+esc(aproxTxt(a,fecha))+'">hora aprox.</span>':"";}
function cotaDur(movil,int_,ini,fin){var a=!!iniDe(movil,int_,ini),b=!!(fin&&iniDe(movil,int_,fin));return a&&b?"≈ ":(a?"≥ ":(b?"≤ ":""));}   // inicio detectado tarde: fue mas larga; fin detectado tarde: mas corta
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
  return '<div class="trd"><div class="trh"><span>'+tit+'</span><b class="num">'+(ult?'<em>último dato '+hhmm(new Date(en[en.length-1].t))+' · </em>':'')+fmt(en[en.length-1].v,dec)+' <em>'+u+'</em></b></div>'+spark([{pts:pts,c:c}],bandas,w.t0,w.t1,400,56,minSpan,u==="kV")+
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
  if(m.perdida&&!mantOn())h+='<div class="note'+(perdSinAck(m)?" err":"")+'"><div class="nt"><b>Pérdida de suministro 23 kV</b><span>'+perdTxt(m.perdida,false)+'</span></div></div>';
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
el("stmg").addEventListener("click",function(e){   // «Reconocer» de las alarmas del STMG (siempre pide confirmación)
  var ak=e.target.closest?e.target.closest("[data-ack]"):null;
  if(ak)reconocer(ak.getAttribute("data-ack"));
});
el("grid").addEventListener("click",function(e){
  var t=e.target,fl=t.closest?t.closest("[data-flip]"):null,ak=t.closest?t.closest("[data-ack]"):null,gf=t.closest?t.closest("[data-graf]"):null;
  if(t.closest&&t.closest("[data-gosala]")){irSala();return;}
  if(t.closest&&t.closest("[data-gostmg]")){setVista("stmg");window.scrollTo(0,0);return;}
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
el("vtabs").addEventListener("click",function(e){var b=e.target.closest?e.target.closest("[data-vista]"):null;if(b&&!kioskOn){setVista(b.getAttribute("data-vista"));window.scrollTo(0,0);}});
setVista(vista);
setTema(temaActual());valoresRango();
if(location.hash==="#pantalla")setKiosk(true);   // el enlace http://localhost:8080/#pantalla abre directo el modo pantalla
cargar();setInterval(cargar,REFRESCO_MS);
})();
