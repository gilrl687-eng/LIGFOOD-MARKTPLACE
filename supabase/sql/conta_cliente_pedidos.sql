-- =========================================================
-- LIGFOOD MARKETPLACE
-- MIGRAÇÃO: CONTA DO CLIENTE E VÍNCULO DOS PEDIDOS
-- Esta migração preserva cliente_id (BIGINT) e cria uma
-- coluna UUID separada para o usuário do Supabase Auth.
-- =========================================================

BEGIN;

-- 1. Vínculo do pedido com a conta autenticada do cliente.
ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS cliente_auth_id uuid;

-- 2. Chave estrangeira, criada somente se ainda não existir.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'pedidos_cliente_auth_id_fkey'
      AND conrelid = 'public.pedidos'::regclass
  ) THEN
    ALTER TABLE public.pedidos
      ADD CONSTRAINT pedidos_cliente_auth_id_fkey
      FOREIGN KEY (cliente_auth_id)
      REFERENCES auth.users(id)
      ON DELETE SET NULL;
  END IF;
END
$$;

-- 3. Índice para localizar rapidamente os pedidos do cliente.
CREATE INDEX IF NOT EXISTS idx_pedidos_cliente_auth_id
  ON public.pedidos (cliente_auth_id);

-- 4. Remover somente a antiga regra pública de INSERT.
-- As regras de consulta/atualização do Master e restaurantes
-- não são alteradas por esta migração.
DROP POLICY IF EXISTS "Clientes podem enviar pedidos"
  ON public.pedidos;

-- 5. Somente usuários autenticados podem inserir pedidos
-- vinculados ao próprio usuário.
DROP POLICY IF EXISTS "Clientes autenticados enviam seus pedidos"
  ON public.pedidos;

CREATE POLICY "Clientes autenticados enviam seus pedidos"
  ON public.pedidos
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = cliente_auth_id);

-- 6. Cliente autenticado pode consultar somente os próprios pedidos.
DROP POLICY IF EXISTS "Clientes consultam seus pedidos"
  ON public.pedidos;

CREATE POLICY "Clientes consultam seus pedidos"
  ON public.pedidos
  FOR SELECT
  TO authenticated
  USING (auth.uid() = cliente_auth_id);

COMMIT;

-- =========================================================
-- FIM DA MIGRAÇÃO
-- =========================================================
