// Componentes usados por mais de uma página da conta: a escolha do
// enquadramento de uma foto e os campos de texto com sugestões.
// Não importa o conta.js: quem usa passa o que for preciso.

// ─── Enquadramento da foto (CropSelectorActivity do app) ─────────────────
const LADO_MAX = 1600;
const CSS = `
.nova-foto { margin: auto; border: 0; border-radius: 20px; padding: 22px; width: 520px; max-width: calc(100vw - 24px); max-height: calc(100dvh - 24px); }
.nova-foto::backdrop { background: rgba(26, 26, 46, 0.6); }
.nova-foto h2 { font-size: 18px; color: var(--ink); margin-bottom: 4px; }
.nova-foto p { font-size: 14px; line-height: 1.5; color: var(--text); }
.corte-fundo { display: flex; justify-content: center; margin: 14px 0; background: #14141f; border-radius: 12px; overflow: hidden; }
.corte { position: relative; overflow: hidden; line-height: 0; touch-action: none; user-select: none; -webkit-user-select: none; }
.corte img { display: block; max-width: 100%; max-height: min(56vh, 460px); -webkit-user-drag: none; -webkit-touch-callout: none; }
.corte-quadro { position: absolute; border: 2px solid #fff; box-shadow: 0 0 0 4000px rgba(10, 10, 20, .55); cursor: move; }
.corte-quadro:focus-visible { outline: 3px solid var(--brand); }
.corte-quadro i { position: absolute; width: 36px; height: 36px; }
.corte-quadro i::after { content: ""; position: absolute; width: 14px; height: 14px; border-radius: 4px; background: var(--brand); border: 2px solid #fff; inset: 9px; }
.corte-quadro [data-canto="no"] { left: -18px; top: -18px; cursor: nwse-resize; }
.corte-quadro [data-canto="ne"] { right: -18px; top: -18px; cursor: nesw-resize; }
.corte-quadro [data-canto="so"] { left: -18px; bottom: -18px; cursor: nesw-resize; }
.corte-quadro [data-canto="se"] { right: -18px; bottom: -18px; cursor: nwse-resize; }
.nova-foto.enviando .corte { pointer-events: none; }
.nova-foto .erro-envio { background: #fdecea; color: #b71c1c; border-radius: 10px; padding: 10px 14px; margin-bottom: 14px; }
.nova-foto-botoes { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
.nova-foto-botoes button {
  height: 44px; padding: 0 18px; border: 0; border-radius: 10px; cursor: pointer;
  font: inherit; font-size: 14px; font-weight: 600; background: none; color: var(--brand);
  display: flex; align-items: center; justify-content: center; gap: 8px;
}
.nova-foto-botoes button:hover { background: var(--brand-light); }
.nova-foto-botoes #foto-enviar { background: var(--brand); color: #fff; }
.nova-foto-botoes #foto-enviar:hover { background: var(--brand-dark); }
.nova-foto-botoes button:disabled { opacity: .55; cursor: default; }
.nova-foto.enviando #foto-enviar { opacity: 1; }
.nova-foto.enviando #foto-enviar::before {
  content: ""; width: 16px; height: 16px; border: 2px solid rgba(255,255,255,.4); border-top-color: #fff;
  border-radius: 50%; animation: girar .8s linear infinite;
}
@media (max-width: 560px) {
  .nova-foto { padding: 16px; }
  .nova-foto-botoes button { flex: 1 1 auto; }
  .nova-foto-botoes #foto-enviar { flex-basis: 100%; order: -1; }
}
@keyframes girar { to { transform: rotate(360deg); } }
`;
const HTML = `
<input type="file" id="arquivo-foto" accept="image/*" hidden/>
<dialog class="nova-foto" id="nova-foto" aria-labelledby="nova-foto-titulo">
  <h2 id="nova-foto-titulo"></h2>
  <p>Escolha o enquadramento da miniatura. A foto inteira aparece ao ampliar.</p>
  <div class="corte-fundo">
    <div class="corte" id="corte">
      <img id="corte-img" alt="Foto escolhida"/>
      <div class="corte-quadro" id="corte-quadro" tabindex="0" role="group" aria-label="Enquadramento: setas movem, mais e menos mudam o tamanho">
        <i data-canto="no"></i><i data-canto="ne"></i><i data-canto="so"></i><i data-canto="se"></i>
      </div>
    </div>
  </div>
  <p class="erro-envio" id="foto-erro" role="alert" hidden></p>
  <div class="nova-foto-botoes">
    <button type="button" id="foto-cancelar">Cancelar</button>
    <button type="button" id="foto-trocar">Escolher outra</button>
    <button type="button" id="foto-enviar"></button>
  </div>
</dialog>
`;

