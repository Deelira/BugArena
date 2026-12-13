"""Fluxo completo do duelo online com dois clientes Socket.IO."""
from tests.conftest import FIXED_QUESTIONS, ApiClient, wait_event


def socket_client(app, api):
    return app.extensions["socketio"].test_client(app, flask_test_client=api.http)


def correct_answer(question, payload):
    """Resposta certa no formato que o cliente manda."""
    if question["type"] == "mc":
        return payload["question"]["opts"].index(question["opts"][question["a"]])
    if question["type"] == "bug":
        return question["a"]
    return question["accept"][0]


def wrong_answer(question, payload):
    if question["type"] == "mc":
        right = correct_answer(question, payload)
        return next(i for i in range(len(payload["question"]["opts"])) if i != right)
    if question["type"] == "bug":
        return next(i for i in range(len(question["lines"])) if i != question["a"])
    return "resposta-errada-xyz"


def start_duel(app):
    """Cria dois jogadores logados e uma sala pronta para o duelo."""
    api_a, api_b = ApiClient(app), ApiClient(app)
    user_a = api_a.register("jogadora", "a@exemplo.com")
    user_b = api_b.register("jogadorb", "b@exemplo.com")
    sock_a, sock_b = socket_client(app, api_a), socket_client(app, api_b)
    assert sock_a.is_connected() and sock_b.is_connected()
    sock_a.emit("duel:create")
    created = wait_event(sock_a, "duel:created")
    # sala de espera: o criador já sabe que entrou e está aguardando
    assert [p["username"] for p in created["players"]] == ["jogadora"]
    return api_a, api_b, user_a, user_b, sock_a, sock_b, created["code"]


def test_duel_requires_login(app):
    anon = app.extensions["socketio"].test_client(app)
    assert not anon.is_connected()


def test_full_duel_flow(app):
    api_a, api_b, user_a, user_b, sock_a, sock_b, code = start_duel(app)
    assert len(code) == 6

    # não pode duelar contra si mesmo nem entrar em sala inexistente
    sock_a.emit("duel:join", {"code": code})
    assert "já está nessa sala" in wait_event(sock_a, "duel:error")["message"]
    sock_b.emit("duel:join", {"code": "ZZZZZZ"})
    assert "não encontrada" in wait_event(sock_b, "duel:error")["message"]

    sock_b.emit("duel:join", {"code": code.lower()})  # código é case-insensitive
    # sala de espera: todos veem quem entrou, em tempo real
    lobby_a = wait_event(sock_a, "duel:lobby")
    lobby_b = wait_event(sock_b, "duel:lobby")
    for lobby in (lobby_a, lobby_b):
        assert [p["username"] for p in lobby["players"]] == ["jogadora", "jogadorb"]
        assert lobby["host_id"] == user_a["id"]
    # só o anfitrião começa
    sock_b.emit("duel:start")
    assert "criou a sala" in wait_event(sock_b, "duel:error")["message"]
    sock_a.emit("duel:start")
    # todos são avisados de quem entrou, com tempo de popup/contagem
    # antes de a 1ª pergunta (e o relógio dela) começar
    starting_a = wait_event(sock_a, "duel:starting")
    starting_b = wait_event(sock_b, "duel:starting")
    for starting in (starting_a, starting_b):
        assert {p["username"] for p in starting["players"]} == {"jogadora", "jogadorb"}
        assert starting["countdown_seconds"] == app.config["DUEL_COUNTDOWN_SECONDS"]

    # depois que começou, ninguém mais entra nessa partida
    api_c = ApiClient(app)
    api_c.register("jogadorc", "c@exemplo.com")
    sock_c = socket_client(app, api_c)
    sock_c.emit("duel:join", {"code": code})
    assert "já começou" in wait_event(sock_c, "duel:error")["message"]
    sock_c.disconnect()

    # 5 rodadas: A sempre acerta, B sempre erra
    for round_no in range(1, 6):
        question = FIXED_QUESTIONS[round_no - 1]
        payload_a = wait_event(sock_a, "duel:question")
        payload_b = wait_event(sock_b, "duel:question")
        assert payload_a["round"] == round_no
        # a pergunta enviada NÃO vaza resposta/explicação
        for payload in (payload_a, payload_b):
            assert "a" not in payload["question"]
            assert "accept" not in payload["question"]
            assert "exp" not in payload["question"]
            assert "hint" not in payload["question"]
        # os dois veem a mesma pergunta
        assert payload_a["question"]["q"] == payload_b["question"]["q"]

        sock_a.emit("duel:answer", {"round": round_no,
                                    "answer": correct_answer(question, payload_a)})
        ack = wait_event(sock_a, "duel:answer_ack")
        assert "correct" not in ack  # não revela acerto antes do fim da rodada
        wait_event(sock_b, "duel:opponent_answered")

        # resposta duplicada é recusada
        sock_a.emit("duel:answer", {"round": round_no,
                                    "answer": correct_answer(question, payload_a)})
        assert "já respondeu" in wait_event(sock_a, "duel:error")["message"]

        sock_b.emit("duel:answer", {"round": round_no,
                                    "answer": wrong_answer(question, payload_b)})
        result_a = wait_event(sock_a, "duel:round_result")
        result_b = wait_event(sock_b, "duel:round_result")
        assert result_a["correct_answer"]["explanation"] == question["exp"]
        assert result_a["results"][str(user_a["id"])]["correct"] is True
        assert result_a["results"][str(user_a["id"])]["points"] > 500
        assert result_b["results"][str(user_b["id"])]["correct"] is False
        assert result_b["results"][str(user_b["id"])]["points"] == 0

    finished_a = wait_event(sock_a, "duel:finished")
    finished_b = wait_event(sock_b, "duel:finished")
    assert finished_a["winner"]["username"] == "jogadora"
    assert finished_a["draw"] is False and finished_a["wo"] is False
    assert finished_b["xp_gained"][str(user_b["id"])] == 0
    xp_a = finished_a["xp_gained"][str(user_a["id"])]
    assert xp_a > 0

    # resultado salvo uma única vez: perfil e ranking dos dois
    profile_a = api_a.get("/api/profile").get_json()
    profile_b = api_b.get("/api/profile").get_json()
    assert profile_a["xp_total"] == xp_a
    assert profile_a["duels"] == {"played": 1, "wins": 1, "draws": 0, "losses": 0}
    assert profile_b["duels"] == {"played": 1, "wins": 0, "draws": 0, "losses": 1}
    ranking = api_a.get("/api/ranking").get_json()["ranking"]
    assert ranking[0]["username"] == "jogadora"
    assert ranking[0]["duel_wins"] == 1


