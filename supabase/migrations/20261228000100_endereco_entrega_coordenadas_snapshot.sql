-- Snapshot imutável do ponto de entrega e entrega de coordenadas ao entregador.
alter table public.pedidos
  add column if not exists latitude_entrega double precision,
  add column if not exists longitude_entrega double precision;

create or replace function public.ligfood_dados_rota_oferta_entregador(p_pedido_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'auth'
as $function$
declare
  v_entregador_id bigint;
  v_dados jsonb;
begin
  if auth.uid() is null then
    return null;
  end if;

  select e.id
    into v_entregador_id
  from public.entregadores e
  where e.auth_user_id = auth.uid()
    and e.ativo = true
  limit 1;

  if v_entregador_id is null then
    return null;
  end if;

  select jsonb_build_object(
    'pedido_id', p.id,
    'restaurante_id', r.id,
    'restaurante', r.nome,
    'endereco_restaurante', r.endereco,
    'endereco_cliente', p.endereco_entrega,
    'latitude_cliente', p.latitude_entrega,
    'longitude_cliente', p.longitude_entrega,
    'nome_cliente', case
      when p.status = 'out_for_delivery'
       and p.etapa_entrega in ('saiu_para_entrega', 'chegou_cliente', 'entregue')
       and p.status_aceite_entregador = 'accepted'
      then p.nome_cliente
      else null
    end,
    'codigo_retirada', p.codigo_retirada
  )
  into v_dados
  from public.pedidos p
  join public.restaurantes r on r.id = p.restaurante_id
  where p.id = p_pedido_id
    and p.entregador_id = v_entregador_id
    and coalesce(p.status_aceite_entregador, 'pending') in ('pending', 'accepted')
    and lower(coalesce(p.status, '')) not in ('cancelled', 'delivered')
  limit 1;

  return v_dados;
end;
$function$;

create or replace function public.ligfood_listar_pedidos_entregador()
returns setof jsonb
language sql
stable
security definer
set search_path to 'public', 'auth'
as $function$
  select case
    when p.status = 'out_for_delivery'
      and p.etapa_entrega in ('saiu_para_entrega', 'chegou_cliente')
    then to_jsonb(p)
    when p.status_aceite_entregador = 'accepted'
      and p.etapa_entrega in ('chegou_restaurante', 'chegou_ao_restaurante')
    then (to_jsonb(p) - array[
      'telefone_cliente','endereco_entrega','cliente_id','endereco_id','observacoes',
      'latitude_entrega','longitude_entrega'
    ]::text[])
    else to_jsonb(p) - array[
      'nome_cliente','telefone_cliente','endereco_entrega','cliente_id','endereco_id','observacoes',
      'latitude_entrega','longitude_entrega'
    ]::text[]
  end
  from public.pedidos p
  join public.entregadores e on e.id = p.entregador_id
  where auth.uid() is not null
    and e.auth_user_id = auth.uid()
    and e.ativo = true
  order by p.criado_em desc;
$function$;
