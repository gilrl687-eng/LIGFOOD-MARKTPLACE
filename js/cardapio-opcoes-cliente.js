/* LIGFOOD — Complementos do cardápio do cliente
   Integração isolada: não altera autenticação, checkout ou regras do Master. */
(() => {
  "use strict";
  const money = value => Number(value || 0).toLocaleString("pt-BR", {style:"currency",currency:"BRL"});
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const db = () => window.bancoLigfood;
  let modal = null;

  async function carregarGrupos(produtoId) {
    const banco = db();
    if (!banco) throw new Error("Conexão com o LIGFOOD indisponível.");
    const {data:grupos,error:eg} = await banco.from("ligfood_grupos_opcoes_produto")
      .select("id,titulo,tipo,minimo_escolhas,maximo_escolhas,ordem")
      .eq("produto_id",produtoId).eq("ativo",true).order("ordem");
    if (eg) throw eg;
    if (!grupos?.length) return [];
    const ids = grupos.map(g=>g.id);
    const {data:opcoes,error:eo} = await banco.from("ligfood_opcoes_produto")
      .select("id,grupo_id,nome,preco_app,ordem").in("grupo_id",ids).eq("ativo",true).order("ordem");
    if (eo) throw eo;
    return grupos.map(g=>({...g,opcoes:(opcoes||[]).filter(o=>String(o.grupo_id)===String(g.id))}));
  }

  function fecharModal(){ if(modal){modal.remove();modal=null;} }
  function adicionarComOpcoes(produto, restaurante, selecionadas) {
    const carrinho = window.carrinhoLigfood || (window.carrinhoLigfood=[]);
    const restauranteAtual = carrinho.length ? carrinho[0].restaurante_id : null;
    if (restauranteAtual !== null && String(restauranteAtual)!==String(restaurante.id)) {
      if(!confirm("Seu carrinho possui produtos de outro restaurante. Deseja limpar o carrinho e adicionar este produto?")) return;
      carrinho.length=0;
    }
    const ids = selecionadas.map(o=>String(o.opcao_id)).sort().join(",");
    const existente = carrinho.find(item=>String(item.id)===String(produto.id) &&
      (item.opcoes||[]).map(o=>String(o.opcao_id)).sort().join(",")===ids);
    if(existente) existente.quantidade=Number(existente.quantidade||1)+1;
    else carrinho.push({
      id:produto.id,restaurante_id:restaurante.id,restaurante_nome:restaurante.nome,
      nome:produto.nome,descricao:produto.descricao||"",
      preco:Number(produto.preco_app ?? produto.preco ?? 0),
      opcoes:selecionadas,quantidade:1,imagem_url:produto.imagem_url||""
    });
    if(typeof window.atualizarBarraCarrinhoLigfood==="function") window.atualizarBarraCarrinhoLigfood();
    const barra=document.getElementById("barraCarrinhoLigfood");
    if(barra) barra.scrollIntoView({behavior:"smooth",block:"nearest"});
  }

  function abrirSeletor(produto, restaurante, grupos) {
    fecharModal();
    modal=document.createElement("div");
    modal.className="ligfood-opcoes-overlay";
    modal.style.cssText="position:fixed;inset:0;z-index:100050;background:#102719a8;display:flex;align-items:flex-end;justify-content:center;padding:12px;";
    const painel=document.createElement("section");
    painel.style.cssText="width:min(100%,560px);max-height:90vh;overflow:auto;background:#fff;border-radius:20px;padding:20px;color:#203528;box-shadow:0 12px 40px #0004;";
    const base=Number(produto.preco_app ?? produto.preco ?? 0);
    let html='<div style="display:flex;justify-content:space-between;gap:12px;align-items:center"><div><div style="font-size:12px;color:#168a45;font-weight:800">PERSONALIZE SEU PEDIDO</div><h2 style="margin:4px 0;font-size:22px">'+esc(produto.nome)+'</h2></div><button type="button" data-close aria-label="Fechar" style="border:0;background:#eef5ef;border-radius:50%;width:38px;height:38px;font-size:20px">×</button></div><p style="margin:0 0 14px;color:#637267">Preço do produto: '+money(base)+'</p>';
    grupos.forEach(g=>{
      const required=g.tipo==="obrigatorio";
      const max=Number(g.maximo_escolhas|| (required?1:999));
      html+='<div data-group="'+esc(g.id)+'" data-type="'+esc(g.tipo)+'" data-min="'+Number(g.minimo_escolhas|| (required?1:0))+'" data-max="'+max+'" style="border-top:1px solid #e4ece5;padding:15px 0 5px"><h3 style="margin:0 0 4px;font-size:17px">'+esc(g.titulo)+'</h3><p style="margin:0 0 8px;color:#6b786e;font-size:13px">'+(required?"Escolha a opção obrigatória":g.tipo==="gratis"?"Escolhas sem custo adicional":"Adicionais pagos, se desejar")+'</p>';
      g.opcoes.forEach(o=>{
        const radio=required && Number(g.maximo_escolhas ?? 1)===1;
        const price=Number(o.preco_app||0);
        html+='<label style="display:flex;align-items:center;gap:10px;padding:11px;border:1px solid #e0e9e1;border-radius:11px;margin:7px 0;min-height:48px"><input style="width:19px;height:19px;accent-color:#168a45;flex:none" type="'+(radio?"radio":"checkbox")+'" name="ligfood-grupo-'+esc(g.id)+'" value="'+esc(o.id)+'" data-group-id="'+esc(g.id)+'"><span style="flex:1">'+esc(o.nome)+'</span><strong style="font-size:13px;color:#096b35;white-space:nowrap">'+(price>0?"+"+money(price):"Grátis")+'</strong></label>';
      });
      html+='</div>';
    });
    html+='<div style="position:sticky;bottom:-20px;background:#fff;padding:14px 0 0;border-top:1px solid #e5ece6"><div style="display:flex;justify-content:space-between;align-items:center"><strong>Total do produto</strong><strong data-total style="font-size:22px;color:#096b35">'+money(base)+'</strong></div><p data-error role="alert" style="color:#b42318;font-size:13px;min-height:18px;margin:6px 0"></p><button type="button" data-add style="width:100%;border:0;border-radius:12px;background:#168a45;color:white;font-weight:800;padding:15px;font-size:15px">ADICIONAR AO CARRINHO</button></div>';
    painel.innerHTML=html; modal.appendChild(painel); document.body.appendChild(modal);
    const selected=()=>[...painel.querySelectorAll('input:checked')];
    const update=()=>{
      const extra=selected().reduce((sum,input)=>sum+Number(grupos.flatMap(g=>g.opcoes).find(o=>String(o.id)===input.value)?.preco_app||0),0);
      painel.querySelector("[data-total]").textContent=money(base+extra);
    };
    painel.addEventListener("change",update);
    painel.querySelector("[data-close]").addEventListener("click",fecharModal);
    modal.addEventListener("click",e=>{if(e.target===modal)fecharModal();});
    painel.querySelector("[data-add]").addEventListener("click",()=>{
      const choices=selected();
      for(const g of grupos){
        const count=choices.filter(i=>String(i.dataset.groupId)===String(g.id)).length;
        const min=Number(g.minimo_escolhas ?? (g.tipo==="obrigatorio"?1:0));
        const max=Number(g.maximo_escolhas ?? (g.tipo==="obrigatorio"?1:999));
        if(count<min){painel.querySelector("[data-error]").textContent='Escolha pelo menos '+min+' opção(ões) em "'+g.titulo+'".';return;}
        if(count>max){painel.querySelector("[data-error]").textContent='Escolha no máximo '+max+' opção(ões) em "'+g.titulo+'".';return;}
      }
      const opcoes=choices.map(input=>{
        const o=grupos.flatMap(g=>g.opcoes).find(item=>String(item.id)===input.value);
        return {opcao_id:o.id,nome:o.nome,preco:Number(o.preco_app||0)};
      });
      adicionarComOpcoes(produto,restaurante,opcoes);
      fecharModal();
    });
    update();
  }

  const adicionarOriginal=window.adicionarProdutoLigfood;
  if(typeof adicionarOriginal!=="function"){console.warn("LIGFOOD: função original de carrinho não encontrada.");return;}
  window.adicionarProdutoLigfood=async function(produto,restaurante){
    if(!produto||!restaurante)return;
    try{
      const grupos=await carregarGrupos(produto.id);
      if(!grupos.length){adicionarOriginal(produto,restaurante);return;}
      abrirSeletor(produto,restaurante,grupos);
    }catch(error){
      console.error("LIGFOOD: não foi possível carregar complementos.",error);
      alert("Não foi possível carregar as opções deste produto. Tente novamente.");
    }
  };
})();
