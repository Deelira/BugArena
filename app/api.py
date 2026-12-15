"""API de pontuações: salvar resultado solo, perfil e ranking.

O XP é calculado no servidor (pontos ÷ 10, como no jogo solo) — o cliente
nunca manda XP pronto. Payloads são validados com limites plausíveis por
modo para dificultar pontuação inventada.
"""
import random
import secrets
import string
from datetime import datetime, timedelta, timezone

from flask import Blueprint, jsonify, request
from sqlalchemy import func, or_

from .auth import current_user, erro, login_required
from .learning import log_answer, report_for_user, review_question_ids
from .models import (Challenge, ChallengeAttempt, ChallengeEntry, DuelMatch,
                     DuelParticipant, Feedback, Score, User, db)
from .questions import (BANK, MAX_POINTS_PER_ROUND, SOLO_MODES, TRAILS,
                        category_label, category_options, check_answer,
                        correct_answer_payload, public_question,
                        question_by_id, question_id,
                        questions_for_category)

api_bp = Blueprint("api", __name__, url_prefix="/api")


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def xp_from_points(points):
    return round(points / 10)


@api_bp.post("/scores")
@login_required
def save_score():
    user = current_user()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return erro("Envie o resultado em JSON.")

    mode = data.get("mode")
    if mode not in SOLO_MODES:
        return erro("Modo de jogo inválido.")
    rounds = SOLO_MODES[mode]["rounds"]

    client_match_id = data.get("client_match_id")
    if not isinstance(client_match_id, str) or not 1 <= len(client_match_id) <= 64:
        return erro("Identificador da partida inválido.")

    score, correct, total = data.get("score"), data.get("correct"), data.get("total")
    best_streak = data.get("best_streak", 0)
    if not all(_is_int(v) for v in (score, correct, total, best_streak)):
        return erro("Pontuação, acertos e total devem ser números inteiros.")
    if not 1 <= total <= rounds:
        return erro(f"Total de perguntas fora do esperado para o modo (1 a {rounds}).")
    if not 0 <= correct <= total:
        return erro("Acertos não podem passar do total de perguntas.")
    if not 0 <= score <= total * MAX_POINTS_PER_ROUND:
        return erro("Pontuação acima do máximo possível para a partida.")
    if correct == 0 and score != 0:
        return erro("Sem acertos, a pontuação deve ser zero.")
    if not 0 <= best_streak <= correct:
        return erro("Melhor sequência inválida.")

    # respostas pergunta a pergunta (relatório + revisão dos erros).
    # Opcional para clientes antigos; quando vem, precisa bater com o total.
    answers = data.get("answers")
    clean_answers = None
    if answers is not None:
        if not isinstance(answers, list) or len(answers) != total:
            return erro("Respostas da partida não batem com o total de perguntas.")
        clean_answers = []
        for item in answers:
            if not isinstance(item, dict) or not _is_int(item.get("i")) \
                    or not 0 <= item["i"] < len(BANK) \
                    or not isinstance(item.get("ok"), bool):
                return erro("Respostas da partida inválidas.")
            clean_answers.append((BANK[item["i"]], item["ok"]))
        if sum(1 for _, ok in clean_answers if ok) != correct:
            return erro("Respostas da partida não batem com os acertos.")

    breakdown = data.get("trail_breakdown") or {}
    if not isinstance(breakdown, dict):
        return erro("Desempenho por trilha inválido.")
    clean_breakdown = {}
    sum_correct = sum_total = 0
    for trail, stats in breakdown.items():
        if trail not in TRAILS or not isinstance(stats, dict):
            return erro("Desempenho por trilha inválido.")
        c, t = stats.get("correct"), stats.get("total")
        if not (_is_int(c) and _is_int(t)) or not 0 <= c <= t or t < 1:
            return erro("Desempenho por trilha inválido.")
        clean_breakdown[trail] = {"correct": c, "total": t}
        sum_correct += c
        sum_total += t
    if clean_breakdown and (sum_total != total or sum_correct != correct):
        return erro("Desempenho por trilha não bate com o resultado da partida.")
    if clean_answers is not None:
        # com as respostas na mão, o servidor monta o desempenho sozinho
        clean_breakdown = {}
        for question, ok in clean_answers:
            row = clean_breakdown.setdefault(question["t"],
                                             {"correct": 0, "total": 0})
            row["total"] += 1
            row["correct"] += 1 if ok else 0

    # idempotência: clique duplo / retry de rede não duplica XP
    existing = Score.query.filter_by(user_id=user.id, client_match_id=client_match_id).first()
    if existing:
        return jsonify({"saved": False, "already_saved": True,
                        "score": existing.public_dict(), "xp_total": user.xp_total})

    xp_gained = xp_from_points(score)
    record = Score(user_id=user.id, client_match_id=client_match_id, mode=mode,
                   score=score, xp_gained=xp_gained, correct=correct, total=total,
                   best_streak=best_streak, trail_breakdown=clean_breakdown)
    user.xp_total += xp_gained
    db.session.add(record)
    db.session.flush()
    if clean_answers is not None:
        for question, ok in clean_answers:
            log_answer(user.id, question, "solo", ok, ref_id=record.id)
    db.session.commit()
    return jsonify({"saved": True, "score": record.public_dict(),
                    "xp_gained": xp_gained, "xp_total": user.xp_total}), 201


