-- LIGFOOD | Retoma distribuição normal após rejeição/expiração da avaliação pelo Master.
-- A oferta especial aceita/recusada é tratada pela RPC de resposta do entregador.

begin;

create or replace function public.ligfood_retomar_distribuicao_apos_decisao_agrupamento()
returns trigger
language plpgsql
security definer
set search_path = 'pg_catalog', 'public'
as $function$
begin
  if new.status in ('rejeitado_master','expirado')
     and old.status is distinct from new.status then
    perform public.ligfood_chamar_distribuicao_agrupamento(
      new.pedido_b_id,
      'UPDATE',
      null,
      null
    );
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_ligfood_retomar_distribuicao_agrupamento
on private.ligfood_avaliacoes_agrupamento;

create trigger trg_ligfood_retomar_distribuicao_agrupamento
after update of status on private.ligfood_avaliacoes_agrupamento
for each row
execute function public.ligfood_retomar_distribuicao_apos_decisao_agrupamento();

revoke all on function public.ligfood_retomar_distribuicao_apos_decisao_agrupamento()
from public, anon, authenticated;

commit;
