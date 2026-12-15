# BugArena 🎮

**Aprenda programação jogando.** A BugArena é um jogo de quiz e duelos de código criado para quem tem dificuldade com lógica de programação e quer treinar de um jeito leve, rápido e divertido — no celular ou no computador, direto do navegador.

## Duas versões

| Versão | Onde | O que tem |
|---|---|---|
| **Demo pública** | [deelira.github.io/BugArena](https://deelira.github.io/BugArena/) | O `index.html` da raiz: arquivo único, sem login, todos os modos solo e duelo contra o bot. |
| **Versão online completa** | [bugarena-yxdo.onrender.com](https://bugarena-yxdo.onrender.com/) | Tudo da demo **+ conta de jogador, XP salvo, perfil, ranking e duelo online com vários jogadores em tempo real**. |

Visitante joga os modos solo nas duas versões. Na versão online, quem está logado salva o XP de cada partida solo, aparece no ranking e pode desafiar um amigo com código de sala.

## Modos de jogo

- **Quiz Relâmpago** — perguntas de múltipla escolha contra o relógio, com pontos pela velocidade e bônus de sequência.
- **Complete o Código** — digite de memória o trecho que falta, com correção e explicação a cada resposta.
- **Ache o Bug** — encontre a linha errada do código antes do tempo acabar.
- **Duelo de Código** — melhor de 5 contra o bot **B.U.G.**, com barra de corrida mostrando quem está na frente.
- **Maratona de Férias** — 20 perguntas misturando os quatro primeiros períodos do curso, para revisar tudo de uma vez.
- **Meu desempenho + revisão dos erros** (versão completa) — cada resposta (solo, duelo, desafio) é registrada pergunta a pergunta e vira um relatório de precisão **por assunto (cadeira), trilha e período**, com últimos 7 dias e o que repassar primeiro. O que você errou e ainda não acertou depois fica numa fila de **revisão personalizada**: refaz só os erros, com a explicação a cada resposta (sem XP — é treino). No fim de uma partida solo também dá para apertar "Refazer só o que errei". O super admin vê o mesmo relatório somando todos os jogadores, para enxergar onde a turma trava.
- **Modo equipes no duelo online** — o anfitrião liga "Equipes" na sala de espera: **Time Bug </>** contra **Time Arena { }**, cada um escolhe seu time (quem não escolhe é distribuído para equilibrar), o placar do time é a **soma dos pontos dos membros** ao vivo e no pódio, e todos do time vencedor contam a vitória. Precisa de pelo menos um jogador em cada time, e só o anfitrião começa — igual ao modo individual, que continua como padrão.
- **Desafio com prazo** (versão completa) — crie um desafio com categoria, quantidade de perguntas e prazo (1, 3, 7 ou 14 dias), mande o **código ou o link** (`?desafio=CÓDIGO`) e cada um joga **quando quiser** dentro do prazo: mesmas perguntas para todos, uma tentativa por pessoa (dá para pausar e continuar), explicação a cada resposta, XP uma única vez e **ranking do desafio**. Quem abre o link sem conta cai no cadastro e entra direto no desafio. Depois do prazo, ninguém mais joga e o ranking fica como resultado final.
- **Duelo online** (versão completa) — jogue com seus amigos: vários jogadores na mesma sala pelo código, a mesma pergunta ao mesmo tempo. O anfitrião escolhe a **quantidade de perguntas (5, 10, 15 ou 20)** e a **categoria** (todas, uma trilha — Lógica/JavaScript/Python/Web & API —, um período da faculdade ou uma cadeira específica; se a categoria tiver menos perguntas que o pedido, a partida é ajustada sem repetir, com aviso). Servidor controlando relógio, respostas e pontos (500 pelo acerto + até 500 pela velocidade), pausa de ~9s mostrando a resposta certa destacada e o que cada um marcou, ranking ao vivo e pódio no fim. **Link direto de convite** (`?sala=CÓDIGO`, botão "Copiar link de convite"): quem abre logado entra direto na sala; quem não tem conta cai no cadastro, cria a conta e entra automaticamente na partida, sem digitar código. **A sala não fecha ao finalizar**: volta para a espera com o placar da última partida e o anfitrião pode começar de novo com o mesmo código (revanche). Caiu a conexão? Tem uma janela de reconexão e o jogo não trava para os outros.

## Conteúdo

São **100 desafios** em trilhas de Lógica, JavaScript, Python e Web & API, mais a **revisão por período** do curso de Ciência da Computação da Faculdade Católica da Paraíba (Cajazeiras), do 1º ao 4º período, com perguntas identificadas por disciplina e explicação em linguagem simples:

- **1º período** — Algoritmos e Lógica de Programação, Introdução à Computação, Cálculo I, Português Instrumental
- **2º período** — Programação Orientada a Objetos, Arquitetura e Organização de Computadores, Cálculo II, Metodologia do Trabalho Científico, Inglês Instrumental
- **3º período** — Estrutura de Dados e Algoritmos, Banco de Dados I, Engenharia de Requisitos, Física
- **4º período** — Engenharia de Software I, Álgebra Linear, Sistemas Operacionais, Paradigmas de Linguagens de Programação, Informática e Sociedade

No pódio, o jogo mostra o desempenho por período e indica qual repassar primeiro. O servidor usa exatamente o mesmo banco de 100 desafios da demo (`app/questions.json`, regenerável com `python scripts/extract_questions.py`).

## Super admin e feedback dos jogadores

- **Painel do dono em `/admin`**: visão geral (contas cadastradas, quem já jogou, partidas solo/duelos, nota média), lista de contas com busca (cadastro, último acesso, XP, nível, partidas, vitórias/derrotas, última partida), histórico por conta e controles — promover/rebaixar admin, desativar/reativar conta (desativada não loga e sai do ranking), resetar XP/estatísticas e excluir conta. Tudo com confirmação; o admin não consegue se excluir/desativar/rebaixar.
- **Como virar admin**: defina `ADMIN_USERNAME` (ou `ADMIN_EMAIL`) no ambiente com o usuário/e-mail da sua conta. Na inicialização e no login, essa conta é promovida a super admin — sem mexer no banco na mão e sem senha no código. Quem é admin vê o botão "🛠️ Admin" na barra superior.
- **Feedback de fim de partida**: ao terminar um duelo online (e partida solo logado), cada jogador recebe na tela final o convite para avaliar de 1 a 5 estrelas, com comentário opcional e opção de pular. Um feedback por jogador por partida (reenviar atualiza). A média e os comentários recentes aparecem na seção "O que os jogadores acharam" da própria página, só com nome de usuário (sem e-mail). No painel, o admin vê todos os feedbacks e pode ocultar/excluir comentários.
- **Migração segura**: as colunas novas de `users` (`is_admin`, `is_active`, `last_seen_at`), as de equipes (`duel_matches.team_mode/winning_team`, `duel_participants.team`) e as tabelas novas (`feedbacks`, `answer_logs`, `challenges`, `challenge_attempts`, `challenge_entries`) são criadas automaticamente na inicialização, sem apagar dados nem XP existentes (SQLite e PostgreSQL). Partidas solo antigas, sem registro por pergunta, entram no relatório pelo desempenho por trilha já salvo.

## Arquitetura da versão online

```
index.html                  demo pública (GitHub Pages) — arquivo único, sem login
run.py                      ponto de entrada (local e gunicorn)
app/
  __init__.py               factory do Flask + CSRF + cookies de sessão
  models.py                 User, Score, DuelMatch, AnswerLog, Challenge (SQLAlchemy)
  learning.py               relatório por assunto/trilha/período + fila de revisão
  auth.py                   cadastro/login (usuário ou e-mail)/logout
  api.py                    salvar pontuação solo, perfil, ranking, feedback,
                            relatório/revisão e desafio assíncrono com prazo
  admin.py                  super admin: painel /admin + API /api/admin
  sockets.py                salas e regras do duelo online (Socket.IO)
  questions.py/.json        os 100 desafios + validação e conferência de respostas
  templates/index.html      página do jogo servida pelo Flask
  static/css|js             jogo solo (game.*) + camada online (online.*)
tests/                      pytest: auth, pontuações, duelo, equipes, desafio,
                            relatório/revisão, admin/feedback, smoke
render.yaml                 Blueprint da Render (web + PostgreSQL gratuitos)
```

Decisões principais:

- **Flask + Flask-SocketIO + SQLAlchemy**, front em HTML/CSS/JS puro reaproveitando a identidade e os modos da demo (sem framework de front: o jogo já era vanilla e funciona bem assim).
- **O servidor é a autoridade do duelo**: sorteia as perguntas, embaralha as alternativas, controla o tempo e só revela a resposta certa e a explicação no fim de cada rodada. O cliente nunca recebe a resposta antes de responder.
- **XP calculado no servidor** (pontos ÷ 10, como no solo), com validação de limites plausíveis por modo e idempotência por partida — clique duplo não duplica XP.
- **Segurança básica**: senha com hash (Werkzeug), unicidade case-insensitive de usuário/e-mail, cookie de sessão HttpOnly + SameSite=Lax, token CSRF em todo POST da API, hash de senha nunca exposto.
- **Salas em memória** ⇒ deploy com **1 worker** gevent. Para escalar depois, o caminho é Redis como message queue do Socket.IO.
- Banco: **PostgreSQL** via `DATABASE_URL` em produção (aceita `postgres://`), **SQLite local** por padrão para desenvolver e testar.

## Como rodar localmente

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python run.py                    # http://localhost:5000
```

Sem nenhuma variável de ambiente, usa SQLite local e uma chave de sessão só de desenvolvimento (com aviso no log).

## Testes

```bash
pip install -r requirements-dev.txt
python -m pytest tests/ -q
```

A suíte cobre cadastro/login/logout e duplicidades, salvamento de pontuação/perfil/ranking, o fluxo completo de duelo com dois clientes Socket.IO (criar sala, entrar, 5 rodadas, vencedor, resultado salvo para os dois), timeout de rodada, desconexão com WO, reconexão dentro da janela e smoke da página/modos solo.

## Variáveis de ambiente

| Variável | Para quê | Padrão |
|---|---|---|
| `DATABASE_URL` | PostgreSQL em produção (`postgres://` também é aceito) | SQLite local |
| `SECRET_KEY` | Assinatura da sessão — obrigatória em produção | chave de dev (só local) |
| `COOKIE_SECURE` | `1` força cookie só via HTTPS | ligado automaticamente na Render |
| `SOCKETIO_ASYNC_MODE` | `gevent` em produção | `threading` (dev) |
| `DUEL_ROUND_SECONDS` | Tempo por rodada do duelo | `60` |
| `DUEL_RECONNECT_SECONDS` | Janela de reconexão antes do WO | `30` |
| `DUEL_REVEAL_SECONDS` | Pausa mostrando a explicação entre rodadas | `4` |
| `PORT` | Porta do servidor | `5000` local; a Render injeta a dela |

Veja `.env.example`. Nenhum segredo real fica no repositório.

## Deploy

A versão online roda em [bugarena-yxdo.onrender.com](https://bugarena-yxdo.onrender.com/): serviço web Python no plano gratuito da Render (start com gunicorn + worker gevent-websocket, 1 worker por causa das salas em memória) e PostgreSQL gratuito externo no Supabase, ligado pela variável `DATABASE_URL`. O banco ficou fora da Render porque ela permite um único PostgreSQL gratuito por conta, e esse já é usado por outro projeto.

Para reproduzir: crie um PostgreSQL gratuito (Supabase, Neon ou similar), depois na Render crie um Web Service a partir deste repositório (branch `main`, plano Free) com build `pip install -r requirements.txt`, o start command acima e as variáveis `DATABASE_URL`, `SECRET_KEY`, `SOCKETIO_ASYNC_MODE=gevent` e `PYTHON_VERSION=3.12.7`. Confira `GET /healthz` ao final. O `render.yaml` guarda a mesma configuração como referência.

Aviso do plano gratuito: o serviço hiberna sem uso, então o primeiro acesso depois de um tempo parado pode demorar até um minuto.

## Roadmap

- [x] Quiz com trilhas, pontos por velocidade e explicações
- [x] Duelo de código contra bot
- [x] Revisão por período do curso (1º ao 4º)
- [x] Contas, XP salvo, perfil e ranking
- [x] Duelos online entre jogadores reais, com salas por código
- [x] Deploy público da versão online (Render + Supabase)
- [ ] Novas trilhas e períodos
- [x] Relatório por assunto/trilha/período + revisão personalizada dos erros
- [x] Modo equipes no duelo online (placar somado por time)
- [x] Desafio assíncrono com prazo, código/link e ranking próprio
- [ ] Ligas/torneios e revanche com um clique

## Autor

**Alisson Lira** — designer desde 2017 e estudante de Ciência da Computação. Portfólio: [alissonlira.com.br](https://alissonlira.com.br/)
