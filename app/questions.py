"""Banco de desafios da BugArena.

As 100 perguntas vivem em ``questions.json``, extraídas do ``index.html``
da demo pública (mesma fonte, sem inventar nem perder nenhuma). Para
regenerar depois de editar a demo: ``python scripts/extract_questions.py``.

Formato de cada desafio (igual ao do front-end solo):
    t      trilha/período: logica, js, python, web, p1..p4
    s      disciplina (só nas perguntas de período, opcional)
    d      dificuldade 1..3
    type   "mc" (múltipla escolha) | "fill" (complete) | "bug" (ache o bug)
    q      enunciado
    code   trecho de código (opcional)
    opts   alternativas (mc)          a  índice da certa (mc/bug)
    lines  linhas clicáveis (bug)     accept  respostas aceitas (fill)
    hint   dica (opcional)            exp  explicação pós-resposta
"""
import json
import random
import re
from pathlib import Path

TRAILS = {
    "logica": "Lógica",
    "js": "JavaScript",
    "python": "Python",
    "web": "Web & API",
    "p1": "1º período",
    "p2": "2º período",
    "p3": "3º período",
    "p4": "4º período",
}

# Modos solo e limites plausíveis de pontuação (usados na validação da API).
# Pontuação por acerto no front: até 1000 + 100 de bônus de sequência.
SOLO_MODES = {
    "quiz": {"name": "Quiz Relâmpago", "rounds": 8},
    "complete": {"name": "Complete o Código", "rounds": 8},
    "bug": {"name": "Ache o Bug", "rounds": 8},
    "duelo": {"name": "Duelo de Código (contra o bot)", "rounds": 5},
    "maratona": {"name": "Maratona de Férias", "rounds": 20},
}
MAX_POINTS_PER_ROUND = 1100


def _load_bank():
    path = Path(__file__).with_name("questions.json")
    bank = json.loads(path.read_text(encoding="utf-8"))
    _validate_bank(bank)
    return bank


def _validate_bank(bank):
    """Falha cedo (na subida do servidor) se o banco estiver quebrado."""
    assert isinstance(bank, list) and len(bank) == 100, (
        f"Banco de perguntas deveria ter 100 desafios, tem {len(bank)}"
    )
    for i, q in enumerate(bank):
        assert q.get("t") in TRAILS, f"pergunta {i}: trilha inválida {q.get('t')!r}"
        assert q.get("d") in (1, 2, 3), f"pergunta {i}: dificuldade inválida"
        assert isinstance(q.get("q"), str) and q["q"].strip(), f"pergunta {i}: sem enunciado"
        assert isinstance(q.get("exp"), str) and q["exp"].strip(), f"pergunta {i}: sem explicação"
        tipo = q.get("type")
        if tipo == "mc":
            assert isinstance(q.get("opts"), list) and len(q["opts"]) >= 2, f"pergunta {i}: opts"
            assert isinstance(q.get("a"), int) and 0 <= q["a"] < len(q["opts"]), f"pergunta {i}: a"
        elif tipo == "bug":
            assert isinstance(q.get("lines"), list) and len(q["lines"]) >= 2, f"pergunta {i}: lines"
            assert isinstance(q.get("a"), int) and 0 <= q["a"] < len(q["lines"]), f"pergunta {i}: a"
        elif tipo == "fill":
            assert isinstance(q.get("accept"), list) and q["accept"], f"pergunta {i}: accept"
            assert all(isinstance(x, str) for x in q["accept"]), f"pergunta {i}: accept não-texto"
        else:
            raise AssertionError(f"pergunta {i}: tipo desconhecido {tipo!r}")


BANK = _load_bank()


def sample_duel_questions(rounds, rng=None):
    """Sorteia as perguntas de um duelo (mc, bug e fill, sem repetir)."""
    rng = rng or random
    return rng.sample(BANK, rounds)


def normalize_fill(value):
    """Mesma normalização do front solo: minúsculas, sem espaços nem ';' final."""
    text = str(value).lower()
    text = re.sub(r"\s+", "", text)
    text = re.sub(r";+$", "", text)
    text = re.sub(r'^"|"$', "", text)
    return text


def check_answer(question, answer, presented_opts=None):
    """Confere a resposta de um jogador. ``presented_opts`` é a ordem das
    alternativas como foram mostradas no duelo (embaralhadas pelo servidor)."""
    tipo = question["type"]
    if tipo == "mc":
        if not isinstance(answer, int) or isinstance(answer, bool):
            return False
        opts = presented_opts if presented_opts is not None else question["opts"]
        if not 0 <= answer < len(opts):
            return False
        return opts[answer] == question["opts"][question["a"]]
    if tipo == "bug":
        return isinstance(answer, int) and not isinstance(answer, bool) and answer == question["a"]
    if tipo == "fill":
        if not isinstance(answer, str):
            return False
        return any(normalize_fill(answer) == normalize_fill(ok) for ok in question["accept"])
    return False


def public_question(question, presented_opts=None):
    """Versão segura para enviar ao cliente ANTES da resposta:
    sem índice da certa, sem respostas aceitas, sem explicação e sem dica."""
    data = {
        "type": question["type"],
        "q": question["q"],
        "trail": question["t"],
        "trail_label": TRAILS[question["t"]],
        "subject": question.get("s"),
        "difficulty": question["d"],
        "code": question.get("code"),
    }
    if question["type"] == "mc":
        data["opts"] = list(presented_opts if presented_opts is not None else question["opts"])
    if question["type"] == "bug":
        data["lines"] = list(question["lines"])
    return data


def correct_answer_payload(question, presented_opts=None):
    """Resposta certa + explicação, só reveladas no fim da rodada."""
    tipo = question["type"]
    if tipo == "mc":
        opts = presented_opts if presented_opts is not None else question["opts"]
        index = opts.index(question["opts"][question["a"]])
        text = question["opts"][question["a"]]
    elif tipo == "bug":
        index = question["a"]
        text = f"Linha {index + 1}: {question['lines'][index].strip()}"
    else:  # fill
        index = None
        text = question["accept"][0] or "(não faltava nada)"
    return {"index": index, "text": text, "explanation": question["exp"]}