def _duel_stats(user_id):
    # partidas novas (vários jogadores): uma linha por participante
    parts = DuelParticipant.query.filter_by(user_id=user_id).all()
    played = len(parts)
    wins = sum(1 for part in parts if part.is_winner)
    draws = 0
    for part in parts:
        match = db.session.get(DuelMatch, part.match_id)
        if match and match.winner_id is None:
            draws += 1
    # partidas antigas 1 contra 1, sem linhas de participante
    known = {part.match_id for part in parts}
    legacy = [m for m in DuelMatch.query.filter(
        or_(DuelMatch.player1_id == user_id, DuelMatch.player2_id == user_id)).all()
        if m.id not in known]
    played += len(legacy)
    wins += sum(1 for m in legacy if m.winner_id == user_id)
    draws += sum(1 for m in legacy if m.winner_id is None)
    return {"played": played, "wins": wins, "draws": draws,
            "losses": played - wins - draws}


@api_bp.get("/profile")
@login_required
def profile():
    user = current_user()
    scores = Score.query.filter_by(user_id=user.id).order_by(Score.created_at.desc()).all()
    duels = _duel_stats(user.id)

    per_trail = {}
    for record in scores:
        for trail, stats in (record.trail_breakdown or {}).items():
            agg = per_trail.setdefault(trail, {"trail": trail, "label": TRAILS.get(trail, trail),
                                               "correct": 0, "total": 0})
            agg["correct"] += stats["correct"]
            agg["total"] += stats["total"]
    for agg in per_trail.values():
        agg["accuracy"] = round(100 * agg["correct"] / agg["total"]) if agg["total"] else 0

    return jsonify({
        "user": user.public_dict(include_email=True),
        "xp_total": user.xp_total,
        "level": user.level,
        "matches_played": len(scores) + duels["played"],
        "solo_matches": len(scores),
        "best_score": max((s.score for s in scores), default=0),
        "duels": duels,
        "per_trail": sorted(per_trail.values(), key=lambda a: a["trail"]),
        "recent_scores": [s.public_dict() for s in scores[:10]],
    })


@api_bp.get("/ranking")
def ranking():
    try:
        limit = int(request.args.get("limit", 10))
    except ValueError:
        return erro("Limite do ranking inválido.")
    limit = max(1, min(limit, 50))

    solo_counts = (db.session.query(Score.user_id, func.count(Score.id).label("n"))
                   .group_by(Score.user_id).subquery())
    rows = (db.session.query(User, func.coalesce(solo_counts.c.n, 0))
            .outerjoin(solo_counts, solo_counts.c.user_id == User.id)
            .filter(User.is_active.is_(True))
            .order_by(User.xp_total.desc(), User.username_lower.asc())
            .limit(limit).all())
    players = []
    for position, (user, solo_matches) in enumerate(rows, start=1):
        duels = _duel_stats(user.id)
        players.append({
            "position": position,
            "username": user.username,
            "xp_total": user.xp_total,
            "level": user.level,
            "matches_played": solo_matches + duels["played"],
            "duel_wins": duels["wins"],
        })
    return jsonify({"ranking": players})


