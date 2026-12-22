(() => {
"use strict";
const URL="https://ndvdrfvtbawlycnjtfrm.supabase.co";
const KEY="sb_publishable_w8ht-KFe2BZA6KaRBCAFAg_PhBNdQXO";
const db=window.supabase.createClient(URL,KEY,{auth:{storageKey:"ligfood-gps-teste-auth",persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
const $=id=>document.getElementById(id);
let mapa=null, marcadores=[];
const msg=(t,err=false)=>{ $("mensagem").textContent=t; $("mensagem").className=err?"erro":"ok"; };
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function autorizado(user){
 if(!user || String(user.email||"").toLowerCase()!=="gilrl218@gmail.com") return false;
 const {data,error}=await db.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle();
 if(error) throw error;
 return !!data;
}
function iniciarMapa(){
 if(mapa) return;
 mapa=L.map("mapa").setView([-23.36,-46.40],12);
 L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(mapa);
}
async function carregar(){
 const [p,e,l,o]=await Promise.all([
 db.from("pedidos").select("id,nome_cliente,endereco_entrega,status,status_aceite_entregador,etapa_entrega,criado_em").order("criado_em",{ascending:false}).limit(50),
 db.from("entregadores").select("id,nome,ativo,disponivel"),
 db.from("localizacoes_entregadores").select("entregador_id,latitude,longitude,online,atualizado_em").order("atualizado_em",{ascending:false}).limit(100),
 db.from("ligfood_ofertas_entrega").select("id,pedido_id,entregador_id,tipo_distribuicao,tentativa,resultado,expira_em").order("criado_em",{ascending:false}).limit(50)
 ]);
 for(const x of [p,e,l,o]) if(x.error) throw x.error;
 $("total-pedidos").textContent=p.data.length;
 $("total-entregadores").textContent=e.data.length;
 const online=new Set(l.data.filter(x=>x.online).map(x=>x.entregador_id));
 $("total-online").textContent=online.size;
 $("total-ofertas").textContent=o.data.filter(x=>x.resultado==="pendente").length;
 $("pedidos").innerHTML=p.data.length?p.data.map(x=>'<div class="linha"><b>Pedido #'+x.id+'</b> · '+esc(x.status)+'<br>'+esc(x.endereco_entrega)+'<br><span class="muted">Etapa: '+esc(x.etapa_entrega)+' · '+new Date(x.criado_em).toLocaleString("pt-BR")+'</span></div>').join(""):"Nenhum pedido cadastrado no teste.";
 $("entregadores").innerHTML=e.data.map(x=>'<div class="linha"><b>'+esc(x.nome)+'</b> · '+(x.ativo?"Ativo":"Inativo")+' · '+(x.disponivel?"Disponível":"Indisponível")+' · GPS '+(online.has(x.id)?"online":"offline")+'</div>').join("")||"Nenhum entregador.";
 $("ofertas").innerHTML=o.data.map(x=>'<div class="linha">Oferta #'+x.id+' · Pedido #'+x.pedido_id+' · Entregador #'+x.entregador_id+'<br>'+esc(x.tipo_distribuicao)+' · '+esc(x.resultado)+' · tentativa '+x.tentativa+'</div>').join("")||"Nenhuma oferta.";
 iniciarMapa(); marcadores.forEach(m=>mapa.removeLayer(m)); marcadores=[];
 const latest=new Map(); for(const x of l.data){if(!latest.has(x.entregador_id))latest.set(x.entregador_id,x);}
 for(const [id,x] of latest){if(Number.isFinite(x.latitude)&&Number.isFinite(x.longitude)){const nome=e.data.find(y=>y.id===id)?.nome||("Entregador #"+id);marcadores.push(L.marker([x.latitude,x.longitude]).addTo(mapa).bindPopup(esc(nome)+(x.online?" · online":" · offline")));}}
 $("mapa-info").textContent=marcadores.length?marcadores.length+" posição(ões) mais recente(s) exibida(s).":"Nenhuma posição GPS encontrada.";
}
async function abrir(user){
 if(!await autorizado(user)){await db.auth.signOut({scope:"local"});$("painel").style.display="none";$("login").style.display="block";msg("Esta conta não tem autorização Master.",true);return;}
 $("login").style.display="none";$("painel").style.display="block";msg("");
 try{await carregar();}catch(e){console.error(e);$("pedidos").textContent="Falha ao carregar dados: "+e.message;}
}
$("entrar").addEventListener("click",async()=>{
 const b=$("entrar");b.disabled=true;msg("Verificando acesso…");
 try{const {data,error}=await db.auth.signInWithPassword({email:$("email").value.trim(),password:$("senha").value});if(error)throw error;await abrir(data.user);}
 catch(e){msg("Não foi possível entrar. Confira e-mail e senha. "+e.message,true);}
 finally{b.disabled=false;}
});
$("senha").addEventListener("keydown",e=>{if(e.key==="Enter")$("entrar").click();});
$("sair").addEventListener("click",async()=>{await db.auth.signOut({scope:"local"});$("painel").style.display="none";$("login").style.display="block";});
(async()=>{const {data}=await db.auth.getSession();if(data.session?.user)await abrir(data.session.user);})();
})();