def test_round_timeout_and_leave_wo(make_app):
    app = make_app(DUEL_ROUND_SECONDS=0.3)
    api_a, api_b, user_a, user_b, sock_a, sock_b, code = start_duel(app)
    sock_b.emit("duel:join", {"code": code})
    sock_a.emit("duel:start")
    wait_event(sock_a, "duel:question")
    wait_event(sock_b, "duel:question")

    # ninguém responde: o servidor encerra a rodada pelo relógio
    result = wait_event(sock_a, "duel:round_result")
    assert result["results"][str(user_a["id"])]["answered"] is False
    assert result["results"][str(user_b["id"])]["points"] == 0

    # desistir entrega o duelo por WO
    sock_b.emit("duel:leave")
    finished = wait_event(sock_a, "duel:finished")
    assert finished["wo"] is True
    assert finished["winner"]["username"] == "jogadora"
    assert api_b.get("/api/profile").get_json()["duels"]["losses"] == 1


def test_disconnect_wo_after_reconnect_window(app):
    api_a, api_b, user_a, user_b, sock_a, sock_b, code = start_duel(app)
    sock_b.emit("duel:join", {"code": code})
    sock_a.emit("duel:start")
    wait_event(sock_a, "duel:question")
    wait_event(sock_b, "duel:question")

    sock_b.disconnect()
    notice = wait_event(sock_a, "duel:opponent_disconnected")
    assert notice["username"] == "jogadorb"
    assert notice["reconnect_seconds"] == app.config["DUEL_RECONNECT_SECONDS"]

    finished = wait_event(sock_a, "duel:finished", timeout=5)
    assert finished["wo"] is True
    assert finished["winner"]["username"] == "jogadora"
    profile_b = api_b.get("/api/profile").get_json()
    assert profile_b["duels"] == {"played": 1, "wins": 0, "draws": 0, "losses": 1}


def test_reconnect_within_window_restores_duel(make_app):
    app = make_app(DUEL_RECONNECT_SECONDS=3.0)
    api_a, api_b, user_a, user_b, sock_a, sock_b, code = start_duel(app)
    sock_b.emit("duel:join", {"code": code})
    sock_a.emit("duel:start")
    wait_event(sock_a, "duel:question")
    payload_b = wait_event(sock_b, "duel:question")

    sock_b.disconnect()
    wait_event(sock_a, "duel:opponent_disconnected")

    # mesmo usuário volta dentro da janela: recebe o estado da rodada
    sock_b2 = socket_client(app, api_b)
    state = wait_event(sock_b2, "duel:state")
    assert state["code"] == code
    assert state["status"] == "playing"
    assert state["question"]["q"] == payload_b["question"]["q"]
    assert "exp" not in state["question"]
    wait_event(sock_a, "duel:opponent_reconnected")

    # e o duelo continua normalmente
    question = FIXED_QUESTIONS[0]
    sock_b2.emit("duel:answer", {"round": 1, "answer": correct_answer(question, state)})
    wait_event(sock_b2, "duel:answer_ack")
    sock_a.emit("duel:answer", {"round": 1, "answer": wrong_answer(question, payload_b)})
    result = wait_event(sock_a, "duel:round_result")
    assert result["results"][str(user_b["id"])]["correct"] is True

    sock_a.emit("duel:leave")
    finished = wait_event(sock_b2, "duel:finished")
    assert finished["wo"] is True
    assert finished["winner"]["username"] == "jogadorb"


