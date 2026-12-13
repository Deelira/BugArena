"""Modelos do banco de dados (SQLAlchemy).

Três tabelas bastam para a fase online:
- ``users``       contas dos jogadores (senha só como hash)
- ``scores``      resultados das partidas solo salvas
- ``duel_matches`` histórico dos duelos online (uma linha por duelo)
"""
from datetime import datetime, timezone

from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import check_password_hash, generate_password_hash

db = SQLAlchemy()


def _now():
    return datetime.now(timezone.utc)


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(30), nullable=False)
    # cópias em minúsculas com índice único = unicidade case-insensitive
    # tanto no PostgreSQL quanto no SQLite
    username_lower = db.Column(db.String(30), nullable=False, unique=True, index=True)
    email = db.Column(db.String(254), nullable=False)
    email_lower = db.Column(db.String(254), nullable=False, unique=True, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    xp_total = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_now)

    scores = db.relationship("Score", back_populates="user", cascade="all, delete-orphan")

    def set_password(self, password):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(self.password_hash, password)

    @property
    def level(self):
        """Mesma régua do front: um nível a cada 3.000 XP."""
        return self.xp_total // 3000 + 1

    def public_dict(self, include_email=False):
        """Nunca inclui o hash da senha."""
        data = {"id": self.id, "username": self.username, "xp_total": self.xp_total,
                "level": self.level}
        if include_email:
            data["email"] = self.email
        return data


class Score(db.Model):
    """Resultado de uma partida solo (modos do jogo, inclusive duelo x bot)."""

    __tablename__ = "scores"
    __table_args__ = (
        # idempotência: o mesmo resultado (client_match_id) não entra duas vezes
        db.UniqueConstraint("user_id", "client_match_id", name="uq_score_user_match"),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    client_match_id = db.Column(db.String(64), nullable=False)
    mode = db.Column(db.String(20), nullable=False)
    score = db.Column(db.Integer, nullable=False)
    xp_gained = db.Column(db.Integer, nullable=False)
    correct = db.Column(db.Integer, nullable=False)
    total = db.Column(db.Integer, nullable=False)
    best_streak = db.Column(db.Integer, nullable=False, default=0)
    # {"p1": {"correct": 3, "total": 4}, ...} para o desempenho por trilha/período
    trail_breakdown = db.Column(db.JSON, nullable=False, default=dict)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_now)

    user = db.relationship("User", back_populates="scores")

    def public_dict(self):
        return {
            "id": self.id,
            "mode": self.mode,
            "score": self.score,
            "xp_gained": self.xp_gained,
            "correct": self.correct,
            "total": self.total,
            "best_streak": self.best_streak,
            "trail_breakdown": self.trail_breakdown or {},
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class DuelMatch(db.Model):
    """Um duelo online encerrado (normal ou por WO). Salvo uma única vez."""

    __tablename__ = "duel_matches"

    id = db.Column(db.Integer, primary_key=True)
    room_code = db.Column(db.String(8), nullable=False, index=True)
    player1_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    player2_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    points1 = db.Column(db.Integer, nullable=False, default=0)
    points2 = db.Column(db.Integer, nullable=False, default=0)
    xp1 = db.Column(db.Integer, nullable=False, default=0)
    xp2 = db.Column(db.Integer, nullable=False, default=0)
    winner_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)  # None = empate
    wo = db.Column(db.Boolean, nullable=False, default=False)
    rounds_played = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_now)
    finished_at = db.Column(db.DateTime(timezone=True), nullable=True)


class DuelParticipant(db.Model):
    """Um jogador dentro de uma partida online (sala com vários amigos).

    A tabela antiga duel_matches guarda os dois primeiros para compatibilidade;
    o resultado de TODOS os participantes fica aqui (pontos, XP e posição)."""

    __tablename__ = "duel_participants"

    id = db.Column(db.Integer, primary_key=True)
    match_id = db.Column(db.Integer, db.ForeignKey("duel_matches.id"),
                         nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    points = db.Column(db.Integer, nullable=False, default=0)
    xp_gained = db.Column(db.Integer, nullable=False, default=0)
    position = db.Column(db.Integer, nullable=False, default=1)
    is_winner = db.Column(db.Boolean, nullable=False, default=False)
