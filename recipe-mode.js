/* Le mode recette n'utilise jamais les services Google ou le service worker. */
window.DJP_RECIPE=["localhost","127.0.0.1","[::1]"].includes(location.hostname);
if(window.DJP_RECIPE){
 document.getElementById("recipeBanner").hidden=false;
 document.title="DJ Planner — RECETTE";
 for(const id of ["googleConnectBtn","googleSyncNowBtn"]){const el=document.getElementById(id);if(el){el.disabled=true;el.hidden=true;}}
}else{
 const g=document.createElement("script");g.src="https://accounts.google.com/gsi/client";g.async=true;document.head.appendChild(g);
}
