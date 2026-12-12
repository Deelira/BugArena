from tests.conftest import ApiClient

RESULT = {
    "client_match_id": "partida-1",
    "mode": "quiz",
    "score": 4321,
    "correct": 6,
    "total": 8,
    "best_streak": 4,
    "trail_breakdown": {"logica": {"correct": 3, "total": 4},
                        "p1": {"correct": 3, "total": 4}},
}


def test_save_score_profile_and_idempotency(app):
    api = ApiClient(app)
    api.register()

    resp = api.post("/api/scores", RESULT)
    assert resp.status_code == 201
    data = resp.get_json()
    assert data["saved"] is True
    assert data["xp_gained"] == 432  # servidor calcula: pontos / 10
    assert data["xp_total"] == 432

    # mesmo client_match_id de novo: não duplica XP
    resp = api.post("/api/scores", RESULT)
    assert resp.status_code == 200
    assert resp.get_json()["already_saved"] is True
    assert resp.get_json()["xp_total"] == 432

    profile = api.get("/api/profile").get_json()
    assert profile["xp_total"] == 432
    assert profile["matches_played"] == 1
    assert profile["solo_matches"] == 1
    assert profile["best_score"] == 4321
    assert profile["duels"] == {"played": 0, "wins": 0, "draws": 0, "losses": 0}
    per_trail = {t["trail"]: t for t in profile["per_trail"]}
    assert per_trail["logica"]["accuracy"] == 75
    assert per_trail["p1"]["label"] == "1º período"


def test_score_requires_login(app):
    api = ApiClient(app)
    assert api.post("/api/scores", RESULT).status_code == 401
    assert api.get("/api/profile").status_code == 401


def test_score_validation(app):
    api = ApiClient(app)
    api.register()
    invalid = [
        {**RESULT, "mode": "inventado"},
        {**RESULT, "score": 999999},                    # acima do máximo possível
        {**RESULT, "correct": 9},                       # acertos > total
        {**RESULT, "total": 99},                        # total > rodadas do modo
        {**RESULT, "score": -10},
        {**RESULT, "score": "muito"},                   # tipo errado
        {**RESULT, "correct": 0, "best_streak": 0,
         "trail_breakdown": {"logica": {"correct": 0, "total": 8}}},  # score sem acerto
        {**RESULT, "trail_breakdown": {"logica": {"correct": 1, "total": 2}}},  # não bate
        {**RESULT, "trail_breakdown": {"narnia": {"correct": 6, "total": 8}}},
        {**RESULT, "client_match_id": ""},
    ]
    for body in invalid:
        resp = api.post("/api/scores", body)
        assert resp.status_code == 400, body
        assert resp.get_json()["erro"]


def test_ranking_order_by_xp(app):
    players = []
    for name, score in [("terceiro", 1000), ("primeiro", 5000), ("segundo", 3000)]:
        api = ApiClient(app)
        api.register(name, f"{name}@exemplo.com")
        resp = api.post("/api/scores", {
            "client_match_id": f"m-{name}", "mode": "maratona", "score": score,
            "correct": 10, "total": 20, "best_streak": 3,
            "trail_breakdown": {"p2": {"correct": 10, "total": 20}},
        })
        assert resp.status_code == 201
        players.append(api)

    ranking = players[0].get("/api/ranking").get_json()["ranking"]
    assert [p["username"] for p in ranking] == ["primeiro", "segundo", "terceiro"]
    assert [p["position"] for p in ranking] == [1, 2, 3]
    assert ranking[0]["xp_total"] == 500
    assert "email" not in ranking[0]
