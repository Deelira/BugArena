/* BugArena online: conta, salvamento de XP, perfil, ranking e duelo
   em tempo real. O jogo solo continua em game.js; este arquivo só
   conversa com o servidor (API JSON + Socket.IO). */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var SHAPES = ["&lt;/&gt;", "{ }", "=&gt;", "[ ]"];
  var LINE_COLORS = ["#be185d", "#0f766e", "#b45309", "#4f46e5", "#7c3aed", "#be123c"];
  var MODE_NAMES = { quiz: "Quiz Relâmpago", complete: "Complete o Código",
    bug: "Ache o Bug", duelo: "Duelo x B.U.G.", maratona: "Maratona de Férias" };

  var currentUser = null;
  var csrfToken = "";
  var savedMatches = {};   // evita salvar o mesmo resultado duas vezes
  var socket = null;
  var duel = { code: null, round: 0, timer: null, answered: false, finished: false };

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;")
      .replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function fmt(n) { return Number(n || 0).toLocaleString("pt-BR"); }

  /* ---------- API ---------- */
  function api(path, options) {
    options = options || {};
    var init = { method: options.method || "GET", headers: {} };
    if (init.method === "POST") {
      init.headers["Content-Type"] = "application/json";
      init.headers["X-CSRF-Token"] = csrfToken;
      init.body = JSON.stringify(options.body || {});
    }
    return fetch(path, init).then(function (resp) {
      return resp.json().catch(function () { return {}; }).then(function (data) {
        if (data.csrf_token) csrfToken = data.csrf_token;
        if (!resp.ok) throw new Error(data.erro || "Algo deu errado. Tente de novo.");
        return data;
      });
    });
  }

  function setXpPill(xp) {
    if (typeof window.xpTotal !== "undefined") window.xpTotal = xp;
    if (window.updateXp) window.updateXp();
  }

  /* ---------- conta ---------- */
  function renderAuth() {
    var area = $("authArea");
    if (currentUser) {
      area.innerHTML = '<button class="btn btn-small btn-gold" type="button" id="openProfileBtn">'
        + esc(currentUser.username) + "</button>";
      $("openProfileBtn").addEventListener("click", openProfile);
      setXpPill(currentUser.xp_total);
    } else {
      area.innerHTML = '<button class="btn btn-small btn-ghost-light" type="button" id="openLoginBtn">Entrar</button>'
        + '<button class="btn btn-small btn-gold" type="button" id="openRegisterBtn">Criar conta</button>';
      $("openLoginBtn").addEventListener("click", function () { openAuth("login"); });
      $("openRegisterBtn").addEventListener("click", function () { openAuth("register"); });
    }
  }

  function openAuth(tab) {
    $("authModal").hidden = false;
    selectTab(tab || "login");
  }
  function closeAuth() { $("authModal").hidden = true; }
  function selectTab(tab) {
    var isLogin = tab === "login";
    $("tabLogin").setAttribute("aria-selected", isLogin ? "true" : "false");
    $("tabRegister").setAttribute("aria-selected", isLogin ? "false" : "true");
    $("loginForm").hidden = !isLogin;
    $("registerForm").hidden = isLogin;
    $("authTitle").textContent = isLogin ? "Entrar na BugArena" : "Criar sua conta";
  }

  function afterLogin(user) {
    currentUser = user;
    renderAuth();
    closeAuth();
    loadRanking();
  }

  $("tabLogin").addEventListener("click", function () { selectTab("login"); });
  $("tabRegister").addEventListener("click", function () { selectTab("register"); });
  $("closeAuthBtn").addEventListener("click", closeAuth);
  $("authModal").addEventListener("click", function (e) { if (e.target === this) closeAuth(); });

  $("loginForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var fd = new FormData(this);
    $("loginError").textContent = "";
    api("/api/auth/login", { method: "POST", body: {
      identifier: fd.get("identifier"), password: fd.get("password") } })
      .then(function (data) { afterLogin(data.user); })
      .catch(function (err) { $("loginError").textContent = err.message; });
  });

  $("registerForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var fd = new FormData(this);
    $("registerError").textContent = "";
    api("/api/auth/register", { method: "POST", body: {
      username: fd.get("username"), email: fd.get("email"), password: fd.get("password") } })
      .then(function (data) { afterLogin(data.user); })
      .catch(function (err) { $("registerError").textContent = err.message; });
  });

  /* ---------- perfil ---------- */
  function openProfile() {
    $("profileModal").hidden = false;
    $("profileContent").innerHTML = "<p>Carregando…</p>";
    api("/api/profile").then(function (p) {
      currentUser.xp_total = p.xp_total;
      setXpPill(p.xp_total);
      var trails = p.per_trail.map(function (t) {
        return '<div class="profile-trail bd-row"><span>' + esc(t.label) + "</span>"
          + '<span class="bd-track"><span class="bd-fill" style="display:block;width:'
          + t.accuracy + '%"></span></span><span class="bd-val">'
          + t.correct + "/" + t.total + " · " + t.accuracy + "%</span></div>";
      }).join("");
      var recent = p.recent_scores.map(function (s) {
        return "<li><span>" + esc(MODE_NAMES[s.mode] || s.mode) + " · "
          + s.correct + "/" + s.total + " acertos</span><span>"
          + fmt(s.score) + " pts · +" + fmt(s.xp_gained) + " XP</span></li>";
      }).join("");
      $("profileContent").innerHTML =
        "<p><b>" + esc(p.user.username) + "</b> · Nível " + p.level + " · "
        + esc(p.user.email) + "</p>"
        + '<div class="profile-stats">'
        + "<div><b>" + fmt(p.xp_total) + "</b><span>XP total</span></div>"
        + "<div><b>" + p.matches_played + "</b><span>partidas</span></div>"
        + "<div><b>" + fmt(p.best_score) + "</b><span>melhor pontuação</span></div>"
        + "<div><b>" + p.duels.wins + "</b><span>duelos vencidos</span></div>"
        + "<div><b>" + p.duels.losses + "</b><span>duelos perdidos</span></div>"
        + "<div><b>" + p.duels.draws + "</b><span>empates</span></div></div>"
        + (trails ? "<h3>Desempenho por trilha/período</h3>" + trails : "")
        + (recent ? "<h3 style='margin-top:16px'>Últimas partidas solo</h3>"
          + '<ul class="recent-scores">' + recent + "</ul>" : "");
    }).catch(function (err) {
      $("profileContent").innerHTML = "<p>" + esc(err.message) + "</p>";
    });
  }
  $("closeProfileBtn").addEventListener("click", function () { $("profileModal").hidden = true; });
  $("profileModal").addEventListener("click", function (e) { if (e.target === this) this.hidden = true; });
  $("logoutBtn").addEventListener("click", function () {
    api("/api/auth/logout", { method: "POST" }).then(function () {
      currentUser = null;
      if (socket) { socket.disconnect(); socket = null; }
      $("profileModal").hidden = true;
      renderAuth();
      loadRanking();
    });
  });

  /* ---------- salvamento do resultado solo (chamado pelo game.js) ---------- */
  function saveSoloResult(payload) {
    var status = $("saveStatus");
    if (!currentUser) {
      if (status) status.textContent = "Jogando como visitante: crie uma conta para salvar seu XP e entrar no ranking.";
      return;
    }
    if (savedMatches[payload.client_match_id]) return;
    savedMatches[payload.client_match_id] = true;
    if (status) status.textContent = "Salvando resultado…";
    api("/api/scores", { method: "POST", body: payload }).then(function (data) {
      currentUser.xp_total = data.xp_total;
      setXpPill(data.xp_total);
      if (status) status.textContent = data.already_saved
        ? "Resultado já estava salvo. XP total: " + fmt(data.xp_total) + "."
        : "✓ Resultado salvo! +" + fmt(data.xp_gained) + " XP (total " + fmt(data.xp_total) + ").";
      loadRanking();
    }).catch(function (err) {
      delete savedMatches[payload.client_match_id];  // permite tentar de novo
      if (status) {
        status.innerHTML = "Não consegui salvar: " + esc(err.message)
          + ' <button class="btn btn-ghost btn-small" type="button" id="retrySaveBtn">Tentar de novo</button>';
        $("retrySaveBtn").addEventListener("click", function () { saveSoloResult(payload); });
      }
    });
  }

  /* ---------- ranking ---------- */
  function loadRanking() {
    api("/api/ranking?limit=10").then(function (data) {
      var list = $("rankingList");
      if (!data.ranking.length) {
        list.innerHTML = '<li class="ranking-empty">Ninguém no ranking ainda — seja o primeiro a salvar XP!</li>';
        return;
      }
      list.innerHTML = data.ranking.map(function (p) {
        var medal = p.position === 1 ? "🥇" : p.position === 2 ? "🥈" : p.position === 3 ? "🥉" : p.position + "º";
        var me = currentUser && p.username === currentUser.username;
        return '<li class="' + (me ? "me" : "") + '"><span class="pos">' + medal + "</span>"
          + '<span class="who">' + esc(p.username) + (me ? " (você)" : "")
          + "<small>Nível " + p.level + " · " + p.matches_played + " partidas · "
          + p.duel_wins + " duelos vencidos</small></span>"
          + '<span class="xp">' + fmt(p.xp_total) + " XP</span></li>";
      }).join("");
    }).catch(function () {
      $("rankingList").innerHTML = '<li class="ranking-empty">Não consegui carregar o ranking agora.</li>';
    });
  }

  /* ---------- duelo online ---------- */
  function duelStatus(text) { $("duelStatus").textContent = text || ""; }

  function ensureSocket() {
    if (!currentUser) {
      openAuth("login");
      $("joinRoomStatus").textContent = "Entre na sua conta para duelar online.";
      return null;
    }
    if (socket && socket.connected) return socket;
    if (typeof io === "undefined") {
      $("joinRoomStatus").textContent = "Conexão em tempo real indisponível agora.";
      return null;
    }
    socket = io();
    bindSocket(socket);
    return socket;
  }

  function updateDuelScores(players) {
    if (!players || !currentUser) return;
    players.forEach(function (p) {
      if (p.id === currentUser.id) {
        $("duelYouName").textContent = p.username + " (você)";
        $("duelYouScore").textContent = fmt(p.points);
      } else {
        $("duelOppName").textContent = p.username;
        $("duelOppScore").textContent = fmt(p.points);
      }
    });
  }

  function showDuelStage() {
    $("duelStage").hidden = false;
    $("duelStage").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function startDuelTimer(seconds) {
    clearInterval(duel.timer);
    var end = Date.now() + seconds * 1000;
    var el = $("duelTimer");
    function tick() {
      var left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      el.textContent = left;
      el.classList.toggle("low", left <= 5);
      if (left <= 0) clearInterval(duel.timer);
    }
    tick();
    duel.timer = setInterval(tick, 250);
  }

  function renderDuelQuestion(q, round, totalRounds, seconds, alreadyAnswered) {
    duel.round = round;
    duel.answered = !!alreadyAnswered;
    $("duelRoundLabel").textContent = "Rodada " + round + "/" + totalRounds;
    $("duelFeedback").className = "feedback";
    $("duelFeedback").innerHTML = "";
    var card = '<div class="q-meta"><span class="tag">' + esc(q.trail_label) + "</span>"
      + (q.subject ? '<span class="tag">' + esc(q.subject) + "</span>" : "")
      + '<span class="tag">' + (q.type === "mc" ? "múltipla escolha"
        : q.type === "fill" ? "complete o código" : "ache o bug") + "</span></div>"
      + '<p class="q-text">' + esc(q.q) + "</p>";
    if (q.type === "bug") {
      card += '<div class="bug-lines" role="group" aria-label="Linhas do código">';
      q.lines.forEach(function (line, i) {
        card += '<button type="button" class="bug-line" data-line="' + i + '">'
          + '<span class="ln" style="background:' + LINE_COLORS[i % LINE_COLORS.length] + '">'
          + (i + 1) + '</span><span class="code-text">' + esc(line) + "</span></button>";
      });
      card += "</div>";
    } else if (q.code) {
      card += '<div class="q-code">' + esc(q.code) + "</div>";
    }
    $("duelQCard").innerHTML = card;

    var zone = $("duelAnswerZone");
    if (q.type === "mc") {
      zone.innerHTML = '<div class="answers">' + q.opts.map(function (opt, i) {
        return '<button type="button" class="ans c' + i + '" data-opt="' + i + '">'
          + '<span class="shape">' + SHAPES[i % SHAPES.length] + "</span>"
          + '<span class="ans-text">' + esc(opt) + "</span></button>";
      }).join("") + "</div>";
      zone.querySelectorAll(".ans").forEach(function (btn) {
        btn.addEventListener("click", function () {
          sendDuelAnswer(parseInt(btn.dataset.opt, 10), btn);
        });
      });
    } else if (q.type === "fill") {
      zone.innerHTML = '<form class="fill-row" id="duelFillForm">'
        + '<input class="fill-input" id="duelFillInput" type="text" autocomplete="off" '
        + 'autocapitalize="off" spellcheck="false" placeholder="Digite o trecho que falta…" '
        + 'aria-label="Trecho que falta no código">'
        + '<button class="btn btn-primary" type="submit">Responder ▸</button></form>';
      $("duelFillForm").addEventListener("submit", function (e) {
        e.preventDefault();
        sendDuelAnswer($("duelFillInput").value, null);
      });
    } else {
      zone.innerHTML = "";
      $("duelQCard").querySelectorAll(".bug-line").forEach(function (btn) {
        btn.addEventListener("click", function () {
          sendDuelAnswer(parseInt(btn.dataset.line, 10), btn);
        });
      });
    }
    if (duel.answered) lockDuelAnswers();
    startDuelTimer(seconds);
  }

  function lockDuelAnswers() {
    document.querySelectorAll("#duelAnswerZone button, #duelQCard .bug-line, #duelFillInput")
      .forEach(function (el) { el.disabled = true; });
  }

  function sendDuelAnswer(answer, btn) {
    if (duel.answered || !socket) return;
    duel.answered = true;
    lockDuelAnswers();
    if (btn) btn.classList.add("picked");
    duelStatus("Resposta enviada. Aguardando o oponente…");
    socket.emit("duel:answer", { code: duel.code, round: duel.round, answer: answer });
  }

  function resetLobby() {
    duel = { code: null, round: 0, timer: null, answered: false, finished: false };
    $("roomCodeBox").hidden = true;
    $("createRoomStatus").textContent = "Aguardando o oponente entrar…";
    $("joinRoomStatus").textContent = "";
  }

  function bindSocket(s) {
    s.on("connect_error", function () {
      $("joinRoomStatus").textContent = "Não consegui conectar. Você está logado?";
    });
    s.on("duel:error", function (data) {
      $("joinRoomStatus").textContent = data.message;
      duelStatus(data.message);
    });
    s.on("duel:created", function (data) {
      duel.code = data.code;
      duel.finished = false;
      $("roomCodeBox").hidden = false;
      $("roomCodeText").textContent = data.code;
      $("createRoomStatus").textContent = "Aguardando o oponente entrar com esse código…";
    });
    s.on("duel:starting", function (data) {
      duel.code = data.code;
      duel.finished = false;
      $("roomCodeBox").hidden = true;
      showDuelStage();
      updateDuelScores(data.players);
      duelStatus("Oponente encontrado! Melhor de " + data.total_rounds + " rodadas. Boa sorte!");
    });
    s.on("duel:question", function (data) {
      duel.code = data.code;
      showDuelStage();
      updateDuelScores(data.players);
      duelStatus("");
      renderDuelQuestion(data.question, data.round, data.total_rounds, data.time_seconds, false);
    });
    s.on("duel:answer_ack", function () {
      duelStatus("Resposta registrada ✓ Aguardando o oponente…");
    });
    s.on("duel:opponent_answered", function () {
      if (!duel.answered) duelStatus("O oponente já respondeu. Corre!");
    });
    s.on("duel:round_result", function (data) {
      clearInterval(duel.timer);
      updateDuelScores(data.players);
      var mine = currentUser ? data.results[String(currentUser.id)] : null;
      var ok = mine && mine.correct;
      var fb = $("duelFeedback");
      fb.className = "feedback show " + (ok ? "ok" : "no");
      fb.innerHTML = "<h3>" + (ok ? "✓ Acertou!" : mine && mine.answered ? "✕ Não foi dessa vez." : "⏰ O tempo acabou!")
        + (ok ? '<span class="fb-pts">+' + fmt(mine.points) + " pts</span>" : "") + "</h3>"
        + '<p>Resposta certa: <span class="right-ans">' + esc(data.correct_answer.text) + "</span></p>"
        + "<p>" + esc(data.correct_answer.explanation) + "</p>";
      duelStatus(data.round < data.total_rounds ? "Próxima rodada já vem…" : "Calculando o resultado final…");
    });
    s.on("duel:opponent_disconnected", function (data) {
      duelStatus("⚠️ " + data.username + " caiu. Se não voltar em "
        + Math.round(data.reconnect_seconds) + "s, você vence por WO.");
    });
    s.on("duel:opponent_reconnected", function (data) {
      duelStatus(data.username + " voltou para o duelo!");
    });
    s.on("duel:state", function (data) {
      duel.code = data.code;
      updateDuelScores(data.players);
      if (data.status === "waiting") {
        $("roomCodeBox").hidden = false;
        $("roomCodeText").textContent = data.code;
        $("createRoomStatus").textContent = "Sala restaurada. Aguardando o oponente…";
      } else if (data.status === "playing" && data.question) {
        showDuelStage();
        duelStatus("Você voltou! Rodada restaurada.");
        renderDuelQuestion(data.question, data.round, data.total_rounds,
          data.time_remaining, data.you_answered);
      } else if (data.status === "revealing") {
        showDuelStage();
        duelStatus("Você voltou! Aguardando a próxima rodada…");
      }
    });
    s.on("duel:finished", function (data) {
      clearInterval(duel.timer);
      duel.finished = true;
      updateDuelScores(data.players);
      var iWon = data.winner && currentUser && data.winner.id === currentUser.id;
      var xp = currentUser ? data.xp_gained[String(currentUser.id)] : 0;
      var fb = $("duelFeedback");
      fb.className = "feedback show " + (iWon ? "ok" : data.draw ? "ok" : "no");
      fb.innerHTML = "<h3>" + (data.draw ? "🤝 Empate!"
          : iWon ? "🏆 Você venceu o duelo!" : "O oponente levou essa.")
        + (data.wo ? " (WO)" : "") + "</h3>"
        + "<p>Você ganhou +" + fmt(xp) + " XP. Resultado salvo no perfil e no ranking.</p>"
        + '<div class="stage-actions"><button class="btn btn-primary" type="button" id="backLobbyBtn">Voltar ao lobby</button></div>';
      duelStatus("");
      $("backLobbyBtn").addEventListener("click", function () {
        $("duelStage").hidden = true;
        resetLobby();
      });
      if (currentUser) {
        api("/api/auth/me").then(function (me) {
          if (me.user) { currentUser = me.user; setXpPill(me.user.xp_total); }
        });
      }
      loadRanking();
    });
    s.on("duel:left", function () { resetLobby(); });
  }

  $("createRoomBtn").addEventListener("click", function () {
    var s = ensureSocket();
    if (s) s.emit("duel:create");
  });
  $("joinRoomForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var s = ensureSocket();
    if (!s) return;
    var code = $("joinCodeInput").value.trim().toUpperCase();
    if (!code) { $("joinRoomStatus").textContent = "Digite o código da sala."; return; }
    $("joinRoomStatus").textContent = "Entrando na sala " + code + "…";
    s.emit("duel:join", { code: code });
  });
  $("copyCodeBtn").addEventListener("click", function () {
    var code = $("roomCodeText").textContent;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(code).then(function () {
        $("createRoomStatus").textContent = "Código copiado! Manda para seu amigo.";
      });
    }
  });

  /* botão de desistir dentro do palco do duelo */
  var actions = document.createElement("div");
  actions.className = "duel-actions";
  actions.innerHTML = '<button class="btn btn-ghost btn-small" type="button" id="leaveDuelBtn">Desistir do duelo</button>';
  $("duelStage").appendChild(actions);
  $("leaveDuelBtn").addEventListener("click", function () {
    if (socket && duel.code && !duel.finished) socket.emit("duel:leave");
    $("duelStage").hidden = true;
    resetLobby();
  });

  /* ---------- início ---------- */
  window.BugArenaOnline = { saveSoloResult: saveSoloResult };
  api("/api/auth/me").then(function (data) {
    currentUser = data.user;
    renderAuth();
    loadRanking();
    if (currentUser) ensureSocket();  // reconecta em duelo pendente, se houver
  }).catch(function () {
    renderAuth();
    loadRanking();
  });
})();
