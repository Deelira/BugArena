"""BugArena online — factory da aplicação Flask.

A demo pública continua sendo o ``index.html`` da raiz (GitHub Pages).
Este pacote é a versão completa: contas, XP salvo, ranking e duelo online.
"""
import os
import secrets
from datetime import timedelta

from flask import Flask, jsonify, render_template, request, session
from flask_socketio import SocketIO

from .api import api_bp
from .auth import auth_bp
from .models import db
from .sockets import register_socket_handlers


def normalize_database_url(url):
    """Aceita as URLs que a Render/Heroku entregam e aponta para o driver
    instalado (pg8000, Python puro — coopera bem com o worker gevent)."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+pg8000://" + url[len("postgresql://"):]
    return url


def create_app(config_overrides=None):
    app = Flask(__name__)

    secret_key = os.environ.get("SECRET_KEY")
    if not secret_key:
        if os.environ.get("RENDER"):
            raise RuntimeError("SECRET_KEY não definida no ambiente de produção.")
        # fallback SOMENTE para desenvolvimento/teste local
        secret_key = "dev-only-inseguro-troque-em-producao"
        app.logger.warning("SECRET_KEY não definida: usando chave de desenvolvimento.")

    database_url = os.environ.get("DATABASE_URL")
    app.config.update(
        SECRET_KEY=secret_key,
        SQLALCHEMY_DATABASE_URI=normalize_database_url(database_url) if database_url
        else "sqlite:///bugarena.db",  # SQLite local por padrão (dev/testes)
        SQLALCHEMY_TRACK_MODIFICATIONS=False,
        SQLALCHEMY_ENGINE_OPTIONS={"pool_pre_ping": True},
        MAX_CONTENT_LENGTH=64 * 1024,
        # cookie de sessão: HttpOnly (JS não lê) + SameSite=Lax (anti-CSRF)
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=bool(os.environ.get("RENDER"))
        or os.environ.get("COOKIE_SECURE") == "1",
        PERMANENT_SESSION_LIFETIME=timedelta(days=30),
        # duelo online (segundos configuráveis por ambiente)
        DUEL_ROUNDS=int(os.environ.get("DUEL_ROUNDS", "5")),
        DUEL_ROUND_SECONDS=float(os.environ.get("DUEL_ROUND_SECONDS", "60")),
        DUEL_REVEAL_SECONDS=float(os.environ.get("DUEL_REVEAL_SECONDS", "4")),
        # pausa entre "oponente entrou" e a 1ª pergunta: tempo do popup
        # grande com os dois jogadores e a contagem 3-2-1 na tela
        DUEL_COUNTDOWN_SECONDS=float(os.environ.get("DUEL_COUNTDOWN_SECONDS", "3.6")),
        DUEL_RECONNECT_SECONDS=float(os.environ.get("DUEL_RECONNECT_SECONDS", "30")),
        DUEL_QUESTION_PROVIDER=None,
        SOCKETIO_ASYNC_MODE=os.environ.get("SOCKETIO_ASYNC_MODE", "threading"),
    )
    if config_overrides:
        app.config.update(config_overrides)

    db.init_app(app)
    app.register_blueprint(auth_bp)
    app.register_blueprint(api_bp)

    socketio = SocketIO(cors_allowed_origins=None)  # mesma origem apenas
    socketio.init_app(app, async_mode=app.config["SOCKETIO_ASYNC_MODE"])
    app.extensions["socketio"] = socketio
    register_socket_handlers(socketio, app)

    @app.before_request
    def csrf_protect():
        """Todo POST da API exige o token CSRF da sessão no cabeçalho."""
        if request.method == "POST" and request.path.startswith("/api/"):
            expected = session.get("csrf_token")
            sent = request.headers.get("X-CSRF-Token", "")
            if not expected or not secrets.compare_digest(expected, sent):
                return jsonify({"erro": "Token CSRF inválido. Recarregue a página e tente de novo."}), 403

    @app.get("/")
    def index():
        return render_template("index.html")

    @app.get("/healthz")
    def healthz():
        return jsonify({"ok": True, "app": "bugarena"})

    @app.errorhandler(404)
    def not_found(_error):
        if request.path.startswith("/api/"):
            return jsonify({"erro": "Rota não encontrada."}), 404
        return "Página não encontrada.", 404

    with app.app_context():
        db.create_all()  # projeto pequeno: sem migrações por enquanto

    return app
