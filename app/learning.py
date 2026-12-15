"""Relatório de desempenho e revisão personalizada dos erros.

Tudo sai do registro resposta a resposta (``answer_logs``): solo, duelo
online, desafio assíncrono e a própria revisão alimentam o mesmo
histórico. Partidas solo antigas (antes do registro por pergunta)
entram no relatório pelo ``trail_breakdown`` já salvo, sem duplicar:
só contam as que não têm respostas registradas.
"""
from datetime import datetime, timedelta, timezone

from .models import AnswerLog, Score, db
from .questions import TRAILS, question_by_id, question_id

PERIODS = ("p1", "p2", "p3", "p4")
TRAIL_ONLY = ("logica", "js", "python", "web")


def log_answer(user_id, question, context, correct, points=0, ref_id=None):
    """Registra uma resposta. Não faz commit: quem chama fecha a transação."""
    entry = AnswerLog(
        user_id=user_id, question_id=question_id(question),
        trail=question["t"], subject=question.get("s"),
        context=context, correct=bool(correct), points=int(points or 0),
        ref_id=ref_id)
    db.session.add(entry)
    return entry


def _bucket(store, key, label):
    return store.setdefault(key, {"id": key, "label": label,
                                  "correct": 0, "total": 0})


def _finish(store):
    rows = list(store.values())
    for row in rows:
        row["accuracy"] = round(100 * row["correct"] / row["total"]) if row["total"] else 0
    return rows


def _aggregate(logs, legacy_scores=()):
    """Agrupa respostas por trilha, período e assunto (cadeira)."""
    by_trail, by_period, by_subject = {}, {}, {}
    total = correct = 0

    def add(trail, subject, ok, count=1):
        nonlocal total, correct
        total += count
        correct += ok
        row = _bucket(by_trail, trail, TRAILS.get(trail, trail))
        row["total"] += count
        row["correct"] += ok
        if trail in PERIODS:
            row = _bucket(by_period, trail, TRAILS[trail])
            row["total"] += count
            row["correct"] += ok
        label = subject or TRAILS.get(trail, trail)
        key = f"{trail}:{label}"
        row = _bucket(by_subject, key, label)
        row["trail"] = trail
        row["trail_label"] = TRAILS.get(trail, trail)
        row["total"] += count
        row["correct"] += ok

    for log in logs:
        add(log.trail, log.subject, 1 if log.correct else 0)
    # legado: partida solo antiga só tem o agregado por trilha
    for score in legacy_scores:
        for trail, stats in (score.trail_breakdown or {}).items():
            if trail in TRAILS:
                add(trail, None, stats.get("correct", 0), stats.get("total", 0))

    trail_rows = _finish(by_trail)
    order = {t: i for i, t in enumerate(TRAIL_ONLY + PERIODS)}
    trail_rows.sort(key=lambda r: order.get(r["id"], 99))
    period_rows = _finish(by_period)
    period_rows.sort(key=lambda r: r["id"])
    subject_rows = _finish(by_subject)
    subject_rows.sort(key=lambda r: (r["accuracy"], -r["total"], r["label"]))
    return {
        "answered": total,
        "correct": correct,
        "accuracy": round(100 * correct / total) if total else 0,
        "by_trail": trail_rows,
        "by_period": period_rows,
        "by_subject": subject_rows,
    }


def _legacy_scores(user_id=None):
    """Partidas solo sem registro por pergunta (histórico antigo)."""
    logged_refs = {row[0] for row in db.session.query(AnswerLog.ref_id)
                   .filter(AnswerLog.context == "solo",
                           AnswerLog.ref_id.isnot(None)).distinct()}
    query = Score.query
    if user_id is not None:
        query = query.filter_by(user_id=user_id)
    return [s for s in query.all() if s.id not in logged_refs]


def _weakest(rows, min_total=2):
    """Onde repassar primeiro: menor precisão com amostra mínima."""
    candidates = [r for r in rows if r["total"] >= min_total] or list(rows)
    if not candidates:
        return None
    return min(candidates, key=lambda r: (r["accuracy"], -r["total"]))


def report_for_user(user_id):
    logs = (AnswerLog.query.filter_by(user_id=user_id)
            .order_by(AnswerLog.created_at.asc()).all())
    report = _aggregate(logs, _legacy_scores(user_id))

    by_context = {}
    for log in logs:
        row = _bucket(by_context, log.context, log.context)
        row["total"] += 1
        row["correct"] += 1 if log.correct else 0
    report["by_context"] = _finish(by_context)

    now = datetime.now(timezone.utc)
    for days, key in ((7, "last_7_days"), (30, "last_30_days")):
        since = now - timedelta(days=days)
        recent = [log for log in logs
                  if log.created_at and _aware(log.created_at) >= since]
        report[key] = {
            "answered": len(recent),
            "correct": sum(1 for log in recent if log.correct),
            "accuracy": round(100 * sum(1 for log in recent if log.correct)
                              / len(recent)) if recent else 0,
        }

    report["weakest_subject"] = _weakest(report["by_subject"])
    report["weakest_period"] = _weakest(report["by_period"])
    report["strongest_subject"] = (
        max(report["by_subject"], key=lambda r: (r["accuracy"], r["total"]))
        if report["by_subject"] else None)
    report["review_pending"] = len(review_question_ids(user_id))
    return report


def _aware(value):
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def review_question_ids(user_id, limit=20):
    """Perguntas para refazer: as que o jogador errou e ainda não acertou
    depois (em qualquer contexto). Errou de novo na revisão? Continua na
    fila. Acertou depois? Sai da fila."""
    logs = (AnswerLog.query.filter_by(user_id=user_id)
            .order_by(AnswerLog.created_at.asc(), AnswerLog.id.asc()).all())
    pending = {}  # question_id -> última vez que errou (ordem de inserção)
    for log in logs:
        if log.correct:
            pending.pop(log.question_id, None)
        else:
            pending.pop(log.question_id, None)
            pending[log.question_id] = log
    # mais recentes primeiro, só perguntas que ainda existem no banco
    ids = [qid for qid in reversed(list(pending)) if question_by_id(qid)]
    return ids[:limit]


def admin_report():
    """Visão do dono: desempenho de todo mundo junto, por trilha/período/
    assunto, para enxergar onde a turma está travando."""
    logs = AnswerLog.query.all()
    report = _aggregate(logs, _legacy_scores())
    report["players_with_answers"] = len({log.user_id for log in logs})
    report["weakest_subject"] = _weakest(report["by_subject"])
    report["weakest_period"] = _weakest(report["by_period"])
    return report
