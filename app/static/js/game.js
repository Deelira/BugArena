/* Jogo solo original (extraído do index.html da demo) + hook de salvamento online */
var TRAILS = { logica:"Lógica", js:"JavaScript", python:"Python", web:"Web & API",
  p1:"1º período", p2:"2º período", p3:"3º período", p4:"4º período", revisao:"Revisão geral 1º → 4º" };
var LEVELS = { 1:"Aquecimento", 2:"Intermediário", 3:"Desafio" };

/* type: mc = múltipla escolha | fill = complete o código | bug = clique na linha errada */
var BANK = [

/* ---------- LÓGICA ---------- */
{t:"logica",d:1,type:"mc",q:"Quanto vale x no final?",code:"x = 3\nx = x * 2 + 1",opts:["6","7","9","10"],a:1,
 exp:"O computador executa linha a linha: x começa 3, depois vira 3 × 2 + 1 = 7. A variável guarda sempre o valor mais recente."},
{t:"logica",d:1,type:"fill",q:"Complete para aceitar quem tem 18 anos ou mais:",code:"se idade ___ 18:\n    permitir_entrada()",accept:[">="],hint:"É o símbolo de “maior ou igual”.",
 exp:"O >= significa “maior ou igual”. Com > sozinho, quem tem exatamente 18 ficaria de fora."},
{t:"logica",d:2,type:"bug",q:"Este código deveria somar 1 + 2 + 3, mas o resultado sai 3. Clique na linha com o erro.",
 lines:["soma = 0","para i de 1 ate 3:","    soma = i","mostrar(soma)"],a:2,
 exp:"A linha soma = i troca o valor em vez de acumular. O certo é soma = soma + i (ou soma += i), para ir juntando cada número."},
{t:"logica",d:2,type:"mc",q:"Um aluno é aprovado se nota >= 6 E faltas <= 10. Ana tem nota 8 e 12 faltas. Ela é aprovada?",
 opts:["Sim, a nota é alta","Não, as faltas passam do limite","Sim, basta uma condição","Depende da média da turma"],a:1,
 exp:"Com o E (AND), as duas condições precisam ser verdadeiras. A nota passa, mas 12 faltas estouram o limite de 10 — então não aprova."},
{t:"logica",d:1,type:"mc",q:"O que frutas[1] retorna?",code:'frutas = ["maca", "banana", "uva"]',opts:["maca","banana","uva","Erro"],a:1,
 exp:"A contagem de posições começa no 0: frutas[0] é maçã, frutas[1] é banana. Esse é o erro de índice mais comum de quem está começando."},
{t:"logica",d:2,type:"fill",q:"Complete para testar se um número é par:",code:"se numero ___ 2 == 0:\n    mostrar(\"par\")",accept:["%"],hint:"É o operador do resto da divisão.",
 exp:"O % devolve o resto da divisão. Se numero % 2 é 0, o número divide exato por 2 — ou seja, é par."},
{t:"logica",d:2,type:"mc",q:"Quantas vezes o bloco de dentro do laço executa?",code:"para i de 0 ate 4 (exclusive):\n    mostrar(i)",opts:["4 vezes","5 vezes","3 vezes","Infinitas"],a:0,
 exp:"O i assume 0, 1, 2 e 3 — quatro voltas. Quando chega em 4, o laço para antes de executar. É o padrão do for (i = 0; i < 4; i++)."},
{t:"logica",d:3,type:"bug",q:"A ideia era trocar os valores de a e b (a=1, b=2 virar a=2, b=1). Clique na linha que quebra a troca.",
 lines:["a = 1","b = 2","a = b","b = a"],a:3,
 exp:"Na linha a = b, o 1 original se perde: a vira 2. Depois b = a copia o 2 de volta. Para trocar, precisa guardar um valor numa variável temporária antes."},
{t:"logica",d:1,type:"fill",q:"Complete o desvio: se não for maior de idade, mostra o aviso.",code:"se idade >= 18:\n    permitir()\n___:\n    mostrar(\"menor de idade\")",accept:["senao","senão","else"],hint:"É a palavra do “caso contrário”.",
 exp:"O senão (else) é o caminho do “caso contrário”: só executa quando a condição do se é falsa."},

/* ---------- JAVASCRIPT ---------- */
{t:"js",d:1,type:"mc",q:"O que aparece no console?",code:"let pontos = 10;\npontos += 5;\npontos *= 2;\nconsole.log(pontos);",opts:["20","25","30","15"],a:2,
 exp:"pontos começa 10, soma 5 e vira 15, depois dobra para 30. += e *= são atalhos para “pega o valor atual e atualiza”."},
{t:"js",d:1,type:"fill",q:"Complete para adicionar um item no fim da lista:",code:'const lista = ["a", "b"];\nlista.___("c");',accept:["push"],hint:"Em inglês, significa “empurrar” para dentro da lista.",
 exp:"push adiciona no fim do array. Depois disso, lista é [\"a\", \"b\", \"c\"]."},
{t:"js",d:2,type:"bug",q:"A função deveria devolver a soma, mas retorna undefined. Clique na linha do problema.",
 lines:["function soma(a, b) {","  a + b;","}","const r = soma(2, 3);"],a:1,
 exp:"Falta o return: a + b calcula e joga fora. Sem return, a função devolve undefined. O certo: return a + b;"},
{t:"js",d:2,type:"mc",q:"Qual comparação é a recomendada em JavaScript para checar igualdade?",opts:["x == 5","x === 5","x = 5","x equals 5"],a:1,
 exp:"O === compara valor e tipo, sem conversão escondida. O == converte tipos e cria surpresas (\"5\" == 5 é true). E x = 5 nem compara: atribui."},
{t:"js",d:2,type:"fill",q:"Complete a arrow function que dobra um número:",code:"const dobro = n ___ n * 2;",accept:["=>"],hint:"É uma setinha feita de dois símbolos.",
 exp:"A seta => separa os parâmetros do corpo da função. dobro(4) retorna 8 — quando o corpo é uma expressão só, o retorno é automático."},
{t:"js",d:2,type:"mc",q:"O que o map faz com um array?",code:"const nums = [1, 2, 3];\nconst dobrados = nums.map(n => n * 2);",opts:["Altera nums para [2,4,6]","Cria um array novo [2,4,6]","Soma todos: 6","Remove os ímpares"],a:1,
 exp:"O map transforma cada item e devolve um array novo, sem mexer no original. nums continua [1,2,3] e dobrados é [2,4,6]."},
{t:"js",d:3,type:"bug",q:"O if deveria comparar x com 10, mas sempre entra no bloco. Clique na linha errada.",
 lines:["let x = 3;","if (x = 10) {","  console.log(\"dez\");","}"],a:1,
 exp:"x = 10 atribui 10 a x (e o resultado, 10, é considerado verdadeiro). Comparar é com ===: if (x === 10). Um sinal de igual muda tudo."},
{t:"js",d:3,type:"fill",q:"Complete para reagir ao clique do botão:",code:'botao.___("click", () => {\n  console.log("clicou!");\n});',accept:["addeventlistener"],hint:"Em inglês: “adicionar ouvinte de evento”.",
 exp:"addEventListener registra uma função para ser chamada quando o evento acontece. O primeiro argumento é o nome do evento: \"click\"."},
{t:"js",d:2,type:"fill",q:"Complete para montar a mensagem com o nome dentro do texto:",code:'const nome = "Ana";\nconst msg = ___`Oi, ${nome}!`;',accept:[""],hint:"Pegadinha: talvez não falte nada… deixe vazio e confirme.",
 exp:"Não falta nada: as crases criam uma template string, e ${nome} injeta o valor da variável no texto. Resultado: \"Oi, Ana!\"."},

/* ---------- PYTHON ---------- */
{t:"python",d:1,type:"mc",q:"O que o print mostra?",code:'nomes = ["Ana", "Bia", "Caio"]\nprint(len(nomes))',opts:["Ana","2","3","nomes"],a:2,
 exp:"len() conta quantos itens a lista tem: 3 nomes. É a função que você vai usar o tempo todo para saber o tamanho de listas e textos."},
{t:"python",d:1,type:"fill",q:"Complete a definição da função:",code:"def saudacao(nome)___\n    return \"Oi, \" + nome",accept:[":"],hint:"É o sinal que abre o bloco em Python.",
 exp:"Em Python, o : no fim da linha anuncia que vem um bloco indentado. Vale para def, if, for, while… esquecer ele é o erro nº 1 de iniciante."},
{t:"python",d:2,type:"bug",q:"O código dá erro de indentação. Clique na linha fora do lugar.",
 lines:["idade = 20","if idade >= 18:","print(\"maior de idade\")"],a:2,
 exp:"O print precisa estar indentado (com espaços) para pertencer ao if. Em Python, o recuo não é enfeite: é ele que marca o que está dentro do bloco."},
{t:"python",d:2,type:"mc",q:"Como adicionar \"uva\" no fim da lista?",code:'frutas = ["maca", "banana"]',opts:['frutas.add("uva")','frutas.append("uva")','frutas.push("uva")','frutas += "uva"'],a:1,
 exp:"Em Python é append. push é do JavaScript — misturar os dois é clássico de quem estuda as duas linguagens ao mesmo tempo."},
{t:"python",d:1,type:"fill",q:"Complete o laço para repetir 5 vezes:",code:"for i in ___(5):\n    print(i)",accept:["range"],hint:"Gera a sequência 0, 1, 2, 3, 4.",
 exp:"range(5) gera 0 até 4. Repare: começa no 0 e para antes do 5 — o mesmo padrão de índice das listas."},
{t:"python",d:2,type:"mc",q:"Como pegar o nome do aluno?",code:'aluno = {"nome": "Ana", "nota": 9}',opts:["aluno.nome",'aluno["nome"]',"aluno[0]","aluno->nome"],a:1,
 exp:"Dicionário se acessa pela chave entre colchetes: aluno[\"nome\"] retorna \"Ana\". aluno.nome é jeito de JavaScript, não de Python."},
{t:"python",d:3,type:"bug",q:"Este while nunca termina. Clique na linha do problema.",
 lines:["contador = 0","while contador < 3:","    contador = contador","    print(contador)"],a:2,
 exp:"contador = contador não muda nada, então a condição é sempre verdadeira e o laço gira para sempre. O certo é contador += 1, para um dia chegar no 3."},
{t:"python",d:2,type:"fill",q:"Complete para a variável entrar no texto:",code:'nome = "Ana"\nmsg = ___"Oi, {nome}!"',accept:["f"],hint:"Uma letrinha antes das aspas.",
 exp:"O f antes das aspas cria a f-string: tudo entre { } é substituído pelo valor da variável. Sem o f, o texto sairia literal: \"Oi, {nome}!\"."},
{t:"python",d:1,type:"fill",q:"Complete para ler o que o usuário digitar:",code:'nome = ___("Qual seu nome? ")',accept:["input"],hint:"Em inglês, “entrada”.",
 exp:"input() mostra a pergunta, espera a digitação e devolve o texto. Detalhe: ele sempre devolve texto — para número, envolva com int()."},

/* ---------- WEB & API ---------- */
{t:"web",d:2,type:"mc",q:"O que o fetch retorna logo que é chamado?",code:'const resposta = fetch("/api/servicos");',opts:["Os dados prontos","Uma Promise","Um erro","O HTML da página"],a:1,
 exp:"O fetch devolve uma Promise: uma promessa de que a resposta chega depois. Por isso usamos await ou .then() para esperar o servidor responder."},
{t:"web",d:2,type:"fill",q:"Complete para criar um serviço novo no servidor:",code:'fetch("/api/servicos", {\n  method: "___",\n  body: JSON.stringify(dados)\n});',accept:["post"],hint:"É o verbo HTTP de “criar”.",
 exp:"POST cria recurso novo. GET só busca, PATCH atualiza um pedaço e DELETE apaga. Escolher o verbo certo é metade do contrato com a API."},
{t:"web",d:3,type:"bug",q:"O login não se mantém: o cookie não viaja na requisição. Clique na linha errada.",
 lines:['fetch("/api/perfil", {','  credentials: "includ"','});'],a:1,
 exp:"O valor certo é \"include\" — com e no fim. Com \"includ\", o navegador ignora a opção e o cookie de sessão não acompanha a chamada: o back responde 401."},
{t:"web",d:1,type:"mc",q:"O servidor respondeu 401. O que isso quer dizer?",opts:["Página não encontrada","Não autorizado: falta login","Erro interno do servidor","Tudo certo"],a:1,
 exp:"401 = não autenticado: o servidor não sabe quem você é (sem cookie ou sessão expirada). 403 é diferente: ele sabe quem é, mas você não tem permissão."},
{t:"web",d:2,type:"fill",q:"Complete para transformar a resposta em objeto JavaScript:",code:'const resposta = await fetch("/api/servicos");\nconst dados = await resposta.___();',accept:["json"],hint:"É o formato em que a API responde.",
 exp:"resposta.json() lê o corpo da resposta e converte o JSON em objeto. Também é uma Promise, por isso o await de novo."},
{t:"web",d:3,type:"mc",q:"Para que serve o CORS no back-end?",opts:["Acelerar o banco de dados","Permitir que o front, em outra origem, chame a API","Criptografar a senha","Traduzir JSON para Python"],a:1,
 exp:"Front (porta 5173) e back (porta 5000) são origens diferentes, e o navegador bloqueia a chamada por segurança. O CORS é a permissão que o back dá para aquela origem específica."},
{t:"web",d:3,type:"bug",q:"O corpo da requisição vai vazio/quebrado. Clique na linha errada.",
 lines:['fetch("/api/login", {','  method: "POST",','  body: JSON.parse(dados)','});'],a:2,
 exp:"Para enviar, é JSON.stringify(dados): transforma o objeto em texto JSON. O JSON.parse faz o caminho contrário (texto → objeto) e aqui quebra o envio."},
{t:"web",d:2,type:"fill",q:"No React, complete para criar um estado que começa em 0:",code:"const [contador, setContador] = ___(0);",accept:["usestate"],hint:"O hook mais famoso do React.",
 exp:"useState(0) cria o estado: contador guarda o valor e setContador é a função para mudá-lo — quando muda, o React redesenha a tela."},
{t:"web",d:1,type:"fill",q:"Complete o cabeçalho que avisa que o corpo vai em JSON:",code:'headers: { "Content-Type": "application/___" }',accept:["json"],hint:"É o formato dos dados enviados.",
 exp:"\"application/json\" avisa o servidor como interpretar o corpo. Sem esse cabeçalho, muitos back-ends nem tentam ler o JSON e respondem erro 400."},

/* ---------- FACULDADE · 1º PERÍODO ---------- */
{t:"p1",s:"Algoritmos e Lógica",d:1,type:"mc",q:"Quanto vale soma no final?",code:"soma = 0\npara i de 1 ate 4:\n    soma = soma + i",opts:["6","10","4","24"],a:1,
 exp:"O laço acumula 1 + 2 + 3 + 4 = 10. Variável acumuladora começa em 0 e vai somando a cada volta — padrão que você usa até hoje."},
{t:"p1",s:"Algoritmos e Lógica",d:1,type:"fill",q:"Complete o comando de saída do pseudocódigo:",code:'___("Ola, turma!")',accept:["escreva","mostre","print","escrever"],hint:"É o comando que mostra algo na tela.",
 exp:"escreva (ou mostre/print) é a saída do algoritmo; o par dele é o leia, que captura o que o usuário digita."},
{t:"p1",s:"Algoritmos e Lógica",d:2,type:"bug",q:"A média de 8 e 6 deveria ser 7, mas sai 11. Clique na linha do erro.",
 lines:["nota1 = 8","nota2 = 6","media = nota1 + nota2 / 2","escreva(media)"],a:2,
 exp:"A divisão tem prioridade: nota2 / 2 = 3, depois 8 + 3 = 11. O certo é (nota1 + nota2) / 2 — parênteses mandam na ordem das operações."},
{t:"p1",s:"Algoritmos e Lógica",d:1,type:"fill",q:"Complete: o tipo de dado que só guarda verdadeiro ou falso chama-se ___.",accept:["booleano","logico","lógico"],hint:"Nome em homenagem a George Boole.",
 exp:"Booleano (ou lógico) só tem dois valores: verdadeiro/falso. É o tipo que toda condição de se e enquanto produz."},
{t:"p1",s:"Cálculo I",d:1,type:"mc",q:"Qual é a derivada de f(x) = x³?",opts:["x²","3x²","3x","x⁴/4"],a:1,
 exp:"Regra da potência: desce o expoente multiplicando e diminui 1 dele. x³ vira 3x². A opção x⁴/4 é a integral, o caminho inverso."},
{t:"p1",s:"Cálculo I",d:2,type:"mc",q:"Quanto vale o limite de (x² − 9)/(x − 3) quando x tende a 3?",opts:["0","3","6","Não existe"],a:2,
 exp:"Fatorando: x² − 9 = (x−3)(x+3). Cancelando (x−3), sobra x + 3, que em x = 3 vale 6. Substituir direto daria 0/0, por isso fatora antes."},
{t:"p1",s:"Cálculo I",d:1,type:"fill",q:"Complete: a derivada de sen(x) é ___.",accept:["cos(x)","cosx"],hint:"É a função trigonométrica parceira do seno.",
 exp:"d/dx sen(x) = cos(x). E a derivada de cos(x) é −sen(x) — o sinal negativo é a pegadinha clássica da prova."},
{t:"p1",s:"Cálculo I",d:2,type:"mc",q:"Qual é a integral de 2x dx?",opts:["2","x² + C","2x² + C","x + C"],a:1,
 exp:"Integrar é desfazer a derivada: quem deriva e vira 2x é o x². O + C lembra que qualquer constante some na derivada, então ela volta aqui."},
{t:"p1",s:"Introdução à Computação",d:1,type:"mc",q:"O número binário 1010 vale quanto em decimal?",opts:["5","8","10","12"],a:2,
 exp:"1010 = 8 + 0 + 2 + 0 = 10. Cada posição vale uma potência de 2: 8, 4, 2, 1 — da esquerda para a direita."},
{t:"p1",s:"Introdução à Computação",d:1,type:"fill",q:"Complete: 1 byte é formado por ___ bits.",accept:["8"],hint:"É a quantidade de bits que guarda um caractere.",
 exp:"8 bits = 1 byte, que guarda 256 valores diferentes (2⁸). É daí que vêm KB, MB, GB: tudo múltiplo de byte."},
{t:"p1",s:"Introdução à Computação",d:1,type:"bug",q:"Clique na afirmação errada sobre hardware.",
 lines:["A RAM perde os dados quando o computador desliga","A CPU executa as instruções dos programas","O SSD guarda arquivos mesmo sem energia","O monitor é um dispositivo de entrada"],a:3,
 exp:"Monitor é dispositivo de saída: ele mostra informação. Entrada é teclado, mouse, microfone. As outras três afirmações estão certas."},
{t:"p1",s:"Introdução à Computação",d:2,type:"fill",q:"Complete: o dígito F do sistema hexadecimal vale ___ em decimal.",accept:["15"],hint:"Depois do 9, o hexadecimal usa letras de A até F.",
 exp:"A=10, B=11, C=12, D=13, E=14, F=15. Hexadecimal aparece em cores (#FF0000), endereços de memória e MAC de rede."},
{t:"p1",s:"Português Instrumental",d:1,type:"bug",q:"Clique na frase com erro de concordância.",
 lines:["Os alunos chegaram cedo para a aula","A turma apresentou o trabalho ontem","Os professor corrigiu as provas","Nós estudamos o conteúdo inteiro"],a:2,
 exp:"“Os professor corrigiu” mistura plural com singular. O certo: “O professor corrigiu” ou “Os professores corrigiram”. Em relatório técnico, concordância errada custa credibilidade."},
{t:"p1",s:"Português Instrumental",d:2,type:"mc",q:"Num trabalho acadêmico, o resumo (abstract) deve conter principalmente:",opts:["A opinião pessoal do autor sobre o tema","Objetivo, método, resultados e conclusão","A lista de referências usadas","Todos os capítulos resumidos um a um"],a:1,
 exp:"O resumo é o trabalho em miniatura: o que foi feito, como, o que se achou e o que se conclui. Quem lê decide em 30 segundos se vale ler o resto."},
{t:"p1",s:"Algoritmos e Lógica",d:1,type:"fill",q:"Complete: no fluxograma, o losango representa uma ___.",accept:["decisao","decisão","condicao","condição"],hint:"É o ponto em que o fluxo escolhe um caminho.",
 exp:"Losango = decisão (condição com saída sim/não). Retângulo é processo e o retângulo arredondado marca início/fim do fluxograma."},
{t:"p1",s:"Algoritmos e Lógica",d:2,type:"bug",q:"O algoritmo deveria guardar o maior entre a e b. Clique na linha errada.",
 lines:["se a > b:","    maior = b","senao:","    maior = a"],a:1,
 exp:"Se a > b, o maior é o próprio a — mas o código guarda b. Os dois ramos estão trocados: maior = a no se, maior = b no senão."},

/* ---------- FACULDADE · 2º PERÍODO ---------- */
{t:"p2",s:"Programação Orientada a Objetos",d:1,type:"mc",q:"Na POO, qual é a relação entre classe e objeto?",opts:["São a mesma coisa","A classe é o molde; o objeto é a instância criada a partir dela","O objeto é o molde; a classe é a instância","Classe só existe em banco de dados"],a:1,
 exp:"A classe define atributos e métodos (o molde da forma de bolo); cada objeto é um bolo concreto feito com esse molde, com seus próprios valores."},
{t:"p2",s:"Programação Orientada a Objetos",d:2,type:"fill",q:"Complete o método construtor em Python:",code:"class Aluno:\n    def ___(self, nome):\n        self.nome = nome",accept:["__init__","init"],hint:"Começa e termina com dois underscores.",
 exp:"__init__ roda automaticamente quando o objeto nasce e inicializa os atributos. O self é o próprio objeto sendo criado."},
{t:"p2",s:"Programação Orientada a Objetos",d:2,type:"bug",q:"Sacar dinheiro está aumentando o saldo. Clique na linha do erro.",
 lines:["class Conta:","    def __init__(self): self.saldo = 0","    def sacar(self, valor):","        self.saldo += valor"],a:3,
 exp:"Sacar deveria subtrair: self.saldo -= valor. Com +=, cada saque vira depósito — bug clássico de sinal trocado."},
{t:"p2",s:"Programação Orientada a Objetos",d:2,type:"mc",q:"Polimorfismo é quando:",opts:["Uma classe tem muitos atributos","Objetos de classes diferentes respondem ao mesmo método, cada um do seu jeito","Um método chama a si mesmo","A classe esconde seus atributos"],a:1,
 exp:"Cachorro.falar() late, Gato.falar() mia: mesmo nome de método, comportamentos diferentes. Esconder atributos é encapsulamento."},
{t:"p2",s:"Programação Orientada a Objetos",d:1,type:"fill",q:"Complete para criar um objeto da classe Carro:",code:"meu_carro = ___()",accept:["carro"],hint:"É o nome da classe, com parênteses.",
 exp:"Chamar a classe como função cria a instância: Carro() constrói o objeto e roda o __init__. meu_carro passa a ser um objeto com seus atributos."},
{t:"p2",s:"Arquitetura de Computadores",d:1,type:"mc",q:"Qual memória é a mais rápida e fica mais perto da CPU?",opts:["HD","RAM","Cache","Pen drive"],a:2,
 exp:"A hierarquia de memória: registradores e cache são os mais rápidos e menores; depois vem a RAM e, por último, o armazenamento (SSD/HD)."},
{t:"p2",s:"Arquitetura de Computadores",d:2,type:"fill",q:"Complete o ciclo da CPU: buscar, ___ e executar.",accept:["decodificar","decodifica"],hint:"É a etapa de entender o que a instrução pede.",
 exp:"A CPU busca a instrução na memória, decodifica (interpreta o que ela manda fazer) e executa. Esse ciclo se repete bilhões de vezes por segundo."},
{t:"p2",s:"Arquitetura de Computadores",d:2,type:"mc",q:"Para que serve o barramento (bus) num computador?",opts:["Resfriar o processador","Transportar dados, endereços e sinais de controle entre os componentes","Guardar os arquivos do usuário","Converter energia elétrica"],a:1,
 exp:"O barramento é a “estrada” interna: por ele viajam os dados, os endereços de memória e os sinais que coordenam CPU, RAM e periféricos."},
{t:"p2",s:"Arquitetura de Computadores",d:1,type:"bug",q:"Clique na afirmação errada.",
 lines:["O clock mede quantos ciclos a CPU faz por segundo","A placa-mãe conecta os componentes do computador","O HD é mais rápido que a memória RAM","1 byte tem 8 bits"],a:2,
 exp:"É o contrário: a RAM é muito mais rápida que o HD (e que o SSD). Por isso os programas são carregados do disco para a RAM antes de rodar."},
{t:"p2",s:"Cálculo II",d:2,type:"mc",q:"A integral definida de f(x) entre a e b representa geometricamente:",opts:["A inclinação da reta tangente","A área sob a curva entre a e b","O valor máximo da função","A derivada no ponto médio"],a:1,
 exp:"Integral definida acumula área sob a curva no intervalo. É a ideia por trás de calcular distância a partir da velocidade, por exemplo."},
{t:"p2",s:"Cálculo II",d:2,type:"fill",q:"Complete: a integral de 2x de 0 até 1 vale ___.",accept:["1"],hint:"A primitiva é x²; avalie nos limites e subtraia.",
 exp:"∫2x dx = x². De 0 a 1: 1² − 0² = 1. Teorema Fundamental do Cálculo: primitiva no limite de cima menos a do limite de baixo."},
{t:"p2",s:"Cálculo II",d:1,type:"mc",q:"Qual é a integral de eˣ dx?",opts:["eˣ + C","x·eˣ + C","ln(x) + C","eˣ/x + C"],a:0,
 exp:"A exponencial natural é sua própria derivada e sua própria integral: ∫eˣ dx = eˣ + C. É o que torna o e tão especial no cálculo."},
{t:"p2",s:"Metodologia Científica",d:1,type:"mc",q:"Numa pesquisa, a hipótese é:",opts:["A conclusão final do trabalho","Uma suposição testável que tenta responder ao problema","A lista de autores citados","O tema escolhido para pesquisar"],a:1,
 exp:"Hipótese é a resposta provisória e testável para o problema de pesquisa. O método existe para confirmar ou refutar essa suposição com evidências."},
{t:"p2",s:"Metodologia Científica",d:1,type:"fill",q:"Complete: no Brasil, as normas de formatação de trabalhos acadêmicos são as da ___.",accept:["abnt"],hint:"Sigla de quatro letras da associação de normas técnicas.",
 exp:"ABNT — Associação Brasileira de Normas Técnicas. É ela que define capa, citações, referências e margens do seu TCC."},
{t:"p2",s:"Inglês Instrumental",d:1,type:"fill",q:"Complete: em programação, o comando return significa ___.",accept:["retornar","devolver","retorna","retorno"],hint:"É o que a função faz com o resultado dela.",
 exp:"return = retornar/devolver. A função calcula algo e devolve o valor para quem a chamou — sem ele, o resultado se perde."},
{t:"p2",s:"Inglês Instrumental",d:2,type:"bug",q:"Clique na tradução errada no contexto de tecnologia.",
 lines:["library = biblioteca de código","bug = erro/defeito no programa","default = valor padrão","mouse = rato de estimação do programador"],a:3,
 exp:"Mouse, em tecnologia, é o periférico — não o animal. Library aqui também não é livraria: é biblioteca de funções prontas para reutilizar."},

/* ---------- FACULDADE · 3º PERÍODO ---------- */
{t:"p3",s:"Banco de Dados I",d:1,type:"mc",q:"Para que serve a chave primária de uma tabela?",opts:["Acelerar a internet","Identificar cada linha de forma única","Guardar a senha do banco","Ordenar as colunas alfabeticamente"],a:1,
 exp:"A chave primária identifica cada registro sem repetição — é o “CPF” da linha. É ela que outras tabelas referenciam como chave estrangeira."},
{t:"p3",s:"Banco de Dados I",d:1,type:"fill",q:"Complete a consulta SQL:",code:"___ nome, nota FROM alunos;",accept:["select"],hint:"É o comando de buscar dados.",
 exp:"SELECT escolhe as colunas, FROM diz de qual tabela. Com WHERE você filtra as linhas: WHERE nota >= 6, por exemplo."},
{t:"p3",s:"Banco de Dados I",d:2,type:"bug",q:"A consulta dá erro de sintaxe. Clique na linha errada.",
 lines:["SELECT nome, nota","FORM alunos","WHERE nota >= 6;"],a:1,
 exp:"É FROM, não FORM — uma letrinha trocada e o banco não entende nada. Erro de digitação em palavra-chave é o clássico do SQL."},
{t:"p3",s:"Banco de Dados I",d:2,type:"mc",q:"A normalização de um banco de dados serve principalmente para:",opts:["Deixar as consultas mais lentas","Eliminar redundância e evitar inconsistências","Apagar tabelas antigas","Trocar o nome das colunas"],a:1,
 exp:"Normalizar organiza as tabelas para cada fato ser guardado num lugar só. Sem isso, atualizar um dado num lugar e esquecer no outro gera inconsistência."},
{t:"p3",s:"Banco de Dados I",d:1,type:"fill",q:"Complete o comando de inserir um registro:",code:"INSERT ___ alunos (nome, nota) VALUES ('Ana', 9);",accept:["into"],hint:"Palavra em inglês que significa “para dentro de”.",
 exp:"INSERT INTO tabela (colunas) VALUES (valores). É o CREATE do CRUD; SELECT é o Read, UPDATE o Update e DELETE o Delete."},
{t:"p3",s:"Estrutura de Dados",d:1,type:"mc",q:"Numa pilha (stack), a ordem de saída dos elementos é:",opts:["Primeiro que entra, primeiro que sai","Último que entra, primeiro que sai","Sempre o menor primeiro","Ordem aleatória"],a:1,
 exp:"Pilha é LIFO: o último a entrar é o primeiro a sair, igual a uma pilha de pratos. É o que acontece com as chamadas de função no seu programa."},
{t:"p3",s:"Estrutura de Dados",d:1,type:"fill",q:"Complete: numa fila (queue), os elementos saem pelo ___.",accept:["inicio","início","frente","comeco","começo"],hint:"Pense na fila do banco: quem chegou primeiro…",
 exp:"Fila é FIFO: entra no fim, sai pelo início — quem chegou primeiro é atendido primeiro. Impressoras e filas de tarefas funcionam assim."},
{t:"p3",s:"Estrutura de Dados",d:2,type:"mc",q:"A busca binária numa lista ordenada de 1.000 itens faz, no pior caso, cerca de:",opts:["1.000 comparações","500 comparações","10 comparações","1 comparação"],a:2,
 exp:"Cada comparação corta a lista pela metade: 1000 → 500 → 250 → … Em ~10 passos (2¹⁰ = 1024) ela encontra ou conclui que não existe. É o O(log n)."},
{t:"p3",s:"Estrutura de Dados",d:2,type:"bug",q:"O código deveria pegar o topo da pilha (o 2), mas pega o 1. Clique na linha errada.",
 lines:["pilha = []","pilha.append(1)","pilha.append(2)","topo = pilha[0]"],a:3,
 exp:"O topo é o último elemento: pilha[-1] em Python (ou pilha[len-1]). pilha[0] é a base, o primeiro que entrou."},
{t:"p3",s:"Estrutura de Dados",d:2,type:"fill",q:"Complete: numa árvore binária de busca, valores menores que a raiz ficam à ___.",accept:["esquerda"],hint:"Menores de um lado, maiores do outro.",
 exp:"Na BST, menores à esquerda e maiores à direita de cada nó. É essa regra que permite buscar descartando metade da árvore a cada passo."},
{t:"p3",s:"Engenharia de Requisitos",d:2,type:"mc",q:"Qual destas é um requisito NÃO funcional?",opts:["O sistema deve cadastrar clientes","O sistema deve responder em menos de 2 segundos","O sistema deve gerar relatório de vendas","O sistema deve permitir login"],a:1,
 exp:"Requisito funcional diz o que o sistema faz; não funcional diz como ele deve ser: desempenho, segurança, usabilidade. Tempo de resposta é qualidade, não função."},
{t:"p3",s:"Engenharia de Requisitos",d:1,type:"fill",q:"Complete: no diagrama de casos de uso, quem interage com o sistema é o ___.",accept:["ator","actor"],hint:"Pode ser uma pessoa ou outro sistema.",
 exp:"O ator é o papel de quem usa o sistema (cliente, administrador, outro sistema). Os casos de uso são as ações que ele realiza."},
{t:"p3",s:"Matemática Aplicada",d:2,type:"mc",q:"Qual é o determinante da matriz [[2, 1], [1, 3]]?",opts:["5","6","7","1"],a:0,
 exp:"Determinante 2×2: diagonal principal menos a secundária: 2×3 − 1×1 = 6 − 1 = 5. Se fosse zero, a matriz não teria inversa."},
{t:"p3",s:"Matemática Aplicada",d:1,type:"fill",q:"Complete: A = {1, 2, 3} e B = {3, 4}. A interseção A ∩ B é {___}.",accept:["3"],hint:"É o elemento que está nos dois conjuntos.",
 exp:"Interseção é o que os conjuntos têm em comum: só o 3. A união seria {1, 2, 3, 4}, todo mundo junto sem repetir."},
{t:"p3",s:"Física",d:1,type:"mc",q:"Um móvel segue s = 10 + 2t (metros, segundos). Qual é a velocidade dele?",opts:["10 m/s","2 m/s","20 m/s","5 m/s"],a:1,
 exp:"Na função horária s = s₀ + v·t, o coeficiente do t é a velocidade: 2 m/s. O 10 é a posição inicial. Derivar s em relação a t também dá 2 — Cálculo I e Física se encontram."},
{t:"p3",s:"Introdução à Administração",d:1,type:"bug",q:"Clique na afirmação errada sobre as funções da administração.",
 lines:["Planejar é definir objetivos e caminhos antes de agir","Organizar é distribuir tarefas e recursos","Controlar é comparar o resultado com o planejado","O planejamento só acontece depois que tudo foi executado"],a:3,
 exp:"Planejar vem primeiro: é a função que define para onde ir. A sequência clássica é planejar, organizar, dirigir e controlar."},

/* ---------- FACULDADE · 4º PERÍODO ---------- */
{t:"p4",s:"Álgebra Linear",d:2,type:"mc",q:"Um sistema linear com determinante da matriz dos coeficientes igual a zero:",opts:["Sempre tem solução única","Não tem solução única (nenhuma ou infinitas)","Sempre tem infinitas soluções","Não pode ser resolvido de forma alguma"],a:1,
 exp:"Determinante zero significa que as equações são dependentes: ou se contradizem (nenhuma solução) ou são a mesma reta (infinitas). Solução única exige determinante diferente de zero."},
{t:"p4",s:"Álgebra Linear",d:1,type:"fill",q:"Complete: o produto escalar (1, 2) · (3, 4) vale ___.",accept:["11"],hint:"Multiplique posição com posição e some.",
 exp:"1×3 + 2×4 = 3 + 8 = 11. Produto escalar zero indica vetores perpendiculares — fato que aparece em computação gráfica e machine learning."},
{t:"p4",s:"Álgebra Linear",d:3,type:"mc",q:"Um autovetor v de uma matriz A é um vetor que, ao ser multiplicado por A:",opts:["Vira o vetor nulo","Mantém a direção, só muda de tamanho (A·v = λ·v)","Gira 90 graus","Troca de sinal sempre"],a:1,
 exp:"A·v = λ·v: a matriz só estica ou encolhe o autovetor pelo autovalor λ, sem mudar sua direção. Base de PCA, ranking de páginas e muito mais."},
{t:"p4",s:"Álgebra Linear",d:2,type:"bug",q:"Resolvendo o sistema por soma, algo saiu errado. Clique na linha do erro.",
 lines:["x + y = 5","x - y = 1","somando: 2x = 4","logo, x = 2"],a:2,
 exp:"Somando as equações: (x + x) + (y − y) = 5 + 1, ou seja, 2x = 6 e x = 3. O erro foi somar 5 + 1 como 4."},
{t:"p4",s:"Engenharia de Software I",d:2,type:"mc",q:"No Scrum, uma sprint é:",opts:["Uma reunião de 15 minutos","Um ciclo curto e fixo de desenvolvimento que entrega algo funcionando","A fase final de testes do projeto","O documento de requisitos"],a:1,
 exp:"Sprint é o ciclo (geralmente 1 a 4 semanas) em que o time constrói e entrega um incremento funcionando. A reunião de 15 minutos é a Daily Scrum."},
{t:"p4",s:"Engenharia de Software I",d:1,type:"fill",q:"Complete: a reunião diária e rápida do Scrum chama-se Daily ___.",accept:["scrum","standup","stand-up"],hint:"Tem o nome do próprio método.",
 exp:"Daily Scrum: até 15 minutos, em pé, cada um diz o que fez, o que fará e se algo está travando. Não é reunião de status para chefe, é sincronia do time."},
{t:"p4",s:"Engenharia de Software I",d:2,type:"mc",q:"Teste de caixa-preta é aquele em que:",opts:["O testador lê o código-fonte linha a linha","Testa-se entradas e saídas sem conhecer a implementação interna","Só o gerente pode executar","Nenhum caso de teste é planejado"],a:1,
 exp:"Caixa-preta olha o comportamento: dado esta entrada, a saída é a esperada? Caixa-branca é o oposto: testa caminhos internos do código."},
{t:"p4",s:"Engenharia de Software I",d:1,type:"bug",q:"Clique na afirmação errada sobre o processo de software.",
 lines:["Requisitos devem ser levantados com o cliente","Testes ajudam a encontrar defeitos antes da entrega","Versionamento (Git) registra o histórico do código","O levantamento de requisitos só é feito depois que o sistema está pronto"],a:3,
 exp:"Requisitos vêm no começo (e são revisitados durante o projeto). Descobrir o que o cliente queria só no fim é a receita clássica do retrabalho."},
{t:"p4",s:"Paradigmas de Programação",d:2,type:"mc",q:"Uma característica central do paradigma funcional é:",opts:["Modificar variáveis globais o tempo todo","Funções puras e dados imutáveis","Usar apenas laços while","Herança múltipla obrigatória"],a:1,
 exp:"No funcional, funções puras sempre devolvem o mesmo resultado para a mesma entrada e não alteram estado externo. map e filter que você usa no JavaScript vêm daí."},
{t:"p4",s:"Paradigmas de Programação",d:2,type:"fill",q:"Complete: a linguagem Prolog é o exemplo clássico do paradigma ___.",accept:["logico","lógico"],hint:"Você declara fatos e regras, e o sistema deduz.",
 exp:"Paradigma lógico: você declara fatos e regras (“pai de”, “avô é pai do pai”) e faz perguntas; o motor de inferência deduz as respostas."},
{t:"p4",s:"Informática e Sociedade",d:2,type:"mc",q:"Pela LGPD, um dado pessoal é:",opts:["Apenas o CPF","Qualquer informação que identifique ou possa identificar uma pessoa","Somente dados bancários","Apenas fotos publicadas em redes sociais"],a:1,
 exp:"Nome, e-mail, localização, IP, foto: tudo que identifica ou pode identificar alguém é dado pessoal e exige cuidado (e base legal) para ser tratado."},
{t:"p4",s:"Sistemas Operacionais",d:2,type:"mc",q:"No escalonamento Round Robin, a CPU é:",opts:["Entregue ao processo mais curto até ele terminar","Revezada entre os processos em fatias iguais de tempo","Usada por um processo só por vez, para sempre","Desligada entre um processo e outro"],a:1,
 exp:"Round Robin dá a cada processo uma fatia de tempo (quantum) e passa para o próximo, em rodízio. É o que faz vários programas parecerem rodar ao mesmo tempo."},
{t:"p4",s:"Sistemas Operacionais",d:2,type:"fill",q:"Complete: quando processos ficam esperando recursos uns dos outros, em ciclo, acontece um ___.",accept:["deadlock","impasse"],hint:"Termo em inglês que significa “abraço mortal”.",
 exp:"Deadlock: A espera o recurso de B, B espera o de A, e ninguém anda. Sistemas operacionais precisam prevenir, evitar ou detectar e quebrar esse ciclo."},
{t:"p4",s:"Sistemas Operacionais",d:2,type:"bug",q:"Clique na afirmação errada.",
 lines:["Processo é um programa em execução","Threads do mesmo processo compartilham a memória","O SO gerencia CPU, memória e dispositivos","Cada thread tem seu próprio espaço de memória totalmente isolado, igual a um processo"],a:3,
 exp:"Threads compartilham o espaço de memória do processo — é isso que as torna leves e também perigosas (condições de corrida). Isolamento total é característica de processo."},
{t:"p4",s:"Teoria da Computação",d:2,type:"mc",q:"Um autômato finito reconhece linguagens:",opts:["Regulares","Que exigem memória infinita","Somente linguagens de programação","Nenhuma linguagem"],a:0,
 exp:"Autômatos finitos reconhecem as linguagens regulares — as mesmas descritas por expressões regulares. É a base de validadores e analisadores léxicos."},
{t:"p4",s:"Teoria da Computação",d:3,type:"fill",q:"Complete: o modelo teórico de computação com fita infinita é a Máquina de ___.",accept:["turing"],hint:"Sobrenome do matemático inglês dos anos 1930.",
 exp:"Máquina de Turing: fita infinita, cabeça de leitura/escrita e estados. Tudo que é computável pode ser descrito nela — é o limite teórico do que um computador faz."}
];

