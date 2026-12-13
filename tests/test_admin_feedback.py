"""Super admin + feedback de fim de partida."""
from app.models import DuelMatch, DuelParticipant, Feedback, Score, User, db
from tests.conftest import ApiClient


def _make_admin(app, username="dono", email="dono@exemplo.com"):
    client = ApiClient(app)
    user = client.register(username=username, email=email)
    with app.app_context():
        row = db.session.get(User, user["id"])
        row.is_admin = True
        db.session.commit()
    return client, user


def _make_player(app, username, email):
    client = ApiClient(app)
    user = client.register(username=username, email=email)
    return client, user


def _solo_score(app, user_id, client_match_id="m1"):
    with app.app_context():
        score = Score(user_id=user_id, client_match_id=client_match_id,
                      mode="quiz", score=500, xp_gained=50, correct=4,
                      total=8, best_streak=2, trail_breakdown={})
        db.session.add(score)
        db.session.commit()
        return score.id


def _duel_match(app, ids):
    with app.app_context():
        match = DuelMatch(room_code="ABC123", player1_id=ids[0],
                          player2_id=ids[1], points1=800, points2=300,
                          xp1=80, xp2=30, winner_id=ids[0], rounds_played=5)
        db.session.add(match)
        db.session.flush()
        for pos, uid in enumerate(ids, start=1):
            db.session.add(DuelParticipant(
                match_id=match.id, user_id=uid, points=900 - pos * 100,
                xp_gained=80, position=pos, is_winner=(pos == 1)))
        db.session.commit()
        return match.id


def test_admin_endpoints_exigem_admin(app):
    player, _ = _make_player(app, "jogador1", "jogador1@exemplo.com")
    assert player.get("/api/admin/overview").status_code == 403
    assert player.get("/api/admin/users").status_code == 403
    assert player.get("/admin").status_code == 403
    anon = ApiClient(app)
    assert anon.get("/api/admin/overview").status_code == 401
    assert anon.get("/admin").status_code == 403


def test_admin_ve_contas_e_detalhe(app):
    admin, _ = _make_admin(app)
    _, player = _make_player(app, "amigo", "amigo@exemplo.com")
    _solo_score(app, player["id"])
    _duel_match(app, [player["id"], 1])

    overview = admin.get("/api/admin/overview").get_json()
    assert overview["total_users"] == 2
    assert overview["users_who_played"] == 2  # amigo + admin (player2 do duelo)
    assert overview["solo_matches"] == 1
    assert overview["duel_matches"] == 1

    users = admin.get("/api/admin/users?q=amigo").get_json()["users"]
    assert len(users) == 1
    assert users[0]["username"] == "amigo"
    assert users[0]["matches_played"] == 2
    assert users[0]["duel_wins"] == 1
    assert "password" not in str(users).lower()

    detail = admin.get(f"/api/admin/users/{player['id']}").get_json()
    assert len(detail["history"]) == 2
    assert admin.get("/admin").status_code == 200


def test_admin_promove_desativa_e_bloqueia_login(app):
    admin, admin_user = _make_admin(app)
    player, player_user = _make_player(app, "amigo", "amigo@exemplo.com")
    pid = player_user["id"]

    resp = admin.post(f"/api/admin/users/{pid}/admin", {"is_admin": True})
    assert resp.status_code == 200 and resp.get_json()["user"]["is_admin"]
    resp = admin.post(f"/api/admin/users/{pid}/admin", {"is_admin": False})
    assert resp.status_code == 200

    # não pode se desativar / se rebaixar / se excluir
    me = admin_user["id"]
    assert admin.post(f"/api/admin/users/{me}/active",
                      {"is_active": False}).status_code == 400
    assert admin.post(f"/api/admin/users/{me}/admin",
                      {"is_admin": False}).status_code == 400
    assert admin.post(f"/api/admin/users/{me}/delete").status_code == 400

    assert admin.post(f"/api/admin/users/{pid}/active",
                      {"is_active": False}).status_code == 200
    # sessão antiga para de valer e login novo é bloqueado
    assert player.get("/api/profile").status_code == 401
    fresh = ApiClient(app)
    resp = fresh.post("/api/auth/login",
                      {"identifier": "amigo", "password": "senha12345"})
    assert resp.status_code == 403
    # some do ranking
    ranking = admin.get("/api/ranking").get_json()["ranking"]
    assert all(p["username"] != "amigo" for p in ranking)

    assert admin.post(f"/api/admin/users/{pid}/active",
                      {"is_active": True}).status_code == 200
    resp = fresh.post("/api/auth/login",
                      {"identifier": "amigo", "password": "senha12345"})
    assert resp.status_code == 200


