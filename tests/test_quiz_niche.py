"""Nicho quiz: relatório por assunto/trilha/período, revisão dos erros,
modo equipes na sala e desafio assíncrono com prazo."""
from datetime import datetime, timedelta, timezone

from app.models import (AnswerLog, Challenge, ChallengeEntry, DuelMatch,
                        DuelParticipant, User, db)
from app.questions import BANK, question_id
from tests.conftest import FIXED_QUESTIONS, ApiClient, wait_event
from tests.test_duel import correct_answer, socket_client, wrong_answer


def _solo(api, answers, score=None):
    correct = sum(1 for _, ok in answers if ok)
    if score is None:
        score = correct * 500
    resp = api.post("/api/scores", {
        "client_match_id": f"m-{len(answers)}-{correct}-{score}",
        "mode": "maratona", "score": score, "correct": correct,
        "total": len(answers), "best_streak": correct,
        "answers": [{"i": BANK.index(q), "ok": ok} for q, ok in answers],
    })
    assert resp.status_code == 201, resp.get_json()
    return resp.get_json()


def test_report_by_subject_trail_period_and_legacy(app, api):
    user = api.register()
    p3_bd = [q for q in BANK if q.get("s") == "Banco de Dados I"][:2]
    p1_calc = [q for q in BANK if q.get("s") == "Cálculo I"][:1]
    logica = [q for q in BANK if q["t"] == "logica"][:1]
    _solo(api, [(p3_bd[0], False), (p3_bd[1], False),
                (p1_calc[0], True), (logica[0], True)])

    report = api.get("/api/report").get_json()["report"]
    assert report["answered"] == 4 and report["correct"] == 2
    assert report["accuracy"] == 50
    subjects = {r["label"]: r for r in report["by_subject"]}
    assert subjects["Banco de Dados I"]["accuracy"] == 0
    assert subjects["Banco de Dados I"]["total"] == 2
    assert subjects["Cálculo I"]["accuracy"] == 100
    assert report["weakest_subject"]["label"] == "Banco de Dados I"
    periods = {r["id"]: r for r in report["by_period"]}
    assert periods["p3"]["total"] == 2 and periods["p1"]["correct"] == 1
    trails = {r["id"]: r for r in report["by_trail"]}
    assert trails["logica"]["accuracy"] == 100
    assert report["review_pending"] == 2

    # partida antiga (só trail_breakdown, sem respostas) entra sem duplicar
    legacy = ApiClient(app)
    legacy.register("antigo", "antigo@exemplo.com")
    resp = legacy.post("/api/scores", {
        "client_match_id": "legado-1", "mode": "quiz", "score": 500,
        "correct": 1, "total": 2, "best_streak": 1,
        "trail_breakdown": {"p2": {"correct": 1, "total": 2}}})
    assert resp.status_code == 201
    old = legacy.get("/api/report").get_json()["report"]
    assert old["answered"] == 2 and old["by_period"][0]["id"] == "p2"


def test_review_queue_only_mistakes_until_correct(app, api):
    api.register()
    wrong_q = [q for q in BANK if q["type"] == "mc"][0]
    right_q = [q for q in BANK if q["type"] == "mc"][1]
    _solo(api, [(wrong_q, False), (right_q, True)])

    queue = api.get("/api/review").get_json()
    assert queue["total_pending"] == 1
    question = queue["questions"][0]
    assert question["q"] == wrong_q["q"]  # texto sempre visível
    assert "a" not in question and "exp" not in question

    # errou de novo: continua na fila, com explicação
    bad = next(i for i in range(len(wrong_q["opts"])) if i != wrong_q["a"])
    resp = api.post("/api/review/answer",
                    {"question_id": question["id"], "answer": bad})
    data = resp.get_json()
    assert data["correct"] is False and data["remaining"] == 1
    assert data["correct_answer"]["explanation"] == wrong_q["exp"]

    # acertou: sai da fila; revisão não dá XP
    xp_before = api.get("/api/auth/me").get_json()["user"]["xp_total"]
    resp = api.post("/api/review/answer",
                    {"question_id": question["id"], "answer": wrong_q["a"]})
    assert resp.get_json()["correct"] is True
    assert resp.get_json()["remaining"] == 0
    assert api.get("/api/review").get_json()["total_pending"] == 0
    assert api.get("/api/auth/me").get_json()["user"]["xp_total"] == xp_before

    # pergunta fora da fila não pode ser respondida na revisão
    resp = api.post("/api/review/answer",
                    {"question_id": question_id(right_q), "answer": right_q["a"]})
    assert resp.status_code == 403


