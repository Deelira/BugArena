"""Duelos online em tempo real (Socket.IO).

Regras implementadas aqui, sempre com o servidor no comando:
- só usuário logado conecta; sala com código curto compartilhável;
- vários jogadores na mesma sala respondem à MESMA pergunta ao mesmo
  tempo; o anfitrião escolhe quantidade de perguntas (5/10/15/20) e
  categoria (todas, trilha, período ou cadeira) e começa quando os
  amigos entrarem; ao fim, a sala NÃO fecha: volta para a espera e dá
  para jogar de novo com o mesmo código (revanche);
- o servidor sorteia as perguntas, controla o relógio, confere as respostas
  e pontua por acerto + velocidade (500 + até 500 pelo tempo restante);
- a resposta certa e a explicação só são reveladas no fim da rodada;
- desconexão avisa o oponente e abre uma janela de reconexão; se o jogador
  não voltar, o duelo termina por WO;
- o resultado é salvo uma única vez (histórico + XP dos dois).

As salas vivem em memória: por isso o deploy usa 1 worker (ver render.yaml).
"""
import random
import secrets
import string
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone

from flask import request, session
from flask_socketio import join_room

from .api import xp_from_points
from .learning import log_answer
from .models import DuelMatch, DuelParticipant, User, db
from .questions import (category_label, category_options, check_answer,
                        correct_answer_payload, public_question,
                        questions_for_category, sample_duel_questions)

CODE_ALPHABET = "".join(c for c in string.ascii_uppercase + string.digits if c not in "ILO01")
TEAM_NAMES = {0: "Time Bug", 1: "Time Arena"}


@dataclass
class Player:
    user_id: int
    username: str
    sid: str = None
    connected: bool = True
    points: int = 0
    team: int = None  # modo equipes: 0 = Time Bug, 1 = Time Arena
    left: bool = False  # desistiu no meio: não trava a sala dos outros
    disconnect_token: int = 0  # invalida o timer de WO ao reconectar


@dataclass
class Room:
    code: str
    host_id: int = None  # quem criou a sala; é quem aperta "Começar"
    players: dict = field(default_factory=dict)  # user_id -> Player (ordem de entrada)
    status: str = "waiting"  # waiting | starting | playing | revealing | finished
    total_rounds: int = 5  # escolhido pelo anfitrião: 5, 10, 15 ou 20
    category: str = "todas"  # todas | trilha | período | "p3:Cadeira"
    team_mode: bool = False  # equipes: placar somado por time
    last_ranking: list = None  # pódio da partida anterior (revanche)
    last_match_id: int = None
    effective_rounds: int = 5
    questions: list = field(default_factory=list)
    round_index: int = 0
    answers: dict = field(default_factory=dict)  # user_id -> {answer, correct, points}
    presented_opts: list = None
    round_started_at: float = 0.0
    round_deadline: float = 0.0
    round_token: int = 0  # invalida timers de rodadas antigas
    saved: bool = False

    @property
    def current_question(self):
        if 0 <= self.round_index < len(self.questions):
            return self.questions[self.round_index]
        return None

    def opponent_of(self, user_id):
        for player in self.players.values():
            if player.user_id != user_id:
                return player
        return None

    def players_payload(self):
        return [{"id": p.user_id, "username": p.username, "points": p.points,
                 "connected": p.connected, "host": p.user_id == self.host_id,
                 "team": p.team if self.team_mode else None}
                for p in self.players.values()]

    def team_scores(self):
        """Placar somado de cada time (modo equipes)."""
        if not self.team_mode:
            return None
        scores = []
        for team in (0, 1):
            members = [p for p in self.players.values() if p.team == team]
            scores.append({
                "team": team, "name": TEAM_NAMES[team],
                "points": sum(p.points for p in members),
                "members": [{"id": p.user_id, "username": p.username,
                             "points": p.points} for p in members],
            })
        return scores

    def active_players(self):
        return [p for p in self.players.values() if p.connected and not p.left]