@api_bp.get("/duel/categories")
def duel_categories():
    """Categorias que o anfitrião pode escolher, com a quantidade de
    perguntas de cada uma (para avisar quando pedir mais que o disponível)."""
    return jsonify({"categories": category_options(),
                    "round_options": [5, 10, 15, 20]})


# ---------- feedback dos jogadores (fim da partida) ----------

def _feedback_summary():
    """Média e comentários visíveis para a página pública (sem e-mails)."""
    count, average = db.session.query(
        func.count(Feedback.id), func.avg(Feedback.rating)).filter(
        Feedback.is_hidden.is_(False)).one()
    recent = (Feedback.query.filter(Feedback.is_hidden.is_(False),
                                    Feedback.comment != "")
              .order_by(Feedback.created_at.desc()).limit(12).all())
    return {
        "count": count or 0,
        "average": round(average, 2) if average else None,
        "recent": [f.public_dict() for f in recent],
    }


@api_bp.get("/feedback/public")
def feedback_public():
    return jsonify(_feedback_summary())


@api_bp.post("/feedback")
@login_required
def save_feedback():
    """Avaliação 1-5 ao fim da partida. Um por jogador por partida:
    enviar de novo na mesma partida atualiza nota/comentário."""
    user = current_user()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return erro("Envie a avaliação em JSON.")
    rating = data.get("rating")
    if not _is_int(rating) or not 1 <= rating <= 5:
        return erro("A nota deve ser de 1 a 5 estrelas.")
    comment = data.get("comment") or ""
    if not isinstance(comment, str) or len(comment) > 500:
        return erro("Comentário muito longo (máximo 500 caracteres).")
    comment = comment.strip()

    duel_match_id = data.get("duel_match_id")
    score_id = data.get("score_id")
    if duel_match_id is not None and not _is_int(duel_match_id):
        return erro("Partida inválida.")
    if score_id is not None and not _is_int(score_id):
        return erro("Partida inválida.")
    if duel_match_id is None and score_id is None:
        return erro("Informe a partida avaliada.")

    if duel_match_id is not None:
        match = db.session.get(DuelMatch, duel_match_id)
        played = match is not None and (
            match.player1_id == user.id or match.player2_id == user.id
            or DuelParticipant.query.filter_by(
                match_id=match.id, user_id=user.id).first() is not None)
        if not played:
            return erro("Você não jogou essa partida.", 403)
        context = "duel"
        existing = Feedback.query.filter_by(
            user_id=user.id, duel_match_id=duel_match_id).first()
    else:
        score = db.session.get(Score, score_id)
        if score is None or score.user_id != user.id:
            return erro("Você não jogou essa partida.", 403)
        context = "solo"
        existing = Feedback.query.filter_by(
            user_id=user.id, score_id=score_id).first()

    if existing:
        existing.rating = rating
        existing.comment = comment
        existing.is_hidden = False
        feedback = existing
    else:
        feedback = Feedback(user_id=user.id, duel_match_id=duel_match_id,
                            score_id=score_id, context=context,
                            rating=rating, comment=comment)
        db.session.add(feedback)
    db.session.commit()
    return jsonify({"ok": True, "feedback": feedback.public_dict(),
                    "summary": _feedback_summary()}), 201


# ---------- relatório de desempenho + revisão dos erros ----------

@api_bp.get("/report")
@login_required
def performance_report():
    """Desempenho do jogador por assunto, trilha e período (solo, duelo,
    desafio e revisão somados), com onde repassar primeiro."""
    return jsonify({"report": report_for_user(current_user().id)})


@api_bp.get("/review")
@login_required
def review_queue():
    """Fila de revisão personalizada: só o que errou e ainda não acertou
    depois. O texto da pergunta vai inteiro, sem resposta/explicação."""
    user = current_user()
    ids = review_question_ids(user.id)
    questions = [public_question(question_by_id(qid)) for qid in ids]
    return jsonify({"total_pending": len(ids), "questions": questions})


