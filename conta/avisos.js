/**
 * O sino do cabeçalho (#sino) de tinpet/, adocao/, chat/ e perfil/: conta os
 * avisos e os mostra em uma janela, em tempo real. Por enquanto são as fotos não
 * aprovadas, que se fecham aqui, e as transferências recebidas, que se
 * respondem no Perfil. O botão e o CSS dele ficam em cada página.
 */
import { ouvirAvisosFotos, fecharAvisoFoto, ouvirTransferencias, toast } from '/conta/conta.js?v=19';

const CSS = `
  .dlg-avisos {
    margin: auto; border: 0; border-radius: 20px; padding: 24px; color: var(--ink);
    width: min(480px, calc(100vw - 32px)); box-shadow: 0 20px 60px rgba(26, 26, 46, 0.25);
  }
  .dlg-avisos::backdrop { background: rgba(26, 26, 46, 0.45); }
  /* Como o topo do filtro de tinpet/ e adocao/ */
  .dlg-avisos .topo-avisos { display: flex; align-items: center; justify-content: space-between; margin: -10px -10px 8px 0; }
  .dlg-avisos .topo-avisos h2 { margin: 0; font-size: 18px; color: var(--ink); }
  .dlg-avisos .topo-avisos button { flex: none; width: 44px; height: 44px; border: 0; border-radius: 12px; background: none; color: var(--brand); font-size: 26px; line-height: 1; cursor: pointer; }
  .dlg-avisos > p { font-size: 14px; color: var(--text); line-height: 1.55; }
  .dlg-avisos ul { list-style: none; display: grid; gap: 10px; max-height: 60vh; overflow-y: auto; }
  .dlg-avisos [hidden] { display: none !important; }
  .dlg-avisos li { display: flex; align-items: center; background: var(--brand-light); border-radius: 12px; }
  .dlg-avisos li a { flex: 1; min-width: 0; padding: 14px 4px 14px 16px; font-size: 14px; line-height: 1.5; color: var(--ink); text-decoration: none; overflow-wrap: anywhere; }
  .dlg-avisos li a:last-child { padding-right: 16px; }
  .dlg-avisos li a strong { display: block; margin-top: 2px; font-weight: 600; color: var(--brand); }
  .dlg-avisos li button { flex: none; width: 44px; height: 44px; margin-right: 4px; border: 0; border-radius: 10px; background: none; color: var(--brand); cursor: pointer; display: flex; align-items: center; justify-content: center; }
  .dlg-avisos li svg { width: 14px; height: 14px; }
  .dlg-avisos :is(a, button):focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; border-radius: 10px; }
  @media (hover: hover) { .dlg-avisos li a:hover { text-decoration: underline; } .dlg-avisos li button:hover { background: rgba(92, 38, 255, .1); } .dlg-avisos .topo-avisos button:hover { background: var(--brand-light); } }
`;

const sino = document.getElementById('sino');
const numero = sino.querySelector('b');
const dlg = document.createElement('dialog');
dlg.className = 'dlg-avisos';
dlg.setAttribute('aria-labelledby', 'titulo-avisos');
dlg.innerHTML = '<div class="topo-avisos"><h2 id="titulo-avisos">Avisos</h2><button type="button" aria-label="Fechar" autofocus>×</button></div><p></p><ul></ul>';
const estilo = document.createElement('style');
estilo.textContent = CSS;
document.head.appendChild(estilo);
document.body.appendChild(dlg);
const [mensagem, lista, btnFechar] = ['p', 'ul', '.topo-avisos button'].map((s) => dlg.querySelector(s));

let encerrar = [];
let fotos = null;          // null enquanto não chega a resposta
let transferencias = null;
let falhou = false;

/** Com `id` é uma foto não aprovada; sem, uma transferência, que não se fecha aqui. */
function item(a) {
  const li = document.createElement('li');
  const link = document.createElement('a');
  link.textContent = a.texto;
  li.appendChild(link);
  if (a.id) {
    link.href = `/perfil/pet/?id=${encodeURIComponent(a.petId)}`;
    const x = document.createElement('button');
    x.type = 'button';
    x.setAttribute('aria-label', 'Fechar aviso');
    x.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M3 3l18 18M21 3L3 21"/></svg>';
    x.addEventListener('click', () => {
      btnFechar.focus();
      fecharAvisoFoto(a.id).catch((e) => { console.error(e); toast('Não foi possível fechar o aviso. Tente novamente.'); });
    });
    li.appendChild(x);
  } else {
    link.href = '/perfil/#transferencias';
    const responder = document.createElement('strong');
    responder.textContent = 'Responder no Perfil';
    link.appendChild(responder);
    link.addEventListener('click', (e) => {
      const secao = document.getElementById('recebidas');
      if (!secao) return;
      e.preventDefault(); // já está no Perfil
      dlg.close();
      secao.scrollIntoView({ block: 'center' });
    });
  }
  return li;
}

function desenhar() {
  const avisos = [
    ...(fotos || []),
    ...(transferencias || []).map((t) => ({
      quando: t.quando, texto: `${t.doadorNome || 'Alguém'} quer te transferir ${t.nomePet || 'um pet'}.`,
    })),
  ].sort((a, b) => (b.quando || 0) - (a.quando || 0));
  const n = avisos.length;
  numero.textContent = n > 9 ? '9+' : n;
  numero.hidden = !n;
  sino.setAttribute('aria-label', n ? `Avisos (${n})` : 'Avisos');
  const rolagem = lista.scrollTop;
  lista.replaceChildren(...avisos.map(item));
  lista.scrollTop = rolagem;
  lista.hidden = !n;
  mensagem.hidden = n > 0;
  if (falhou) mensagem.textContent = 'Não foi possível carregar os avisos. Recarregue a página.';
  else mensagem.textContent = fotos && transferencias ? 'Nenhum aviso por enquanto.' : 'Carregando…';
}

/** Passa a mostrar os avisos do usuário; sem `uid`, para. */
export function ligarSino(uid) {
  encerrar.forEach((f) => f());
  encerrar = [];
  fotos = transferencias = null;
  falhou = false;
  const erro = (e) => { console.error('Avisos', e); falhou = true; desenhar(); };
  if (uid) {
    encerrar = [
      ouvirAvisosFotos(uid, (l) => { fotos = l; desenhar(); }, erro),
      ouvirTransferencias(uid, 'recebedorId', (l) => { transferencias = l; desenhar(); }, erro),
    ];
  }
  desenhar();
}

sino.addEventListener('click', () => dlg.showModal());
btnFechar.addEventListener('click', () => dlg.close());
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
dlg.addEventListener('close', () => {
  // toast() vai para dentro da janela aberta: volta com ela fechada
  const t = dlg.querySelector('#toast');
  if (t) document.body.appendChild(t);
});
desenhar();
