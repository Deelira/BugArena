import time

import pytest

from app import create_app
from app.questions import BANK

# Perguntas fixas para o duelo de teste: mistura mc, bug e fill.
FIXED_QUESTIONS = (
    [q for q in BANK if q["type"] == "mc"][:2]
    + [q for q in BANK if q["type"] == "bug"][:1]
    + [q for q in BANK if q["type"] == "fill"][:1]
    + [q for q in BANK if q["type"] == "mc"][2:3]
)


@pytest.fixture()
def make_app(tmp_path):
    """Factory de apps de teste com banco SQLite temporário e tempos curtos."""
    counter = {"n": 0}

    def _make(**overrides):
        counter["n"] += 1
        config = {
            "TESTING": True,
            "SECRET_KEY": "chave-de-teste",
            "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path}/test{counter['n']}.db",
            "DUEL_ROUND_SECONDS": 5.0,
            "DUEL_REVEAL_SECONDS": 0.05,
            "DUEL_COUNTDOWN_SECONDS": 0.05,
            "DUEL_RECONNECT_SECONDS": 0.5,
            "DUEL_QUESTION_PROVIDER": lambda rounds: FIXED_QUESTIONS[:rounds],
        }
        config.update(overrides)
        return create_app(config)

    return _make


@pytest.fixture()
def app(make_app):
    return make_app()


@pytest.fixture()
def client(app):
    return app.test_client()


class ApiClient:
    """Cliente HTTP que cuida do token CSRF como o front-end faz."""

    def __init__(self, app):
        self.http = app.test_client()
        self.csrf = self.http.get("/api/auth/me").get_json()["csrf_token"]

    def post(self, path, body=None, csrf=True):
        headers = {"X-CSRF-Token": self.csrf} if csrf else {}
        resp = self.http.post(path, json=body or {}, headers=headers)
        data = resp.get_json(silent=True) or {}
        if data.get("csrf_token"):
            self.csrf = data["csrf_token"]
        return resp

    def get(self, path):
        return self.http.get(path)

    def register(self, username="jogador1", email="jogador1@exemplo.com", password="senha12345"):
        resp = self.post("/api/auth/register",
                         {"username": username, "email": email, "password": password})
        assert resp.status_code == 201, resp.get_json()
        return resp.get_json()["user"]


@pytest.fixture()
def api(app):
    return ApiClient(app)


def wait_event(socket_client, name, timeout=5.0):
    """Espera um evento Socket.IO (os timers do servidor rodam em background).

    Eventos que chegam fora de ordem ficam guardados num buffer do cliente
    para a próxima chamada não perdê-los."""
    buffer = getattr(socket_client, "_event_buffer", None)
    if buffer is None:
        buffer = socket_client._event_buffer = []
    deadline = time.time() + timeout
    while True:
        for i, packet in enumerate(buffer):
            if packet["name"] == name:
                del buffer[i]
                return packet["args"][0] if packet["args"] else {}
        if time.time() >= deadline:
            seen = [p["name"] for p in buffer]
            raise AssertionError(f"Evento {name!r} não chegou. No buffer: {seen}")
        buffer.extend(socket_client.get_received())
        time.sleep(0.02)
