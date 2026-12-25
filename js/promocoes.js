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
