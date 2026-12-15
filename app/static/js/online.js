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
  var pendingChallengeCode = null;  // código vindo do link (?desafio=)
  var TEAM_NAMES = { 0: "Time Bug", 1: "Time Arena" };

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
    loadReport();
    loadMyChallenges();
    loadChallengeCategories();
    if (pendingChallengeCode) {
      var challengeCode = pendingChallengeCode;
      pendingChallengeCode = null;
      showChallenge(challengeCode);
    }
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
          + '<ul class="recent-scores">' + recent + "</ul>" : "")
        + '<button class="btn btn-primary btn-block" type="button" id="profileReportBtn">'
        + "📊 Ver desempenho por assunto e revisar erros</button>";
      $("profileReportBtn").addEventListener("click", function () {
        $("profileModal").hidden = true;
        loadReport();
        document.getElementById("desempenho").scrollIntoView({ behavior: "smooth" });
      });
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
      loadReport();
      if ($("myChallenges")) $("myChallenges").innerHTML = "";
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
      loadReport();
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
        var optionsHtml = Object.keys(groups).map(function (group) {
          return '<optgroup label="' + esc(group) + '">'
            + groups[group].map(function (c) {
                return '<option value="' + esc(c.id) + '">' + esc(c.label)
                  + " (" + c.count + " perguntas)</option>";
              }).join("") + "</optgroup>";
        }).join("");
        select.innerHTML = optionsHtml;
        var challengeSelect = $("challengeCategory");
        if (challengeSelect) challengeSelect.innerHTML = optionsHtml;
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
        + " · " + data.effective_rounds + " perguntas"
        + (data.team_mode ? " · 👥 Equipes (placar somado por time)" : " · Individual");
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
        if ($("teamModeSelect")) {
          $("teamModeSelect").value = data.team_mode ? "equipes" : "individual";
        }
      });
    }
    renderTeamPick(data);
    var last = $("lastMatch");
    if (last) {
      if (data.last_ranking && data.last_ranking.length) {
        last.hidden = false;
        last.innerHTML = "<h4>🏁 Última partida</h4>"
          + teamScoresHtml(data.team_scores)
          + '<ol class="duel-ranking">' + rankingHtml(data.last_ranking.map(function (r) {
              return { id: r.id, username: r.username, points: r.points,
                       connected: true, team: r.team };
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
        + (p.id === duel.hostId ? " 👑 anfitrião" : "")
        + (p.team != null ? '<span class="team-badge t' + p.team + '">'
            + TEAM_NAMES[p.team] + "</span>" : "") + " entrou</li>";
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
        + (p.team != null ? '<span class="team-badge t' + p.team + '">'
            + TEAM_NAMES[p.team] + "</span>" : "")
        + (p.connected === false ? " · caiu" : "") + "</span>"
        + "<strong>" + fmt(p.points) + " pts</strong></li>";
    }).join("");
  }
  function teamScoresHtml(teamScores) {
    if (!teamScores || !teamScores.length) return "";
    return '<div class="team-scores">' + teamScores.map(function (t) {
      var members = (t.members || []).map(function (m) {
        return esc(m.username) + " (" + fmt(m.points) + ")";
      }).join(" · ");
      return '<div class="team-score t' + t.team + '"><b>'
        + (t.team === 0 ? "&lt;/&gt; " : "{ } ") + esc(t.name) + "</b>"
        + "<strong>" + fmt(t.points) + " pts</strong>"
        + (members ? "<small>" + members + "</small>" : "<small>ninguém ainda</small>")
        + "</div>";
    }).join("") + "</div>";
  }
  function renderTeamPick(data) {
    var box = $("teamPick");
    if (!box) return;
    box.hidden = !data.team_mode;
    if (!data.team_mode) return;
    var me = (data.players || []).filter(function (p) {
      return currentUser && p.id === currentUser.id;
    })[0];
    $("teamBugBtn").classList.toggle("picked", !!me && me.team === 0);
    $("teamArenaBtn").classList.toggle("picked", !!me && me.team === 1);
    $("teamScoresLobby").innerHTML = teamScoresHtml(data.team_scores);
  }
  function updateDuelScores(players, teamScores) {
    if (players) duel.players = players;
    if (!players) return;
    if ($("duelTeamScores")) {
      $("duelTeamScores").innerHTML = teamScoresHtml(teamScores);
    }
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
        + (me ? " (você)" : "")
        + (p.team != null ? '<span class="team-badge t' + p.team + '">'
            + TEAM_NAMES[p.team] + "</span>" : "")
        + "</b><small>entrou ✓</small></li>";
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
      updateDuelScores(data.players, data.team_scores);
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
      updateDuelScores(data.players, data.team_scores);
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
      updateDuelScores(data.players, data.team_scores);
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
      updateDuelScores(data.players, data.team_scores);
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
      updateDuelScores(data.players, data.team_scores);
      var myTeam = currentUser ? (data.players.filter(function (p) {
        return p.id === currentUser.id;
      })[0] || {}).team : null;
      var iWon = data.team_mode && data.winning_team != null
        ? myTeam === data.winning_team
        : data.winner && currentUser && data.winner.id === currentUser.id;
      var xp = currentUser ? data.xp_gained[String(currentUser.id)] : 0;
      var fb = $("duelFeedback");
      fb.className = "feedback show " + (iWon ? "ok" : data.draw ? "ok" : "no");
      fb.innerHTML = "<h3>" + (data.draw
          ? (data.team_mode ? "🤝 Empate entre os times!" : "🤝 Empate no topo!")
          : data.team_mode && data.winning_team_name
            ? "🏆 " + esc(data.winning_team_name) + " venceu"
              + (iWon ? " — seu time!" : "!")
            : iWon ? "🏆 Você venceu!" : "🏆 " + esc(data.winner.username) + " venceu!")
        + (data.wo ? " (WO)" : "") + "</h3>"
        + teamScoresHtml(data.team_scores)
        + '<ol class="duel-ranking in-feedback">'
        + rankingHtml((data.ranking || data.players).map(function (r) {
            return { id: r.id, username: r.username, points: r.points,
                     connected: true, team: r.team };
          })) + "</ol>"
        + "<p>Você ganhou +" + fmt(xp) + " XP. Resultado salvo no perfil, no ranking "
        + "e no seu relatório de desempenho.</p>"
        + '<div id="duelFeedbackBox"></div>'
        + '<div class="stage-actions"><button class="btn btn-primary" type="button" id="backLobbyBtn">↩ Voltar à sala (revanche)</button>'
        + '<button class="btn btn-gold" type="button" id="duelReviewBtn">🔁 Revisar meus erros</button></div>'
        + "<p>A sala continua aberta com o mesmo código — ninguém precisa entrar de novo.</p>";
      duelStatus("");
      if (data.match_id) {
        wireFeedbackBox($("duelFeedbackBox"), { duel_match_id: data.match_id });
      }
      if (iWon) sfx("fanfare");
      $("duelReviewBtn").addEventListener("click", function () {
        duel.finished = false;
        hideDuelStage();
        loadReport();
        document.getElementById("desempenho").scrollIntoView({ behavior: "smooth" });
      });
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
      loadReport();
    });
    s.on("duel:left", function () { resetLobby(); });
  }

  function sendRoomConfig() {
    if (!socket) return;
    socket.emit("duel:config", {
      total_rounds: parseInt($("roundsSelect").value, 10),
      category: $("categorySelect").value,
      team_mode: $("teamModeSelect") && $("teamModeSelect").value === "equipes"
    });
  }
  if ($("roundsSelect")) $("roundsSelect").addEventListener("change", sendRoomConfig);
  if ($("categorySelect")) $("categorySelect").addEventListener("change", sendRoomConfig);
  if ($("teamModeSelect")) $("teamModeSelect").addEventListener("change", sendRoomConfig);
  if ($("teamBugBtn")) $("teamBugBtn").addEventListener("click", function () {
    if (socket) socket.emit("duel:team", { team: 0 });
  });
  if ($("teamArenaBtn")) $("teamArenaBtn").addEventListener("click", function () {
    if (socket) socket.emit("duel:team", { team: 1 });
  });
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

  /* ---------- pergunta reutilizável (revisão + desafio) ----------
     O texto da pergunta fica sempre visível no cartão, igual ao duelo. */
  function questionCardHtml(q) {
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
    return card;
  }

  /* shuffleMc: embaralha no cliente devolvendo o índice original (revisão);
     sem shuffle, devolve a posição mostrada (desafio, servidor confere). */
  function renderAnswerZone(cardEl, zoneEl, q, shuffleMc, onAnswer) {
    cardEl.innerHTML = questionCardHtml(q);
    if (q.type === "mc") {
      var order = q.opts.map(function (_, i) { return i; });
      if (shuffleMc) {
        for (var i = order.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var tmp = order[i]; order[i] = order[j]; order[j] = tmp;
        }
      }
      zoneEl.innerHTML = '<div class="answers">' + order.map(function (optIdx, pos) {
        return '<button type="button" class="ans c' + pos + '" data-opt="' + optIdx + '">'
          + '<span class="shape">' + SHAPES[pos % SHAPES.length] + "</span>"
          + '<span class="ans-text">' + esc(q.opts[optIdx]) + "</span></button>";
      }).join("") + "</div>";
      zoneEl.querySelectorAll(".ans").forEach(function (btn) {
        btn.addEventListener("click", function () {
          onAnswer(parseInt(btn.dataset.opt, 10), btn);
        });
      });
    } else if (q.type === "fill") {
      zoneEl.innerHTML = '<form class="fill-row">'
        + '<input class="fill-input" type="text" autocomplete="off" '
        + 'autocapitalize="off" spellcheck="false" placeholder="Digite o trecho que falta…" '
        + 'aria-label="Trecho que falta no código">'
        + '<button class="btn btn-primary" type="submit">Responder ▸</button></form>';
      var input = zoneEl.querySelector(".fill-input");
      zoneEl.querySelector("form").addEventListener("submit", function (e) {
        e.preventDefault();
        onAnswer(input.value, null);
      });
    } else {
      zoneEl.innerHTML = "";
      cardEl.querySelectorAll(".bug-line").forEach(function (btn) {
        btn.addEventListener("click", function () {
          onAnswer(parseInt(btn.dataset.line, 10), btn);
        });
      });
    }
  }
  function lockZone(cardEl, zoneEl) {
    cardEl.querySelectorAll("button").forEach(function (b) { b.disabled = true; });
    zoneEl.querySelectorAll("button, input").forEach(function (b) { b.disabled = true; });
  }
  function markZone(cardEl, zoneEl, correctIndex, myAnswer) {
    if (correctIndex == null) return;
    zoneEl.querySelectorAll(".ans").forEach(function (btn) {
      var idx = parseInt(btn.dataset.opt, 10);
      if (idx === correctIndex) btn.classList.add("correct-answer");
      else if (idx === myAnswer) btn.classList.add("wrong-pick");
      else btn.classList.add("dimmed");
    });
    cardEl.querySelectorAll(".bug-line").forEach(function (btn) {
      var idx = parseInt(btn.dataset.line, 10);
      if (idx === correctIndex) btn.classList.add("correct-answer");
      else if (idx === myAnswer) btn.classList.add("wrong-pick");
      else btn.classList.add("dimmed");
    });
  }

  /* ---------- relatório de desempenho + revisão dos erros ---------- */
  function barsHtml(rows) {
    if (!rows || !rows.length) return '<p class="report-empty">Ainda sem respostas aqui.</p>';
    return rows.map(function (r) {
      return '<div class="bd-row"><span>' + esc(r.label) + "</span>"
        + '<span class="bd-track"><span class="bd-fill" style="display:block;width:'
        + r.accuracy + '%"></span></span><span class="bd-val">'
        + r.correct + "/" + r.total + " · " + r.accuracy + "%</span></div>";
    }).join("");
  }

  function loadReport() {
    var box = $("reportBox");
    if (!box) return;
    if (!currentUser) {
      box.innerHTML = '<p class="report-empty">Entre na sua conta para ver seu '
        + "relatório por assunto, trilha e período — e refazer só o que você errou.</p>"
        + '<div class="stage-actions" style="justify-content:flex-start">'
        + '<button class="btn btn-gold" type="button" id="reportLoginBtn">Entrar / criar conta</button></div>';
      $("reviewBox").hidden = true;
      $("reportLoginBtn").addEventListener("click", function () { openAuth("login"); });
      return;
    }
    api("/api/report").then(function (data) {
      var r = data.report;
      if (!r.answered) {
        box.innerHTML = '<p class="report-empty">Você ainda não respondeu nenhuma '
          + "pergunta logado. Joga uma rodada ali em cima e volta aqui: seu "
          + "desempenho por assunto aparece na hora.</p>";
        $("reviewBox").hidden = true;
        return;
      }
      var tip = "";
      if (r.weakest_subject) {
        tip = '<p class="report-tip">🎯 Para repassar primeiro: <b>'
          + esc(r.weakest_subject.label) + "</b> (" + r.weakest_subject.correct
          + "/" + r.weakest_subject.total + " · " + r.weakest_subject.accuracy + "%)"
          + (r.weakest_period && r.weakest_period.id !== r.weakest_subject.trail
            ? " — o período mais fraco é o <b>" + esc(r.weakest_period.label)
              + "</b> (" + r.weakest_period.accuracy + "%)." : ".")
          + "</p>";
      }
      box.innerHTML =
        '<div class="report-grid">'
        + "<div class=\"report-stat\"><b>" + r.answered + "</b><span>respostas</span></div>"
        + "<div class=\"report-stat\"><b>" + r.accuracy + "%</b><span>precisão geral</span></div>"
        + "<div class=\"report-stat\"><b>" + r.last_7_days.accuracy + "%</b><span>últimos 7 dias ("
        + r.last_7_days.answered + " resp.)</span></div>"
        + "<div class=\"report-stat\"><b>" + r.review_pending + "</b><span>erros p/ revisar</span></div>"
        + "</div>"
        + tip
        + '<div class="report-cols">'
        + '<div class="report-card"><h3>Por assunto (cadeira)</h3>'
        + barsHtml(r.by_subject.slice(0, 14)) + "</div>"
        + '<div class="report-card"><h3>Por trilha</h3>' + barsHtml(r.by_trail)
        + '<h3 style="margin-top:18px">Por período da faculdade</h3>'
        + barsHtml(r.by_period) + "</div>"
        + "</div>";
      var reviewBox = $("reviewBox");
      reviewBox.hidden = false;
      $("reviewIntro").textContent = r.review_pending
        ? "Você tem " + r.review_pending + (r.review_pending === 1
            ? " pergunta" : " perguntas")
          + " que errou e ainda não acertou depois. Refaz só elas, com a explicação a cada resposta — sem valer XP, é treino."
        : "Nenhum erro pendente por aqui. 🎉 Quando errar alguma, ela aparece nesta fila para você refazer.";
      $("reviewStage").innerHTML = r.review_pending
        ? '<div class="stage-actions" style="justify-content:flex-start">'
          + '<button class="btn btn-gold" type="button" id="startReviewBtn">🔁 Refazer só o que errei ('
          + r.review_pending + ")</button></div>"
        : "";
      if (r.review_pending) {
        $("startReviewBtn").addEventListener("click", startReview);
      }
    }).catch(function () {
      box.innerHTML = '<p class="report-empty">Não consegui carregar seu relatório agora.</p>';
    });
  }

  var review = { questions: [], idx: 0, locked: false };
  function startReview() {
    api("/api/review").then(function (data) {
      review.questions = data.questions;
      review.idx = 0;
      if (!review.questions.length) { loadReport(); return; }
      renderReviewQuestion();
    }).catch(function (err) {
      $("reviewStage").innerHTML = '<p class="report-empty">' + esc(err.message) + "</p>";
    });
  }
  function renderReviewQuestion() {
    var stage = $("reviewStage");
    if (review.idx >= review.questions.length) {
      stage.innerHTML = '<p class="report-tip">✅ Revisão terminada! '
        + "O que você acertou saiu da fila; o que errou de novo continua guardado para a próxima.</p>";
      sfx("fanfare");
      loadReport();
      return;
    }
    var q = review.questions[review.idx];
    review.locked = false;
    stage.innerHTML = '<p class="review-progress">Revisão '
      + (review.idx + 1) + "/" + review.questions.length
      + " — o texto da pergunta está aí, sem pressa.</p>"
      + '<div class="q-card" id="reviewQCard"></div>'
      + '<div id="reviewAnswerZone"></div>'
      + '<div class="feedback" id="reviewFeedback" aria-live="polite"></div>';
    renderAnswerZone($("reviewQCard"), $("reviewAnswerZone"), q, true,
      function (answer, btn) {
        if (review.locked) return;
        review.locked = true;
        lockZone($("reviewQCard"), $("reviewAnswerZone"));
        if (btn) btn.classList.add("picked");
        api("/api/review/answer", { method: "POST",
          body: { question_id: q.id, answer: answer } }).then(function (data) {
          markZone($("reviewQCard"), $("reviewAnswerZone"),
                   data.correct_answer.index, answer);
          var fb = $("reviewFeedback");
          fb.className = "feedback show " + (data.correct ? "ok" : "no");
          fb.innerHTML = "<h3>" + (data.correct
              ? "✓ Agora foi! Saiu da fila."
              : "✕ Ainda não — continua na fila para a próxima revisão.") + "</h3>"
            + '<p>Resposta certa: <span class="right-ans">'
            + esc(data.correct_answer.text) + "</span></p>"
            + "<p>" + esc(data.correct_answer.explanation) + "</p>"
            + '<div class="stage-actions"><button class="btn btn-primary" type="button" id="reviewNextBtn">'
            + (review.idx + 1 < review.questions.length
                ? "Próxima da revisão ▸" : "Terminar revisão ▸")
            + "</button></div>";
          sfx(data.correct ? "correct" : "wrong");
          $("reviewNextBtn").addEventListener("click", function () {
            review.idx++;
            renderReviewQuestion();
          });
          $("reviewNextBtn").focus({ preventScroll: true });
        }).catch(function (err) {
          review.locked = false;
          $("reviewFeedback").className = "feedback show no";
          $("reviewFeedback").innerHTML = "<p>" + esc(err.message) + "</p>";
        });
      });
  }

  /* ---------- desafio assíncrono com prazo ---------- */
  function loadChallengeCategories() { return loadDuelCategories(); }
  function fmtDeadline(iso) {
    var d = new Date(iso);
    return d.toLocaleDateString("pt-BR") + " às "
      + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  }
  function challengeLink(code) {
    return window.location.origin + window.location.pathname
      + "?desafio=" + encodeURIComponent(code);
  }
  function challengeRankingHtml(challenge) {
    if (!challenge.ranking.length) {
      return '<p>Ninguém terminou ainda — seja o primeiro no ranking!</p>';
    }
    return '<ol class="duel-ranking">' + challenge.ranking.map(function (r) {
      var me = currentUser && r.username === currentUser.username;
      var medal = r.position === 1 ? "🥇" : r.position === 2 ? "🥈"
        : r.position === 3 ? "🥉" : r.position + "º";
      return '<li class="' + (me ? "me" : "") + '"><span>' + medal + " "
        + esc(r.username) + (me ? " (você)" : "") + " · " + r.correct + "/"
        + r.total + " acertos</span><strong>" + fmt(r.points) + " pts</strong></li>";
    }).join("") + "</ol>";
  }
  function challengeDetailHtml(challenge) {
    var title = challenge.title || "Desafio da BugArena";
    var status = challenge.open
      ? "⏳ Aberto até " + fmtDeadline(challenge.deadline_at)
      : "🏁 Prazo encerrado em " + fmtDeadline(challenge.deadline_at);
    var action = "";
    if (challenge.you_finished) {
      action = "<p>Você já terminou esse desafio com <b>" + fmt(challenge.you_points)
        + " pts</b>. Uma tentativa por pessoa — o ranking é esse aí.</p>";
    } else if (challenge.open) {
      action = '<div class="stage-actions">'
        + '<button class="btn btn-gold" type="button" data-challenge-play="'
        + esc(challenge.code) + '">'
        + (challenge.you_answered ? "Continuar o desafio ▸" : "Jogar o desafio ▸")
        + "</button>"
        + '<button class="btn btn-ghost-light" type="button" data-challenge-copy="'
        + esc(challenge.code) + '">🔗 Copiar link</button></div>'
        + (currentUser ? "" : "<p>Precisa estar logado para jogar — crie a conta e caia direto no desafio.</p>");
    }
    return '<div class="challenge-detail"><h4>' + esc(title) + "</h4>"
      + '<p>Código <span class="challenge-code">' + esc(challenge.code) + "</span>"
      + " · criado por " + esc(challenge.creator) + "</p>"
      + "<p>" + esc(challenge.category_label) + " · " + challenge.total_rounds
      + " perguntas · " + status + "</p>"
      + action
      + "<h4 style='margin-top:14px'>Ranking do desafio</h4>"
      + challengeRankingHtml(challenge) + "</div>";
  }
  function wireChallengeDetail(container) {
    container.querySelectorAll("[data-challenge-play]").forEach(function (btn) {
      btn.addEventListener("click", function () { playChallenge(btn.dataset.challengePlay); });
    });
    container.querySelectorAll("[data-challenge-copy]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var link = challengeLink(btn.dataset.challengeCopy);
        function done() {
          $("challengeJoinStatus").textContent =
            "Link do desafio copiado! Quem abrir joga dentro do prazo: " + link;
        }
        if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, done);
        else done();
      });
    });
  }
  function showChallenge(code) {
    code = String(code || "").trim().toUpperCase();
    if (!code) return;
    $("challengeCodeInput").value = code;
    $("challengeJoinStatus").textContent = "Buscando o desafio " + code + "…";
    api("/api/challenges/" + encodeURIComponent(code)).then(function (data) {
      $("challengeJoinStatus").textContent = "";
      $("challengeDetail").innerHTML = challengeDetailHtml(data.challenge);
      wireChallengeDetail($("challengeDetail"));
      document.getElementById("desafio").scrollIntoView({ behavior: "smooth" });
    }).catch(function (err) {
      $("challengeJoinStatus").textContent = "⚠️ " + err.message;
      $("challengeDetail").innerHTML = "";
    });
  }
  function loadMyChallenges() {
    var box = $("myChallenges");
    if (!box || !currentUser) return;
    api("/api/challenges/mine").then(function (data) {
      var all = data.created.concat(data.joined);
      if (!all.length) { box.innerHTML = ""; return; }
      box.innerHTML = '<div class="my-challenges"><h3>Meus desafios</h3>'
        + all.map(function (c) {
            return '<div class="challenge-row"><span class="grow">'
              + '<span class="challenge-code">' + esc(c.code) + "</span> "
              + esc(c.title || "Desafio da BugArena")
              + "<small>" + esc(c.category_label) + " · " + c.total_rounds
              + " perguntas · " + (c.open
                  ? "aberto até " + fmtDeadline(c.deadline_at)
                  : "encerrado") + " · " + c.players_finished
              + " terminaram" + (c.you_finished
                  ? " · você fez " + fmt(c.you_points) + " pts" : "")
              + "</small></span>"
              + '<button class="btn btn-gold btn-small" type="button" data-challenge-open="'
              + esc(c.code) + '">Ver / jogar ▸</button></div>';
          }).join("") + "</div>";
      box.querySelectorAll("[data-challenge-open]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          showChallenge(btn.dataset.challengeOpen);
        });
      });
    }).catch(function () { /* lista é apoio; sem ela o resto funciona */ });
  }

  var challengePlay = { code: null, questions: [], answered: {}, idx: 0,
    points: 0, timer: null, startedAt: 0, locked: false, roundSeconds: 60 };
  function playChallenge(code) {
    if (!currentUser) {
      pendingChallengeCode = code;
      openAuth("register");
      $("challengeJoinStatus").textContent =
        "Crie sua conta (ou entre) e você cai direto no desafio " + code + ".";
      return;
    }
    api("/api/challenges/" + encodeURIComponent(code) + "/start",
        { method: "POST" }).then(function (data) {
      if (data.already_finished) {
        showChallenge(code);
        return;
      }
      challengePlay.code = code;
      challengePlay.questions = data.questions;
      challengePlay.roundSeconds = data.round_seconds || 60;
      challengePlay.answered = {};
      (data.answered_indexes || []).forEach(function (i) {
        challengePlay.answered[i] = true;
      });
      challengePlay.points = 0;
      challengePlay.idx = challengePlay.questions.findIndex(function (q) {
        return !challengePlay.answered[q.index];
      });
      if (challengePlay.idx < 0) challengePlay.idx = 0;
      $("challengeOverlay").hidden = false;
      document.body.classList.add("duel-open");
      $("challengeStage").scrollTop = 0;
      renderChallengeQuestion();
    }).catch(function (err) {
      $("challengeJoinStatus").textContent = "⚠️ " + err.message;
      showChallenge(code);
    });
  }
  function closeChallenge() {
    clearInterval(challengePlay.timer);
    $("challengeOverlay").hidden = true;
    document.body.classList.remove("duel-open");
    if (challengePlay.code) showChallenge(challengePlay.code);
    loadMyChallenges();
  }
  function renderChallengeQuestion() {
    var q = challengePlay.questions[challengePlay.idx];
    if (!q) { closeChallenge(); return; }
    challengePlay.locked = false;
    challengePlay.startedAt = Date.now();
    $("challengeRoundLabel").textContent = "Pergunta " + (q.index + 1)
      + "/" + challengePlay.questions.length;
    $("challengeScoreLabel").textContent = fmt(challengePlay.points) + " pts";
    $("challengeStatus").textContent = "Desafio " + challengePlay.code
      + " — responde no seu ritmo, o prazo é o do desafio.";
    var fb = $("challengeFeedback");
    fb.className = "feedback";
    fb.innerHTML = "";
    renderAnswerZone($("challengeQCard"), $("challengeAnswerZone"), q, false,
      function (answer, btn) { answerChallenge(q, answer, btn); });
    clearInterval(challengePlay.timer);
    var end = Date.now() + challengePlay.roundSeconds * 1000;
    function tick() {
      var left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      $("challengeTimer").textContent = left;
      $("challengeTimer").classList.toggle("low", left <= 5);
      if (left <= 0) {
        clearInterval(challengePlay.timer);
        if (!challengePlay.locked) {
          answerChallenge(q, null, null, true);
        }
      }
    }
    tick();
    challengePlay.timer = setInterval(tick, 250);
  }
  function answerChallenge(q, answer, btn, timedOut) {
    if (challengePlay.locked) return;
    challengePlay.locked = true;
    clearInterval(challengePlay.timer);
    lockZone($("challengeQCard"), $("challengeAnswerZone"));
    if (btn) btn.classList.add("picked");
    var elapsed = Math.min(challengePlay.roundSeconds * 1000,
                           Date.now() - challengePlay.startedAt);
    var sentAnswer = timedOut ? null : answer;  // null = sem resposta
    api("/api/challenges/" + encodeURIComponent(challengePlay.code) + "/answer",
        { method: "POST", body: { index: q.index, answer: sentAnswer,
                                   elapsed_ms: timedOut
                                     ? challengePlay.roundSeconds * 1000
                                     : Math.round(elapsed) } })
      .then(function (data) {
        challengePlay.answered[q.index] = true;
        challengePlay.points += data.points;
        $("challengeScoreLabel").textContent = fmt(challengePlay.points) + " pts";
        markZone($("challengeQCard"), $("challengeAnswerZone"),
                 data.correct_answer.index, timedOut ? null : answer);
        var fb = $("challengeFeedback");
        fb.className = "feedback show " + (data.correct ? "ok" : "no");
        if (data.finished) {
          fb.innerHTML = "<h3>🏁 Desafio terminado!</h3>"
            + "<p>Você fez <b>" + fmt(data.result.points) + " pts</b> ("
            + data.result.correct + "/" + data.result.total + " acertos) e ganhou +"
            + fmt(data.result.xp_gained) + " XP.</p>"
            + challengeRankingHtml(data.challenge)
            + '<div class="stage-actions">'
            + '<button class="btn btn-primary" type="button" id="challengeDoneBtn">Ver o desafio ▸</button>'
            + '<button class="btn btn-gold" type="button" id="challengeReviewBtn">🔁 Revisar meus erros</button>'
            + "</div>";
          sfx("fanfare");
          loadReport();
          loadMyChallenges();
          api("/api/auth/me").then(function (me) {
            if (me.user) { currentUser = me.user; setXpPill(me.user.xp_total); }
          });
          $("challengeDoneBtn").addEventListener("click", closeChallenge);
          $("challengeReviewBtn").addEventListener("click", function () {
            closeChallenge();
            document.getElementById("desempenho").scrollIntoView({ behavior: "smooth" });
          });
          return;
        }
        fb.innerHTML = "<h3>" + (timedOut ? "⏰ O tempo acabou!"
            : data.correct ? "✓ Acertou!" : "✕ Não foi dessa vez.")
          + (data.correct ? '<span class="fb-pts">+' + fmt(data.points) + " pts</span>" : "")
          + "</h3>"
          + '<p>Resposta certa: <span class="right-ans">'
          + esc(data.correct_answer.text) + "</span></p>"
          + "<p>" + esc(data.correct_answer.explanation) + "</p>"
          + '<div class="stage-actions"><button class="btn btn-primary" type="button" id="challengeNextBtn">Próxima pergunta ▸</button></div>';
        sfx(data.correct ? "correct" : "wrong");
        $("challengeNextBtn").addEventListener("click", function () {
          challengePlay.idx = challengePlay.questions.findIndex(function (item) {
            return !challengePlay.answered[item.index];
          });
          renderChallengeQuestion();
        });
        $("challengeNextBtn").focus({ preventScroll: true });
      }).catch(function (err) {
        challengePlay.locked = false;
        $("challengeStatus").textContent = "⚠️ " + err.message;
      });
  }

  if ($("challengeCreateForm")) {
    $("challengeCreateForm").addEventListener("submit", function (e) {
      e.preventDefault();
      if (!currentUser) {
        openAuth("register");
        $("challengeCreateStatus").textContent =
          "Crie sua conta para criar o desafio — leva segundos.";
        return;
      }
      $("challengeCreateStatus").textContent = "Criando desafio…";
      api("/api/challenges", { method: "POST", body: {
        title: $("challengeTitle").value,
        category: $("challengeCategory").value,
        total_rounds: parseInt($("challengeRounds").value, 10),
        deadline_days: parseInt($("challengeDeadline").value, 10)
      } }).then(function (data) {
        $("challengeCreateStatus").innerHTML =
          "✓ Desafio criado! Código <b>" + esc(data.challenge.code)
          + "</b> — manda o link para a turma: " + esc(challengeLink(data.challenge.code));
        $("challengeDetail").innerHTML = challengeDetailHtml(data.challenge);
        wireChallengeDetail($("challengeDetail"));
        loadMyChallenges();
        sfx("correct");
      }).catch(function (err) {
        $("challengeCreateStatus").textContent = "⚠️ " + err.message;
      });
    });
  }
  if ($("challengeJoinForm")) {
    $("challengeJoinForm").addEventListener("submit", function (e) {
      e.preventDefault();
      showChallenge($("challengeCodeInput").value);
    });
  }
  if ($("challengeCloseBtn")) {
    $("challengeCloseBtn").addEventListener("click", closeChallenge);
  }


  /* ---------- início ---------- */
  window.BugArenaOnline = { saveSoloResult: saveSoloResult };
  var challengeParam = new URLSearchParams(window.location.search).get("desafio");
  if (challengeParam) {
    pendingChallengeCode = challengeParam.trim().toUpperCase().slice(0, 8);
    history.replaceState(null, "", window.location.pathname);
  }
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
    loadReport();
    loadChallengeCategories();
    if (currentUser) {
      loadMyChallenges();
      if (pendingChallengeCode) {
        var cCode = pendingChallengeCode;
        pendingChallengeCode = null;
        showChallenge(cCode);
      }
      ensureSocket();  // reconecta em duelo pendente, se houver
      if (pendingInviteCode) {
        var code = pendingInviteCode;
        pendingInviteCode = null;
        joinRoomByCode(code);  // já logado: entra direto na sala
      }
    } else if (pendingChallengeCode) {
      var pendingCode = pendingChallengeCode;
      pendingChallengeCode = null;
      showChallenge(pendingCode);
      $("challengeJoinStatus").textContent = "Você foi convidado para o desafio "
        + pendingCode + "! Crie sua conta (ou entre) e jogue dentro do prazo.";
      pendingChallengeCode = pendingCode;
      openAuth("register");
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
    loadReport();
    loadChallengeCategories();
    if (pendingChallengeCode) showChallenge(pendingChallengeCode);
    if (pendingInviteCode) openAuth("register");
  });
})();