def _play_challenge(api, code, correct_indexes=()):
    start = api.post(f"/api/challenges/{code}/start")
    assert start.status_code == 200, start.get_json()
    data = start.get_json()
    last = None
    for payload in data["questions"]:
        qid = payload["id"]
        question = next(q for q in BANK if question_id(q) == qid)
        if payload["index"] in correct_indexes:
            answer = correct_answer(question, {"question": payload})
        else:
            answer = wrong_answer(question, {"question": payload})
        resp = api.post(f"/api/challenges/{code}/answer", {
            "index": payload["index"], "answer": answer, "elapsed_ms": 2000})
        assert resp.status_code == 200, resp.get_json()
        last = resp.get_json()
    return last


def test_async_challenge_ranking_xp_once_and_deadline(app, api):
    creator = api.register("criadora", "criadora@exemplo.com")
    resp = api.post("/api/challenges", {
        "title": "Desafio da turma", "category": "p3",
        "total_rounds": 5, "deadline_days": 3})
    assert resp.status_code == 201, resp.get_json()
    challenge = resp.get_json()["challenge"]
    code = challenge["code"]
    assert challenge["open"] is True and challenge["total_rounds"] == 5

    # quem tem o código vê ranking sem login; jogar exige conta
    public = app.test_client().get(f"/api/challenges/{code}").get_json()
    assert public["challenge"]["creator"] == "criadora"
    assert app.test_client().post(
        f"/api/challenges/{code}/start").status_code in (401, 403)

    # criadora joga e acerta tudo; amigo joga depois, quando quiser
    last = _play_challenge(api, code, correct_indexes=range(5))
    assert last["finished"] is True and last["result"]["correct"] == 5
    xp_after = api.get("/api/auth/me").get_json()["user"]["xp_total"]
    assert xp_after == last["result"]["xp_gained"] > 0

    friend = ApiClient(app)
    friend.register("amigo", "amigo@exemplo.com")
    last_friend = _play_challenge(friend, code, correct_indexes={0})
    assert last_friend["result"]["correct"] == 1
    ranking = last_friend["challenge"]["ranking"]
    assert [r["username"] for r in ranking] == ["criadora", "amigo"]
    assert ranking[0]["position"] == 1

    # segunda tentativa não existe (nem XP duplicado)
    again = api.post(f"/api/challenges/{code}/start").get_json()
    assert again["already_finished"] is True
    assert api.get("/api/auth/me").get_json()["user"]["xp_total"] == xp_after
    with app.app_context():
        assert ChallengeEntry.query.count() == 2
        assert AnswerLog.query.filter_by(context="challenge").count() == 10

    # prazo vencido: não começa nem responde; ranking continua visível
    resp = api.post("/api/challenges", {"total_rounds": 5, "deadline_days": 1})
    expired_code = resp.get_json()["challenge"]["code"]
    with app.app_context():
        row = Challenge.query.filter_by(code=expired_code).first()
        row.deadline_at = datetime.now(timezone.utc) - timedelta(hours=1)
        db.session.commit()
    assert friend.post(f"/api/challenges/{expired_code}/start").status_code == 410
    detail = friend.get(f"/api/challenges/{expired_code}").get_json()
    assert detail["challenge"]["open"] is False