var MODES = {
  quiz:     { name:"Quiz Relâmpago",    types:["mc","bug"],        rounds:8, time:60 },
  complete: { name:"Complete o Código", types:["fill"],            rounds:8, time:75 },
  bug:      { name:"Ache o Bug",        types:["bug"],             rounds:8, time:60 },
  duelo:    { name:"Duelo de Código",   types:["mc","fill","bug"], rounds:5, time:60 },
  maratona: { name:"Maratona de Férias",types:["mc","fill","bug"], rounds:20, time:60, faculty:true },
  revisao:  { name:"Revisão dos erros", types:["mc","fill","bug"], rounds:20, time:75, review:true }
};
/* símbolos próprios da arena: tokens de código, um por alternativa */
var SHAPES = ["&lt;/&gt;", "{ }", "=&gt;", "[ ]"];
var LINE_COLORS = ["#be185d","#0f766e","#b45309","#4f46e5","#7c3aed","#be123c"];
var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

var state = {
  trail:"todas", mode:null, queue:[], idx:0, score:0, streak:0, bestStreak:0,
  correct:0, mistakes:[], results:[], timer:null, botTimer:null, timeLeft:0, timeTotal:0,
  locked:false, hintUsed:false, youPts:0, botPts:0, botDelay:0, lastTickSec:-1
};
var xpTotal = 0;

