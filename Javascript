// Elementos da tela
const canvas = document.getElementById("tela-jogo");
const contexto = canvas.getContext("2d");
const textoRodada = document.getElementById("texto-rodada");
const textoPontos = document.getElementById("texto-pontos");
const textoVidas = document.getElementById("texto-vidas");
const textoConta = document.getElementById("texto-conta");
const avisoFeedback = document.getElementById("aviso-feedback");
const telaSobreposicao = document.getElementById("tela-sobreposicao");
const tituloSobreposicao = document.getElementById("titulo-sobreposicao");
const descricaoSobreposicao = document.getElementById("descricao-sobreposicao");
const resumoFinal = document.getElementById("resumo-final");
const botaoIniciar = document.getElementById("botao-iniciar");
const botaoTema = document.getElementById("botao-tema");
const botoesDirecao = document.querySelectorAll(".botao-direcao");

// Configurações do tabuleiro (20x20 quadradinhos)
const TOTAL_QUADRADOS = 20;
const TAMANHO_QUADRADO = canvas.width / TOTAL_QUADRADOS;
const TOTAL_RODADAS = 8;
const PONTOS_POR_ACERTO = 100;

// Estado do jogo
let cobrinha = [];
let direcaoAtual = "DIREITA";
let proximaDirecao = "DIREITA";
let comidas = []; // Guarda o número certo e dois errados
let contaAtual = { texto: "", resposta: 0, explicacao: "" };
let rodada = 1;
let pontos = 0;
let vidas = 3;
let jogoRodando = false;
let intervaloLoop = null;
let tempoInicio = 0;
let timerFeedback = null;

// --- COMUNICAÇÃO COM O PORTAL (Contrato obrigatório) ---
function avisarPortal(dados) {
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(dados, "*");
  }
}

function enviarAlturaParaPortal() {
  const altura = document.documentElement.scrollHeight;
  avisarPortal({ type: "vrgame:resize", height: altura });
}

window.addEventListener("load", () => {
  avisarPortal({ type: "vrgame:ready" });
  enviarAlturaParaPortal();
});

window.addEventListener("resize", enviarAlturaParaPortal);

window.addEventListener("message", (evento) => {
  const mensagem = evento.data;
  if (!mensagem || typeof mensagem !== "object") return;

  if (mensagem.type === "vrgame:theme") {
    const tema = mensagem.theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-tema", tema);
    desenharTela();
  }

  if (mensagem.type === "vrgame:fullscreen") {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }
});

// Botão manual de tema claro/escuro
botaoTema.addEventListener("click", () => {
  const temaAtual = document.documentElement.getAttribute("data-tema");
  const novoTema = temaAtual === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-tema", novoTema);
  desenharTela();
});

// --- GERADOR DE CONTAS (Dificuldade sobe a cada rodada) ---
function numeroAleatorio(minimo, maximo) {
  return Math.floor(Math.random() * (maximo - minimo + 1)) + minimo;
}

function gerarDesafio(numeroRodada) {
  let num1, num2, resposta, texto, explicacao;

  if (numeroRodada <= 2) {
    // Rodadas 1 e 2: Somas simples
    num1 = numeroAleatorio(6, 25);
    num2 = numeroAleatorio(5, 20);
    resposta = num1 + num2;
    texto = `${num1} + ${num2}`;
    explicacao = `${num1} + ${num2} é igual a ${resposta}.`;
  } else if (numeroRodada <= 4) {
    // Rodadas 3 e 4: Subtrações
    num1 = numeroAleatorio(20, 50);
    num2 = numeroAleatorio(5, 19);
    resposta = num1 - num2;
    texto = `${num1} - ${num2}`;
    explicacao = `${num1} tirando ${num2} sobra ${resposta}.`;
  } else if (numeroRodada <= 6) {
    // Rodadas 5 e 6: Multiplicações da tabuada
    num1 = numeroAleatorio(4, 12);
    num2 = numeroAleatorio(3, 9);
    resposta = num1 * num2;
    texto = `${num1} × ${num2}`;
    explicacao = `${num1} vezes ${num2} dá ${resposta}.`;
  } else {
    // Rodadas 7 e 8: Divisões exatas ou expressões rápidas
    if (numeroRodada === 7) {
      num2 = numeroAleatorio(3, 9);
      resposta = numeroAleatorio(4, 12);
      num1 = num2 * resposta;
      texto = `${num1} ÷ ${num2}`;
      explicacao = `${num1} dividido por ${num2} é ${resposta} (pois ${num2} × ${resposta} = ${num1}).`;
    } else {
      num1 = numeroAleatorio(3, 8);
      num2 = numeroAleatorio(2, 6);
      const num3 = numeroAleatorio(4, 15);
      resposta = num1 * num2 + num3;
      texto = `(${num1} × ${num2}) + ${num3}`;
      explicacao = `Primeiro multiplicamos: ${num1} × ${num2} = ${num1 * num2}, depois somamos ${num3}, dando ${resposta}.`;
    }
  }

  return { texto, resposta, explicacao };
}

