#!/usr/bin/env python3
"""Valida a sintaxe SQL externa das migrations com o parser PostgreSQL."""
from pathlib import Path
import sys

from pglast import parse_sql

migration_root = Path("supabase/migrations")
test_root = Path("supabase/tests")
files = sorted(migration_root.glob("*.sql")) + sorted(test_root.glob("*.sql"))
if not files:
    print("ERRO: nenhuma migration SQL encontrada.")
    sys.exit(1)

errors = []
for path in files:
    try:
        parse_sql(path.read_text(encoding="utf-8"))
    except Exception as exc:
        errors.append((path, exc))

if errors:
    for path, exc in errors:
        print(f"ERRO SQL em {path}: {exc}")
    sys.exit(1)

print(f"OK: sintaxe PostgreSQL externa validada em {len(files)} migrations.")
print("Nota: corpos PL/pgSQL e comportamento em banco exigem testes de integração.");