@api_bp.post("/review/answer")
@login_required
def review_answer():
    """Refaz uma pergunta da fila: servidor confere, explica e registra.
    Acertou, sai da fila; errou, continua para a próxima revisão.
    Revisão não dá XP (é treino, não farm)."""
    user = current_user()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return erro("Envie a resposta em JSON.")
    question = question_by_id(str(data.get("question_id") or ""))
    if question is None:
        return erro("Pergunta não encontrada.", 404)
    if question_id(question) not in review_question_ids(user.id, limit=100):
        return erro("Essa pergunta não está na sua fila de revisão.", 403)
    answer = data.get("answer")
    if question["type"] in ("mc", "bug"):
        limit = len(question.get("opts") or question["lines"])
        if not _is_int(answer) or not 0 <= answer < limit:
            return erro("Alternativa inválida.")
    elif not isinstance(answer, str) or len(answer) > 200:
        return erro("Digite sua resposta.")
    correct = check_answer(question, answer)
    log_answer(user.id, question, "review", correct)
    db.session.commit()
    return jsonify({
        "correct": correct,
        "correct_answer": correct_answer_payload(question),
        "remaining": len(review_question_ids(user.id)),
    })



# ---------- desafio assíncrono com prazo ----------

CHALLENGE_CODE_ALPHABET = "".join(
    c for c in string.ascii_uppercase + string.digits if c not in "ILO01")
CHALLENGE_DEADLINE_DAYS = (1, 3, 7, 14)
CHALLENGE_ROUND_SECONDS = 60


def _aware(value):
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _challenge_by_code(code):
    return Challenge.query.filter_by(
        code=str(code or "").strip().upper()).first()


def _challenge_open(challenge):
    return datetime.now(timezone.utc) < _aware(challenge.deadline_at)


def _challenge_ranking(challenge):
    entries = (ChallengeEntry.query.filter_by(challenge_id=challenge.id)
               .order_by(ChallengeEntry.points.desc(),
                         ChallengeEntry.finished_at.asc()).all())
    ranking = []
    for entry in entries:
        position = 1 + sum(1 for e in entries if e.points > entry.points)
        ranking.append({
            "position": position,
            "username": entry.user.username if entry.user else "?",
            "points": entry.points, "correct": entry.correct,
            "total": entry.total, "xp_gained": entry.xp_gained,
            "finished_at": entry.finished_at.isoformat() if entry.finished_at else None,
        })
    return ranking


def _challenge_dict(challenge, user=None):
    entry = attempt = None
    if user is not None:
        entry = ChallengeEntry.query.filter_by(
            challenge_id=challenge.id, user_id=user.id).first()
        attempt = ChallengeAttempt.query.filter_by(
            challenge_id=challenge.id, user_id=user.id).first()
    return {
        "code": challenge.code,
        "title": challenge.title,
        "creator": challenge.creator.username if challenge.creator else "?",
        "is_creator": bool(user and challenge.creator_id == user.id),
        "category": challenge.category,
        "category_label": category_label(challenge.category),
        "total_rounds": challenge.total_rounds,
        "deadline_at": _aware(challenge.deadline_at).isoformat(),
        "created_at": _aware(challenge.created_at).isoformat()
        if challenge.created_at else None,
        "open": _challenge_open(challenge),
        "players_finished": ChallengeEntry.query.filter_by(
            challenge_id=challenge.id).count(),
        "ranking": _challenge_ranking(challenge),
        "you_finished": entry is not None,
        "you_points": entry.points if entry else None,
        "you_answered": len(attempt.answers or {}) if attempt else 0,
    }


