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
  var duel = { code: null, round: 0, timer: null, countdownTimer: null,
    answered: false, finished: false, players: [], hostId: null,
    pendingLobby: null, myAnswer: null };
  var duelCategories = null;
  var pendingInviteCode = null;  // código vindo do link de convite (?sala=)

  function sfx(name) { if (window.BugArenaSfx) window.BugArenaSfx(name); }
  function opponentOf(players) {
    return (players || []).filter(function (p) {
      return !currentUser || p.id !== currentUser.id;
    })[0] || null;
  }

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
      area.innerHTML = (currentUser.is_admin
          ? '<a class="btn btn-small btn-ghost-light" href="/admin" '
            + 'style="text-decoration:none">🛠️ Admin</a>' : "")
        + '<button class="btn btn-small btn-gold" type="button" id="openProfileBtn">'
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
    if (pendingInviteCode) {
      var code = pendingInviteCode;
      pendingInviteCode = null;
      joinRoomByCode(code);  // entrou pelo link: cai direto na sala
    }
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
      if (data.score && data.score.id) {
        wireFeedbackBox($("soloFeedbackBox"), { score_id: data.score.id });
      }
    }).catch(function (err) {
      delete savedMatches[payload.client_match_id];  // permite tentar de novo
      if (status) {
        status.innerHTML = "Não consegui salvar: " + esc(err.message)
          + ' <button class="btn btn-ghost btn-small" type="button" id="retrySaveBtn">Tentar de novo</button>';
        $("retrySaveBtn").addEventListener("click", function () { saveSoloResult(payload); });
      }
    });
  }


  /* ---------- feedback de fim de partida ---------- */
  function starsText(n) { return "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n); }

  function renderPublicFeedback(summary) {
    var box = $("feedbackPublic"), head = $("feedbackSummary");
    if (!box || !head || !summary) return;
    if (!summary.count) {
      head.textContent = "Ainda sem avaliações — jogue uma partida e seja o primeiro a votar!";
      box.innerHTML = "";
      return;
    }
    head.innerHTML = "<b>" + summary.average.toFixed(1) + " de 5</b> "
      + '<span class="stars">' + starsText(Math.round(summary.average)) + "</span>"
      + " · " + summary.count + (summary.count === 1 ? " avaliação" : " avaliações")
      + " de quem jogou";
    box.innerHTML = summary.recent.map(function (f) {
      return '<article class="feedback-comment"><span class="stars">'
        + starsText(f.rating) + "</span> <b>" + esc(f.username) + "</b>"
        + '<span class="badge-soft">' + (f.context === "duel" ? "duelo" : "solo") + "</span>"
        + "<p>" + esc(f.comment) + "</p></article>";
    }).join("");
  }
  function loadPublicFeedback() {
    api("/api/feedback/public").then(renderPublicFeedback).catch(function () {
      var head = $("feedbackSummary");
      if (head) head.textContent = "Não consegui carregar as avaliações agora.";
    });
  }

  /* convite para avaliar, na tela final da partida (duelo ou solo).
     payload: {duel_match_id} ou {score_id}. Um por partida; reenviar atualiza. */
  function feedbackBoxHtml() {
    return '<div class="feedback-box" role="group" aria-label="Avalie o jogo">'
      + "<h3>⭐ O que você achou do jogo?</h3>"
      + "<p>Sua avaliação aparece aqui na página e ajuda a melhorar a BugArena.</p>"
      + '<div class="feedback-stars" role="radiogroup" aria-label="Nota de 1 a 5 estrelas">'
      + [1, 2, 3, 4, 5].map(function (n) {
          return '<button type="button" class="star-btn" data-rating="' + n
            + '" aria-label="' + n + (n === 1 ? " estrela" : " estrelas") + '">☆</button>';
        }).join("")
      + "</div>"
      + '<textarea class="feedback-comment-input" maxlength="500" rows="2" '
      + 'placeholder="Conta pra gente (opcional)…" aria-label="Comentário opcional"></textarea>'
      + '<div class="stage-actions">'
      + '<button class="btn btn-primary" type="button" data-feedback-send>Enviar avaliação</button>'
      + '<button class="btn btn-ghost" type="button" data-feedback-skip>Pular</button>'
      + "</div>"
      + '<p class="feedback-status" aria-live="polite"></p>'
      + "</div>";
  }
  function wireFeedbackBox(container, payload) {
    if (!container || !currentUser) return;
    container.innerHTML = feedbackBoxHtml();
    var rating = 0;
    var starBtns = container.querySelectorAll(".star-btn");
    function paint() {
      starBtns.forEach(function (btn) {
        var on = parseInt(btn.dataset.rating, 10) <= rating;
        btn.textContent = on ? "★" : "☆";
        btn.classList.toggle("on", on);
      });
    }
    starBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        rating = parseInt(btn.dataset.rating, 10);
        paint();
        sfx("tap");
      });
    });
    container.querySelector("[data-feedback-skip]").addEventListener("click", function () {
      container.innerHTML = "";
    });
    container.querySelector("[data-feedback-send]").addEventListener("click", function () {
      var status = container.querySelector(".feedback-status");
      if (!rating) { status.textContent = "Escolha de 1 a 5 estrelas primeiro ⭐"; return; }
      var body = { rating: rating,
        comment: container.querySelector(".feedback-comment-input").value };
      if (payload.duel_match_id) body.duel_match_id = payload.duel_match_id;
      if (payload.score_id) body.score_id = payload.score_id;
      status.textContent = "Enviando…";
      api("/api/feedback", { method: "POST", body: body }).then(function (data) {
        container.innerHTML = '<div class="feedback-box done"><h3>💜 Valeu pela avaliação!</h3>'
          + "<p>Você deu " + rating + (rating === 1 ? " estrela" : " estrelas")
          + ". A média da página já foi atualizada.</p></div>";
        renderPublicFeedback(data.summary);
        sfx("correct");
      }).catch(function (err) { status.textContent = err.message; });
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
  function loadDuelCategories() {
    if (duelCategories) return Promise.resolve(duelCategories);
    return api("/api/duel/categories").then(function (data) {
      duelCategories = data.categories;
      var select = $("categorySelect");
      if (select) {
        var groups = {};
        duelCategories.forEach(function (c) {
          (groups[c.group] = groups[c.group] || []).push(c);
        });
        select.innerHTML = Object.keys(groups).map(function (group) {
          return '<optgroup label="' + esc(group) + '">'
            + groups[group].map(function (c) {
                return '<option value="' + esc(c.id) + '">' + esc(c.label)
                  + " (" + c.count + " perguntas)</option>";
              }).join("") + "</optgroup>";
        }).join("");
      }
      return duelCategories;
    }).catch(function () { return []; });
  }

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

  /* sala de espera: quem já entrou, com nome, e quem ainda falta */
  function renderRoomConfig(data) {
    if (!data || data.total_rounds == null) return;
    var summary = $("roomConfigSummary");
    if (summary) {
      summary.textContent = "Categoria: " + data.category_label
        + " · " + data.effective_rounds + " perguntas";
    }
    var warning = $("roomConfigWarning");
    if (warning) {
      warning.textContent = data.effective_rounds < data.total_rounds
        ? "⚠️ Essa categoria só tem " + data.category_available
          + " perguntas, então a partida terá " + data.effective_rounds
          + " (sem repetir). Para " + data.total_rounds
          + ", escolha uma categoria maior."
        : "";
    }
    var iAmHost = currentUser && duel.hostId === currentUser.id;
    var controls = $("roomConfigControls");
    if (controls) controls.hidden = !iAmHost;
    if (iAmHost) {
      loadDuelCategories().then(function () {
        if ($("roundsSelect")) $("roundsSelect").value = String(data.total_rounds);
        if ($("categorySelect")) $("categorySelect").value = data.category;
      });
    }
    var last = $("lastMatch");
    if (last) {
      if (data.last_ranking && data.last_ranking.length) {
        last.hidden = false;
        last.innerHTML = "<h4>🏁 Última partida</h4>"
          + '<ol class="duel-ranking">' + rankingHtml(data.last_ranking.map(function (r) {
              return { id: r.id, username: r.username, points: r.points, connected: true };
            })) + "</ol>"
          + "<p>A sala continua aberta: o anfitrião pode ajustar e começar de novo.</p>";
      } else {
        last.hidden = true;
        last.innerHTML = "";
      }
    }
  }

  function renderWaiting(players, hostId) {
    var list = $("waitingPlayers");
    if (!list) return;
    if (hostId != null) duel.hostId = hostId;
    var me = currentUser;
    var html = "";
    (players || []).forEach(function (p) {
      html += '<li class="wp-in"><span class="wp-check">✓</span> '
        + esc(p.username) + (me && p.id === me.id ? " (você)" : "")
        + (p.id === duel.hostId ? " 👑 anfitrião" : "") + " entrou</li>";
    });
    html += '<li class="wp-waiting"><span class="wp-spinner" aria-hidden="true"></span> '
      + ((players || []).length < 2
        ? "Aguardando seus amigos entrarem com o código…"
        : "Pode chamar mais amigos — ou o anfitrião já pode começar!")
      + "</li>";
    list.innerHTML = html;
    var iAmHost = me && duel.hostId === me.id;
    $("startDuelBtn").hidden = !(iAmHost && (players || []).length >= 2);
    if (!iAmHost && (players || []).length >= 2) {
      $("createRoomStatus").textContent = "Você entrou! Aguardando o anfitrião começar o jogo…";
    }
  }

  function rankingHtml(players) {
    var ordered = (players || []).slice().sort(function (a, b) { return b.points - a.points; });
    return ordered.map(function (p, i) {
      var me = currentUser && p.id === currentUser.id;
      var medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : (i + 1) + "º";
      return '<li class="' + (me ? "me" : "") + (p.connected === false ? " off" : "") + '">'
        + "<span>" + medal + " " + esc(p.username) + (me ? " (você)" : "")
        + (p.connected === false ? " · caiu" : "") + "</span>"
        + "<strong>" + fmt(p.points) + " pts</strong></li>";
    }).join("");
  }
  function updateDuelScores(players) {
    if (players) duel.players = players;
    if (!players) return;
    $("duelRanking").innerHTML = rankingHtml(players);
    $("duelPlayersCount").textContent = "⚔️ " + players.length + " jogadores";
  }

  /* popup grande em tela cheia: é aqui que o duelo acontece */
  function showDuelStage() {
    $("duelOverlay").hidden = false;
    document.body.classList.add("duel-open");
    $("duelStage").scrollTop = 0;
  }
  function hideDuelStage() {
    $("duelOverlay").hidden = true;
    document.body.classList.remove("duel-open");
    clearInterval(duel.countdownTimer);
  }
  function duelAlert(text) {
    var el = $("duelAlert");
    el.textContent = text || "";
    el.hidden = !text;
  }

  /* oponente entrou: os dois frente a frente + contagem 3-2-1 */
  function showVersus(players, totalRounds, countdownSeconds) {
    $("versusTitle").textContent = "⚔️ Todo mundo entrou!";
    $("versusPlayers").innerHTML = (players || []).map(function (p) {
      var me = currentUser && p.id === currentUser.id;
      return '<li class="' + (me ? "me" : "") + '"><span class="versus-face-sm">'
        + (me ? "&lt;/&gt;" : "{ }") + "</span><b>" + esc(p.username)
        + (me ? " (você)" : "") + "</b><small>entrou ✓</small></li>";
    }).join("");
    $("versusSub").textContent = totalRounds + " perguntas"
      + (duel.categoryLabel ? " · " + duel.categoryLabel : "")
      + ". A primeira pergunta já vem…";
    $("duelVersus").hidden = false;
    $("duelQCard").innerHTML = "";
    $("duelAnswerZone").innerHTML = "";
    $("duelFeedback").className = "feedback";
    $("duelFeedback").innerHTML = "";
    duelAlert("");
    showDuelStage();
    sfx("fanfare");
    var total = Math.max(0.6, countdownSeconds || 3.6);
    var end = Date.now() + total * 1000;
    var lastShown = "";
    clearInterval(duel.countdownTimer);
    function tick() {
      var left = (end - Date.now()) / 1000;
      var shown = left > total - 1 ? "3" : left > total - 2 ? "2"
        : left > total - 3 ? "1" : "Vai!";
      if (shown !== lastShown) {
        lastShown = shown;
        var el = $("versusCount");
        el.textContent = shown;
        el.classList.remove("pop");
        void el.offsetWidth;  // reinicia a animação do número
        el.classList.add("pop");
        sfx(shown === "Vai!" ? "go" : "count");
      }
      if (left <= 0) clearInterval(duel.countdownTimer);
    }
    tick();
    duel.countdownTimer = setInterval(tick, 100);
  }
  function hideVersus() {
    clearInterval(duel.countdownTimer);
    $("duelVersus").hidden = true;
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
    if (!alreadyAnswered) duel.myAnswer = null;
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
    duel.myAnswer = answer;
    lockDuelAnswers();
    if (btn) btn.classList.add("picked");
    duelStatus("Resposta enviada. Aguardando os outros jogadores…");
    socket.emit("duel:answer", { code: duel.code, round: duel.round, answer: answer });
  }

  function resetLobby() {
    clearInterval(duel.timer);
    duel = { code: null, round: 0, timer: null, countdownTimer: null,
      answered: false, finished: false, players: [], hostId: null,
      pendingLobby: null, myAnswer: null };
    hideDuelStage();
    duelAlert("");
    $("roomCodeBox").hidden = true;
    $("waitingPlayers").innerHTML = "";
    if ($("lastMatch")) { $("lastMatch").hidden = true; $("lastMatch").innerHTML = ""; }
    if ($("roomConfigSummary")) $("roomConfigSummary").textContent = "";
    if ($("roomConfigWarning")) $("roomConfigWarning").textContent = "";
    $("createRoomStatus").textContent = "Aguardando o outro jogador entrar…";
    $("joinRoomStatus").textContent = "";
  }

  function bindSocket(s) {
    s.on("connect_error", function () {
      $("joinRoomStatus").textContent = "Não consegui conectar. Você está logado?";
    });
    s.on("duel:error", function (data) {
      $("joinRoomStatus").textContent = "⚠️ " + data.message
        + " Confira o código ou crie uma sala nova aqui no lobby.";
      duelStatus(data.message);
      pendingInviteCode = null;
    });
    function showLobby(data) {
      duel.code = data.code;
      if (duel.finished && !$("duelOverlay").hidden) {
        // revanche: a sala já voltou à espera, mas a tela final (pódio +
        // feedback) fica até o jogador apertar "Voltar à sala"
        duel.pendingLobby = data;
        return;
      }
      duel.finished = false;
      $("roomCodeBox").hidden = false;
      $("roomCodeText").textContent = data.code;
      renderWaiting(data.players, data.host_id);
      renderRoomConfig(data);
      var iAmHost = currentUser && data.host_id === currentUser.id;
      $("createRoomStatus").textContent = iAmHost
        ? "Mande esse código para seus amigos. Quando todo mundo entrar, "
          + "aperte Começar o jogo — abre em tela cheia para todos."
        : "Você entrou na sala! Aguardando o anfitrião começar…";
      sfx("tap");
    }
    s.on("duel:created", showLobby);
    s.on("duel:lobby", showLobby);
    s.on("duel:starting", function (data) {
      duel.code = data.code;
      duel.finished = false;
      $("roomCodeBox").hidden = true;
      updateDuelScores(data.players);
      duel.categoryLabel = data.category_label || null;
      duelStatus(data.requested_rounds && data.requested_rounds > data.total_rounds
        ? "Categoria com " + data.total_rounds + " perguntas: partida ajustada, sem repetir."
        : "");
      showVersus(data.players, data.total_rounds, data.countdown_seconds);
    });
    s.on("duel:question", function (data) {
      duel.code = data.code;
      hideVersus();
      showDuelStage();
      updateDuelScores(data.players);
      duelStatus("");
      renderDuelQuestion(data.question, data.round, data.total_rounds, data.time_seconds, false);
    });
    s.on("duel:answer_ack", function () {
      duelStatus("Resposta registrada ✓ Aguardando os outros jogadores…");
    });
    s.on("duel:opponent_answered", function (data) {
      if (!duel.answered) {
        duelStatus(data.username + " já respondeu (" + data.answered + "/"
          + data.total + "). Corre!");
      } else {
        duelStatus(data.answered + "/" + data.total + " já responderam…");
      }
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
        + "<p>" + esc(data.correct_answer.explanation) + "</p>"
        + '<ol class="duel-ranking in-feedback">' + rankingHtml(data.players) + "</ol>";
      // destaca a alternativa correta e a que eu marquei
      var correctIndex = data.correct_answer.index;
      document.querySelectorAll("#duelAnswerZone .ans").forEach(function (btn) {
        var idx = parseInt(btn.dataset.opt, 10);
        btn.disabled = true;
        if (idx === correctIndex) btn.classList.add("correct-answer");
        else if (idx === duel.myAnswer) btn.classList.add("wrong-pick");
        else btn.classList.add("dimmed");
      });
      document.querySelectorAll("#duelQCard .bug-line").forEach(function (btn) {
        var idx = parseInt(btn.dataset.line, 10);
        btn.disabled = true;
        if (idx === correctIndex) btn.classList.add("correct-answer");
        else if (idx === duel.myAnswer) btn.classList.add("wrong-pick");
        else btn.classList.add("dimmed");
      });
      var who = Object.keys(data.results).map(function (uid) {
        var r = data.results[uid];
        return "<li><span>" + (r.correct ? "✓" : r.answered ? "✕" : "⏰") + " "
          + esc(r.username) + (r.answered ? "" : " (tempo esgotado)")
          + "</span><strong>+" + fmt(r.points) + " pts</strong></li>";
      }).join("");
      fb.innerHTML += '<ol class="duel-ranking in-feedback">' + who + "</ol>"
        + '<div class="reveal-bar" aria-hidden="true"><span style="animation-duration:'
        + (data.reveal_seconds || 9) + 's"></span></div>';
      sfx(ok ? "correct" : "wrong");
      duelStatus(data.round < data.total_rounds
        ? "Olha a resposta certa aí em cima 👀 Próxima pergunta em instantes…"
        : "Calculando o resultado final…");
    });
    s.on("duel:opponent_disconnected", function (data) {
      showDuelStage();
      duelAlert(data.left
        ? "⚠️ " + data.username + " desistiu. O jogo continua com quem ficou!"
        : "⚠️ " + data.username + " caiu da sala. Se voltar em "
          + Math.round(data.reconnect_seconds) + "s, continua jogando — "
          + "o jogo não trava para os outros.");
      duelStatus("");
    });
    s.on("duel:opponent_reconnected", function (data) {
      duelAlert("");
      duelStatus("✓ " + data.username + " voltou para o duelo!");
    });
    s.on("duel:state", function (data) {
      duel.code = data.code;
      updateDuelScores(data.players);
      if (data.status === "waiting") {
        $("roomCodeBox").hidden = false;
        $("roomCodeText").textContent = data.code;
        renderWaiting(data.players, data.host_id);
        $("createRoomStatus").textContent = "Sala restaurada. Aguardando seus amigos entrarem…";
      } else if (data.status === "starting") {
        $("roomCodeBox").hidden = true;
        showVersus(data.players, data.total_rounds, data.countdown_seconds);
      } else if (data.status === "playing" && data.question) {
        hideVersus();
        showDuelStage();
        duelStatus("Você voltou! Rodada restaurada.");
        renderDuelQuestion(data.question, data.round, data.total_rounds,
          data.time_remaining, data.you_answered);
      } else if (data.status === "revealing") {
        hideVersus();
        showDuelStage();
        duelStatus("Você voltou! Aguardando a próxima rodada…");
      }
    });
    s.on("duel:finished", function (data) {
      clearInterval(duel.timer);
      hideVersus();
      duelAlert("");
      showDuelStage();
      duel.finished = true;
      updateDuelScores(data.players);
      var iWon = data.winner && currentUser && data.winner.id === currentUser.id;
      var xp = currentUser ? data.xp_gained[String(currentUser.id)] : 0;
      var fb = $("duelFeedback");
      fb.className = "feedback show " + (iWon ? "ok" : data.draw ? "ok" : "no");
      fb.innerHTML = "<h3>" + (data.draw ? "🤝 Empate no topo!"
          : iWon ? "🏆 Você venceu!" : "🏆 " + esc(data.winner.username) + " venceu!")
        + (data.wo ? " (WO)" : "") + "</h3>"
        + '<ol class="duel-ranking in-feedback">'
        + rankingHtml((data.ranking || data.players).map(function (r) {
            return { id: r.id, username: r.username, points: r.points, connected: true };
          })) + "</ol>"
        + "<p>Você ganhou +" + fmt(xp) + " XP. Resultado salvo no perfil e no ranking.</p>"
        + '<div id="duelFeedbackBox"></div>'
        + '<div class="stage-actions"><button class="btn btn-primary" type="button" id="backLobbyBtn">↩ Voltar à sala (revanche)</button></div>'
        + "<p>A sala continua aberta com o mesmo código — ninguém precisa entrar de novo.</p>";
      duelStatus("");
      if (data.match_id) {
        wireFeedbackBox($("duelFeedbackBox"), { duel_match_id: data.match_id });
      }
      if (iWon) sfx("fanfare");
      $("backLobbyBtn").addEventListener("click", function () {
        duel.finished = false;
        hideDuelStage();
        if (duel.pendingLobby) {
          var data = duel.pendingLobby;
          duel.pendingLobby = null;
          showLobby(data);
        }
        document.getElementById("online").scrollIntoView({ behavior: "smooth" });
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

  function sendRoomConfig() {
    if (!socket) return;
    socket.emit("duel:config", {
      total_rounds: parseInt($("roundsSelect").value, 10),
      category: $("categorySelect").value
    });
  }
  if ($("roundsSelect")) $("roundsSelect").addEventListener("change", sendRoomConfig);
  if ($("categorySelect")) $("categorySelect").addEventListener("change", sendRoomConfig);
  $("startDuelBtn").addEventListener("click", function () {
    if (socket) socket.emit("duel:start");
  });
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
    joinRoomByCode(code);
  });
  function joinRoomByCode(code) {
    var s = ensureSocket();
    if (!s) return;
    $("joinCodeInput").value = code;
    $("joinRoomStatus").textContent = "Entrando na sala " + code + "…";
    document.getElementById("online").scrollIntoView({ behavior: "smooth" });
    if (s.connected) s.emit("duel:join", { code: code });
    else s.once("connect", function () { s.emit("duel:join", { code: code }); });
  }
  function inviteLink(code) {
    return window.location.origin + window.location.pathname
      + "?sala=" + encodeURIComponent(code);
  }
  $("copyInviteBtn").addEventListener("click", function () {
    var link = inviteLink($("roomCodeText").textContent.trim());
    function done() {
      $("createRoomStatus").textContent =
        "Link de convite copiado! Quem abrir cria a conta (se precisar) e entra direto na sala: " + link;
    }
    if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, done);
    else done();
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
    if (socket && duel.code) socket.emit("duel:leave");
    resetLobby();
  });

  /* ---------- início ---------- */
  window.BugArenaOnline = { saveSoloResult: saveSoloResult };
  var inviteParam = new URLSearchParams(window.location.search).get("sala");
  if (inviteParam) {
    pendingInviteCode = inviteParam.trim().toUpperCase().slice(0, 8);
    // limpa a URL para recarregar não tentar entrar de novo
    history.replaceState(null, "", window.location.pathname);
  }
  api("/api/auth/me").then(function (data) {
    currentUser = data.user;
    renderAuth();
    loadRanking();
    loadPublicFeedback();
    if (currentUser) {
      ensureSocket();  // reconecta em duelo pendente, se houver
      if (pendingInviteCode) {
        var code = pendingInviteCode;
        pendingInviteCode = null;
        joinRoomByCode(code);  // já logado: entra direto na sala
      }
    } else if (pendingInviteCode) {
      // sem login: cadastro direto; ao criar a conta, entra na sala sozinho
      $("joinCodeInput").value = pendingInviteCode;
      $("joinRoomStatus").textContent = "Você foi convidado para a sala "
        + pendingInviteCode + "! Crie sua conta (ou entre) e você cai direto nela.";
      openAuth("register");
    }
  }).catch(function () {
    renderAuth();
    loadRanking();
    loadPublicFeedback();
    if (pendingInviteCode) openAuth("register");
  });
})();