// --- POSICIONAMENTO DAS COMIDAS ---
function posicaoOcupada(x, y) {
  const bateuNaCobra = cobrinha.some((parte) => parte.x === x && parte.y === y);
  const bateuEmComida = comidas.some((comida) => comida.x === x && comida.y === y);
  return bateuNaCobra || bateuEmComida;
}

function criarComidasParaRodada() {
  comidas = [];
  const respostaCerta = contaAtual.resposta;

  // Cria 2 respostas erradas parecidas com a certa para desafiar o jogador
  const opcoesErradas = new Set();
  while (opcoesErradas.size < 2) {
    const diferenca = numeroAleatorio(-6, 6);
    const candidato = respostaCerta + diferenca;
    if (candidato !== respostaCerta && candidato > 0) {
      opcoesErradas.add(candidato);
    }
  }

  const valores = [
    { valor: respostaCerta, correta: true },
    ...Array.from(opcoesErradas).map((valor) => ({ valor, correta: false }))
  ];

  // Sorteia posições livres no tabuleiro (longe das bordas extremas)
  valores.forEach((item) => {
    let x, y;
    let tentativas = 0;
    do {
      x = numeroAleatorio(1, TOTAL_QUADRADOS - 2);
      y = numeroAleatorio(1, TOTAL_QUADRADOS - 2);
      tentativas++;
    } while (posicaoOcupada(x, y) && tentativas < 100);

    comidas.push({ x, y, valor: item.valor, correta: item.correta });
  });
}

// --- CONTROLE DA PARTIDA ---
function iniciarJogo() {
  rodada = 1;
  pontos = 0;
  vidas = 3;
  tempoInicio = Date.now();
  jogoRodando = true;

  telaSobreposicao.classList.add("oculto");
  resumoFinal.classList.add("oculto");
  avisoFeedback.classList.add("oculto");

  reiniciarPosicaoCobrinha();
  prepararRodada();
  atualizarPlacar();

  // Velocidade aumenta levemente conforme a rodada avança
  iniciarLoop();
  enviarAlturaParaPortal();
}

function reiniciarPosicaoCobrinha() {
  cobrinha = [
    { x: 6, y: 10 },
    { x: 5, y: 10 },
    { x: 4, y: 10 }
  ];
  direcaoAtual = "DIREITA";
  proximaDirecao = "DIREITA";
}

function prepararRodada() {
  contaAtual = gerarDesafio(rodada);
  textoConta.textContent = contaAtual.texto;
  criarComidasParaRodada();
}

function iniciarLoop() {
  if (intervaloLoop) clearInterval(intervaloLoop);
  // Começa mais devagar (210ms) e acelera um pouco até 150ms
  const velocidade = Math.max(150, 215 - rodada * 8);
  intervaloLoop = setInterval(atualizarJogo, velocidade);
}

function mostrarFeedback(mensagem, tipo) {
  avisoFeedback.textContent = mensagem;
  avisoFeedback.className = `aviso-feedback ${tipo}`;
  if (timerFeedback) clearTimeout(timerFeedback);
  timerFeedback = setTimeout(() => {
    avisoFeedback.classList.add("oculto");
  }, 3200);
}

