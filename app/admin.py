"""Super admin da BugArena: painel /admin + API /api/admin.

Só quem tem is_admin entra. A conta do dono vira admin pelas variáveis
de ambiente ADMIN_USERNAME ou ADMIN_EMAIL (ver auth.promote_admin_from_env
e a promoção na inicialização em app/__init__.py).

Ações destrutivas (excluir conta, resetar estatísticas) pedem confirmação
no front e nunca atingem a própria conta admin logada. Senha/hash nunca
sai daqui.
"""
from flask import Blueprint, jsonify, render_template, request
from sqlalchemy import func, or_

from .auth import admin_required, current_user, erro
from .learning import admin_report
from .models import (AnswerLog, Challenge, ChallengeAttempt, ChallengeEntry,
                     DuelMatch, DuelParticipant, Feedback, Score, User, db)

admin_bp = Blueprint("admin", __name__)


def _iso(value):
    return value.isoformat() if value else None


def _user_stats(user):
    """Resumo de uma conta para a lista do painel."""
    solo = Score.query.filter_by(user_id=user.id)
    solo_count = solo.count()
    last_solo = solo.order_by(Score.created_at.desc()).first()
    parts = DuelParticipant.query.filter_by(user_id=user.id).all()
    known = {p.match_id for p in parts}
    legacy = [m for m in DuelMatch.query.filter(
        or_(DuelMatch.player1_id == user.id,
            DuelMatch.player2_id == user.id)).all() if m.id not in known]
    duel_count = len(parts) + len(legacy)
    wins = sum(1 for p in parts if p.is_winner) + \
        sum(1 for m in legacy if m.winner_id == user.id)
    draws = 0
    last_duel_at = None
    for part in parts:
        match = db.session.get(DuelMatch, part.match_id)
        if match:
            if match.winner_id is None:
                draws += 1
            when = match.finished_at or match.created_at
            if when and (last_duel_at is None or when > last_duel_at):
                last_duel_at = when
    for match in legacy:
        if match.winner_id is None:
            draws += 1
        when = match.finished_at or match.created_at
        if when and (last_duel_at is None or when > last_duel_at):
            last_duel_at = when
    last_match_at = max(
        [d for d in (last_solo.created_at if last_solo else None, last_duel_at)
         if d], default=None)
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "is_admin": bool(user.is_admin),
        "is_active": bool(user.is_active),
        "xp_total": user.xp_total,
        "level": user.level,
        "created_at": _iso(user.created_at),
        "last_seen_at": _iso(user.last_seen_at),
        "solo_matches": solo_count,
        "duel_matches": duel_count,
        "matches_played": solo_count + duel_count,
        "duel_wins": wins,
        "duel_draws": draws,
        "duel_losses": duel_count - wins - draws,
        "last_match_at": _iso(last_match_at),
    }


def _feedback_dict(feedback):
    data = feedback.public_dict()
    data.update({
        "user_id": feedback.user_id,
        "email": feedback.user.email if feedback.user else None,
        "duel_match_id": feedback.duel_match_id,
        "score_id": feedback.score_id,
        "is_hidden": bool(feedback.is_hidden),
    })
    return data


@admin_bp.get("/admin")
def admin_page():
    user = current_user()
    if user is None or not user.is_admin:
        return (
            "<!doctype html><html lang='pt-BR'><meta charset='utf-8'>"
            "<title>BugArena — acesso restrito</title>"
            "<body style='font-family:sans-serif;padding:40px;text-align:center'>"
            "<h1>🔒 Acesso restrito</h1>"
            "<p>Esta área é só do administrador da BugArena.</p>"
            "<p><a href='/'>Voltar para o jogo</a></p></body></html>"
        ), 403
    return render_template("admin.html", admin_username=user.username)


@admin_bp.get("/api/admin/overview")
@admin_required
def overview():
    total_users = User.query.count()
    solo_players = {row[0] for row in db.session.query(Score.user_id).distinct()}
    duel_players = {row[0] for row in
                    db.session.query(DuelParticipant.user_id).distinct()}
    for match in DuelMatch.query.all():
        duel_players.add(match.player1_id)
        duel_players.add(match.player2_id)
    played = solo_players | duel_players
    feedback_count, feedback_avg = db.session.query(
        func.count(Feedback.id), func.avg(Feedback.rating)).one()
    recent = (User.query.order_by(User.created_at.desc()).limit(8).all())
    return jsonify({
        "total_users": total_users,
        "users_who_played": len(played),
        "solo_matches": Score.query.count(),
        "duel_matches": DuelMatch.query.count(),
        "challenges": Challenge.query.count(),
        "challenge_entries": ChallengeEntry.query.count(),
        "admins": User.query.filter_by(is_admin=True).count(),
        "inactive_users": User.query.filter_by(is_active=False).count(),
        "feedback_count": feedback_count or 0,
        "feedback_average": round(feedback_avg, 2) if feedback_avg else None,
        "recent_users": [_user_stats(u) for u in recent],
    })


