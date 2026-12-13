"""API de pontuações: salvar resultado solo, perfil e ranking.

O XP é calculado no servidor (pontos ÷ 10, como no jogo solo) — o cliente
nunca manda XP pronto. Payloads são validados com limites plausíveis por
modo para dificultar pontuação inventada.
"""
from flask import Blueprint, jsonify, request
from sqlalchemy import func, or_

from .auth import current_user, erro, login_required
from .models import DuelMatch, DuelParticipant, Feedback, Score, User, db
from .questions import (MAX_POINTS_PER_ROUND, SOLO_MODES, TRAILS,
                        category_options)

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
