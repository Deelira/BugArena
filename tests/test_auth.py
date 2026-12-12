from tests.conftest import ApiClient


def test_register_login_logout_and_me(app):
    api = ApiClient(app)
    user = api.register("Alisson", "alisson@exemplo.com")
    assert user["username"] == "Alisson"
    assert "password" not in str(user) and "hash" not in str(user)

    me = api.get("/api/auth/me").get_json()
    assert me["user"]["username"] == "Alisson"

    assert api.post("/api/auth/logout").status_code == 200
    assert api.get("/api/auth/me").get_json()["user"] is None

    # login pelo nome de usuário (case-insensitive)
    resp = api.post("/api/auth/login", {"identifier": "alisson", "password": "senha12345"})
    assert resp.status_code == 200
    api.post("/api/auth/logout")

    # login pelo e-mail (case-insensitive)
    resp = api.post("/api/auth/login",
                    {"identifier": "ALISSON@EXEMPLO.COM", "password": "senha12345"})
    assert resp.status_code == 200
    assert resp.get_json()["user"]["email"] == "alisson@exemplo.com"


def test_register_validation_and_duplicates(app):
    api = ApiClient(app)
    api.register("jogador1", "um@exemplo.com")

    outro = ApiClient(app)
    # usuário duplicado mudando só a caixa
    resp = outro.post("/api/auth/register", {"username": "JOGADOR1",
                      "email": "dois@exemplo.com", "password": "senha12345"})
    assert resp.status_code == 409
    # e-mail duplicado mudando só a caixa
    resp = outro.post("/api/auth/register", {"username": "jogador2",
                      "email": "UM@exemplo.com", "password": "senha12345"})
    assert resp.status_code == 409
    # validações de formato
    for body in [
        {"username": "ab", "email": "x@exemplo.com", "password": "senha12345"},
        {"username": "nome com espaço", "email": "x@exemplo.com", "password": "senha12345"},
        {"username": "jogador3", "email": "sem-arroba", "password": "senha12345"},
        {"username": "jogador3", "email": "x@exemplo.com", "password": "curta"},
    ]:
        resp = outro.post("/api/auth/register", body)
        assert resp.status_code == 400, body
        assert resp.get_json()["erro"]


def test_login_wrong_password_is_generic(app):
    api = ApiClient(app)
    api.register()
    api.post("/api/auth/logout")
    resp = api.post("/api/auth/login", {"identifier": "jogador1", "password": "errada123"})
    assert resp.status_code == 401
    resp2 = api.post("/api/auth/login", {"identifier": "ninguem", "password": "senha12345"})
    assert resp2.status_code == 401
    assert resp.get_json()["erro"] == resp2.get_json()["erro"]


def test_csrf_required_on_posts(app):
    api = ApiClient(app)
    resp = api.post("/api/auth/register",
                    {"username": "jogador9", "email": "nove@exemplo.com",
                     "password": "senha12345"}, csrf=False)
    assert resp.status_code == 403


def test_session_cookie_httponly_samesite(app):
    api = ApiClient(app)
    resp = api.post("/api/auth/register",
                    {"username": "cookie", "email": "cookie@exemplo.com",
                     "password": "senha12345"})
    cookies = " ".join(resp.headers.getlist("Set-Cookie"))
    assert "HttpOnly" in cookies
    assert "SameSite=Lax" in cookies
