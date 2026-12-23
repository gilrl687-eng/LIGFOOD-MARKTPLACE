alter table public.entregas
  add column if not exists codigo_entrega_confirmado_em timestamptz;

comment on column public.entregas.codigo_entrega_confirmado_em is
  'Momento em que a confirmação do código de retirada foi concluída.';