class DuelManager:
    def __init__(self, socketio, app):
        self.socketio = socketio
        self.app = app
        self.rooms = {}       # código -> Room
        self.user_room = {}   # user_id -> código (no máximo 1 duelo ativo)
        self.lock = threading.RLock()
        cfg = app.config
        self.rounds = cfg["DUEL_ROUNDS"]
        self.round_seconds = cfg["DUEL_ROUND_SECONDS"]
        self.reveal_seconds = cfg["DUEL_REVEAL_SECONDS"]
        self.countdown_seconds = cfg.get("DUEL_COUNTDOWN_SECONDS", 3.6)
        self.reconnect_seconds = cfg["DUEL_RECONNECT_SECONDS"]
        # ponto de extensão para testes determinísticos (produção: None)
        self.question_provider = cfg.get("DUEL_QUESTION_PROVIDER")

    # ---------- utilidades ----------
    def _emit_room(self, room, event, payload):
        self.socketio.emit(event, payload, room=room.code)

    def _emit_sid(self, sid, event, payload):
        if sid:
            self.socketio.emit(event, payload, to=sid)

    def _error(self, sid, message):
        self._emit_sid(sid, "duel:error", {"message": message})

    def _new_code(self):
        while True:
            code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(6))
            if code not in self.rooms:
                return code

    def _room_of(self, user_id):
        code = self.user_room.get(user_id)
        return self.rooms.get(code) if code else None

    def _cleanup(self, room):
        self.rooms.pop(room.code, None)
        for user_id in room.players:
            if self.user_room.get(user_id) == room.code:
                del self.user_room[user_id]

    def _lobby_payload(self, room):
        available = len(questions_for_category(room.category))
        return {"code": room.code, "host_id": room.host_id,
                "players": room.players_payload(),
                "total_rounds": room.total_rounds,
                "effective_rounds": min(room.total_rounds, available),
                "category": room.category,
                "category_label": category_label(room.category),
                "category_available": available,
                "team_mode": room.team_mode,
                "team_scores": room.team_scores(),
                "last_ranking": room.last_ranking,
                "last_match_id": room.last_match_id}

    def set_config(self, user, sid, data):
        """Anfitrião escolhe quantidade de perguntas e categoria na espera."""
        data = data if isinstance(data, dict) else {}
        with self.lock:
            room = self._room_of(user.id)
            if room is None or room.status != "waiting":
                return self._error(sid, "Só dá para ajustar antes de começar.")
            if room.host_id != user.id:
                return self._error(sid, "Só o anfitrião escolhe perguntas e categoria.")
            rounds = data.get("total_rounds")
            if rounds is not None:
                if rounds not in (5, 10, 15, 20):
                    return self._error(sid, "Escolha 5, 10, 15 ou 20 perguntas.")
                room.total_rounds = rounds
            team_mode = data.get("team_mode")
            if team_mode is not None:
                if not isinstance(team_mode, bool):
                    return self._error(sid, "Modo de jogo inválido.")
                room.team_mode = team_mode
                if team_mode:
                    self._auto_assign_teams(room)
                else:
                    for player in room.players.values():
                        player.team = None
            category = data.get("category")
            if category is not None:
                valid = {o["id"] for o in category_options()}
                if category not in valid:
                    return self._error(sid, "Categoria inválida.")
                room.category = category
            self._emit_room(room, "duel:lobby", self._lobby_payload(room))

    def _auto_assign_teams(self, room):
        """Quem ainda não escolheu time entra no time com menos gente
        (empate: alterna), para a sala nunca ficar com um time vazio
        por esquecimento. Quem escolheu, fica onde escolheu."""
        for player in room.players.values():
            if player.team in (0, 1):
                continue
            counts = {t: sum(1 for p in room.players.values() if p.team == t)
                      for t in (0, 1)}
            player.team = 0 if counts[0] <= counts[1] else 1

    def set_team(self, user, sid, data):
        """Jogador escolhe o próprio time na sala de espera."""
        data = data if isinstance(data, dict) else {}
        with self.lock:
            room = self._room_of(user.id)
            if room is None or room.status != "waiting":
                return self._error(sid, "Só dá para trocar de time antes de começar.")
            if not room.team_mode:
                return self._error(sid, "Esta sala está no modo individual.")
            team = data.get("team")
            if team not in (0, 1):
                return self._error(sid, "Escolha o Time Bug ou o Time Arena.")
            room.players[user.id].team = team
            self._emit_room(room, "duel:lobby", self._lobby_payload(room))

    def start_by_host(self, user, sid):
        with self.lock:
            room = self._room_of(user.id)
            if room is None or room.status != "waiting":
                return self._error(sid, "Nenhuma sala em espera para começar.")
            if room.host_id != user.id:
                return self._error(sid, "Só quem criou a sala pode começar o jogo.")
            if len(room.active_players()) < 2:
                return self._error(sid, "Espere pelo menos um amigo entrar para começar.")
            if room.team_mode:
                self._auto_assign_teams(room)
                teams = {p.team for p in room.active_players()}
                if teams != {0, 1}:
                    return self._error(
                        sid, "Modo equipes: precisa de pelo menos um jogador "
                             "no Time Bug e um no Time Arena para começar.")
            self._start_duel(room)

    # ---------- entrada / saída ----------
    def create_room(self, user, sid):
        with self.lock:
            if self._room_of(user.id):
                return self._error(sid, "Você já está em um duelo. Termine ele antes de criar outra sala.")
            room = Room(code=self._new_code(), host_id=user.id,
                        total_rounds=self.rounds if self.rounds in (5, 10, 15, 20) else 5)
            room.players[user.id] = Player(user_id=user.id, username=user.username, sid=sid)
            self.rooms[room.code] = room
            self.user_room[user.id] = room.code
            join_room(room.code, sid=sid)
            self._emit_sid(sid, "duel:created", self._lobby_payload(room))

    def join_room_by_code(self, user, sid, raw_code):
        code = str(raw_code or "").strip().upper()
        with self.lock:
            room = self.rooms.get(code)
            if room is None or room.status == "finished":
                return self._error(sid, "Sala não encontrada. Confira o código e tente de novo.")
            if user.id in room.players:
                if room.status == "waiting" and len(room.players) == 1:
                    return self._error(sid, "Você já está nessa sala. Compartilhe o código com seus amigos!")
                return self._rejoin(room, user, sid)
            if room.status != "waiting":
                return self._error(sid, "Esse jogo já começou. Peça um código novo para a próxima partida.")
            if len(room.players) >= 20:  # teto técnico generoso, não é regra do jogo
                return self._error(sid, "Essa sala lotou. Crie outra sala para mais amigos.")
            if self._room_of(user.id):
                return self._error(sid, "Você já está em outra sala. Termine ela antes de entrar em outra.")
            room.players[user.id] = Player(user_id=user.id, username=user.username, sid=sid)
            self.user_room[user.id] = room.code
            if room.team_mode:
                self._auto_assign_teams(room)
            join_room(room.code, sid=sid)
            # todo mundo na sala vê, na hora, quem acabou de entrar
            self._emit_room(room, "duel:lobby", self._lobby_payload(room))

    def _rejoin(self, room, user, sid):
        player = room.players[user.id]
        player.sid = sid
        player.connected = True
        player.disconnect_token += 1  # cancela o WO pendente
        join_room(room.code, sid=sid)
        self._emit_sid(sid, "duel:state", self._snapshot(room, user.id))
        for other in room.active_players():
            if other.user_id != user.id:
                self._emit_sid(other.sid, "duel:opponent_reconnected",
                               {"username": player.username})

    def handle_connect(self, user, sid):
        """Reconecta automaticamente quem caiu no meio de um duelo."""
        with self.lock:
            room = self._room_of(user.id)
            if room and room.status != "finished":
                self._rejoin(room, user, sid)

    def rejoin_by_code(self, user, sid, raw_code):
        code = str(raw_code or "").strip().upper()
        with self.lock:
            room = self.rooms.get(code)
            if room is None or user.id not in room.players:
                return self._error(sid, "Você não é jogador dessa sala (ou ela já acabou).")
            self._rejoin(room, user, sid)

    def handle_disconnect(self, sid):
        with self.lock:
            for room in list(self.rooms.values()):
                for player in room.players.values():
                    if player.sid == sid and player.connected:
                        player.connected = False
                        player.disconnect_token += 1
                        token = player.disconnect_token
                        if room.status != "waiting":
                            for other in room.active_players():
                                self._emit_sid(other.sid, "duel:opponent_disconnected", {
                                    "username": player.username,
                                    "reconnect_seconds": self.reconnect_seconds,
                                })
                            self._maybe_resolve_round(room)
                        self.socketio.start_background_task(
                            self._wo_watchdog, room.code, player.user_id, token)
                        return

    def _wo_watchdog(self, code, user_id, token):
        self.socketio.sleep(self.reconnect_seconds)
        with self.lock:
            room = self.rooms.get(code)
            if room is None or room.status == "finished":
                return
            player = room.players.get(user_id)
            if player is None or player.connected or player.disconnect_token != token:
                return  # reconectou a tempo
            if room.status == "waiting":
                # sumiu antes de começar: sai da lista, anfitrião passa adiante
                room.players.pop(user_id, None)
                if self.user_room.get(user_id) == room.code:
                    del self.user_room[user_id]
                if not room.players:
                    self._cleanup(room)
                    return
                if room.host_id == user_id:
                    room.host_id = next(iter(room.players))
                self._emit_room(room, "duel:lobby", self._lobby_payload(room))
                return
            active = room.active_players()
            if len(active) == 1:
                self._finish(room, wo=True, winner_id=active[0].user_id)
            elif not active:
                self._finish(room, wo=True, winner_id=None)
            # com 2+ conectados o jogo segue; quem caiu fica com 0 nas rodadas

    def leave(self, user, sid):
        """Desistir: cancela sala em espera ou entrega o duelo (WO imediato)."""
        with self.lock:
            room = self._room_of(user.id)
            if room is None:
                return self._error(sid, "Você não está em nenhum duelo.")
            if room.status == "waiting":
                room.players.pop(user.id, None)
                if self.user_room.get(user.id) == room.code:
                    del self.user_room[user.id]
                self._emit_sid(sid, "duel:left", {"code": room.code})
                if not room.players:
                    self._cleanup(room)
                    return
                if room.host_id == user.id:
                    room.host_id = next(iter(room.players))
                self._emit_room(room, "duel:lobby", self._lobby_payload(room))
                return
            player = room.players[user.id]
            player.left = True
            player.connected = False
            active = room.active_players()
            for other in active:
                self._emit_sid(other.sid, "duel:opponent_disconnected", {
                    "username": player.username, "reconnect_seconds": 0, "left": True})
            if len(active) <= 1:
                self._finish(room, wo=True,
                             winner_id=active[0].user_id if active else None)
            else:
                self._maybe_resolve_round(room)

    # ---------- fluxo das rodadas ----------
    def _start_duel(self, room):
        # revanche: zera placar/respostas e salva de novo como nova partida
        for player in room.players.values():
            player.points = 0
            player.left = False
        room.answers = {}
        room.saved = False
        if self.question_provider:
            room.questions = list(self.question_provider(room.total_rounds))
        else:
            room.questions = sample_duel_questions(room.total_rounds, room.category)
        # categoria com menos perguntas que o pedido: partida menor, com aviso
        room.effective_rounds = len(room.questions)
        room.round_index = 0
        room.status = "starting"
        room.round_token += 1
        token = room.round_token
        # os dois recebem quem entrou e quanto tempo têm de popup/contagem;
        # a 1ª pergunta (e o relógio dela) só começa depois da contagem
        self._emit_room(room, "duel:starting", {
            "code": room.code,
            "players": room.players_payload(),
            "total_rounds": room.effective_rounds,
            "round_seconds": self.round_seconds,
            "countdown_seconds": self.countdown_seconds,
            "category": room.category,
            "category_label": category_label(room.category),
            "requested_rounds": room.total_rounds,
            "team_mode": room.team_mode,
            "team_scores": room.team_scores(),
        })
        self.socketio.start_background_task(self._countdown_watchdog, room.code, token)

    def _countdown_watchdog(self, code, token):
        self.socketio.sleep(self.countdown_seconds)
        with self.lock:
            room = self.rooms.get(code)
            if room and room.status == "starting" and room.round_token == token:
                self._start_round(room)

    def _start_round(self, room):
        question = room.current_question
        room.status = "playing"
        room.answers = {}
        room.presented_opts = None
        if question["type"] == "mc":
            room.presented_opts = list(question["opts"])
            random.shuffle(room.presented_opts)
        room.round_started_at = time.monotonic()
        room.round_deadline = room.round_started_at + self.round_seconds
        room.round_token += 1
        token = room.round_token
        self._emit_room(room, "duel:question", {
            "code": room.code,
            "round": room.round_index + 1,
            "total_rounds": room.effective_rounds,
            "time_seconds": self.round_seconds,
            "question": public_question(question, room.presented_opts),
            "players": room.players_payload(),
            "team_mode": room.team_mode,
            "team_scores": room.team_scores(),
        })
        self.socketio.start_background_task(self._round_watchdog, room.code, token)

    def _round_watchdog(self, code, token):
        self.socketio.sleep(self.round_seconds)
        with self.lock:
            room = self.rooms.get(code)
            if room and room.status == "playing" and room.round_token == token:
                self._resolve_round(room)  # quem não respondeu fica com 0 na rodada

    def answer(self, user, sid, data):
        data = data if isinstance(data, dict) else {}
        with self.lock:
            room = self._room_of(user.id)
            if room is None or room.status != "playing":
                return self._error(sid, "Nenhuma rodada ativa para responder.")
            player = room.players[user.id]
            if player.sid != sid:
                return self._error(sid, "Sessão desatualizada. Recarregue a página.")
            if data.get("round") != room.round_index + 1:
                return self._error(sid, "Essa pergunta já passou.")
            if user.id in room.answers:
                return self._error(sid, "Você já respondeu esta rodada.")
            answer = data.get("answer")
            if isinstance(answer, str) and len(answer) > 200:
                return self._error(sid, "Resposta longa demais.")
            question = room.current_question
            if question["type"] in ("mc", "bug"):
                limit = len(room.presented_opts or question.get("opts") or question["lines"])
                if not isinstance(answer, int) or isinstance(answer, bool) or not 0 <= answer < limit:
                    return self._error(sid, "Alternativa inválida.")
            elif not isinstance(answer, str):
                return self._error(sid, "Digite sua resposta.")

            correct = check_answer(question, answer, room.presented_opts)
            remaining = max(0.0, room.round_deadline - time.monotonic())
            points = 500 + round(500 * remaining / self.round_seconds) if correct else 0
            room.answers[user.id] = {"answer": answer, "correct": correct, "points": points}
            player.points += points
            # confirma recebimento SEM revelar se acertou (só no fim da rodada)
            self._emit_sid(sid, "duel:answer_ack", {"round": room.round_index + 1})
            for other in room.active_players():
                if other.user_id != user.id:
                    self._emit_sid(other.sid, "duel:opponent_answered",
                                   {"round": room.round_index + 1,
                                    "username": player.username,
                                    "answered": len(room.answers),
                                    "total": len(room.active_players())})
            self._maybe_resolve_round(room)

    def _maybe_resolve_round(self, room):
        """Rodada fecha quando todos os conectados responderam (quem caiu
        ou desistiu não trava os outros) ou quando o relógio acaba."""
        if room.status != "playing":
            return
        active = room.active_players()
        if active and all(p.user_id in room.answers for p in active):
            self._resolve_round(room)

    def _resolve_round(self, room):
        # registra a resposta de cada um (relatório + revisão dos erros);
        # quem não respondeu entra como erro, igual ao placar da rodada
        question_now = room.current_question
        if question_now is not None:
            with self.app.app_context():
                for player in room.players.values():
                    given = room.answers.get(player.user_id)
                    log_answer(player.user_id, question_now, "duel",
                               bool(given and given["correct"]),
                               points=given["points"] if given else 0)
                db.session.commit()
        room.status = "revealing"
        room.round_token += 1
        token = room.round_token
        question = room.current_question
        results = {}
        for player in room.players.values():
            given = room.answers.get(player.user_id)
            results[str(player.user_id)] = {
                "username": player.username,
                "answered": given is not None,
                "correct": bool(given and given["correct"]),
                "points": given["points"] if given else 0,
                "total_points": player.points,
                "given_answer": given["answer"] if given else None,
            }
        self._emit_room(room, "duel:round_result", {
            "code": room.code,
            "round": room.round_index + 1,
            "total_rounds": room.effective_rounds,
            "correct_answer": correct_answer_payload(question, room.presented_opts),
            "results": results,
            "players": room.players_payload(),
            "team_mode": room.team_mode,
            "team_scores": room.team_scores(),
            "reveal_seconds": self.reveal_seconds,
        })
        self.socketio.start_background_task(self._next_round_watchdog, room.code, token)

    def _next_round_watchdog(self, code, token):
        self.socketio.sleep(self.reveal_seconds)
        with self.lock:
            room = self.rooms.get(code)
            if room is None or room.status != "revealing" or room.round_token != token:
                return
            if room.round_index + 1 < room.effective_rounds:
                room.round_index += 1
                self._start_round(room)
            else:
                self._finish(room, wo=False)

    def _finish(self, room, wo, winner_id="by_points"):
        if room.status == "finished" or room.saved:
            return
        room.status = "finished"
        room.round_token += 1
        players = list(room.players.values())
        winning_team = None
        if room.team_mode and winner_id == "by_points":
            totals = {t["team"]: t["points"] for t in room.team_scores()}
            if totals[0] != totals[1]:
                winning_team = 0 if totals[0] > totals[1] else 1
                champions = [p for p in players if p.team == winning_team]
                winner_id = max(champions, key=lambda p: p.points).user_id
            else:
                winner_id = None  # empate entre os times
        elif winner_id == "by_points":
            top = max((p.points for p in players), default=0)
            leaders = [p for p in players if p.points == top]
            winner_id = leaders[0].user_id if len(leaders) == 1 else None
        if room.team_mode and winning_team is None and winner_id is not None:
            # WO: o time de quem ficou leva
            survivor = next((p for p in players if p.user_id == winner_id), None)
            winning_team = survivor.team if survivor else None
        rounds_played = room.round_index + (1 if room.answers else 0) if not wo else room.round_index
        xp_by_user = {p.user_id: xp_from_points(p.points) for p in players}
        match_id = self._save_result(room, players, winner_id, wo, rounds_played,
                                     xp_by_user, winning_team=winning_team)
        winner = next((p for p in players if p.user_id == winner_id), None)
        ranking = self._ranking_payload(room, xp_by_user)
        room.last_ranking = ranking
        room.last_match_id = match_id
        self._emit_room(room, "duel:finished", {
            "code": room.code,
            "wo": wo,
            "draw": winner_id is None,
            "winner": {"id": winner.user_id, "username": winner.username} if winner else None,
            "players": room.players_payload(),
            "team_mode": room.team_mode,
            "team_scores": room.team_scores(),
            "winning_team": winning_team,
            "winning_team_name": TEAM_NAMES.get(winning_team),
            "ranking": ranking,
            "xp_gained": {str(uid): xp for uid, xp in xp_by_user.items()},
            "match_id": match_id,  # para o feedback de fim de partida
            "rematch": True,  # a sala continua aberta para jogar de novo
        })
        self._back_to_lobby(room)

    def _back_to_lobby(self, room):
        """Fim da partida: volta para a espera com quem ficou, mesmo código.
        Quem desistiu sai da lista; se o anfitrião saiu/caiu, o comando
        passa para o próximo jogador conectado."""
        for user_id in [uid for uid, p in room.players.items() if p.left]:
            room.players.pop(user_id, None)
            if self.user_room.get(user_id) == room.code:
                del self.user_room[user_id]
        if not room.players:
            self._cleanup(room)
            return
        host = room.players.get(room.host_id)
        if host is None or not host.connected:
            connected = [p for p in room.players.values() if p.connected]
            if connected:
                room.host_id = connected[0].user_id
        room.status = "waiting"
        room.answers = {}
        room.questions = []
        room.round_index = 0
        room.presented_opts = None
        self._emit_room(room, "duel:lobby", self._lobby_payload(room))

    def _ranking_payload(self, room, xp_by_user=None):
        ordered = sorted(room.players.values(), key=lambda p: -p.points)
        ranking = []
        for player in ordered:
            position = 1 + sum(1 for p in ordered if p.points > player.points)
            ranking.append({"id": player.user_id, "username": player.username,
                            "points": player.points, "position": position,
                            "team": player.team if room.team_mode else None,
                            "xp_gained": (xp_by_user or {}).get(player.user_id, 0)})
        return ranking

    def _save_result(self, room, players, winner_id, wo, rounds_played, xp_by_user,
                     winning_team=None):
        """Grava histórico + XP de todos os participantes, uma única vez."""
        if room.saved or len(players) < 2:
            return None
        room.saved = True
        with self.app.app_context():
            match = DuelMatch(
                room_code=room.code,
                player1_id=players[0].user_id, player2_id=players[1].user_id,
                points1=players[0].points, points2=players[1].points,
                xp1=xp_by_user[players[0].user_id], xp2=xp_by_user[players[1].user_id],
                winner_id=winner_id, wo=wo, rounds_played=rounds_played,
                team_mode=room.team_mode, winning_team=winning_team,
                finished_at=datetime.now(timezone.utc),
            )
            db.session.add(match)
            db.session.flush()
            for entry in self._ranking_payload(room, xp_by_user):
                won = (entry["team"] == winning_team) if room.team_mode \
                    and winning_team is not None else entry["id"] == winner_id
                db.session.add(DuelParticipant(
                    match_id=match.id, user_id=entry["id"], points=entry["points"],
                    xp_gained=entry["xp_gained"], position=entry["position"],
                    is_winner=won, team=entry["team"]))
            for player in players:
                user = db.session.get(User, player.user_id)
                if user:
                    user.xp_total += xp_by_user[player.user_id]
                    user.last_seen_at = datetime.now(timezone.utc)
            db.session.commit()
            return match.id

    def _snapshot(self, room, user_id):
        question = room.current_question
        data = {
            "code": room.code,
            "host_id": room.host_id,
            "status": room.status,
            "round": room.round_index + 1,
            "total_rounds": room.effective_rounds,
            "category": room.category,
            "category_label": category_label(room.category),
            "players": room.players_payload(),
            "team_mode": room.team_mode,
            "team_scores": room.team_scores(),
            "you_id": user_id,
            "you_answered": user_id in room.answers,
            "opponent_answered": any(uid != user_id for uid in room.answers),
        }
        if room.status == "starting":
            data["countdown_seconds"] = self.countdown_seconds
        if room.status == "playing" and question:
            data["question"] = public_question(question, room.presented_opts)
            data["time_remaining"] = max(0.0, room.round_deadline - time.monotonic())
            data["time_seconds"] = self.round_seconds
        return data