@api_bp.post("/challenges")
@login_required
def create_challenge():
    user = current_user()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return erro("Envie o desafio em JSON.")
    rounds = data.get("total_rounds", 10)
    if rounds not in (5, 10, 15, 20):
        return erro("Escolha 5, 10, 15 ou 20 perguntas.")
    category = data.get("category") or "todas"
    if category not in {o["id"] for o in category_options()}:
        return erro("Categoria inválida.")
    days = data.get("deadline_days", 3)
    if days not in CHALLENGE_DEADLINE_DAYS:
        return erro("Prazo inválido: escolha 1, 3, 7 ou 14 dias.")
    title = data.get("title") or ""
    if not isinstance(title, str) or len(title.strip()) > 60:
        return erro("Título muito longo (máximo 60 caracteres).")
    pool = questions_for_category(category)
    chosen = random.sample(pool, min(rounds, len(pool)))
    while True:
        code = "".join(secrets.choice(CHALLENGE_CODE_ALPHABET) for _ in range(6))
        if not _challenge_by_code(code):
            break
    challenge = Challenge(
        code=code, creator_id=user.id, title=title.strip(),
        category=category, total_rounds=len(chosen),
        question_ids=[question_id(q) for q in chosen],
        deadline_at=datetime.now(timezone.utc) + timedelta(days=days))
    db.session.add(challenge)
    db.session.commit()
    return jsonify({"challenge": _challenge_dict(challenge, user)}), 201


@api_bp.get("/challenges/mine")
@login_required
def my_challenges():
    user = current_user()
    created = (Challenge.query.filter_by(creator_id=user.id)
               .order_by(Challenge.created_at.desc()).limit(20).all())
    played_ids = [row[0] for row in db.session.query(ChallengeEntry.challenge_id)
                  .filter_by(user_id=user.id)]
    attempt_ids = [row[0] for row in db.session.query(ChallengeAttempt.challenge_id)
                   .filter_by(user_id=user.id)]
    joined = (Challenge.query.filter(Challenge.id.in_(set(played_ids + attempt_ids)),
                                     Challenge.creator_id != user.id)
              .order_by(Challenge.deadline_at.desc()).limit(20).all()) \
        if (played_ids or attempt_ids) else []
    return jsonify({
        "created": [_challenge_dict(c, user) for c in created],
        "joined": [_challenge_dict(c, user) for c in joined],
    })


@api_bp.get("/challenges/<code>")
def challenge_detail(code):
    """Quem tem o código/link vê o desafio e o ranking (sem e-mails);
    jogar exige login."""
    challenge = _challenge_by_code(code)
    if challenge is None:
        return erro("Desafio não encontrado. Confira o código.", 404)
    return jsonify({"challenge": _challenge_dict(challenge, current_user())})


def _presented_opts(challenge, user, index, question):
    """Alternativas embaralhadas do mesmo jeito em toda visita do mesmo
    jogador (semente fixa), para pausar/continuar sem trocar a ordem."""
    if question["type"] != "mc":
        return None
    opts = list(question["opts"])
    random.Random(f"{challenge.code}:{user.id}:{index}").shuffle(opts)
    return opts


@api_bp.post("/challenges/<code>/start")
@login_required
def challenge_start(code):
    """Começa (ou continua) a tentativa: devolve as perguntas com o texto
    inteiro, sem resposta certa, e o que já foi respondido."""
    user = current_user()
    challenge = _challenge_by_code(code)
    if challenge is None:
        return erro("Desafio não encontrado. Confira o código.", 404)
    entry = ChallengeEntry.query.filter_by(
        challenge_id=challenge.id, user_id=user.id).first()
    if entry is not None:
        return jsonify({"challenge": _challenge_dict(challenge, user),
                        "already_finished": True, "questions": []})
    if not _challenge_open(challenge):
        return erro("Esse desafio já passou do prazo. Veja o ranking final.", 410)
    attempt = ChallengeAttempt.query.filter_by(
        challenge_id=challenge.id, user_id=user.id).first()
    if attempt is None:
        attempt = ChallengeAttempt(challenge_id=challenge.id, user_id=user.id,
                                   answers={})
        db.session.add(attempt)
        db.session.commit()
    questions = []
    for index, qid in enumerate(challenge.question_ids or []):
        question = question_by_id(qid)
        if question is None:
            continue
        payload = public_question(
            question, _presented_opts(challenge, user, index, question))
        payload["index"] = index
        questions.append(payload)
    return jsonify({
        "challenge": _challenge_dict(challenge, user),
        "already_finished": False,
        "round_seconds": CHALLENGE_ROUND_SECONDS,
        "questions": questions,
        "answered_indexes": sorted(int(i) for i in (attempt.answers or {})),
    })


