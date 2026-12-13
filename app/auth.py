"""Autenticação: cadastro, login (usuário OU e-mail), logout e usuário atual.

Sessão por cookie HttpOnly + SameSite=Lax (configurado na factory) e
proteção CSRF por token: o front busca o token em ``GET /api/auth/me`` e
manda no cabeçalho ``X-CSRF-Token`` em todo POST da API.
"""
import re
import secrets
from functools import wraps

from datetime import datetime, timezone

from flask import Blueprint, current_app, jsonify, request, session
from sqlalchemy.exc import IntegrityError

from .models import User, db

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

USERNAME_RE = re.compile(r"^[A-Za-z0-9_.\-]{3,30}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def erro(message, status=400):
    return jsonify({"erro": message}), status


def ensure_csrf_token():
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_urlsafe(32)
    return session["csrf_token"]


def current_user():
    user_id = session.get("user_id")
    if not user_id:
        return None
    user = db.session.get(User, user_id)
    if user is None or not user.is_active:
        return None  # conta desativada pelo admin não usa a sessão
    return user


def admin_required(view):
    """Só super admin logado (painel /admin e API /api/admin)."""
    @wraps(view)
    def wrapped(*args, **kwargs):
        user = current_user()
        if user is None:
            return erro("Você precisa estar logado para fazer isso.", 401)
        if not user.is_admin:
            return erro("Acesso restrito ao administrador.", 403)
        return view(*args, **kwargs)

    return wrapped


def promote_admin_from_env(user):
    """ADMIN_USERNAME / ADMIN_EMAIL no ambiente promovem essa conta a
    super admin (cadastro novo ou conta que já existia). É assim que o
    dono do sistema vira admin sem mexer no banco na mão."""
    admin_username = (current_app.config.get("ADMIN_USERNAME") or "").strip().lower()
    admin_email = (current_app.config.get("ADMIN_EMAIL") or "").strip().lower()
    if (admin_username and user.username_lower == admin_username) or \
            (admin_email and user.email_lower == admin_email):
        user.is_admin = True
        return True
    return False


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if current_user() is None:
            return erro("Você precisa estar logado para fazer isso.", 401)
        return view(*args, **kwargs)

    return wrapped


def _json_body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def _start_session(user):
    # limpa a sessão anterior (evita fixação de sessão) e gira o token CSRF
    session.clear()
    session["user_id"] = user.id
    session["csrf_token"] = secrets.token_urlsafe(32)
    session.permanent = True


@auth_bp.get("/me")
def me():
    user = current_user()
    return jsonify({
        "user": user.public_dict(include_email=True) if user else None,
        "csrf_token": ensure_csrf_token(),
    })


@auth_bp.post("/register")
def register():
    data = _json_body()
    username = str(data.get("username") or "").strip()
    email = str(data.get("email") or "").strip()
    password = data.get("password") or ""

    if not USERNAME_RE.match(username):
        return erro("Nome de usuário deve ter de 3 a 30 caracteres: letras, números, ponto, hífen ou underline.")
    if len(email) > 254 or not EMAIL_RE.match(email):
        return erro("Informe um e-mail válido.")
    if not isinstance(password, str) or not 8 <= len(password) <= 128:
        return erro("A senha deve ter entre 8 e 128 caracteres.")

    if User.query.filter_by(username_lower=username.lower()).first():
        return erro("Esse nome de usuário já está em uso.", 409)
    if User.query.filter_by(email_lower=email.lower()).first():
        return erro("Esse e-mail já está cadastrado. Tente entrar.", 409)

    user = User(username=username, username_lower=username.lower(),
                email=email, email_lower=email.lower(),
                last_seen_at=datetime.now(timezone.utc))
    user.set_password(password)
    promote_admin_from_env(user)
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError:  # corrida entre a checagem e o insert
        db.session.rollback()
        return erro("Usuário ou e-mail já cadastrado.", 409)

    _start_session(user)
    return jsonify({"user": user.public_dict(include_email=True),
                    "csrf_token": session["csrf_token"]}), 201


@auth_bp.post("/login")
def login():
    data = _json_body()
    identifier = str(data.get("identifier") or "").strip().lower()
    password = data.get("password") or ""
    if not identifier or not isinstance(password, str) or not password:
        return erro("Informe usuário/e-mail e senha.")

    user = (User.query.filter_by(username_lower=identifier).first()
            or User.query.filter_by(email_lower=identifier).first())
    # mensagem genérica: não revela se o problema foi o usuário ou a senha
    if user is None or not user.check_password(password):
        return erro("Usuário/e-mail ou senha incorretos.", 401)
    if not user.is_active:
        return erro("Esta conta foi desativada. Fale com o administrador.", 403)

    promote_admin_from_env(user)
    user.last_seen_at = datetime.now(timezone.utc)
    db.session.commit()
    _start_session(user)
    return jsonify({"user": user.public_dict(include_email=True),
                    "csrf_token": session["csrf_token"]})


@auth_bp.post("/logout")
def logout():
    session.clear()
    return jsonify({"ok": True, "csrf_token": ensure_csrf_token()})