function $(id){ return document.getElementById(id); }
function shuffle(arr){ var a=arr.slice(); for(var i=a.length-1;i>0;i--){ var j=Math.floor(Math.random()*(i+1)); var t=a[i];a[i]=a[j];a[j]=t; } return a; }
function esc(s){ return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }
function norm(s){ return String(s).toLowerCase().replace(/\s+/g,"").replace(/;+$/,"").replace(/^"|"$/g,""); }
function fmt(n){ return n.toLocaleString("pt-BR"); }

function updateXp(){
  $("xpTotal").textContent = fmt(xpTotal);
  $("lvlPill").textContent = "Nv. " + (Math.floor(xpTotal/3000)+1);
}
$("statDesafios").textContent = BANK.length;

/* ---------- som (WebAudio, nasce no primeiro toque) ---------- */
var audioCtx = null, soundOn = true;
function ensureAudio(){
  if(!audioCtx){
    var AC = window.AudioContext || window.webkitAudioContext;
    if(AC) audioCtx = new AC();
  }
  if(audioCtx && audioCtx.state === "suspended") audioCtx.resume();
}
function beep(freq, dur, delay, type, vol){
  if(!soundOn || !audioCtx) return;
  var t = audioCtx.currentTime + (delay||0);
  var osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
  osc.type = type || "sine"; osc.frequency.value = freq;
  gain.gain.setValueAtTime(vol || 0.12, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain); gain.connect(audioCtx.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}
function sfx(name){
  if(!soundOn) return;
  ensureAudio();
  if(name==="tap") beep(520,.08,0,"triangle",.07);
  if(name==="count") beep(440,.14,0,"sine",.12);
  if(name==="go"){ beep(880,.22,0,"sine",.14); beep(1318,.3,.08,"sine",.1); }
  if(name==="tick") beep(980,.06,0,"square",.045);
  if(name==="correct"){ beep(659,.14,0,"triangle",.14); beep(880,.16,.1,"triangle",.14); beep(1318,.28,.2,"triangle",.12); }
  if(name==="wrong"){ beep(220,.25,0,"sawtooth",.07); beep(165,.35,.12,"sawtooth",.07); }
  if(name==="fanfare"){ [523,659,784,1046].forEach(function(f,i){ beep(f,.32,i*.13,"triangle",.14); }); }
}
window.BugArenaSfx = sfx;  // duelo online reaproveita os mesmos sons/mudo
$("soundBtn").addEventListener("click",function(){
  soundOn = !soundOn;
  this.setAttribute("aria-pressed", soundOn ? "true" : "false");
  if(soundOn) sfx("tap");
});

/* ---------- confete ---------- */
function confettiBurst(big){
  if(reducedMotion) return;
  var box = $("confetti"), colors = ["#be185d","#0f766e","#ffd23f","#4f46e5","#7c3aed","#fff"];
  var n = big ? 90 : 42;
  for(var i=0;i<n;i++){
    var piece = document.createElement("i");
    piece.style.left = (Math.random()*100) + "%";
    piece.style.background = colors[i % colors.length];
    piece.style.setProperty("--drift", (Math.random()*220-110) + "px");
    piece.style.animationDelay = (Math.random()*0.35) + "s";
    if(Math.random() < .4) piece.style.borderRadius = "50%";
    box.appendChild(piece);
    requestAnimationFrame(function(p){ return function(){ p.classList.add("go"); }; }(piece));
    setTimeout(function(p){ return function(){ p.remove(); }; }(piece), 2400);
  }
}

/* ---------- mini desafio do hero ---------- */
(function(){
  var opts = ["20","25","30","15"], done = false, box = $("miniOpts");
  opts.forEach(function(v,i){
    var b = document.createElement("button");
    b.type = "button"; b.className = "ans c"+i; b.dataset.v = v;
    b.innerHTML = '<span class="shape">'+SHAPES[i]+'</span><span class="ans-text">'+v+'</span>'
      + '<span class="verdict" aria-hidden="true"></span>';
    box.appendChild(b);
  });
  box.addEventListener("click",function(e){
    var btn = e.target.closest(".ans"); if(!btn || done) return; done = true;
    ensureAudio();
    var ok = btn.dataset.v === "30";
    box.querySelectorAll(".ans").forEach(function(b){
      b.disabled = true;
      if(b.dataset.v === "30"){
        b.classList.add("show-verdict","reveal-correct");
        b.querySelector(".verdict").textContent = "✓";
        b.querySelector(".verdict").classList.add("ok");
      } else if(b === btn){
        b.classList.add("show-verdict","shake");
        b.querySelector(".verdict").textContent = "✕";
        b.querySelector(".verdict").classList.add("no");
      } else b.classList.add("dim");
    });
    $("miniFeedback").textContent = ok
      ? "Isso! 10 + 5 = 15, e 15 × 2 = 30. +100 XP pra você — agora escolhe um modo e joga pra valer."
      : "Quase: 10 + 5 = 15, depois 15 × 2 = 30. No jogo, toda resposta vem com essa explicação.";
    if(ok){ xpTotal += 100; updateXp(); sfx("correct"); } else sfx("wrong");
  });
})();

/* ---------- trilha + início ---------- */
document.querySelectorAll("#trailChips, #periodChips").forEach(function(group){
  group.addEventListener("click",function(e){
    var chip = e.target.closest(".chip"); if(!chip) return;
    ensureAudio(); sfx("tap");
    state.trail = chip.dataset.trail;
    document.querySelectorAll("#trailChips .chip, #periodChips .chip").forEach(function(c){
      c.setAttribute("aria-pressed", c === chip ? "true" : "false");
    });
  });
});
document.querySelectorAll("[data-start]").forEach(function(b){
  b.addEventListener("click",function(){ ensureAudio(); startGame(b.dataset.start); });
});
$("quitBtn").addEventListener("click",function(){ stopTimers(); endGame(true); });

function startGame(mode){
  var cfg = MODES[mode];
  var isFaculty = function(q){ return /^p[1-4]$/.test(q.t); };
  var pool = BANK.filter(function(q){
    if(cfg.types.indexOf(q.type) < 0) return false;
    if(cfg.faculty) return isFaculty(q);
    if(state.trail === "todas") return true;
    if(state.trail === "revisao") return isFaculty(q);
    return q.t === state.trail;
  });
  state.mode = mode;
  state.queue = shuffle(pool).slice(0, Math.min(cfg.rounds, pool.length));
  state.idx = 0; state.score = 0; state.streak = 0; state.bestStreak = 0;
  state.correct = 0; state.mistakes = []; state.results = []; state.answered = [];
  /* id único da partida: o servidor usa para não salvar o mesmo resultado duas vezes */
  state.matchId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
    : "m-" + Date.now() + "-" + Math.random().toString(36).slice(2);
  state.youPts = 0; state.botPts = 0;
  $("stageMode").textContent = cfg.name
    + (cfg.faculty ? " · 1º ao 4º período" : state.trail !== "todas" ? " · " + TRAILS[state.trail] : "");
  $("duelBoard").classList.toggle("show", mode === "duelo");
  $("scoreYou").textContent = "0"; $("scoreBot").textContent = "0";
  $("hudScore").textContent = "0";
  $("streakPill").hidden = true;
  $("resultsArea").classList.remove("show");
  $("playArea").style.display = "";
  $("stage").classList.add("open");
  buildSegs();
  $("stage").scrollIntoView({behavior: reducedMotion ? "auto" : "smooth", block:"start"});
  runCountdown(function(){ renderQuestion(); });
}

/* refazer só o que errou, com explicação a cada resposta (sem XP:
   revisão é treino; o relatório guarda o que já foi corrigido) */
function startReview(questions){
  if(!questions || !questions.length) return;
  state.mode = "revisao";
  state.reviewQueue = questions.slice();
  state.queue = shuffle(questions);
  state.idx = 0; state.score = 0; state.streak = 0; state.bestStreak = 0;
  state.correct = 0; state.mistakes = []; state.results = []; state.answered = [];
  state.matchId = "revisao-" + Date.now();
  state.youPts = 0; state.botPts = 0;
  $("stageMode").textContent = "Revisão dos erros · " + state.queue.length
    + (state.queue.length === 1 ? " pergunta" : " perguntas");
  $("duelBoard").classList.remove("show");
  $("hudScore").textContent = "0";
  $("streakPill").hidden = true;
  $("resultsArea").classList.remove("show");
  $("playArea").style.display = "";
  $("stage").classList.add("open");
  buildSegs();
  $("stage").scrollIntoView({behavior: reducedMotion ? "auto" : "smooth", block:"start"});
  runCountdown(function(){ renderQuestion(); });
}

function runCountdown(done){
  var overlay = $("countdown"), num = $("countNum"), label = $("countLabel");
  var steps = ["3","2","1","VALENDO!"];
  label.textContent = state.mode === "duelo" ? "Você contra o B.U.G. — boa sorte!"
    : state.mode === "revisao" ? "Só o que você errou. Sem pressa, com explicação."
    : state.mode === "maratona" ? "20 perguntas, 4 períodos. Respira e vai!" : "Prepare-se…";
  overlay.classList.add("show");
  var i = 0;
  function show(){
    num.textContent = steps[i];
    num.classList.remove("pop"); void num.offsetWidth; num.classList.add("pop");
    sfx(i < 3 ? "count" : "go");
    i++;
    if(i < steps.length) setTimeout(show, 640);
    else setTimeout(function(){ overlay.classList.remove("show"); done(); }, 560);
  }
  show();
}

function buildSegs(){
  var box = $("progressSegs"); box.innerHTML = "";
  state.queue.forEach(function(){ box.appendChild(document.createElement("span")); });
}
function paintSegs(){
  var segs = $("progressSegs").children;
  for(var i=0;i<segs.length;i++){
    segs[i].className = i < state.results.length
      ? (state.results[i] ? "hit" : "miss")
      : (i === state.idx ? "now" : "");
  }
}

function stopTimers(){
  if(state.timer) clearInterval(state.timer);
  if(state.botTimer) clearTimeout(state.botTimer);
  state.timer = null; state.botTimer = null;
}

/* ---------- pergunta ---------- */
function renderQuestion(){
  stopTimers();
  var cfg = MODES[state.mode], q = state.queue[state.idx];
  state.locked = false; state.hintUsed = false; state.lastTickSec = -1;
  state.timeTotal = cfg.time; state.timeLeft = cfg.time;
  state.roundStartedAt = Date.now();

  $("hudRound").textContent = (state.idx+1) + "/" + state.queue.length;
  $("hudScore").textContent = fmt(state.score);
  $("hudTime").textContent = cfg.time;
  $("timerRing").classList.remove("low");
  $("timerBar").style.strokeDashoffset = "0";
  $("botRace").style.width = "0%";
  $("botStatus").textContent = "pensando…";
  $("feedback").className = "feedback"; $("feedback").innerHTML = "";
  $("hintBox").className = "hint-box"; $("hintBox").textContent = q.hint || "";
  paintSegs();

  var card = '<div class="q-meta">'
    + '<span class="tag">' + esc(TRAILS[q.t]) + '</span>'
    + (q.s ? '<span class="tag">' + esc(q.s) + '</span>' : '')
    + '<span class="tag">' + esc(LEVELS[q.d]) + '</span>'
    + '<span class="tag">' + (q.type==="mc" ? "múltipla escolha" : q.type==="fill" ? "complete o código" : "ache o bug") + '</span>'
    + '</div><p class="q-text">' + esc(q.q) + '</p>';
  if(q.type === "bug"){
    card += '<div class="bug-lines" role="group" aria-label="Linhas do código — toque na linha com o erro">';
    q.lines.forEach(function(line,i){
      card += '<button type="button" class="bug-line" data-line="'+i+'">'
        + '<span class="ln" style="background:'+LINE_COLORS[i % LINE_COLORS.length]+'">'+(i+1)+'</span>'
        + '<span class="code-text">'+esc(line)+'</span></button>';
    });
    card += '</div>';
  } else if(q.code){
    card += '<div class="q-code">' + esc(q.code) + '</div>';
  }
  $("qCard").innerHTML = card;

  var zone = $("answerZone");
  if(q.type === "mc"){
    var order = shuffle(q.opts.map(function(_,i){ return i; }));
    zone.innerHTML = '<div class="answers">' + order.map(function(optIdx,pos){
      return '<button type="button" class="ans c'+pos+'" data-opt="'+optIdx+'">'
        + '<span class="shape">'+SHAPES[pos]+'</span>'
        + '<span class="ans-text">'+esc(q.opts[optIdx])+'</span>'
        + '<span class="verdict" aria-hidden="true"></span></button>';
    }).join("") + '</div>';
    zone.querySelectorAll(".ans").forEach(function(btn){
      btn.addEventListener("click",function(){ answerMc(btn,q); });
    });
  } else if(q.type === "fill"){
    zone.innerHTML = '<form class="fill-row" id="fillForm">'
      + '<input class="fill-input" id="fillInput" type="text" autocomplete="off" autocapitalize="off" '
      + 'spellcheck="false" placeholder="Digite o trecho que falta…" aria-label="Trecho que falta no código">'
      + '<button class="btn btn-primary" type="submit">Responder ▸</button></form>';
    $("fillInput").focus({preventScroll:true});
    $("fillForm").addEventListener("submit",function(e){ e.preventDefault(); answerFill(q); });
  } else {
    zone.innerHTML = "";
    $("qCard").querySelectorAll(".bug-line").forEach(function(btn){
      btn.addEventListener("click",function(){ answerBug(btn,q); });
    });
  }

  $("stageActions").innerHTML = q.hint
    ? '<button class="btn btn-ghost btn-small" type="button" id="hintBtn">Pedir uma dica (−100 pts)</button>'
    : "";
  if(q.hint){
    $("hintBtn").addEventListener("click",function(){
      if(state.locked || state.hintUsed) return;
      state.hintUsed = true; sfx("tap");
      $("hintBox").classList.add("show");
      this.disabled = true; this.style.opacity = ".5";
    });
  }

  startTimer(q);
  if(state.mode === "duelo") scheduleBot(q);
}

function startTimer(q){
  var started = Date.now(), CIRC = 213.6;
  state.timer = setInterval(function(){
    var elapsed = (Date.now() - started) / 1000;
    state.timeLeft = Math.max(0, state.timeTotal - elapsed);
    var secs = Math.ceil(state.timeLeft);
    $("hudTime").textContent = secs;
    $("timerBar").style.strokeDashoffset = String(CIRC * (1 - state.timeLeft / state.timeTotal));
    if(state.timeLeft / state.timeTotal < 0.25) $("timerRing").classList.add("low");
    if(secs <= 5 && secs > 0 && secs !== state.lastTickSec){ state.lastTickSec = secs; sfx("tick"); }
    if(state.mode === "duelo" && state.botDelay > 0){
      var bp = Math.min(100, (elapsed * 1000 / state.botDelay) * 100);
      $("botRace").style.width = bp + "%";
      if(bp > 75) $("botStatus").textContent = "quase lá…";
    }
    if(state.timeLeft <= 0){
      stopTimers();
      if(!state.locked) resolve(q, false, "O tempo acabou!");
    }
  }, 90);
}

function scheduleBot(q){
  var base = q.d===1 ? 9000 : q.d===2 ? 13000 : 17000;
  state.botDelay = base + Math.random() * 7000;
  state.botTimer = setTimeout(function(){
    if(!state.locked) resolve(q, false, "O B.U.G. respondeu primeiro!");
  }, state.botDelay);
}

function correctText(q){
  if(q.type === "mc") return q.opts[q.a];
  if(q.type === "fill") return q.accept[0] === "" ? "(não faltava nada)" : q.accept[0];
  return "Linha " + (q.a+1) + ": " + q.lines[q.a].trim();
}

function markAnswers(q, pickedBtn){
  document.querySelectorAll("#answerZone .ans").forEach(function(b){
    b.disabled = true;
    var isRight = parseInt(b.dataset.opt,10) === q.a;
    if(isRight){
      b.classList.add("show-verdict","reveal-correct");
      b.querySelector(".verdict").textContent = "✓";
      b.querySelector(".verdict").classList.add("ok");
    } else if(b === pickedBtn){
      b.classList.add("show-verdict","shake","picked");
      b.querySelector(".verdict").textContent = "✕";
      b.querySelector(".verdict").classList.add("no");
    } else b.classList.add("dim");
  });
  document.querySelectorAll("#qCard .bug-line").forEach(function(b){
    b.disabled = true;
    var isRight = parseInt(b.dataset.line,10) === q.a;
    if(isRight) b.classList.add("reveal-correct");
    else if(b === pickedBtn) b.classList.add("shake");
    else b.classList.add("dim");
  });
  var inp = $("fillInput"); if(inp) inp.disabled = true;
}

function answerMc(btn,q){
  if(state.locked) return;
  ensureAudio();
  var ok = parseInt(btn.dataset.opt,10) === q.a;
  markAnswers(q, btn);
  resolve(q, ok);
}
function answerBug(btn,q){
  if(state.locked) return;
  ensureAudio();
  var ok = parseInt(btn.dataset.line,10) === q.a;
  markAnswers(q, btn);
  resolve(q, ok);
}
function answerFill(q){
  if(state.locked) return;
  ensureAudio();
  var val = $("fillInput").value;
  var ok = q.accept.some(function(a){ return norm(val) === norm(a); });
  markAnswers(q, null);
  resolve(q, ok);
}

var PRAISE = ["Acertou!", "Na mosca!", "Isso aí!", "Mandou bem!", "Perfeito!"];
var CONSOLE = ["Não foi dessa vez.", "Quase lá!", "Opa, escorregou.", "Essa pegou você."];

function resolve(q, ok, timeoutMsg){
  if(state.locked) return;
  state.locked = true;
  stopTimers();
  /* tempo exato da resposta, mesmo se o navegador atrasou o timer */
  state.timeLeft = Math.max(0, state.timeTotal - (Date.now() - state.roundStartedAt) / 1000);
  if(timeoutMsg) markAnswers(q, null);
  state.results.push(ok);
  state.answered.push({ t:q.t, ok:ok, i:BANK.indexOf(q) });
  paintSegs();

  var gained = 0;
  if(ok){
    state.correct++;
    state.streak++;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    /* até 1.000 pts: metade garantida, metade pela rapidez */
    gained = Math.round(1000 * (0.5 + 0.5 * (state.timeLeft / state.timeTotal)));
    if(state.streak >= 3) gained += 100;
    if(state.hintUsed) gained = Math.max(50, gained - 100);
    state.score += gained;
    if(state.mode === "duelo"){ state.youPts++; $("scoreYou").textContent = state.youPts; }
    sfx("correct"); confettiBurst(false);
    var pop = $("pointsPop");
    pop.textContent = "+" + fmt(gained);
    pop.classList.remove("go"); void pop.offsetWidth; pop.classList.add("go");
  } else {
    state.streak = 0;
    state.mistakes.push(q);
    if(state.mode === "duelo"){
      state.botPts++; $("scoreBot").textContent = state.botPts;
      $("botStatus").textContent = "ponto dele!"; $("botRace").style.width = "100%";
    }
    sfx("wrong");
  }

  $("hudScore").textContent = fmt(state.score);
  var pill = $("scorePill");
  pill.classList.remove("pop"); void pill.offsetWidth; pill.classList.add("pop");
  var sp = $("streakPill");
  if(state.streak >= 2){
    sp.hidden = false;
    $("streakNum").textContent = "x" + state.streak;
    sp.classList.remove("pop"); void sp.offsetWidth; sp.classList.add("pop");
  } else sp.hidden = true;

  var last = state.idx >= state.queue.length - 1
    || (state.mode === "duelo" && (state.youPts >= 3 || state.botPts >= 3));
  var title = ok
    ? (state.streak >= 3 ? "Sequência de " + state.streak + "! Pegando fogo" : PRAISE[Math.floor(Math.random()*PRAISE.length)])
    : (timeoutMsg || CONSOLE[Math.floor(Math.random()*CONSOLE.length)]);

  var fb = $("feedback");
  fb.className = "feedback show " + (ok ? "ok" : "no");
  fb.innerHTML = "<h3>" + (ok ? "✓ " : "✕ ") + esc(title)
    + (ok ? '<span class="fb-pts">+' + fmt(gained) + ' pts</span>' : "")
    + "</h3>"
    + (!ok ? '<p>Resposta certa: <span class="right-ans">' + esc(correctText(q)) + "</span></p>" : "")
    + "<p>" + esc(q.exp) + "</p>"
    + (ok && state.streak >= 3 ? "<p>Bônus de sequência: +100 pts.</p>" : "")
    + '<div class="stage-actions"><button class="btn btn-primary" type="button" id="nextBtn">'
    + (last ? "Ver o pódio ▸" : "Próxima pergunta ▸") + "</button></div>";
  $("nextBtn").addEventListener("click",function(){
    sfx("tap");
    if(last) endGame(false);
    else { state.idx++; renderQuestion(); }
  });
  $("nextBtn").focus({preventScroll:true});
  fb.scrollIntoView({behavior: reducedMotion ? "auto" : "smooth", block:"nearest"});
}

/* ---------- pódio / resultados ---------- */
function endGame(quit){
  stopTimers();
  var played = state.correct + state.mistakes.length;
  var acc = played ? Math.round(100 * state.correct / played) : 0;
  var isReview = state.mode === "revisao";
  var xpGain = isReview ? 0 : Math.round(state.score / 10);
  xpTotal += xpGain; updateXp();

  var title, sub, won = false;
  if(state.mode === "duelo" && !quit){
    if(state.youPts > state.botPts){ title = "Você venceu o B.U.G.!"; won = true;
      sub = "Placar " + state.youPts + " × " + state.botPts + ". O bot já está pedindo revanche."; }
    else if(state.youPts < state.botPts){ title = "O B.U.G. levou essa.";
      sub = "Placar " + state.youPts + " × " + state.botPts + ". Revisa os erros abaixo e tenta de novo — é assim que se aprende."; }
    else { title = "Empate técnico.";
      sub = "Placar " + state.youPts + " × " + state.botPts + ". Ninguém piscou primeiro."; }
  } else if(isReview){
    won = state.mistakes.length === 0;
    title = won ? "Erros corrigidos!" : "Quase lá — sobrou " + state.mistakes.length + ".";
    sub = won ? "Você refez tudo o que tinha errado e acertou. É assim que o conteúdo fixa."
      : "Refaz só os que sobraram, lendo a explicação com calma. Na próxima eles caem.";
  } else {
    won = acc >= 80;
    title = acc >= 80 ? "Mandou muito bem!" : acc >= 50 ? "Bom caminho!" : "Todo mundo começa assim.";
    sub = acc >= 80 ? "Você está lendo código com confiança. Sobe a dificuldade na próxima trilha."
        : acc >= 50 ? "Mais da metade no bolso. Os erros abaixo são seu próximo material de estudo."
        : "Errar aqui é o treino funcionando. Lê as explicações e joga de novo — a segunda rodada sempre rende mais.";
  }

  var html = '<div class="trophy" aria-hidden="true">'
    + '<svg viewBox="0 0 24 24"><path d="M5 3h14v2h3v4a5 5 0 0 1-5 5h-.4A6 6 0 0 1 13 17.9V20h4v2H7v-2h4v-2.1A6 6 0 0 1 7.4 14H7a5 5 0 0 1-5-5V5h3V3zm0 4H4v2a3 3 0 0 0 3 3V7zm14 0v5a3 3 0 0 0 3-3V7h-3z"/></svg></div>'
    + '<p class="mono" style="color:#d9ccff;font-weight:600">' + esc(MODES[state.mode].name) + ' · fim de partida</p>'
    + '<p class="big" id="finalScore">0 pts</p>'
    + "<h3>" + esc(title) + "</h3>"
    + '<p class="sub">' + esc(sub) + "</p>"
    + '<div class="result-grid">'
    + "<div><b>" + state.correct + "/" + played + "</b><span>acertos</span></div>"
    + "<div><b>" + acc + "%</b><span>precisão</span></div>"
    + "<div><b>x" + state.bestStreak + "</b><span>melhor sequência</span></div>"
    + "<div><b>+" + fmt(xpGain) + "</b><span>XP ganho</span></div>"
    + "</div>"
    + '<p class="save-status" id="saveStatus" aria-live="polite"></p>'
    + '<div id="soloFeedbackBox"></div>'
    + '<div class="stage-actions">'
    + (state.mistakes.length
        ? '<button class="btn btn-gold" type="button" id="reviewMistakesBtn">🔁 Refazer só o que errei ('
          + state.mistakes.length + ")</button>" : "")
    + '<button class="btn btn-primary" type="button" id="againBtn">'
    + (isReview ? "Refazer a revisão ▸" : "Jogar de novo ▸") + "</button>"
    + '<button class="btn btn-ghost" type="button" id="menuBtn">Trocar de modo</button>'
    + "</div>";

  var perStats = ["p1","p2","p3","p4"].map(function(p){
    var ans = state.answered.filter(function(x){ return x.t === p; });
    return { p:p, total:ans.length, hits:ans.filter(function(x){ return x.ok; }).length };
  }).filter(function(s){ return s.total > 0; });
  if(perStats.length > 1){
    html += '<div class="breakdown"><h3>Seu desempenho por período</h3>';
    perStats.forEach(function(s){
      var pct = Math.round(100 * s.hits / s.total);
      html += '<div class="bd-row"><span>' + TRAILS[s.p] + '</span>'
        + '<span class="bd-track"><span class="bd-fill" style="display:block;width:' + pct + '%"></span></span>'
        + '<span class="bd-val">' + s.hits + "/" + s.total + " · " + pct + "%</span></div>";
    });
    var weakest = perStats.slice().sort(function(a,b){ return a.hits/a.total - b.hits/b.total; })[0];
    html += '<p style="color:#e4d9ff;font-weight:700;margin-top:6px">Para repassar primeiro: o '
      + TRAILS[weakest.p] + ". Joga uma rodada só dele ali em cima e fecha a lacuna.</p></div>";
  }

  if(state.mistakes.length){
    html += '<div class="review"><h3>Para revisar (' + state.mistakes.length + ")</h3>";
    state.mistakes.forEach(function(q){
      html += '<div class="review-item"><b>' + esc(q.q) + "</b>"
        + (q.s ? '<p><b>' + esc(TRAILS[q.t]) + " · " + esc(q.s) + "</b></p>" : "")
        + '<p>Resposta certa: <span class="right-ans">' + esc(correctText(q)) + "</span></p>"
        + "<p>" + esc(q.exp) + "</p></div>";
    });
    html += "</div>";
  }

  $("playArea").style.display = "none";
  var area = $("resultsArea");
  area.innerHTML = html;
  area.classList.add("show");
  paintSegs();
  /* versão online: salva o resultado uma vez (visitante joga sem salvar) */
  if(!quit && !isReview && played > 0 && window.BugArenaOnline){
    var breakdown = {};
    state.answered.forEach(function(x){
      breakdown[x.t] = breakdown[x.t] || { correct:0, total:0 };
      breakdown[x.t].total++; if(x.ok) breakdown[x.t].correct++;
    });
    window.BugArenaOnline.saveSoloResult({
      client_match_id: state.matchId, mode: state.mode, score: state.score,
      correct: state.correct, total: played, best_streak: state.bestStreak,
      trail_breakdown: breakdown,
      answers: state.answered.map(function(x){ return { i:x.i, ok:x.ok }; })
    });
  }

  /* contagem animada da pontuação final */
  var el = $("finalScore"), target = state.score, t0 = null;
  if(reducedMotion || target === 0){ el.textContent = fmt(target) + " pts"; }
  else {
    var stepFn = function(ts){
      if(!t0) t0 = ts;
      var p = Math.min(1, (ts - t0) / 1100);
      el.textContent = fmt(Math.round(target * (1 - Math.pow(1-p,3)))) + " pts";
      if(p < 1) requestAnimationFrame(stepFn);
    };
    requestAnimationFrame(stepFn);
  }
  if(won){ sfx("fanfare"); confettiBurst(true); }

  var reviewBtn = $("reviewMistakesBtn");
  if(reviewBtn){
    var mistakesSnapshot = state.mistakes.slice();
    reviewBtn.addEventListener("click",function(){
      ensureAudio(); sfx("tap"); startReview(mistakesSnapshot);
    });
  }
  $("againBtn").addEventListener("click",function(){
    ensureAudio();
    if(state.mode === "revisao") startReview(state.reviewQueue || state.queue);
    else startGame(state.mode);
  });
  $("menuBtn").addEventListener("click",function(){
    sfx("tap");
    $("stage").classList.remove("open");
    document.getElementById("jogar").scrollIntoView({behavior: reducedMotion ? "auto" : "smooth"});
  });
  area.scrollIntoView({behavior: reducedMotion ? "auto" : "smooth", block:"start"});
}
updateXp();