def test_admin_reseta_e_exclui_conta(app):
    admin, _ = _make_admin(app)
    _, player = _make_player(app, "amigo", "amigo@exemplo.com")
    pid = player["id"]
    _solo_score(app, pid)
    with app.app_context():
        db.session.get(User, pid).xp_total = 999
        db.session.commit()

    resp = admin.post(f"/api/admin/users/{pid}/reset-stats")
    assert resp.status_code == 200
    assert resp.get_json()["user"]["xp_total"] == 0
    assert resp.get_json()["user"]["matches_played"] == 0

    _solo_score(app, pid, client_match_id="m2")
    assert admin.post(f"/api/admin/users/{pid}/delete").status_code == 200
    assert admin.get(f"/api/admin/users/{pid}").status_code == 404
    with app.app_context():
        assert Score.query.filter_by(user_id=pid).count() == 0


def test_admin_username_do_ambiente_promove(app, make_app):
    app2 = make_app(ADMIN_USERNAME="chefe")
    client = ApiClient(app2)
    user = client.register(username="chefe", email="chefe@exemplo.com")
    assert user["is_admin"] is True
    assert client.get("/api/admin/overview").status_code == 200


def test_feedback_solo_um_por_partida_e_media(app):
    player, user = _make_player(app, "amigo", "amigo@exemplo.com")
    score_id = _solo_score(app, user["id"])

    resp = player.post("/api/feedback",
                       {"rating": 5, "comment": "Muito bom!", "score_id": score_id})
    assert resp.status_code == 201
    assert resp.get_json()["summary"]["average"] == 5.0
    assert resp.get_json()["summary"]["recent"][0]["username"] == "amigo"

    # enviar de novo na mesma partida atualiza, não duplica
    resp = player.post("/api/feedback",
                       {"rating": 4, "comment": "Bom, mas difícil", "score_id": score_id})
    assert resp.status_code == 201
    with app.app_context():
        assert Feedback.query.count() == 1
    public = player.get("/api/feedback/public").get_json()
    assert public["count"] == 1 and public["average"] == 4.0
    assert "email" not in str(public).lower()


def test_feedback_duelo_e_validacoes(app):
    admin, admin_user = _make_admin(app)
    player, user = _make_player(app, "amigo", "amigo@exemplo.com")
    outsider, _ = _make_player(app, "defora", "defora@exemplo.com")
    match_id = _duel_match(app, [user["id"], admin_user["id"]])

    resp = player.post("/api/feedback",
                       {"rating": 5, "comment": "Duelo top", "duel_match_id": match_id})
    assert resp.status_code == 201
    # quem não jogou não avalia; nota fora de 1-5 não entra
    assert outsider.post("/api/feedback",
                         {"rating": 1, "duel_match_id": match_id}).status_code == 403
    assert player.post("/api/feedback",
                       {"rating": 9, "duel_match_id": match_id}).status_code == 400
    assert player.post("/api/feedback", {"rating": 3}).status_code == 400

    # admin vê, oculta da página e exclui
    listing = admin.get("/api/admin/feedbacks").get_json()
    assert listing["count"] == 1 and listing["average"] == 5.0
    fid = listing["feedbacks"][0]["id"]
    assert admin.post(f"/api/admin/feedbacks/{fid}/hide",
                      {"is_hidden": True}).status_code == 200
    assert admin.get("/api/feedback/public").get_json()["count"] == 0
    assert admin.post(f"/api/admin/feedbacks/{fid}/delete").status_code == 200
    assert admin.get("/api/admin/feedbacks").get_json()["count"] == 0