@admin_bp.get("/api/admin/users")
@admin_required
def list_users():
    query = (request.args.get("q") or "").strip().lower()
    users = User.query
    if query:
        like = f"%{query}%"
        users = users.filter(or_(User.username_lower.like(like),
                                 User.email_lower.like(like)))
    users = users.order_by(User.created_at.desc()).limit(500).all()
    return jsonify({"users": [_user_stats(u) for u in users]})


@admin_bp.get("/api/admin/users/<int:user_id>")
@admin_required
def user_detail(user_id):
    user = db.session.get(User, user_id)
    if user is None:
        return erro("Conta não encontrada.", 404)
    history = []
    for score in (Score.query.filter_by(user_id=user.id)
                  .order_by(Score.created_at.desc()).limit(50).all()):
        history.append({
            "kind": "solo", "mode": score.mode, "points": score.score,
            "xp_gained": score.xp_gained, "position": None,
            "detail": f"{score.correct}/{score.total} acertos",
            "created_at": _iso(score.created_at),
        })
    parts = {p.match_id: p for p in
             DuelParticipant.query.filter_by(user_id=user.id).all()}
    matches = DuelMatch.query.filter(
        or_(DuelMatch.player1_id == user.id,
            DuelMatch.player2_id == user.id)).all()
    seen = set()
    for match in matches:
        seen.add(match.id)
        part = parts.get(match.id)
        if part:
            points, xp, position = part.points, part.xp_gained, part.position
        elif match.player1_id == user.id:
            points, xp, position = match.points1, match.xp1, \
                1 if match.winner_id == user.id else 2
        else:
            points, xp, position = match.points2, match.xp2, \
                1 if match.winner_id == user.id else 2
        players = DuelParticipant.query.filter_by(match_id=match.id).count() or 2
        history.append({
            "kind": "duel", "mode": "duelo online", "points": points,
            "xp_gained": xp, "position": position,
            "detail": f"sala {match.room_code} · {players} jogadores"
                      + (" · WO" if match.wo else "")
                      + (" · empate" if match.winner_id is None else ""),
            "created_at": _iso(match.finished_at or match.created_at),
        })
    for match_id, part in parts.items():
        if match_id in seen:
            continue
        match = db.session.get(DuelMatch, match_id)
        if match:
            history.append({
                "kind": "duel", "mode": "duelo online", "points": part.points,
                "xp_gained": part.xp_gained, "position": part.position,
                "detail": f"sala {match.room_code}",
                "created_at": _iso(match.finished_at or match.created_at),
            })
    history.sort(key=lambda h: h["created_at"] or "", reverse=True)
    feedbacks = (Feedback.query.filter_by(user_id=user.id)
                 .order_by(Feedback.created_at.desc()).all())
    return jsonify({
        "user": _user_stats(user),
        "history": history[:80],
        "feedbacks": [_feedback_dict(f) for f in feedbacks],
    })


def _target_user(user_id):
    user = db.session.get(User, user_id)
    if user is None:
        return None, erro("Conta não encontrada.", 404)
    return user, None


def _json_flag(name):
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not isinstance(data.get(name), bool):
        return None
    return data[name]


@admin_bp.post("/api/admin/users/<int:user_id>/admin")
@admin_required
def set_admin(user_id):
    user, problem = _target_user(user_id)
    if problem:
        return problem
    value = _json_flag("is_admin")
    if value is None:
        return erro("Informe is_admin (true/false).")
    if user.id == current_user().id and not value:
        return erro("Você não pode tirar o seu próprio acesso de admin.")
    user.is_admin = value
    db.session.commit()
    return jsonify({"ok": True, "user": _user_stats(user)})


@admin_bp.post("/api/admin/users/<int:user_id>/active")
@admin_required
def set_active(user_id):
    user, problem = _target_user(user_id)
    if problem:
        return problem
    value = _json_flag("is_active")
    if value is None:
        return erro("Informe is_active (true/false).")
    if user.id == current_user().id and not value:
        return erro("Você não pode desativar a sua própria conta.")
    user.is_active = value
    db.session.commit()
    return jsonify({"ok": True, "user": _user_stats(user)})