@api_bp.post("/challenges/<code>/answer")
@login_required
def challenge_answer(code):
    """Responde uma pergunta do desafio: servidor confere, pontua por
    acerto + velocidade, explica na hora e guarda (não dá para trocar).
    Na última resposta, fecha o resultado, soma o XP uma vez e devolve
    o ranking do desafio."""
    user = current_user()
    challenge = _challenge_by_code(code)
    if challenge is None:
        return erro("Desafio não encontrado. Confira o código.", 404)
    if not _challenge_open(challenge):
        return erro("Esse desafio já passou do prazo. Veja o ranking final.", 410)
    attempt = ChallengeAttempt.query.filter_by(
        challenge_id=challenge.id, user_id=user.id).first()
    if attempt is None:
        return erro("Comece o desafio antes de responder.", 409)
    if ChallengeEntry.query.filter_by(
            challenge_id=challenge.id, user_id=user.id).first() is not None:
        return erro("Você já terminou esse desafio.", 409)
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not _is_int(data.get("index")):
        return erro("Informe a pergunta respondida.")
    index = data["index"]
    qids = challenge.question_ids or []
    if not 0 <= index < len(qids):
        return erro("Pergunta inválida.")
    answers = dict(attempt.answers or {})
    if str(index) in answers:
        return erro("Você já respondeu essa pergunta.", 409)
    question = question_by_id(qids[index])
    if question is None:
        return erro("Pergunta não encontrada.", 404)
    answer = data.get("answer")  # None = tempo esgotado, sem resposta
    presented = _presented_opts(challenge, user, index, question)
    if answer is None:
        pass
    elif question["type"] in ("mc", "bug"):
        limit = len(presented or question.get("opts") or question["lines"])
        if not _is_int(answer) or not 0 <= answer < limit:
            return erro("Alternativa inválida.")
    elif not isinstance(answer, str) or len(answer) > 200:
        return erro("Digite sua resposta.")
    elapsed_ms = data.get("elapsed_ms", CHALLENGE_ROUND_SECONDS * 1000)
    if not _is_int(elapsed_ms):
        return erro("Tempo de resposta inválido.")
    elapsed_ms = max(0, min(elapsed_ms, CHALLENGE_ROUND_SECONDS * 1000))

    correct = answer is not None and check_answer(question, answer, presented)
    remaining = CHALLENGE_ROUND_SECONDS - elapsed_ms / 1000
    points = 500 + round(500 * remaining / CHALLENGE_ROUND_SECONDS) if correct else 0
    answers[str(index)] = {"answer": answer, "correct": correct,
                           "points": points, "elapsed_ms": elapsed_ms}
    attempt.answers = answers
    log_answer(user.id, question, "challenge", correct, points=points,
               ref_id=challenge.id)

    finished = len(answers) >= len(qids)
    entry = None
    if finished:
        total_points = sum(a["points"] for a in answers.values())
        total_correct = sum(1 for a in answers.values() if a["correct"])
        xp = xp_from_points(total_points)
        entry = ChallengeEntry(challenge_id=challenge.id, user_id=user.id,
                               points=total_points, correct=total_correct,
                               total=len(qids), xp_gained=xp)
        attempt.finished_at = datetime.now(timezone.utc)
        user.xp_total += xp
        db.session.add(entry)
    db.session.commit()
    payload = {
        "correct": correct, "points": points,
        "correct_answer": correct_answer_payload(question, presented),
        "answered": len(answers), "total_rounds": len(qids),
        "finished": finished,
    }
    if finished:
        payload["result"] = {
            "points": entry.points, "correct": entry.correct,
            "total": entry.total, "xp_gained": entry.xp_gained,
            "xp_total": user.xp_total,
        }
        payload["challenge"] = _challenge_dict(challenge, user)
    return jsonify(payload)