function carregarImagem(url) {
  return new Promise((ok, falha) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => falha(new Error('Falha ao abrir a imagem'));
    img.src = url;
  });
}

/**
 * Cria a janela de escolha de foto (uma por página) e devolve a função que a
 * abre pedindo um arquivo ({ camera: true } abre a câmera no celular). `aoConfirmar(jpeg, recorte)` recebe o Blob e as
 * frações { x, y, tamanho }; devolvendo um texto, a foto foi recusada por esse
 * motivo; lançando um Error, a mensagem aparece e dá para tentar de novo.
 */
export function criarEnquadrador({ titulo, textoBotao, textoOcupado, aoConfirmar, aoErro }) {
  const estilo = document.createElement('style');
  estilo.textContent = CSS;
  document.head.append(estilo);
  document.body.insertAdjacentHTML('beforeend', HTML);
  const $ = (id) => document.getElementById(id);
  $('nova-foto-titulo').textContent = titulo;
  $('foto-enviar').textContent = textoBotao;

  // O quadro é guardado em pixels da imagem; o que se grava são frações, como no app.
  const quadro = { x: 0, y: 0, lado: 0 };
  let urlEscolhida = '';
  let enviando = false;
  const limitar = (v, min, max) => Math.max(min, Math.min(v, max));

  $('arquivo-foto').addEventListener('change', async (e) => {
    const arquivo = e.target.files[0];
    e.target.value = '';   // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    const url = URL.createObjectURL(arquivo);
    try { await carregarImagem(url); } catch {
      URL.revokeObjectURL(url);
      aoErro('Não foi possível abrir esta imagem. Use uma foto JPG, PNG ou WebP.');
      return;
    }
    if (urlEscolhida) URL.revokeObjectURL(urlEscolhida);
    urlEscolhida = url;
    const img = $('corte-img');
    img.src = url;
    await img.decode().catch(() => {});
    const w = img.naturalWidth, h = img.naturalHeight;
    quadro.lado = Math.min(w, h) * 0.85;   // tamanho inicial do CropOverlayView
    quadro.x = (w - quadro.lado) / 2;
    quadro.y = (h - quadro.lado) / 2;
    desenharQuadro();
    $('foto-erro').hidden = true;
    $('foto-enviar').disabled = false;
    if (!$('nova-foto').open) $('nova-foto').showModal();
    $('corte-quadro').focus({ focusVisible: false });
  });

  function desenharQuadro() {
    const { naturalWidth: w, naturalHeight: h } = $('corte-img');
    Object.assign($('corte-quadro').style, {
      left: `${(quadro.x / w) * 100}%`, top: `${(quadro.y / h) * 100}%`,
      width: `${(quadro.lado / w) * 100}%`, height: `${(quadro.lado / h) * 100}%`,
    });
  }
  /** Menor lado permitido: 80 px na tela (MIN_CROP_DP), em pixels da imagem. */
  function ladoMinimo() {
    const img = $('corte-img');
    return Math.min((80 * img.naturalWidth) / (img.clientWidth || 1), img.naturalWidth, img.naturalHeight);
  }

  let arrasto = null;
  $('corte-quadro').addEventListener('pointerdown', (e) => {
    if (enviando || arrasto) return;
    $('corte-quadro').setPointerCapture(e.pointerId);
    arrasto = { id: e.pointerId, px: e.clientX, py: e.clientY, canto: e.target.dataset.canto || '', ...quadro };
  });
  $('corte-quadro').addEventListener('pointermove', (e) => {
    if (!arrasto || e.pointerId !== arrasto.id) return;
    const img = $('corte-img');
    const { naturalWidth: w, naturalHeight: h } = img;
    const escala = w / img.clientWidth;
    const dx = (e.clientX - arrasto.px) * escala, dy = (e.clientY - arrasto.py) * escala;
    const { canto, x, y, lado } = arrasto;
    if (!canto) {
      quadro.x = limitar(x + dx, 0, w - lado);
      quadro.y = limitar(y + dy, 0, h - lado);
    } else {
      // O canto oposto fica parado
      const oeste = canto[1] === 'o', norte = canto[0] === 'n';
      const cresce = ((oeste ? -dx : dx) + (norte ? -dy : dy)) / 2;
      const max = Math.min(oeste ? x + lado : w - x, norte ? y + lado : h - y);
      quadro.lado = limitar(lado + cresce, Math.min(ladoMinimo(), max), max);
      quadro.x = oeste ? x + lado - quadro.lado : x;
      quadro.y = norte ? y + lado - quadro.lado : y;
    }
    desenharQuadro();
  });
  for (const fim of ['pointerup', 'pointercancel']) {
    $('corte-quadro').addEventListener(fim, (e) => { if (arrasto && e.pointerId === arrasto.id) arrasto = null; });
  }
  $('corte-quadro').addEventListener('keydown', (e) => {
    if (enviando) return;
    const { naturalWidth: w, naturalHeight: h } = $('corte-img');
    const passo = Math.min(w, h) * 0.02;
    const mover = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] }[e.key];
    const muda = { '+': passo, '=': passo, '-': -passo }[e.key];
    if (!mover && !muda) return;
    e.preventDefault();
    if (muda) quadro.lado = limitar(quadro.lado + muda, ladoMinimo(), Math.min(w, h));
    quadro.x = limitar(quadro.x + (mover ? mover[0] : 0), 0, w - quadro.lado);
    quadro.y = limitar(quadro.y + (mover ? mover[1] : 0), 0, h - quadro.lado);
    desenharQuadro();
  });

  /** Regrava a foto em JPEG de até 1600 px, o que também descarta a localização (EXIF). */
  function prepararFoto() {
    const canvas = document.createElement('canvas');
    const img = $('corte-img');
    const escala = Math.min(1, LADO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * escala));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * escala));
    const g = canvas.getContext('2d');
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    g.globalCompositeOperation = 'destination-over';   // fundo branco atrás de PNG transparente
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    return new Promise((ok, falha) => canvas.toBlob(
      (b) => b ? ok(b) : falha(new Error('Não foi possível preparar a foto. Tente outra imagem.')), 'image/jpeg', 0.88));
  }
  function marcarEnviando(sim) {
    enviando = sim;
    $('nova-foto').classList.toggle('enviando', sim);
    for (const id of ['foto-cancelar', 'foto-trocar', 'foto-enviar']) $(id).disabled = sim;
    $('foto-enviar').textContent = sim ? textoOcupado : textoBotao;
  }
  function erroEnvio(texto) { $('foto-erro').textContent = texto; $('foto-erro').hidden = false; }

  $('foto-enviar').addEventListener('click', async () => {
    if (enviando) return;
    marcarEnviando(true);
    $('foto-erro').hidden = true;
    let bloqueada = false;
    try {
      const { naturalWidth: w, naturalHeight: h } = $('corte-img');
      const motivo = await aoConfirmar(await prepararFoto(),
        { x: quadro.x / w, y: quadro.y / h, tamanho: quadro.lado / Math.min(w, h) });
      if (motivo) {
        bloqueada = true;
        erroEnvio(motivo);
      } else {
        $('nova-foto').close();
      }
    } catch (e) {
      erroEnvio(e.message);
    } finally {
      marcarEnviando(false);
      $('foto-enviar').disabled = bloqueada;   // reprovada: só com outra imagem
    }
  });
  $('foto-trocar').addEventListener('click', () => $('arquivo-foto').click());
  $('foto-cancelar').addEventListener('click', () => $('nova-foto').close());
  $('nova-foto').addEventListener('cancel', (e) => { if (e.target === $('nova-foto') && enviando) e.preventDefault(); });
  $('nova-foto').addEventListener('close', () => {
    $('corte-img').removeAttribute('src');
    if (urlEscolhida) URL.revokeObjectURL(urlEscolhida);
    urlEscolhida = '';
  });
  window.addEventListener('beforeunload', (e) => { if (enviando) e.preventDefault(); });

  return ({ camera = false } = {}) => {
    if (camera) $('arquivo-foto').setAttribute('capture', 'user'); else $('arquivo-foto').removeAttribute('capture');
    $('arquivo-foto').click();
  };
}

