"""Smoke tests: página, assets, modos solo e banco de perguntas."""
import shutil
import subprocess
from pathlib import Path

import pytest

from app import normalize_database_url
from app.questions import BANK, TRAILS

ROOT = Path(__file__).resolve().parent.parent


def test_home_page_and_solo_modes(client):
    resp = client.get("/")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)
    for mode in ["quiz", "complete", "bug", "duelo", "maratona"]:
        assert f'data-start="{mode}"' in html
    # telas da versão online
    for element_id in ["authModal", "profileModal", "duelLobby", "rankingList",
                       "createRoomBtn", "joinRoomForm"]:
        assert f'id="{element_id}"' in html
    assert "js/vendor/socket.io.min.js" in html


def test_static_assets(client):
    for path in ["/static/css/game.css", "/static/css/online.css",
                 "/static/js/game.js", "/static/js/online.js",
                 "/static/js/vendor/socket.io.min.js"]:
        resp = client.get(path)
        assert resp.status_code == 200, path
        assert len(resp.data) > 1000, path
    game_js = client.get("/static/js/game.js").get_data(as_text=True)
    assert "BugArenaOnline.saveSoloResult" in game_js  # hook de salvamento
    assert game_js.count('"mc"') > 0 and "Maratona de Férias" in game_js


@pytest.mark.skipif(not shutil.which("node"), reason="node não instalado")
def test_javascript_syntax():
    for name in ["game.js", "online.js"]:
        result = subprocess.run(
            ["node", "--check", str(ROOT / "app/static/js" / name)],
            capture_output=True, text=True)
        assert result.returncode == 0, result.stderr


def test_question_bank_is_complete():
    assert len(BANK) == 100
    by_type = {}
    by_trail = {}
    for q in BANK:
        by_type[q["type"]] = by_type.get(q["type"], 0) + 1
        by_trail[q["t"]] = by_trail.get(q["t"], 0) + 1
    assert by_type == {"mc": 41, "fill": 38, "bug": 21}
    assert set(by_trail) == set(TRAILS)
    assert all(by_trail[t] == 16 for t in ["p1", "p2", "p3", "p4"])


def test_root_index_demo_untouched():
    """A demo pública da raiz continua sendo o arquivo único sem login."""
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    assert "var BANK = [" in html
    assert "/api/auth" not in html
    assert "socket.io" not in html


def test_database_url_normalization():
    assert normalize_database_url("postgres://u:p@host:5432/db") == \
        "postgresql+pg8000://u:p@host:5432/db"
    assert normalize_database_url("postgresql://u:p@host/db") == \
        "postgresql+pg8000://u:p@host/db"
    assert normalize_database_url("sqlite:///local.db") == "sqlite:///local.db"


def test_healthz(client):
    assert client.get("/healthz").get_json()["ok"] is True