function atualizarPlacar() {
  textoRodada.textContent = `${rodada} / ${TOTAL_RODADAS}`;
  textoPontos.textContent = pontos;
  textoVidas.textContent = "❤️".repeat(Math.max(0, vidas)) || "💔";
}

function perderVida(motivo) {
  vidas--;
  atualizarPlacar();
  mostrarFeedback(motivo, "erro");

  if (vidas <= 0) {
    finalizarJogo(false);
  } else {
    reiniciarPosicaoCobrinha();
    criarComidasParaRodada();
  }
}

function atualizarJogo() {
  if (!jogoRodando) return;

  direcaoAtual = proximaDirecao;
  const cabeca = { ...cobrinha[0] };

  if (direcaoAtual === "CIMA") cabeca.y--;
  if (direcaoAtual === "BAIXO") cabeca.y++;
  if (direcaoAtual === "ESQUERDA") cabeca.x--;
  if (direcaoAtual === "DIREITA") cabeca.x++;

  // 1. Verifica se bateu na parede
  if (
    cabeca.x < 0 ||
    cabeca.x >= TOTAL_QUADRADOS ||
    cabeca.y < 0 ||
    cabeca.y >= TOTAL_QUADRADOS
  ) {
    perderVida(`Bateu na parede! A resposta de ${contaAtual.texto} era ${contaAtual.resposta}.`);
    desenharTela();
    return;
  }

  // 2. Verifica se bateu no próprio corpo
  if (cobrinha.some((parte) => parte.x === cabeca.x && parte.y === cabeca.y)) {
    perderVida(`Bateu no próprio corpo! Lembre-se: ${contaAtual.explicacao}`);
    desenharTela();
    return;
  }

  // Move a cobrinha
  cobrinha.unshift(cabeca);

  // 3. Verifica se comeu algum número
  const comidaEncontrada = comidas.find((c) => c.x === cabeca.x && c.y === cabeca.y);

  if (comidaEncontrada) {
    if (comidaEncontrada.correta) {
      pontos += PONTOS_POR_ACERTO;
      mostrarFeedback(`Acertou! ${contaAtual.explicacao}`, "acerto");

      if (rodada >= TOTAL_RODADAS) {
        atualizarPlacar();
        desenharTela();
        finalizarJogo(true);
        return;
      } else {
        rodada++;
        atualizarPlacar();
        prepararRodada();
        iniciarLoop();
      }
    } else {
      // Comeu o número errado: remove a cauda (não cresce) e tira vida
      cobrinha.pop();
      perderVida(
        `Ops! ${comidaEncontrada.valor} está errado. ${contaAtual.explicacao}`
      );
    }
  } else {
    // Não comeu nada neste passo, então remove a ponta da cauda
    cobrinha.pop();
  }

  desenharTela();
}

function finalizarJogo(venceu) {
  jogoRodando = false;
  clearInterval(intervaloLoop);

  const tempoTotalMs = Date.now() - tempoInicio;
  const pontuacaoMaxima = TOTAL_RODADAS * PONTOS_POR_ACERTO;

  tituloSobreposicao.textContent = venceu ? "Parabéns! Você venceu!" : "Fim de Jogo!";
  descricaoSobreposicao.textContent = venceu
    ? "Você resolveu todos os desafios do laboratório matemático!"
    : "Suas vidas acabaram, mas cada erro ajuda a treinar o cérebro. Tente de novo!";

  resumoFinal.innerHTML = `
    <strong>Pontuação final:</strong> ${pontos} de ${pontuacaoMaxima}<br>
    <strong>Rodadas concluídas:</strong> ${venceu ? TOTAL_RODADAS : rodada - 1} de ${TOTAL_RODADAS}
  `;
  resumoFinal.classList.remove("oculto");
  botaoIniciar.textContent = "Jogar Novamente";
  telaSobreposicao.classList.remove("oculto");

  // Envia o resultado final para o portal
  avisarPortal({
    type: "vrgame:finish",
    score: pontos,
    maxScore: pontuacaoMaxima,
    timeMs: tempoTotalMs,
    detail: { jogo: "cobra-matematica" }
  });
  enviarAlturaParaPortal();
}

