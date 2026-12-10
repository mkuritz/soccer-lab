/* Native profile entry adapter: exact dataset IDs only, never name guesses. */
(function(){'use strict';
const q=new URLSearchParams(location.search),id=q.get('visualPlayer'),team=q.get('visualTeam'),mid=q.get('visualMatch'),emb=q.get('embed')==='1';
/* PPCA-138 (additive): ?embed=1 lets the Matchup Board show this same Soccer Hub profile / match view over itself. The hub page is hidden, and the parent is told when the modal closes. */
if(emb){const st=document.createElement('style');st.textContent='body>.w>*:not(#sl-modal-root):not(#soc-tray),body>footer{visibility:hidden!important}.sl-side,#sl-side{display:none!important}html,body{background:#0b1220}';document.head.appendChild(st);
 const watch=()=>{const r=document.getElementById('sl-modal-root');if(!r){setTimeout(watch,300);return}let was=false;new MutationObserver(()=>{const o=r.classList.contains('open');if(was&&!o)try{parent.postMessage({tbClose:1},location.origin)}catch(e){}was=o}).observe(r,{attributes:true,attributeFilter:['class']})};watch()}
if(!id&&!team&&!mid)return;
function notice(message){const p=document.createElement('p');p.textContent=message;p.setAttribute('role','status');document.body.prepend(p)}
async function openMatch(gid,day){const tryOpen=()=>{try{return (D.games||[]).some(g=>String(g.id)===gid)}catch(e){return false}};
 for(let i=0;i<40&&!(typeof D!=='undefined'&&D&&D.games&&D.games.length);i++)await new Promise(r=>setTimeout(r,250));
 if(!tryOpen()&&/^\d{4}-\d\d-\d\d$/.test(day||'')){try{DAY=day;AUTO_DAY=false;await load()}catch(e){}}
 if(tryOpen())window.openMatchModal(gid);else notice('This match is not in the Soccer Hub list for that day.')}
async function run(){
 if(typeof window.openPlayerModal==='function'||typeof window.openTeamModal==='function'){
  try{
   const r=await fetch('data/hub_profiles.json',{mode:'same-origin',credentials:'same-origin',redirect:'error'});if(!r.ok)throw Error('Profile dataset unavailable');const d=await r.json();window.SOC_PROFILES=d;
   if(mid&&/^\d+$/.test(mid)&&typeof window.openMatchModal==='function'){await openMatch(mid,q.get('visualDay'))}
   else if(id&&/^\d+$/.test(id)&&d.players?.[id]&&typeof window.openPlayerModal==='function'){const p=d.players[id];window.openPlayerModal(id,p.player,p.team)}
   else if(emb&&id&&/^\d+$/.test(id)&&typeof window.openPlayerModal==='function'){window.openPlayerModal(id,(q.get('visualName')||'').slice(0,80),(q.get('visualClub')||'').slice(0,12))}
   else if(team&&Object.prototype.hasOwnProperty.call(d.teams||{},team)&&typeof window.openTeamModal==='function'){window.openTeamModal(team,d.teams[team].lg)}
   else notice('No supported native soccer profile for this identifier.');
  }catch{notice('Native soccer profile data unavailable.')}
 }
}
if(document.readyState==='complete')run();else window.addEventListener('load',run,{once:true});
})();
