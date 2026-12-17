(function(){
"use strict";
const URL_BANCO="https://qhqueokgdvcsasnkasma.supabase.co";
const CHAVE_PUBLICA="sb_publishable_uGmrlDRP7Ls6fuhobe0NZQ_os7NWSE2";
const banco=window.supabase.createClient(URL_BANCO,CHAVE_PUBLICA,{auth:{persistSession:false,autoRefreshToken:false}});
const params=new URLSearchParams(location.search);
const restauranteId=Number(params.get("restaurante"));
const $=id=>document.getElementById(id);
let avaliacoes=[];
let filtro=0;
function texto(tag,classe,valor){const e=document.createElement(tag);if(classe)e.className=classe;e.textContent=valor??"";return e}
function dataPt(valor){if(!valor)return "";const d=new Date(valor);return Number.isNaN(d.getTime())?"":d.toLocaleDateString("pt-BR",{day:"2-digit",month:"long",year:"numeric"})}
function renderizar(){
 const lista=$("lista");
 const itens=avaliacoes.filter(a=>!filtro||Number(a.nota)===filtro);
 lista.replaceChildren();
 if(!itens.length){const vazio=document.createElement("div");vazio.className="vazio";vazio.append(texto("div","icone","💬"),texto("h2","","Nenhuma avaliação nesta faixa"),texto("p","","Experimente selecionar outra quantidade de estrelas."));lista.append(vazio);return;}
 itens.forEach(a=>{
  const card=document.createElement("article");card.className="avaliacao";
  const topo=document.createElement("div");topo.className="cabecalho";
  const pessoa=document.createElement("div");pessoa.className="pessoa";
  const nome=String(a.primeiro_nome||"Cliente").trim().split(/\s+/)[0]||"Cliente";
  pessoa.append(texto("div","avatar",nome.charAt(0).toLocaleUpperCase("pt-BR")),texto("div","nome-cliente",nome));
  const estrelas=texto("div","nota-estrelas","★".repeat(Number(a.nota))+"☆".repeat(5-Number(a.nota)));
  estrelas.setAttribute("aria-label",Number(a.nota)+" de 5 estrelas");
  topo.append(pessoa,estrelas);card.append(topo);
  card.append(texto("div","data",dataPt(a.criado_em)));
  if(a.comentario)card.append(texto("p","comentario",a.comentario));
  if(a.resposta_restaurante){const resposta=document.createElement("div");resposta.className="resposta";resposta.append(texto("strong","","Resposta do restaurante"),texto("p","",a.resposta_restaurante));card.append(resposta);}
  lista.append(card);
 });
}
async function iniciar(){
 if(!Number.isSafeInteger(restauranteId)||restauranteId<=0){$("lista").textContent="Não foi possível identificar o restaurante. Abra as avaliações pelo cartão do restaurante.";return;}
 try{
  const [{data:restaurante,error:erroRestaurante},{data:rows,error:erroAvaliacoes}]=await Promise.all([
   banco.from("restaurantes").select("id,nome,logo_url").eq("id",restauranteId).maybeSingle(),
   banco.rpc("ligfood_listar_avaliacoes_publicas",{p_restaurante_id:restauranteId})
  ]);
  if(erroRestaurante)throw erroRestaurante;if(erroAvaliacoes)throw erroAvaliacoes;
  if(!restaurante){$("lista").textContent="Restaurante não encontrado.";return;}
  $("titulo").textContent="Avaliações de "+restaurante.nome;
  document.title="Avaliações de "+restaurante.nome+" — LIGFOOD";
  if(restaurante.logo_url){$("logo").src=restaurante.logo_url;$("logo").hidden=false;}
  avaliacoes=rows||[];
  $("painel-resumo").hidden=false;
  const total=avaliacoes.length;
  const media=total?avaliacoes.reduce((s,a)=>s+Number(a.nota||0),0)/total:0;
  $("media").textContent=total?media.toFixed(1).replace(".",","):"—";
  $("media-estrelas").textContent=total?"★".repeat(Math.round(media))+"☆".repeat(5-Math.round(media)):"☆☆☆☆☆";
  $("total").textContent=total+(total===1?" avaliação":" avaliações");
  const dist=$("distribuicao");dist.replaceChildren();
  for(let n=5;n>=1;n--){const count=avaliacoes.filter(a=>Number(a.nota)===n).length;const linha=document.createElement("div");linha.className="barra-linha";linha.append(texto("span","",n+" estrelas"));const barra=document.createElement("div");barra.className="barra";const preenchimento=document.createElement("i");preenchimento.style.width=(total?count/total*100:0)+"%";barra.append(preenchimento);linha.append(barra,texto("span","",String(count)));dist.append(linha);}
  if(!total){$("lista").replaceChildren();const vazio=document.createElement("div");vazio.className="vazio";vazio.append(texto("div","icone","⭐"),texto("h2","","Este restaurante ainda não recebeu avaliações"),texto("p","","Depois de um pedido entregue, você também poderá compartilhar sua experiência."));$("lista").append(vazio);}
  else renderizar();
  $("filtros").addEventListener("click",event=>{const botao=event.target.closest("button[data-nota]");if(!botao)return;filtro=Number(botao.dataset.nota);$("filtros").querySelectorAll("button").forEach(b=>b.classList.toggle("ativo",b===botao));renderizar();});
 }catch(erro){console.error("LIGFOOD avaliações:",erro);$("lista").textContent="Não foi possível carregar as avaliações agora. Tente novamente mais tarde.";}
}
iniciar();
})();