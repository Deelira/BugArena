#!/usr/bin/env python3
"""Regenera ``app/questions.json`` a partir do ``index.html`` da demo.

O banco de perguntas do servidor é o MESMO da demo pública: este script
extrai o array ``BANK`` do JavaScript (usando o Node para avaliar o
literal com segurança) e grava em JSON, validando a contagem.

Uso:  python scripts/extract_questions.py   (requer Node instalado)
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

NODE_CODE = r"""
const fs = require("fs");
const html = fs.readFileSync(process.argv[1], "utf8");
const match = html.match(/var BANK = (\[[\s\S]*?\n\]);/);
if (!match) { console.error("Array BANK não encontrado no index.html"); process.exit(1); }
process.stdout.write(JSON.stringify(eval(match[1])));
"""


def main():
    result = subprocess.run(
        ["node", "-e", NODE_CODE, str(ROOT / "index.html")],
        capture_output=True, text=True)
    if result.returncode != 0:
        sys.exit(f"Falha ao extrair perguntas: {result.stderr.strip()}")
    bank = json.loads(result.stdout)
    if len(bank) != 100:
        sys.exit(f"Esperava 100 desafios, extraí {len(bank)}. Nada foi gravado.")
    target = ROOT / "app" / "questions.json"
    target.write_text(json.dumps(bank, ensure_ascii=False, indent=1) + "\n",
                      encoding="utf-8")
    print(f"OK: {len(bank)} perguntas gravadas em {target.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