def test_duel_draw_when_both_score_the_same(app):
    api_a, api_b, user_a, user_b, sock_a, sock_b, code = start_duel(app)
    sock_b.emit("duel:join", {"code": code})
    sock_a.emit("duel:start")
    for round_no in range(1, 6):
        question = FIXED_QUESTIONS[round_no - 1]
        payload_a = wait_event(sock_a, "duel:question")
        payload_b = wait_event(sock_b, "duel:question")
        sock_a.emit("duel:answer", {"round": round_no,
                                    "answer": wrong_answer(question, payload_a)})
        sock_b.emit("duel:answer", {"round": round_no,
                                    "answer": wrong_answer(question, payload_b)})
        wait_event(sock_a, "duel:round_result")
        wait_event(sock_b, "duel:round_result")
    finished = wait_event(sock_a, "duel:finished")
    assert finished["draw"] is True
    assert finished["winner"] is None
    assert api_a.get("/api/profile").get_json()["duels"]["draws"] == 1
    assert api_b.get("/api/profile").get_json()["duels"]["draws"] == 1


def test_multiplayer_room_with_three_players(app):
    """Sala com vários amigos: espera lista todos, anfitrião começa,
    todos respondem à mesma pergunta e o pódio classifica todo mundo."""
    api_a, api_b, user_a, user_b, sock_a, sock_b, code = start_duel(app)
    api_c = ApiClient(app)
    user_c = api_c.register("jogadorc", "c@exemplo.com")
    sock_c = socket_client(app, api_c)
    sock_b.emit("duel:join", {"code": code})
    wait_event(sock_a, "duel:lobby")
    sock_c.emit("duel:join", {"code": code})
    lobby = wait_event(sock_a, "duel:lobby")
    assert [p["username"] for p in lobby["players"]] == ["jogadora", "jogadorb", "jogadorc"]
    # REGRA: nada começa sozinho — sem o play do anfitrião, todos esperam
    import time as _time; _time.sleep(0.3)
    for sock in (sock_a, sock_b, sock_c):
        names = [pkt["name"] for pkt in sock.get_received()]
        assert "duel:starting" not in names and "duel:question" not in names

    sock_a.emit("duel:start")
    for sock in (sock_a, sock_b, sock_c):
        starting = wait_event(sock, "duel:starting")
        assert len(starting["players"]) == 3

    # A acerta tudo, B erra tudo, C cai na 1ª rodada (não trava os outros)
    for round_no in range(1, 6):
        question = FIXED_QUESTIONS[round_no - 1]
        payloads = [wait_event(sock, "duel:question")
                    for sock in (sock_a, sock_b, sock_c)] if round_no == 1 else \
                   [wait_event(sock_a, "duel:question"),
                    wait_event(sock_b, "duel:question")]
        assert len({p["question"]["q"] for p in payloads}) == 1
        sock_a.emit("duel:answer", {"round": round_no,
                                    "answer": correct_answer(question, payloads[0])})
        if round_no == 1:
            sock_c.disconnect()  # cai sem responder: rodada anda sem ele
        sock_b.emit("duel:answer", {"round": round_no,
                                    "answer": wrong_answer(question, payloads[1])})
        result = wait_event(sock_a, "duel:round_result")
        assert result["results"][str(user_a["id"])]["correct"] is True
        assert result["results"][str(user_c["id"])]["answered"] is False

    finished = wait_event(sock_a, "duel:finished")
    assert finished["winner"]["username"] == "jogadora"
    assert [r["username"] for r in finished["ranking"]][0] == "jogadora"
    assert {r["username"] for r in finished["ranking"]} == {"jogadora", "jogadorb", "jogadorc"}
    # resultado salvo para todos
    assert api_a.get("/api/profile").get_json()["duels"]["wins"] == 1
    assert api_b.get("/api/profile").get_json()["duels"] == {
        "played": 1, "wins": 0, "draws": 0, "losses": 1}
    assert api_c.get("/api/profile").get_json()["duels"]["played"] == 1
