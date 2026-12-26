function obterOfertaAtivaLigfood(produto) {
  if (!produto || produto.promocao_ativa !== true) return null;
  const agora = Date.now();
  const inicio = produto.promocao_inicio ? new Date(produto.promocao_inicio).getTime() : 0;
  const fim = produto.promocao_fim ? new Date(produto.promocao_fim).getTime() : Infinity;
  if ((inicio && agora < inicio) || (fim && agora >= fim)) return null;
  const limite = produto.promocao_limite_unidades == null ? Infinity : Number(produto.promocao_limite_unidades);
  const vendidas = Number(produto.promocao_unidades_vendidas || 0);
  if (vendidas >= limite) return null;
  const fisico = Number(produto.preco || 0);
  const valor = Number(produto.promocao_valor || 0);
  let desconto = 0;
  if (produto.promocao_tipo === "percentual" && valor > 0 && valor < 100) desconto = Math.round((fisico * valor / 100 + Number.EPSILON) * 100) / 100;
  else if (produto.promocao_tipo === "valor_fixo" && valor > 0 && valor < fisico) desconto = Math.round(valor * 100) / 100;
  if (!desconto || fisico - desconto <= 0) return null;
  const fisicoPromo = Math.round((fisico - desconto + Number.EPSILON) * 100) / 100;
  const appPromo = Math.round((fisicoPromo * 1.30 + Number.EPSILON) * 100) / 100;
  return { desconto, precoFisico: fisicoPromo, precoApp: appPromo, precoNormal: Number(produto.preco_app || fisico * 1.30) };
}

/* Visualização efetiva anônima: cartão visível por 1s, deduplicado por sessão/produto/dia no banco. */
(function(){
 const vistos=new Set(); let sessao=null;
 function obterSessao(){
  if(sessao)return sessao;
  try{
   sessao=sessionStorage.getItem("ligfood_offer_view_session");
   if(!sessao){sessao=crypto.randomUUID();sessionStorage.setItem("ligfood_offer_view_session",sessao);}
  }catch(_){return null;}
  return sessao;
 }
 window.registrarVisualizacaoOfertaLigfood=function(card,produto){
  if(!card||!produto?.id||!produto?.restaurante_id||!window.bancoLigfood||vistos.has(String(produto.id))||!("IntersectionObserver" in window))return;
  const sid=obterSessao();if(!sid)return;
  let timer=null,gravado=false;
  const observer=new IntersectionObserver(entries=>{
   const e=entries[0];if(!e||gravado)return;
   if(e.isIntersecting&&e.intersectionRatio>=0.5){
    if(timer)return;
    timer=setTimeout(async()=>{
     if(gravado||!card.isConnected)return;
     gravado=true;vistos.add(String(produto.id));observer.disconnect();
     const {error}=await window.bancoLigfood.from("ligfood_promocao_visualizacoes").insert({produto_id:Number(produto.id),restaurante_id:Number(produto.restaurante_id),sessao_id:sid});
     if(error&&error.code!=="23505")console.warn("LIGFOOD: falha ao registrar visualização da oferta.",error);
    },1000);
   }else if(timer){clearTimeout(timer);timer=null;}
  },{threshold:[0.5]});
  observer.observe(card);
 };
})();
