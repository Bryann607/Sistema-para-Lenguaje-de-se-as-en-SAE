#!/usr/bin/env python3
"""Construye el sitio de Vercel: módulo público + panel admin + funciones /api.
GitHub Pages continúa usando tools/armar_sitio.py y publica solo index.html.
"""
import json
import os
import re
import shutil
from pathlib import Path
import armar_sitio

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "_site"


def main():
    # Reutiliza las comprobaciones y el armado público ya existente.
    armar_sitio.main()

    # El panel de administración solo se incluye en Vercel. Los datos siguen
    # protegidos por autenticación Supabase + políticas RLS del esquema SQL.
    shutil.copy2(ROOT / "admin.html", OUT / "admin.html")
    shutil.copytree(ROOT / "js", OUT / "js", dirs_exist_ok=True)
    shutil.copytree(ROOT / "data" / "dataset", OUT / "data" / "dataset", dirs_exist_ok=True)

    # Las variables de entorno se inyectan durante el build; solo se expone la
    # clave publishable/anon, nunca service_role ni GROQ_API_KEY.
    cfg = (OUT / "js" / "config.js").read_text(encoding="utf-8")
    supabase_url = os.getenv("SUPABASE_URL", "").strip()
    supabase_key = os.getenv("SUPABASE_ANON_KEY", "").strip()

    if os.getenv("VERCEL") == "1" and (not supabase_url or not supabase_key):
        raise SystemExit(
            "ERROR: faltan SUPABASE_URL y/o SUPABASE_ANON_KEY en Vercel → Settings → Environment Variables. "
            "Agrega ambas para Production y vuelve a desplegar."
        )

    if supabase_url:
        cfg = re.sub(r"export const SUPABASE_URL = .*?;",
                     "export const SUPABASE_URL = " + json.dumps(supabase_url) + ";", cfg)
    if supabase_key:
        cfg = re.sub(r"export const SUPABASE_ANON_KEY = .*?;",
                     "export const SUPABASE_ANON_KEY = " + json.dumps(supabase_key) + ";", cfg)
    (OUT / "js" / "config.js").write_text(cfg, encoding="utf-8")

    print("Sitio Vercel armado: index.html + admin.html + API.")
    print("Supabase:", "configurado desde variables de entorno" if supabase_url and supabase_key else "usa valores públicos de respaldo")


if __name__ == "__main__":
    main()
