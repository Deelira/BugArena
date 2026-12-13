"""Configuração da sala: quantidade, categoria, pausa e revanche."""
from app.questions import BANK
from tests.conftest import ApiClient, wait_event
from tests.test_duel import socket_client


def _room(app):
    api_a, api_b = ApiClient(app), ApiClient(app)
    user_a = api_a.register("anfitria", "anfitria@exemplo.com")
    user_b = api_b.register("convidado", "convidado@exemplo.com")
    sock_a, sock_b = socket_client(app, api_a), socket_client(app, api_b)
    sock_a.emit("duel:create")
    code = wait_event(sock_a, "duel:created")["code"]
    sock_b.emit("duel:join", {"code": code})
    wait_event(sock_a, "duel:lobby")
    wait_event(sock_b, "duel:lobby")
    return api_a, api_b, user_a, user_b, sock_a, sock_b, code


def _play_rounds(sock_a, sock_b, rounds, collect=None):
    for round_no in range(1, rounds + 1):
        payload_a = wait_event(sock_a, "duel:question", timeout=10)
        payload_b = wait_event(sock_b, "duel:question", timeout=10)
        assert payload_a["round"] == round_no
        assert payload_a["total_rounds"] == rounds
        if collect is not None:
            collect.append(payload_a["question"])
        answer = 0 if payload_a["question"]["type"] in ("mc", "bug") else "x"
        sock_a.emit("duel:answer", {"round": round_no, "answer": answer})
        sock_b.emit("duel:answer", {"round": round_no, "answer": answer})
        result = wait_event(sock_a, "duel:round_result", timeout=10)
        wait_event(sock_b, "duel:round_result", timeout=10)
        # pausa de resultado informada e resposta certa revelada
        assert result["reveal_seconds"] == 9 or result["reveal_seconds"] < 1
        assert result["correct_answer"]["explanation"]
    return wait_event(sock_a, "duel:finished", timeout=10)


def test_host_escolhe_15_perguntas_e_categoria_python(make_app):
    # sem provider fixo: sorteio real do banco, filtrado pela categoria
    app = make_app(DUEL_QUESTION_PROVIDER=None, DUEL_REVEAL_SECONDS=0.01)
    _, _, _, _, sock_a, sock_b, _ = _room(app)

    # só o anfitrião configura; quantidade inválida é recusada
    sock_b.emit("duel:config", {"total_rounds": 15, "category": "python"})
    assert "anfitrião" in wait_event(sock_b, "duel:error")["message"]
    sock_a.emit("duel:config", {"total_rounds": 7})
    assert "5, 10, 15 ou 20" in wait_event(sock_a, "duel:error")["message"]

    # Python só tem 9 perguntas: 15 pedidos viram 9, com aviso no lobby
    sock_a.emit("duel:config", {"total_rounds": 15, "category": "python"})
    lobby = wait_event(sock_a, "duel:lobby")
    wait_event(sock_b, "duel:lobby")
    assert lobby["category"] == "python"
    assert lobby["total_rounds"] == 15
    assert lobby["effective_rounds"] == 9
    assert lobby["category_available"] == 9

    sock_a.emit("duel:start")
    starting = wait_event(sock_a, "duel:starting")
    wait_event(sock_b, "duel:starting")
    assert starting["total_rounds"] == 9
    assert starting["requested_rounds"] == 15
    assert starting["category_label"] == "Python"

    questions = []
    finished = _play_rounds(sock_a, sock_b, 9, collect=questions)
    wait_event(sock_b, "duel:finished")
    python_texts = {q["q"] for q in BANK if q["t"] == "python"}
    assert len(questions) == 9
    assert all(q["q"] in python_texts for q in questions)  # só Python
    assert len({q["q"] for q in questions}) == 9  # sem repetir
    assert finished["match_id"]


def test_categoria_cadeira_e_revanche_na_mesma_sala(make_app):
    app = make_app(DUEL_QUESTION_PROVIDER=None, DUEL_REVEAL_SECONDS=0.01)
    api_a, _, _, _, sock_a, sock_b, code = _room(app)

    sock_a.emit("duel:config",
                {"total_rounds": 5, "category": "p3:Banco de Dados I"})
    lobby = wait_event(sock_a, "duel:lobby")
    wait_event(sock_b, "duel:lobby")
    assert lobby["effective_rounds"] == 5  # a cadeira tem 5 perguntas

    sock_a.emit("duel:start")
    wait_event(sock_a, "duel:starting")
    wait_event(sock_b, "duel:starting")
    questions = []
    finished1 = _play_rounds(sock_a, sock_b, 5, collect=questions)
    wait_event(sock_b, "duel:finished")
    subject_texts = {q["q"] for q in BANK
                     if q["t"] == "p3" and q.get("s") == "Banco de Dados I"}
    assert all(q["q"] in subject_texts for q in questions)

    # a sala NÃO fecha: volta à espera com os jogadores e a última partida
    lobby_a = wait_event(sock_a, "duel:lobby")
    lobby_b = wait_event(sock_b, "duel:lobby")
    for lobby in (lobby_a, lobby_b):
        assert lobby["code"] == code
        assert {p["username"] for p in lobby["players"]} == {"anfitria", "convidado"}
        assert lobby["last_ranking"]
        assert lobby["last_match_id"] == finished1["match_id"]

    # revanche: troca categoria/quantidade e começa de novo, mesmo código
    sock_a.emit("duel:config", {"total_rounds": 10, "category": "todas"})
    wait_event(sock_a, "duel:lobby")
    wait_event(sock_b, "duel:lobby")
    sock_a.emit("duel:start")
    starting = wait_event(sock_a, "duel:starting")
    wait_event(sock_b, "duel:starting")
    assert starting["total_rounds"] == 10
    finished2 = _play_rounds(sock_a, sock_b, 10)
    wait_event(sock_b, "duel:finished")
    assert finished2["match_id"] != finished1["match_id"]  # partidas separadas

    profile = api_a.get("/api/profile").get_json()
    assert profile["duels"]["played"] == 2


def test_pausa_de_resultado_padrao_e_9_segundos(app):
    assert app.config["DUEL_REVEAL_SECONDS"] in (9, 9.0, 0.05)  # teste usa 0.05
    from app import create_app
    import os
    os.environ.pop("DUEL_REVEAL_SECONDS", None)
    real = create_app({"TESTING": True, "SECRET_KEY": "x",
                       "SQLALCHEMY_DATABASE_URI": "sqlite:////tmp/ba-reveal.db"})
    assert real.config["DUEL_REVEAL_SECONDS"] == 9.0


def test_categorias_api(app):
    client = ApiClient(app)
    data = client.get("/api/duel/categories").get_json()
    by_id = {c["id"]: c for c in data["categories"]}
    assert by_id["todas"]["count"] == 100
    assert by_id["python"]["count"] == 9
    assert by_id["p3"]["count"] == 16
    assert by_id["p3:Banco de Dados I"]["count"] == 5
    assert data["round_options"] == [5, 10, 15, 20]
