"""BugArena online — factory da aplicação Flask.

A demo pública continua sendo o ``index.html`` da raiz (GitHub Pages).
Este pacote é a versão completa: contas, XP salvo, ranking e duelo online.
"""
import os
import secrets
from datetime import timedelta

from flask import Flask, jsonify, render_template, request, session
from flask_socketio import SocketIO

from sqlalchemy import inspect, text

from .admin import admin_bp
from .api import api_bp
from .auth import auth_bp, promote_admin_from_env
from .models import User, db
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
        DUEL_REVEAL_SECONDS=float(os.environ.get("DUEL_REVEAL_SECONDS", "9")),  # tempo para ver a resposta certa
        # pausa entre "oponente entrou" e a 1ª pergunta: tempo do popup
        # grande com os dois jogadores e a contagem 3-2-1 na tela
        DUEL_COUNTDOWN_SECONDS=float(os.environ.get("DUEL_COUNTDOWN_SECONDS", "3.6")),
        DUEL_RECONNECT_SECONDS=float(os.environ.get("DUEL_RECONNECT_SECONDS", "30")),
        DUEL_QUESTION_PROVIDER=None,
        SOCKETIO_ASYNC_MODE=os.environ.get("SOCKETIO_ASYNC_MODE", "threading"),
        # super admin: a conta com este usuário/e-mail vira admin
        ADMIN_USERNAME=os.environ.get("ADMIN_USERNAME", ""),
        ADMIN_EMAIL=os.environ.get("ADMIN_EMAIL", ""),
    )
    if config_overrides:
        app.config.update(config_overrides)

    db.init_app(app)
    app.register_blueprint(auth_bp)
    app.register_blueprint(api_bp)
    app.register_blueprint(admin_bp)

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
        db.create_all()  # cria tabelas novas (feedbacks, answer_logs, challenges…)
        _migrate_users_table()
        _migrate_duel_tables()
        _promote_admin_from_env()

    return app


def _migrate_users_table():
    """Adiciona colunas novas em users sem apagar dados (SQLite e
    PostgreSQL). create_all não altera tabela que já existe."""
    columns = {c["name"] for c in inspect(db.engine).get_columns("users")}
    additions = {
        "is_admin": "BOOLEAN NOT NULL DEFAULT FALSE",
        "is_active": "BOOLEAN NOT NULL DEFAULT TRUE",
        "last_seen_at": "TIMESTAMP WITH TIME ZONE",
    }
    # SQLite não aceita WITH TIME ZONE nem TRUE/FALSE em alguns casos antigos
    if db.engine.dialect.name == "sqlite":
        additions = {
            "is_admin": "BOOLEAN NOT NULL DEFAULT 0",
            "is_active": "BOOLEAN NOT NULL DEFAULT 1",
            "last_seen_at": "DATETIME",
        }
    with db.engine.begin() as conn:
        for name, ddl in additions.items():
            if name not in columns:
                conn.execute(text(f"ALTER TABLE users ADD COLUMN {name} {ddl}"))


def _add_missing_columns(table, additions_sqlite, additions_pg):
    """ALTER TABLE só nas colunas que faltam; nunca apaga nem reescreve
    dados existentes (XP e histórico ficam intactos)."""
    inspector = inspect(db.engine)
    if table not in inspector.get_table_names():
        return
    columns = {c["name"] for c in inspector.get_columns(table)}
    additions = additions_sqlite if db.engine.dialect.name == "sqlite" else additions_pg
    with db.engine.begin() as conn:
        for name, ddl in additions.items():
            if name not in columns:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))


def _migrate_duel_tables():
    """Modo equipes: colunas novas em duel_matches/duel_participants."""
    _add_missing_columns(
        "duel_matches",
        {"team_mode": "BOOLEAN NOT NULL DEFAULT 0", "winning_team": "INTEGER"},
        {"team_mode": "BOOLEAN NOT NULL DEFAULT FALSE", "winning_team": "INTEGER"})
    _add_missing_columns(
        "duel_participants",
        {"team": "INTEGER"}, {"team": "INTEGER"})


def _promote_admin_from_env():
    """Na inicialização, promove a conta do ADMIN_USERNAME/ADMIN_EMAIL
    se ela já existir (conta criada antes da variável ser definida)."""
    from flask import current_app
    username = (current_app.config.get("ADMIN_USERNAME") or "").strip()
    email = (current_app.config.get("ADMIN_EMAIL") or "").strip()
    if not username and not email:
        return
    for user in User.query.all():
        if promote_admin_from_env(user):
            db.session.commit()
            return