// ─── Campo com sugestões ─────────────────────────────────────────────────
/** `buscar(texto)` devolve [{ rotulo, detalhe, valor }]; `escolher(item)` preenche o campo. */
export function comSugestoes(input, { minimo, espera, buscar, escolher, semResultado, aoFalhar }) {
  const ul = document.createElement('ul');
  ul.className = 'sugestoes'; ul.id = `${input.id}-lista`; ul.hidden = true;
  ul.setAttribute('role', 'listbox');
  ul.setAttribute('aria-label', 'Sugestões');
  input.after(ul);
  let itens = [], ativo = -1, pedido = 0, timer = 0;
  const fechar = () => { pedido++; clearTimeout(timer); ul.hidden = true; ativo = -1; itens = []; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const pegar = (i) => { const it = itens[i]; fechar(); if (it) escolher(it); };
  const destacar = (i) => {
    ativo = i;
    [...ul.children].forEach((li, k) => { li.setAttribute('aria-selected', String(k === i)); if (k === i) li.scrollIntoView({ block: 'nearest' }); });
    input.setAttribute('aria-activedescendant', `${ul.id}-${i}`);
  };
  async function atualizar() {
    const meu = ++pedido;
    let achados;
    try { achados = await buscar(input.value.trim()); } catch (e) { console.error(e); if (meu === pedido) { fechar(); aoFalhar?.(); } return; }
    if (meu !== pedido || document.activeElement !== input) return;
    itens = achados; ativo = -1;
    if (!itens.length && !semResultado) { fechar(); return; }
    ul.replaceChildren(...itens.map((it, i) => {
      const li = document.createElement('li');
      li.id = `${ul.id}-${i}`; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false');
      li.textContent = it.rotulo;
      if (it.detalhe) { const s = document.createElement('small'); s.textContent = it.detalhe; li.append(s); }
      li.addEventListener('click', () => pegar(i));
      return li;
    }));
    if (!itens.length) { const li = document.createElement('li'); li.className = 'nada'; li.textContent = semResultado; ul.append(li); }
    ul.hidden = false; input.setAttribute('aria-expanded', 'true');
  }
  ul.addEventListener('pointerdown', (e) => e.preventDefault());   // não tira o foco do campo
  ul.addEventListener('mousedown', (e) => e.preventDefault());
  input.addEventListener('input', () => {
    fechar();
    if (input.value.trim().length >= minimo) timer = setTimeout(atualizar, espera);
  });
  input.addEventListener('blur', fechar);
  input.addEventListener('keydown', (e) => {
    if (ul.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); fechar(); }
    if (!itens.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); destacar((ativo + 1) % itens.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); destacar((ativo <= 0 ? itens.length : ativo) - 1); }
    if (e.key === 'Enter' && ativo >= 0) { e.preventDefault(); pegar(ativo); }
  });
}