@admin_bp.post("/api/admin/users/<int:user_id>/reset-stats")
@admin_required
def reset_stats(user_id):
    user, problem = _target_user(user_id)
    if problem:
        return problem
    # zera XP e apaga o histórico solo + participações em duelos da conta
    # (as partidas dos outros jogadores continuam existindo)
    Feedback.query.filter_by(user_id=user.id).delete()
    AnswerLog.query.filter_by(user_id=user.id).delete()
    ChallengeAttempt.query.filter_by(user_id=user.id).delete()
    ChallengeEntry.query.filter_by(user_id=user.id).delete()
    Score.query.filter_by(user_id=user.id).delete()
    DuelParticipant.query.filter_by(user_id=user.id).delete()
    user.xp_total = 0
    db.session.commit()
    return jsonify({"ok": True, "user": _user_stats(user)})


@admin_bp.post("/api/admin/users/<int:user_id>/delete")
@admin_required
def delete_user(user_id):
    user, problem = _target_user(user_id)
    if problem:
        return problem
    if user.id == current_user().id:
        return erro("Você não pode excluir a sua própria conta de admin.")
    # partidas em que a conta é player1/player2 saem junto (com os
    # participantes e feedbacks delas); o resto é só dela
    match_ids = [m.id for m in DuelMatch.query.filter(
        or_(DuelMatch.player1_id == user.id,
            DuelMatch.player2_id == user.id)).all()]
    if match_ids:
        Feedback.query.filter(Feedback.duel_match_id.in_(match_ids)).delete(
            synchronize_session=False)
        DuelParticipant.query.filter(
            DuelParticipant.match_id.in_(match_ids)).delete(
            synchronize_session=False)
        DuelMatch.query.filter(DuelMatch.id.in_(match_ids)).delete(
            synchronize_session=False)
    Feedback.query.filter_by(user_id=user.id).delete()
    AnswerLog.query.filter_by(user_id=user.id).delete()
    # desafios criados pela conta saem com tentativas/resultados deles
    own_challenges = [c.id for c in
                      Challenge.query.filter_by(creator_id=user.id).all()]
    if own_challenges:
        ChallengeAttempt.query.filter(
            ChallengeAttempt.challenge_id.in_(own_challenges)).delete(
            synchronize_session=False)
        ChallengeEntry.query.filter(
            ChallengeEntry.challenge_id.in_(own_challenges)).delete(
            synchronize_session=False)
        Challenge.query.filter(Challenge.id.in_(own_challenges)).delete(
            synchronize_session=False)
    ChallengeAttempt.query.filter_by(user_id=user.id).delete()
    ChallengeEntry.query.filter_by(user_id=user.id).delete()
    DuelParticipant.query.filter_by(user_id=user.id).delete()
    Score.query.filter_by(user_id=user.id).delete()
    db.session.delete(user)
    db.session.commit()
    return jsonify({"ok": True, "deleted_id": user_id})


@admin_bp.get("/api/admin/feedbacks")
@admin_required
def list_feedbacks():
    feedbacks = (Feedback.query.order_by(Feedback.created_at.desc())
                 .limit(200).all())
    count, average = db.session.query(
        func.count(Feedback.id), func.avg(Feedback.rating)).one()
    return jsonify({
        "count": count or 0,
        "average": round(average, 2) if average else None,
        "feedbacks": [_feedback_dict(f) for f in feedbacks],
    })


@admin_bp.post("/api/admin/feedbacks/<int:feedback_id>/hide")
@admin_required
def hide_feedback(feedback_id):
    feedback = db.session.get(Feedback, feedback_id)
    if feedback is None:
        return erro("Feedback não encontrado.", 404)
    value = _json_flag("is_hidden")
    if value is None:
        return erro("Informe is_hidden (true/false).")
    feedback.is_hidden = value
    db.session.commit()
    return jsonify({"ok": True, "feedback": _feedback_dict(feedback)})


@admin_bp.post("/api/admin/feedbacks/<int:feedback_id>/delete")
@admin_required
def delete_feedback(feedback_id):
    feedback = db.session.get(Feedback, feedback_id)
    if feedback is None:
        return erro("Feedback não encontrado.", 404)
    db.session.delete(feedback)
    db.session.commit()
    return jsonify({"ok": True, "deleted_id": feedback_id})


@admin_bp.get("/api/admin/report")
@admin_required
def performance_report():
    """Desempenho de todos os jogadores por assunto/trilha/período:
    onde a turma está travando, para o dono enxergar de uma vez."""
    return jsonify({"report": admin_report()})