def register_socket_handlers(socketio, app):
    manager = DuelManager(socketio, app)
    app.extensions["duel_manager"] = manager

    def logged_user():
        user_id = session.get("user_id")
        user = db.session.get(User, user_id) if user_id else None
        return user if user and user.is_active else None

    @socketio.on("connect")
    def on_connect():
        user = logged_user()
        if user is None:
            return False  # duelo online exige login
        manager.handle_connect(user, request.sid)

    @socketio.on("disconnect")
    def on_disconnect():
        manager.handle_disconnect(request.sid)

    @socketio.on("duel:create")
    def on_create():
        user = logged_user()
        if user:
            manager.create_room(user, request.sid)

    @socketio.on("duel:join")
    def on_join(data=None):
        user = logged_user()
        if user:
            manager.join_room_by_code(user, request.sid, (data or {}).get("code"))

    @socketio.on("duel:rejoin")
    def on_rejoin(data=None):
        user = logged_user()
        if user:
            manager.rejoin_by_code(user, request.sid, (data or {}).get("code"))

    @socketio.on("duel:config")
    def on_config(data=None):
        user = logged_user()
        if user and user.is_active:
            manager.set_config(user, request.sid, data)

    @socketio.on("duel:team")
    def on_team(data=None):
        user = logged_user()
        if user:
            manager.set_team(user, request.sid, data)

    @socketio.on("duel:start")
    def on_start():
        user = logged_user()
        if user:
            manager.start_by_host(user, request.sid)

    @socketio.on("duel:answer")
    def on_answer(data=None):
        user = logged_user()
        if user:
            manager.answer(user, request.sid, data)

    @socketio.on("duel:leave")
    def on_leave():
        user = logged_user()
        if user:
            manager.leave(user, request.sid)

    return manager