def test_team_mode_summed_score_and_host_starts(app):
    apis, users, socks = [], [], []
    for i in range(4):
        client = ApiClient(app)
        users.append(client.register(f"jogador{i}", f"j{i}@exemplo.com"))
        apis.append(client)
        socks.append(socket_client(app, client))
    host = socks[0]
    host.emit("duel:create")
    code = wait_event(host, "duel:created")["code"]
    for sock in socks[1:]:
        sock.emit("duel:join", {"code": code})
        wait_event(sock, "duel:lobby")

    for sock in socks:  # drena lobbys das entradas
        sock.get_received()
        if hasattr(sock, "_event_buffer"):
            sock._event_buffer.clear()
    # anfitrião liga equipes; distribuição automática 2x2
    host.emit("duel:config", {"team_mode": True})
    lobby = wait_event(host, "duel:lobby")
    assert lobby["team_mode"] is True
    teams = [p["team"] for p in lobby["players"]]
    assert teams.count(0) == 2 and teams.count(1) == 2

    # jogador troca de time na espera (e volta)
    original_team = next(p["team"] for p in lobby["players"]
                         if p["id"] == users[1]["id"])
    other_team = 1 - original_team
    for sock in socks:
        sock.get_received()
        if hasattr(sock, "_event_buffer"):
            sock._event_buffer.clear()
    socks[1].emit("duel:team", {"team": other_team})
    lobby = wait_event(socks[1], "duel:lobby")
    assert next(p for p in lobby["players"]
                if p["id"] == users[1]["id"])["team"] == other_team
    socks[1].emit("duel:team", {"team": original_team})
    wait_event(socks[1], "duel:lobby")
    for sock in socks:  # drena lobbys pendentes
        sock.get_received()
        if hasattr(sock, "_event_buffer"):
            sock._event_buffer.clear()

    # ninguém além do anfitrião começa — nem no modo equipes
    socks[2].emit("duel:start")
    assert "criou a sala" in wait_event(socks[2], "duel:error")["message"]
    host.emit("duel:start")
    starting = wait_event(host, "duel:starting")
    assert starting["team_mode"] is True
    assert {t["name"] for t in starting["team_scores"]} == \
        {"Time Bug", "Time Arena"}
    for sock in socks[1:]:
        wait_event(sock, "duel:starting")

    team_of = {p["id"]: p["team"] for p in starting["players"]}
    # Time Bug acerta tudo, Time Arena erra tudo
    for round_no in range(1, 6):
        question = FIXED_QUESTIONS[round_no - 1]
        payloads = [wait_event(sock, "duel:question") for sock in socks]
        for sock, user, payload in zip(socks, users, payloads):
            answer = (correct_answer(question, payload)
                      if team_of[user["id"]] == 0
                      else wrong_answer(question, payload))
            sock.emit("duel:answer", {"round": round_no, "answer": answer})
        result = wait_event(host, "duel:round_result")
        scores = {t["team"]: t["points"] for t in result["team_scores"]}
        assert scores[0] > 0 and scores[1] == 0
        for sock in socks[1:]:
            wait_event(sock, "duel:round_result")

    finished = wait_event(host, "duel:finished")
    assert finished["team_mode"] is True
    assert finished["winning_team"] == 0
    assert finished["winning_team_name"] == "Time Bug"
    team_scores = {t["team"]: t["points"] for t in finished["team_scores"]}
    individual = sum(p["points"] for p in finished["players"]
                     if p["team"] == 0)
    assert team_scores[0] == individual  # placar do time = soma dos membros

    with app.app_context():
        match = DuelMatch.query.first()
        assert match.team_mode is True and match.winning_team == 0
        parts = DuelParticipant.query.all()
        assert len(parts) == 4
        assert all(p.is_winner for p in parts if p.team == 0)
        assert not any(p.is_winner for p in parts if p.team == 1)
        # respostas do duelo alimentam relatório/revisão
        assert AnswerLog.query.filter_by(context="duel").count() == 20


def test_team_mode_requires_both_teams(app):
    api_a, api_b = ApiClient(app), ApiClient(app)
    api_a.register("hosta", "hosta@exemplo.com")
    api_b.register("guestb", "guestb@exemplo.com")
    sock_a, sock_b = socket_client(app, api_a), socket_client(app, api_b)
    sock_a.emit("duel:create")
    code = wait_event(sock_a, "duel:created")["code"]
    sock_b.emit("duel:join", {"code": code})
    wait_event(sock_b, "duel:lobby")
    for sock in (sock_a, sock_b):
        sock.get_received()
        if hasattr(sock, "_event_buffer"):
            sock._event_buffer.clear()
    sock_a.emit("duel:config", {"team_mode": True})
    wait_event(sock_a, "duel:lobby")
    # os dois no mesmo time: anfitrião não consegue começar
    sock_b.emit("duel:team", {"team": 0})
    wait_event(sock_b, "duel:lobby")
    sock_a.emit("duel:start")
    assert "Time Arena" in wait_event(sock_a, "duel:error")["message"]


def test_admin_report(app, api):
    api.register("dono", "dono@exemplo.com")
    with app.app_context():
        user = User.query.filter_by(username_lower="dono").first()
        user.is_admin = True
        db.session.commit()
    q = [x for x in BANK if x.get("s") == "Banco de Dados I"][0]
    _solo(api, [(q, False)])
    report = api.get("/api/admin/report").get_json()["report"]
    assert report["answered"] == 1
    assert report["weakest_subject"]["label"] == "Banco de Dados I"
    assert report["players_with_answers"] == 1