// --- DESENHO NO CANVAS ---
function pegarCorCSS(nomeVariavel) {
  return getComputedStyle(document.documentElement).getPropertyValue(nomeVariavel).trim();
}

function desenharTela() {
  const corTabuleiro = pegarCorCSS("--cor-tabuleiro") || "#e2e8f0";
  const corGrade = pegarCorCSS("--cor-grade") || "#cbd5e1";
  const corCobra = pegarCorCSS("--cor-cobra") || "#16a34a";
  const corCabeca = pegarCorCSS("--cor-cobra-cabeca") || "#15803d";
  const corComida = pegarCorCSS("--cor-comida") || "#f59e0b";

  // Fundo
  contexto.fillStyle = corTabuleiro;
  contexto.fillRect(0, 0, canvas.width, canvas.height);

  // Linhas suaves da grade
  contexto.strokeStyle = corGrade;
  contexto.lineWidth = 1;
  for (let i = 0; i <= TOTAL_QUADRADOS; i++) {
    const pos = i * TAMANHO_QUADRADO;
    contexto.beginPath();
    contexto.moveTo(pos, 0);
    contexto.lineTo(pos, canvas.height);
    contexto.stroke();

    contexto.beginPath();
    contexto.moveTo(0, pos);
    contexto.lineTo(canvas.width, pos);
    contexto.stroke();
  }

  // Comidas com números
  comidas.forEach((comida) => {
    const centroX = comida.x * TAMANHO_QUADRADO + TAMANHO_QUADRADO / 2;
    const centroY = comida.y * TAMANHO_QUADRADO + TAMANHO_QUADRADO / 2;
    const raio = TAMANHO_QUADRADO * 0.46;

    contexto.fillStyle = corComida;
    contexto.beginPath();
    contexto.arc(centroX, centroY, raio, 0, Math.PI * 2);
    contexto.fill();

    contexto.fillStyle = "#ffffff";
    contexto.font = "bold 12px system-ui, sans-serif";
    contexto.textAlign = "center";
    contexto.textBaseline = "middle";
    contexto.fillText(comida.valor, centroX, centroY);
  });

  // Cobrinha
  cobrinha.forEach((parte, indice) => {
    contexto.fillStyle = indice === 0 ? corCabeca : corCobra;
    contexto.fillRect(
      parte.x * TAMANHO_QUADRADO + 1,
      parte.y * TAMANHO_QUADRADO + 1,
      TAMANHO_QUADRADO - 2,
      TAMANHO_QUADRADO - 2
    );
  });
}

// --- CONTROLES DE TECLADO E CELULAR ---
function mudarDirecao(novaDirecao) {
  if (!jogoRodando) return;
  if (novaDirecao === "CIMA" && direcaoAtual !== "BAIXO") proximaDirecao = "CIMA";
  if (novaDirecao === "BAIXO" && direcaoAtual !== "CIMA") proximaDirecao = "BAIXO";
  if (novaDirecao === "ESQUERDA" && direcaoAtual !== "DIREITA") proximaDirecao = "ESQUERDA";
  if (novaDirecao === "DIREITA" && direcaoAtual !== "ESQUERDA") proximaDirecao = "DIREITA";
}

document.addEventListener("keydown", (evento) => {
  const teclas = {
    ArrowUp: "CIMA",
    w: "CIMA",
    W: "CIMA",
    ArrowDown: "BAIXO",
    s: "BAIXO",
    S: "BAIXO",
    ArrowLeft: "ESQUERDA",
    a: "ESQUERDA",
    A: "ESQUERDA",
    ArrowRight: "DIREITA",
    d: "DIREITA",
    D: "DIREITA"
  };

  if (teclas[evento.key]) {
    evento.preventDefault();
    mudarDirecao(teclas[evento.key]);
  }
});

botoesDirecao.forEach((botao) => {
  botao.addEventListener("click", () => {
    mudarDirecao(botao.getAttribute("data-direcao"));
  });
});

botaoIniciar.addEventListener("click", iniciarJogo);

// Desenha o tabuleiro vazio ao abrir a página
desenharTela();