// Login e cadastro do site — lógica compartilhada por /entrar/ e /cadastro/.
//
// Espelha as regras do app Android (LoginActivity, CadastroUsuarioActivity,
// LoginThrottleHelper e CadastroGuardHelper no repositório tinpety_app):
// mesmo projeto Firebase, mesmos campos gravados em usuarios/{uid}, mesmas
// validações e mensagens. Ao mudar uma regra lá, mude aqui também.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, sendEmailVerification, signInWithPopup, GoogleAuthProvider,
  linkWithCredential, EmailAuthProvider, reauthenticateWithCredential, updatePassword, signOut, deleteUser, connectAuthEmulator,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, serverTimestamp, deleteField,
  collection, query, where, getDocs, writeBatch, onSnapshot, deleteDoc, documentId, limit, limitToLast, orderBy,
  startAfter, arrayUnion, arrayRemove, runTransaction, connectFirestoreEmulator,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app-check.js';

// ─── Configuração ────────────────────────────────────────────────────────
// App Web do projeto yoshilove-4d5b8. Copie os valores do Console do
// Firebase → Configurações do projeto → Seus apps → app Web. Não são
// segredos: o Firebase foi feito para expor estes valores no navegador.
const firebaseConfig = {
  apiKey: 'AIzaSyDKpywkw0b9r-cI3QqMTe5n-n7Lc1p44QM',
  authDomain: 'yoshilove-4d5b8.firebaseapp.com',
  projectId: 'yoshilove-4d5b8',
  storageBucket: 'yoshilove-4d5b8.appspot.com',
  messagingSenderId: '466283720945',
  appId: '1:466283720945:web:efd3981872e8e45a29f950',
};
// O measurementId (Google Analytics) foi deixado de fora de propósito: o
// Analytics grava cookies de rastreamento, o que exigiria aviso de cookies
// e menção na Política de Privacidade (LGPD).

// Chave do site do reCAPTCHA Enterprise para o App Check. Só é necessária se
// o App Check estiver sendo exigido no Auth ou no Firestore. Vazia = desligado.
const APP_CHECK_SITE_KEY = '';

/** Versão dos Termos de Uso aceita no cadastro (AvisoTermos.VERSAO_ATUAL no app). */
const TERMO_VERSAO = '1.0';
const PLATAFORMA = 'Web';
const VERSAO_SITE = 'site';

export const SENHA_MIN = 6;
export const NOME_MIN = 2;

export const configurado = Boolean(firebaseConfig.apiKey && firebaseConfig.appId);

let auth = null;
let db = null;
let emulador = false;

if (configurado) {
  const app = initializeApp(firebaseConfig);
  if (APP_CHECK_SITE_KEY) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  }
  auth = getAuth(app);
  auth.languageCode = 'pt-BR';
  db = getFirestore(app);

  // Testes locais com o Firebase Emulator: http://localhost:8000/entrar/?emulador
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  // (o modo fica guardado na aba, para valer também nas páginas seguintes)
  if (local && new URLSearchParams(location.search).has('emulador')) sessionStorage.setItem('tinpety_emulador', '1');
  if (local && sessionStorage.getItem('tinpety_emulador')) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    emulador = true;
  }
}

// ─── Mensagens (as mesmas do strings.xml do app) ─────────────────────────
export const MSG = {
  emailObrigatorio: 'Email é obrigatório',
  emailInvalido: 'Email inválido',
  emailDescartavel: 'Use um e-mail permanente. E-mails temporários não são aceitos.',
  emailExistente: 'Este email já está em uso',
  senhaObrigatoria: 'Senha é obrigatória',
  senhaCurta: `Senha deve ter pelo menos ${SENHA_MIN} caracteres`,
  senhaFraca: `A senha deve ter no mínimo ${SENHA_MIN} caracteres`,
  credenciaisInvalidas: 'E-mail ou senha incorretos.',
  confirmacaoObrigatoria: 'Confirmação de senha é obrigatória',
  senhasDiferentes: 'Senhas não coincidem',
  nomeObrigatorio: `Nome é obrigatório e deve ter pelo menos ${NOME_MIN} caracteres`,
  nomeCurto: `Nome deve ter pelo menos ${NOME_MIN} caracteres`,
  aceitarTermos: 'Você deve aceitar os termos de uso',
  muitasTentativas: 'Muitas tentativas malsucedidas. Aguarde alguns minutos e tente novamente.',
  erroRede: 'Problemas com a conexão',
  contaNaoEncontrada: 'Conta não encontrada. Faça um novo cadastro.',
  contaSuspensa: 'Esta conta foi suspensa. Fale com suporte@tinpety.com.',
  erroInesperado: 'Ocorreu um erro inesperado. Tente novamente.',
  popupBloqueado: 'O navegador bloqueou a janela do Google. Permita pop-ups para tinpety.com e tente de novo.',
  indisponivel: 'O acesso pelo site ainda não foi ativado. Enquanto isso, use o app.',
};

// ─── Validação ───────────────────────────────────────────────────────────
// Equivalente prático ao Patterns.EMAIL_ADDRESS do Android.
const EMAIL_RE = /^[A-Za-z0-9+._%'-]{1,256}@[A-Za-z0-9][A-Za-z0-9-]{0,64}(\.[A-Za-z0-9][A-Za-z0-9-]{0,25})+$/;
export const emailValido = (email) => EMAIL_RE.test(email);

/** Domínios de e-mail temporário (CadastroGuardHelper.DOMINIOS_DESCARTAVEIS). */
const DOMINIOS_DESCARTAVEIS = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.info', 'sharklasers.com',
  '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'tempmail.net',
  'throwawaymail.com', 'yopmail.com', 'yopmail.fr', 'getnada.com',
  'trashmail.com', 'dispostable.com', 'maildrop.cc', 'fakeinbox.com',
  'mytemp.email', 'emailondeck.com', 'moakt.com', 'tempr.email',
  'spamgourmet.com', 'mailnesia.com', 'inboxbear.com', 'tempmailo.com',
]);
export function emailDescartavel(email) {
  const at = email.lastIndexOf('@');
  if (at < 0 || at === email.length - 1) return false;
  return DOMINIOS_DESCARTAVEIS.has(email.slice(at + 1).trim().toLowerCase());
}

// ─── Proteção contra força bruta (LoginThrottleHelper) ───────────────────
// 5 falhas → 30 s · 7 → 5 min · 10 → 30 min. Por e-mail, zera no sucesso
// e após 1 hora sem tentativas. Barreira do navegador; o Firebase Auth tem
// o próprio limite no servidor.
const THROTTLE_KEY = 'tinpety_login_throttle';
const lerJSON = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
const gravarJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* modo privado */ } };
const chaveEmail = (email) => email.trim().toLowerCase();

export function bloqueioRestante(email) {
  const r = lerJSON(THROTTLE_KEY)[chaveEmail(email)];
  return r && r.ate > Date.now() ? r.ate - Date.now() : 0;
}
export function registrarFalha(email) {
  const todos = lerJSON(THROTTLE_KEY);
  const k = chaveEmail(email);
  const agora = Date.now();
  const r = todos[k] || {};
  const falhas = (agora - (r.ultima || 0) > 60 * 60 * 1000 ? 0 : (r.falhas || 0)) + 1;
  let bloqueio = 0;
  if (falhas >= 10) bloqueio = 30 * 60 * 1000;
  else if (falhas >= 7) bloqueio = 5 * 60 * 1000;
  else if (falhas >= 5) bloqueio = 30 * 1000;
  todos[k] = { falhas, ultima: agora, ate: bloqueio ? agora + bloqueio : (r.ate || 0) };
  gravarJSON(THROTTLE_KEY, todos);
}
export function registrarSucesso(email) {
  const todos = lerJSON(THROTTLE_KEY);
  delete todos[chaveEmail(email)];
  gravarJSON(THROTTLE_KEY, todos);
}
export function formatarEspera(ms) {
  const seg = Math.max(1, Math.floor(ms / 1000));
  if (seg < 60) return seg === 1 ? '1 segundo' : `${seg} segundos`;
  const min = Math.ceil(seg / 60);
  return min === 1 ? '1 minuto' : `${min} minutos`;
}

// ─── Limite de cadastros por navegador (CadastroGuardHelper) ─────────────
// No máximo 3 contas em 24 h e 1 minuto entre duas.
const GUARD_KEY = 'tinpety_cadastro_guard';
export function motivoBloqueioCadastro() {
  const g = lerJSON(GUARD_KEY);
  const agora = Date.now();
  if (g.ultimo && agora - g.ultimo < 60 * 1000) {
    const faltam = Math.max(1, Math.floor((60 * 1000 - (agora - g.ultimo)) / 1000));
    return `Aguarde ${faltam} segundos para criar outra conta.`;
  }
  if (agora - (g.inicio || 0) > 24 * 60 * 60 * 1000) return null;
  if ((g.count || 0) >= 3) return 'Limite de contas criadas neste dispositivo atingido. Tente novamente mais tarde.';
  return null;
}
function registrarCadastro() {
  const g = lerJSON(GUARD_KEY);
  const agora = Date.now();
  let { inicio = 0, count = 0 } = g;
  if (agora - inicio > 24 * 60 * 60 * 1000) { inicio = agora; count = 0; }
  gravarJSON(GUARD_KEY, { inicio, count: count + 1, ultimo: agora });
}

// ─── Interface: aviso, diálogo e carregamento ────────────────────────────
export function toast(texto, tipo = 'erro') {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  // Com um diálogo aberto, o aviso precisa ficar dentro dele para não sumir
  // atrás do escurecimento (o diálogo fica numa camada acima da página).
  const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
  if (el.parentElement !== host) host.appendChild(el);
  el.textContent = texto;
  el.className = `toast toast-${tipo} visivel`;
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('visivel'), 4500);
}

/**
 * Diálogo modal (equivalente ao AlertDialog). Resolve com o id do botão
 * clicado, ou null se for fechado. `conteudo` é um nó opcional (campos);
 * `validar(id)` pode impedir o fechamento devolvendo false.
 */
export function dialogo({ titulo, mensagem, conteudo, botoes, validar, fechavel = true }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'dlg';
    const h = document.createElement('h2');
    h.textContent = titulo;
    dlg.appendChild(h);
    if (mensagem) {
      for (const par of mensagem.split('\n\n')) {
        const p = document.createElement('p');
        p.textContent = par;
        dlg.appendChild(p);
      }
    }
    if (conteudo) dlg.appendChild(conteudo);
    const barra = document.createElement('div');
    barra.className = 'dlg-botoes';
    for (const b of botoes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = b.texto;
      btn.className = b.principal ? 'btn btn-primario' : 'btn btn-texto';
      btn.addEventListener('click', async () => {
        if (validar && (await validar(b.id)) === false) return;
        dlg.close(b.id);
      });
      barra.appendChild(btn);
    }
    dlg.appendChild(barra);
    dlg.addEventListener('cancel', (e) => { if (!fechavel) e.preventDefault(); });
    dlg.addEventListener('close', () => {
      const t = dlg.querySelector('#toast');
      if (t) document.body.appendChild(t);
      resolve(dlg.returnValue || null);
      dlg.remove();
    });
    document.body.appendChild(dlg);
    dlg.showModal();
    const primeiroCampo = dlg.querySelector('input');
    if (primeiroCampo) primeiroCampo.focus();
  });
}

/** Liga/desliga o estado "carregando" de um formulário (girar = spinner no botão principal). */
export function carregando(form, sim, { girar = true } = {}) {
  form.classList.toggle('carregando', sim && girar);
  for (const el of form.querySelectorAll('input, button')) el.disabled = sim;
}

/** Mostra ou limpa o erro de um campo (equivalente ao TextInputLayout.setError). */
export function erroCampo(input, texto) {
  const campo = input.closest('.campo');
  const msg = campo.querySelector('.campo-erro');
  campo.classList.toggle('com-erro', Boolean(texto));
  input.setAttribute('aria-invalid', texto ? 'true' : 'false');
  msg.textContent = texto || '';
}

/** Some com o erro assim que o usuário volta a digitar. */
export function limparErroAoDigitar(...inputs) {
  for (const i of inputs) i.addEventListener('input', () => erroCampo(i, null));
}

/** Botões de mostrar/ocultar senha. */
export function ativarOlhoSenha(raiz = document) {
  for (const btn of raiz.querySelectorAll('.olho')) {
    btn.addEventListener('click', () => {
      const input = btn.parentElement.querySelector('input');
      const mostrar = input.type === 'password';
      input.type = mostrar ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(mostrar));
      btn.setAttribute('aria-label', mostrar ? 'Ocultar senha' : 'Mostrar senha');
    });
  }
}

/** Campo de formulário montado em JavaScript, para uso dentro de diálogos. */
export function campoDialogo({ rotulo, tipo, autocomplete, valor = '' }) {
  const wrap = document.createElement('div');
  wrap.className = 'campo';
  const id = `dlg-${Math.random().toString(36).slice(2, 8)}`;
  wrap.innerHTML = `<label for="${id}"></label><div class="campo-input"><input id="${id}"/></div><p class="campo-erro" aria-live="polite"></p>`;
  wrap.querySelector('label').textContent = rotulo;
  const input = wrap.querySelector('input');
  input.type = tipo;
  input.autocomplete = autocomplete;
  input.value = valor;
  limparErroAoDigitar(input);
  return { wrap, input };
}

// ─── Erros do Firebase → mensagens do app ────────────────────────────────
export function mensagemErro(e) {
  switch (e && e.code) {
    case 'auth/invalid-email': return MSG.emailInvalido;
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found': return MSG.credenciaisInvalidas;
    case 'auth/email-already-in-use': return MSG.emailExistente;
    case 'auth/weak-password': return MSG.senhaFraca;
    case 'auth/too-many-requests': return MSG.muitasTentativas;
    case 'auth/network-request-failed':
    case 'unavailable': return MSG.erroRede;
    case 'auth/user-disabled': return MSG.contaSuspensa;
    case 'auth/popup-blocked': return MSG.popupBloqueado;
    default:
      console.error('Erro de autenticação', e);
      return MSG.erroInesperado;
  }
}
const credencialInvalida = (e) => ['auth/invalid-credential', 'auth/invalid-login-credentials',
  'auth/wrong-password', 'auth/user-not-found'].includes(e && e.code);

// ─── Sessão ──────────────────────────────────────────────────────────────
// Enquanto um fluxo de login/cadastro está em andamento, a página não deve
// reagir às mudanças de sessão (ex.: Google autenticou mas o documento do
// usuário ainda não foi criado).
let fluxoEmAndamento = false;

/**
 * Anota no navegador se há alguém conectado, para o menu mostrar "Meus pets"
 * e o logotipo levar ao perfil também nas páginas que não carregam o Firebase. É só uma dica de navegação:
 * quem confere a sessão de verdade é a página do perfil.
 */
function marcarConectado(sim) {
  try {
    if (sim) localStorage.setItem('tinpety_conectado', '1');
    else localStorage.removeItem('tinpety_conectado');
  } catch { /* armazenamento bloqueado */ }
  window.dispatchEvent(new Event('tinpety-sessao'));   // o menu da página se ajusta
}

/**
 * Chama `cb(perfil)` com { uid, nome, email } quando há uma sessão válida,
 * ou `cb(null)` quando não há. Uma sessão sem documento em usuarios/{uid}
 * é encerrada, como o app faz ao abrir.
 */
export function observarSessao(cb) {
  if (!configurado) { cb(null); return; }
  onAuthStateChanged(auth, async (user) => {
    if (fluxoEmAndamento) return;
    if (!user) { marcarConectado(false); cb(null); return; }
    try {
      const snap = await getDoc(doc(db, 'usuarios', user.uid));
      if (!snap.exists() || snap.get('ativo') === false) { await signOut(auth); marcarConectado(false); cb(null); return; }
      marcarConectado(true);
      cb({ uid: user.uid, nome: snap.get('nome') || user.displayName || '', email: user.email });
    } catch (e) {
      console.warn('Não foi possível verificar a sessão', e);
      cb(null);
    }
  });
}

export async function sair() {
  if (auth) await signOut(auth);
  marcarConectado(false);
  // O que é desta pessoa não deve sobrar para quem usar o navegador depois
  try { sessionStorage.removeItem('tinpety_adocao'); sessionStorage.removeItem('tinpety_tinpet'); localStorage.removeItem('tinpety_local'); } catch { /* armazenamento bloqueado */ }
}

/**
 * Depois de autenticar: confere o documento do usuário, oferece reativar
 * conta desativada e registra o acesso. Devolve o perfil ou null (já com o
 * aviso exibido e a sessão encerrada).
 */
async function concluirLogin(user) {
  const ref = doc(db, 'usuarios', user.uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await signOut(auth);
    toast(MSG.contaNaoEncontrada);
    return null;
  }

  if (snap.get('ativo') === false) {
    const r = await dialogo({
      titulo: 'Conta desativada',
      mensagem: 'Sua conta está desativada. Deseja reativá-la agora e continuar usando o app?',
      botoes: [{ id: 'nao', texto: 'Cancelar' }, { id: 'sim', texto: 'Reativar', principal: true }],
      fechavel: false,
    });
    if (r !== 'sim') { await signOut(auth); return null; }
    await updateDoc(ref, { ativo: true, desativadoEm: deleteField(), ultimoAcesso: serverTimestamp() });
    // Espera terminar: a página muda logo depois do login e cortaria a gravação
    await comPrazo(() => reativarPets(user.uid)).catch((e) => console.warn('Falha ao reativar pets', e));
  }

  const atualizacao = { ultimoAcesso: serverTimestamp(), plataforma: PLATAFORMA };
  if (user.emailVerified && snap.get('emailVerificado') !== true) atualizacao.emailVerificado = true;
  updateDoc(ref, atualizacao).catch((e) => console.warn('Falha ao registrar acesso', e));

  return { uid: user.uid, nome: snap.get('nome') || user.displayName || '', email: user.email };
}

/** Reativa os pets do usuário, exceto os falecidos (igual ao app). */
async function reativarPets(uid) {
  try {
    const pets = await getDocs(query(collection(db, 'pets'), where('userId', '==', uid)));
    const batch = writeBatch(db);
    let n = 0;
    for (const p of pets.docs) {
      if (p.get('dataFalecimento')) continue;
      batch.update(p.ref, { ativo: true });
      n++;
    }
    if (n) await batch.commit();
  } catch (e) {
    console.warn('Falha ao reativar pets', e);
  }
}

// ─── Perfil e pets (PerfilViewModel / Pets.fromDocument) ─────────────────
/** Recorte de foco salvo pelo app (cropX, cropY, cropSize em frações), ou null. */
function lerRecorte(d) {
  const x = d.cropX, y = d.cropY, t = d.cropSize;
  return typeof x === 'number' && typeof y === 'number' && typeof t === 'number' ? { x, y, tamanho: t } : null;
}

/**
 * Escuta o documento do usuário em tempo real. `cb` recebe
 * { nome, fotoPerfil, recorte } ou null se o documento não existir.
 * Devolve a função que encerra a escuta.
 */
export function ouvirPerfil(uid, cb, aoErro) {
  return onSnapshot(doc(db, 'usuarios', uid), (snap) => {
    if (!snap.exists()) { cb(null); return; }
    const d = snap.data();
    cb({ nome: d.nome || '', fotoPerfil: d.fotoPerfil || null, recorte: lerRecorte(d) });
  }, aoErro);
}

/** Envia um JPEG ao Storage. Sempre com um nome novo: as regras não deixam substituir um arquivo. */
async function enviarAoStorage(caminho, jpeg) {
  if (navigator.onLine === false) throw new Error('sem conexão');
  // O SDK do Storage só é baixado por quem troca uma foto de perfil
  const { getStorage, connectStorageEmulator, ref, uploadBytes, getDownloadURL, deleteObject } =
    await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js');
  const storage = getStorage(auth.app);
  if (emulador && !storage.emulado) { connectStorageEmulator(storage, '127.0.0.1', 9199); storage.emulado = true; }
  storage.maxUploadRetryTime = storage.maxOperationRetryTime = 30000;   // o padrão insiste por minutos
  const arquivo = ref(storage, caminho);
  await uploadBytes(arquivo, jpeg, { contentType: 'image/jpeg' });
  return { url: await getDownloadURL(arquivo), apagar: (outro) => deleteObject(ref(storage, outro)) };
}
function erroFotoPerfil(e) {
  console.error(e);
  return new Error('Erro ao atualizar foto de perfil. Verifique sua conexão e tente de novo.');
}

/**
 * Troca a foto do usuário com os mesmos campos do app
 * (PetImageRepository.atualizarFotoPerfilUsuario). `jpeg`: Blob; `recorte`: { x, y, tamanho }.
 */
export async function trocarFotoUsuario(uid, jpeg, recorte) {
  try {
    const { url } = await enviarAoStorage(`imagens/fotoperfilusuario/${crypto.randomUUID()}`, jpeg);
    // Transação: sem conexão falha na hora, em vez de ficar na fila
    await comPrazo(() => runTransaction(db, async (t) => {
      t.update(doc(db, 'usuarios', uid), { fotoPerfil: url, cropX: recorte.x, cropY: recorte.y, cropSize: recorte.tamanho });
    }));
  } catch (e) { throw erroFotoPerfil(e); }
}

/**
 * Troca a foto de perfil de um pet (PetImageRepository.atualizarFotoPerfilPet). Vai ao
 * ar na hora; o gatilho pedirVerificacaoPet percebe a troca e a manda verificar.
 */
export async function trocarFotoPet(petId, jpeg, recorte) {
  const pasta = `imagens/fotoperfilpet/${petId}/`;
  try {
    const { url, apagar } = await enviarAoStorage(`${pasta}${crypto.randomUUID()}.jpg`, jpeg);
    const ref = doc(db, 'pets', petId);
    const antiga = await comPrazo(() => runTransaction(db, async (t) => {
      const anterior = (await t.get(ref)).get('imageUrl');
      t.update(ref, {
        imageUrl: url, cropX: recorte.x, cropY: recorte.y, cropSize: recorte.tamanho,
        fotoReprovada: deleteField(),   // a marca era da foto anterior
      });
      return anterior;
    }));
    // Da foto anterior só sai o que está na pasta do pet: a do álbum continua em uso, e
    // a do cadastro é apagada pela função limparFotoPerfilAntiga. Falha é ignorada.
    const caminho = decodeURIComponent(/\/o\/([^?]+)/.exec(antiga || '')?.[1] || '');
    if (caminho.startsWith(pasta)) apagar(caminho).catch((e) => console.warn('Foto anterior não apagada', e));
  } catch (e) { throw erroFotoPerfil(e); }
}

/**
 * Escuta os pets do usuário em tempo real (pets onde userId == uid).
 * Pets sem foto principal (imageUrl) ficam de fora, como no app, menos os que a
 * perderam na verificação (fotoReprovada): sem isso, sumiriam para o próprio dono.
 */
export function ouvirPets(uid, cb, aoErro) {
  return onSnapshot(query(collection(db, 'pets'), where('userId', '==', uid)), (snaps) => {
    const pets = [];
    for (const s of snaps.docs) {
      const d = s.data();
      const imageUrl = String(d.imageUrl || '').trim();
      if (!imageUrl && !d.fotoReprovada) continue;
      pets.push({
        id: s.id,
        nome: d.nomePet || '',
        imageUrl,
        recorte: lerRecorte(d),
        falecido: Boolean(d.dataFalecimento && String(d.dataFalecimento).trim()),
      });
    }
    cb(pets);
  }, aoErro);
}

/** Minúsculas e sem acentos, para a busca por nome (PetUtils.removeAccents). */
export const normalizar = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

/**
 * Exibe `img` dentro do seu contêiner quadrado com o mesmo recorte do app
 * (FocusCropTransformation): um quadrado de lado min(largura, altura) × tamanho,
 * a partir de (largura × x, altura × y). Sem recorte, centraliza (centerCrop).
 */
export function aplicarRecorte(img, recorte) {
  const ajustar = () => {
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!recorte || !w || !h) { img.classList.remove('recortada'); return; }
    let lado = Math.max(1, Math.round(Math.min(w, h) * recorte.tamanho));
    let esq = Math.max(0, Math.min(Math.round(w * recorte.x), w - lado));
    let topo = Math.max(0, Math.min(Math.round(h * recorte.y), h - lado));
    lado = Math.min(lado, w - esq, h - topo);
    img.classList.add('recortada');
    img.style.width = `${(w / lado) * 100}%`;
    img.style.height = `${(h / lado) * 100}%`;
    img.style.left = `${(-esq / lado) * 100}%`;
    img.style.top = `${(-topo / lado) * 100}%`;
  };
  if (img.complete && img.naturalWidth) ajustar(); else img.addEventListener('load', ajustar, { once: true });
}

// ─── Página do pet (PerfilPetActivity e suas abas) ───────────────────────
/** Documento de pet → objeto usado pelas páginas. */
function petDe(snap) {
  const d = snap.data();
  return {
    ...d,
    id: snap.id,
    nome: d.nomePet || '',
    recorte: lerRecorte(d),
    falecido: Boolean(d.dataFalecimento && String(d.dataFalecimento).trim()),
  };
}

/** Escuta um pet em tempo real. `cb(pet)` ou `cb(null)` se não existir. */
export function ouvirPet(petId, cb, aoErro) {
  return onSnapshot(doc(db, 'pets', petId), (snap) => cb(snap.exists() ? petDe(snap) : null), aoErro);
}

/** Fotos do pet, das mais recentes para as mais antigas (FotosPetFragment). */
export async function buscarFotosPet(petId) {
  const snaps = await getDocs(query(collection(db, 'fotos'), where('petId', '==', petId)));
  const fotos = [];
  for (const s of snaps.docs) {
    const d = s.data();
    if (!/^https?:\/\//.test(d.urlFoto || '')) continue; // Fotos.isValid()
    const t = d.timestamp && typeof d.timestamp.toMillis === 'function' ? d.timestamp.toMillis() : null;
    fotos.push({ id: s.id, url: d.urlFoto, recorte: lerRecorte(d), quando: t });
  }
  fotos.sort((a, b) => (a.quando === null) - (b.quando === null) || (b.quando || 0) - (a.quando || 0));
  return fotos;
}

/**
 * Chama uma Cloud Function do site (functions/ no repositório tinpety_firebase). Se
 * falhar, lança um Error com a mensagem pronta para mostrar.
 */
async function chamarFuncao(funcao, dados, falha, prazo = 125000) {
  try {
    // O SDK do Functions só é baixado por quem usa uma delas
    const { getFunctions, httpsCallable, connectFunctionsEmulator } =
      await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-functions.js');
    const funcoes = getFunctions(auth.app, 'southamerica-east1');
    if (emulador) connectFunctionsEmulator(funcoes, '127.0.0.1', 5001);
    return (await httpsCallable(funcoes, funcao, { timeout: prazo })(dados)).data;
  } catch (e) {
    console.error(e);
    // Nestes códigos a mensagem é a da própria função, em português
    const daFuncao = ['invalid-argument', 'permission-denied', 'resource-exhausted', 'unavailable', 'unauthenticated'];
    throw new Error(daFuncao.includes(String(e.code).replace('functions/', '')) ? e.message : falha);
  }
}

/** chamarFuncao mandando a foto (Blob) junto, em base64. */
async function enviarFoto(funcao, jpeg, dados, falha) {
  const imagem = await new Promise((ok, erro) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(leitor.result.slice(leitor.result.indexOf(',') + 1));
    leitor.onerror = () => { console.error(leitor.error); erro(new Error(falha)); };
    leitor.readAsDataURL(jpeg);
  });
  return chamarFuncao(funcao, { ...dados, imagem }, falha);
}

/**
 * Publica uma foto no álbum do pet pela Cloud Function publicarFotoSite, que
 * confere o dono e publica na hora, como no app; a verificação com a Gemini vem
 * depois, no servidor, e apaga a foto se for reprovada. O site nunca grava em
 * `fotos` diretamente. `jpeg`: Blob; `recorte`: { x, y, tamanho } em frações.
 * Devolve { publicada: true, fotoId }; a versão antiga da função, que verificava
 * antes, também podia devolver { publicada: false, motivo }.
 */
export const publicarFoto = (petId, jpeg, recorte) => enviarFoto('publicarFotoSite', jpeg, { petId, recorte },
  'Não foi possível enviar a foto. Verifique sua conexão e tente novamente.');

// ─── Cadastro de pet (AddPetFragment / AddPetViewModel) ──────────────────
/** Id para um pet novo; o mesmo id em um reenvio não duplica o cadastro. */
export const novoPetId = () => doc(collection(db, 'pets')).id;

/** Espécies e raças do catálogo `animais`: [{ nome, animalId, nomeCientifico }], em ordem. */
export async function buscarEspecies() {
  const porNome = new Map();
  for (const s of (await getDocs(collection(db, 'animais'))).docs) {
    const nomes = s.get('nomeComum');
    if (!Array.isArray(nomes)) continue;
    for (const n of nomes) {
      if (typeof n === 'string' && n.trim()) porNome.set(n.trim(), { nome: n.trim(), animalId: s.id, nomeCientifico: s.get('nomeCientifico') || '' });
    }
  }
  return [...porNome.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * Cadastra um pet pela Cloud Function criarPetSite. Como em publicarFoto, a foto
 * é verificada depois; reprovada, dá lugar à imagem padrão. `dados`: { petId, nome, animalId, nomeComum, sexo, adocao,
 * latitude, longitude, cidadeMoradia, estado, pais, recorte }. Devolve
 * { criado: true, petId } (na versão antiga da função, também { criado: false, motivo }).
 */
export const criarPet = (dados, jpeg) => enviarFoto('criarPetSite', jpeg, dados,
  'Não foi possível cadastrar o pet. Verifique sua conexão e tente novamente.');

/** Ficha da espécie/raça no catálogo `animais` (InfoPetFragment.carregarDadosAnimais). */
export async function buscarAnimal(nomeCientifico, raca) {
  if (!nomeCientifico || !nomeCientifico.trim()) return null;
  let q = query(collection(db, 'animais'), where('nomeCientifico', '==', nomeCientifico));
  if (raca && raca.trim()) q = query(q, where('raca', '==', raca));
  const snaps = await getDocs(q);
  return snaps.empty ? null : snaps.docs[0].data();
}

/** Registro em animaisPerdidos/{petId}, se o pet estiver marcado como perdido. */
export async function buscarPerdido(petId) {
  const snap = await getDoc(doc(db, 'animaisPerdidos', petId));
  return snap.exists() && snap.get('animalPerdido') === true ? snap.data() : null;
}

const pedacos = (lista, n = 30) => Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, i * n + n));
async function juntarConsultas(consultas, excluir) {
  const vistos = new Set(excluir ? [excluir] : []);
  const pets = [];
  for (const r of await Promise.all(consultas.map((q) => getDocs(q)))) {
    for (const s of r.docs) if (!vistos.has(s.id)) { vistos.add(s.id); pets.push(petDe(s)); }
  }
  return pets;
}
export function buscarPetsPorIds(ids) {
  if (!ids.length) return Promise.resolve([]);
  return juntarConsultas(pedacos(ids).map((c) => query(collection(db, 'pets'), where(documentId(), 'in', c))));
}
export function buscarFilhosDe(ids, excluir) {
  if (!ids.length) return Promise.resolve([]);
  return juntarConsultas(pedacos(ids).flatMap((c) => [
    query(collection(db, 'pets'), where('paiId', 'in', c)),
    query(collection(db, 'pets'), where('maeId', 'in', c)),
  ]), excluir);
}
export function buscarIrmaos(paiId, maeId, excluir) {
  const consultas = [];
  if (paiId) consultas.push(query(collection(db, 'pets'), where('paiId', '==', paiId)));
  if (maeId) consultas.push(query(collection(db, 'pets'), where('maeId', '==', maeId)));
  return consultas.length ? juntarConsultas(consultas, excluir) : Promise.resolve([]);
}

// ─── Adoção (AdocaoFragment / AdocaoViewModel) ───────────────────────────
/**
 * Pets disponíveis para adoção, sem os do próprio usuário, os sem nome e os de
 * contas desativadas (DonoAtivoHelper). Como no app, a busca não é recortada
 * por região (GeoHashHelper.BUSCA_POR_PROXIMIDADE_ATIVA = false).
 */
export async function buscarAdocao(uid) {
  const snaps = await getDocs(query(collection(db, 'pets'), where('adocaoPet', '==', true), where('ativo', '==', true)));
  // Sem conexão o Firestore responde vazio em vez de falhar
  if (snaps.empty && snaps.metadata.fromCache) throw new Error('sem conexão');
  const pets = snaps.docs.map(petDe)
    .filter((p) => p.userId && p.userId !== uid && p.nome.trim() && !p.falecido && p.disponivelParaMatch !== false);
  return semDonosInativos(pets);
}

/** Tira os pets de contas desativadas (DonoAtivoHelper). */
async function semDonosInativos(pets) {
  const inativos = new Set();
  try {
    const donos = [...new Set(pets.map((p) => p.userId))];
    const partes = await Promise.all(pedacos(donos).map((c) => getDocs(query(collection(db, 'usuarios'), where(documentId(), 'in', c)))));
    for (const r of partes) for (const s of r.docs) if (s.get('ativo') === false) inativos.add(s.id);
  } catch (e) {
    console.warn('Não foi possível verificar os donos', e); // não impede a lista, como no app
  }
  return pets.filter((p) => !inativos.has(p.userId));
}

/** Ids de quem o usuário bloqueou e de quem o bloqueou (BloqueioHelper). */
export async function buscarBloqueados(uid) {
  const partes = await Promise.allSettled(['bloqueios', 'bloqueadoPor'].map((c) => getDocs(collection(db, 'usuarios', uid, c))));
  const ids = new Set();
  for (const p of partes) {
    if (p.status === 'fulfilled') p.value.docs.forEach((s) => ids.add(s.id));
    else console.warn('Falha ao carregar parte dos bloqueios', p.reason);
  }
  return ids;
}

/** Escuta os pets com quem o usuário já conversa sobre adoção: `cb(Set de petIds)`. */
export function ouvirConversasAdocao(uid, cb, aoErro) {
  return onSnapshot(query(collection(db, 'adocaoConversas'), where('interessadoId', '==', uid)), (snaps) => {
    cb(new Set(snaps.docs.map((s) => s.data()).filter((d) => d.encerrada !== true && d.petId && d.ultimaMensagem).map((d) => d.petId)));
  }, aoErro);
}

/** Escuta os alertas de animais perdidos dos outros usuários. */
export function ouvirPerdidos(uid, cb, aoErro) {
  return onSnapshot(collection(db, 'animaisPerdidos'), (snaps) => {
    cb(snaps.docs.map((s) => ({ ...s.data(), petId: s.id, recorte: lerRecorte(s.data()) }))
      .filter((a) => a.animalPerdido !== false && a.userId !== uid));
  }, aoErro);
}

// ─── Edição do pet (EditarInfoActivity) ──────────────────────────────────
/** "dd/MM/yyyy" (formato gravado pelo app) → Date, ou null se vazia/inválida. */
export function lerData(t) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(t || '').trim());
  if (!m) return null;
  const d = new Date(+m[3], +m[2] - 1, +m[1]);
  return d.getMonth() === +m[2] - 1 && d.getDate() === +m[1] ? d : null;
}

/**
 * Normaliza o identificador: minúsculas, sem acento, só a-z 0-9 _ e ponto, até
 * 30 caracteres. `final` também tira o ponto do fim, o que atrapalharia a digitação.
 */
export function formatarIdentificador(texto, final = false) {
  const s = normalizar(texto)
    .replace(/[^a-z0-9_.]/g, '').replace(/^\.+/, '')
    .replace(/\.{2,}/g, '.').replace(/_{2,}/g, '_').replace(/\._/g, '_').replace(/_\./g, '_')
    .slice(0, 30);
  return final ? s.replace(/\.+$/, '') : s;
}

export async function identificadorEmUso(identificador, petId) {
  const snaps = await getDocs(query(collection(db, 'pets'), where('identificador', '==', identificador)));
  return snaps.docs.some((s) => s.id !== petId);
}

const SEXOS = { pai: ['macho', 'm', 'masculino'], mae: ['femea', 'f', 'feminino'] };
/**
 * Pets que podem ser pai ou mãe (`tipo`: 'pai' | 'mae'), pelo começo do
 * identificador: mesmo sexo do papel, mesma espécie e mais velhos que o filho.
 */
export async function buscarCandidatos(tipo, texto, pet, nascimento) {
  const q = formatarIdentificador(texto);
  if (q.length < 2) return [];
  // O filtro é feito aqui para não exigir índice composto no Firestore (como no app)
  const snaps = await getDocs(query(collection(db, 'pets'),
    where('identificador', '>=', q), where('identificador', '<=', q + '\uf8ff'), limit(30)));
  const especie = normalizar(pet.nomeCientifico);
  const lista = snaps.docs.map(petDe).filter((c) => {
    if (c.id === pet.id || !SEXOS[tipo].includes(normalizar(c.sexoPet))) return false;
    const nasc = lerData(c.dataNascimento);
    if (nascimento && nasc && nasc >= nascimento) return false;
    return !especie || normalizar(c.nomeCientifico) === especie;
  }).slice(0, 10);
  const donos = [...new Set(lista.map((c) => c.userId).filter(Boolean))];
  if (donos.length) {
    try {
      const us = await getDocs(query(collection(db, 'usuarios'), where(documentId(), 'in', donos)));
      const nomes = new Map(us.docs.map((u) => [u.id, u.get('nome') || '']));
      for (const c of lista) c.tutor = nomes.get(c.userId) || '';
    } catch (e) { console.warn('Sem os nomes dos tutores', e); }
  }
  return lista;
}

/** Por que `cand` não pode ser pai/mãe de `pet` (texto), ou null se puder. */
export async function impedimentoFiliacao(cand, pet) {
  const nome = pet.nome || 'este pet';
  const meus = [pet.paiId, pet.maeId].filter(Boolean);
  if ([cand.paiId, cand.maeId].includes(pet.id)) return `@${cand.identificador} já é filho(a) de ${nome} e não pode ser seu pai/mãe.`;
  if ([cand.paiId, cand.maeId].some((id) => id && meus.includes(id))) return `@${cand.identificador} é irmão(ã) de ${nome} e não pode ser seu pai/mãe.`;
  const vistos = new Set([pet.id]);
  let nivel = [pet.id];
  while (nivel.length) {
    const novos = (await buscarFilhosDe(nivel)).filter((p) => !vistos.has(p.id));
    if (novos.some((p) => p.id === cand.id)) return `@${cand.identificador} é descendente de ${nome} e não pode ser seu pai/mãe.`;
    novos.forEach((p) => vistos.add(p.id));
    nivel = novos.map((p) => p.id);
  }
  return null;
}

/** Confere se o pet nasceu depois dos pais e antes dos filhos. Texto do erro ou null. */
export async function conflitoDeIdade(pet, nascimento, idsPais) {
  const nomeDe = (p) => p.nome || '@' + p.identificador;
  const [pais, filhos] = await Promise.all([buscarPetsPorIds([...new Set(idsPais.filter(Boolean))]), buscarFilhosDe([pet.id])]);
  const maisVelho = pais.filter((p) => { const d = lerData(p.dataNascimento); return d && d >= nascimento; });
  if (maisVelho.length) return `${pet.nome || 'O pet'} não pode ser mais velho(a) que ${maisVelho.map(nomeDe).join(', ')}. Verifique a data de nascimento.`;
  const maisNovo = filhos.filter((p) => { const d = lerData(p.dataNascimento); return d && nascimento >= d; });
  if (maisNovo.length) return `${pet.nome || 'O pet'} não pode ser mais novo(a) que seu(s) filho(s): ${maisNovo.map(nomeDe).join(', ')}. Verifique a data de nascimento.`;
  return null;
}

/** Pedidos de filiação deste pet que ainda aguardam resposta do outro tutor. */
export async function buscarPedidosFiliacao(petId) {
  const snaps = await getDocs(query(collection(db, 'solicitacoesPaiMae'), where('petFilhoId', '==', petId)));
  return snaps.docs.map((s) => s.data()).filter((d) => d.status === 'pendente' && d.acao !== 'desvincular');
}

const camposRecorte = (r, x, y, t) => (r ? { [x]: r.x, [y]: r.y, [t]: r.tamanho } : {});

/**
 * Grava de uma vez os campos alterados do pet e o alerta de animal perdido.
 * `mudancas`: campo → valor; texto vazio ou null apaga o campo, como no app.
 * `perdido`: undefined (não mexe), { acao: 'remover' }, { acao: 'encerrar' },
 * { acao: 'atualizar', local, telefoneContato } ou { acao: 'criar', ...,
 * latitude, longitude }.
 */
export async function salvarPet(pet, mudancas, perdido) {
  const dados = { atualizadoEm: serverTimestamp() };
  for (const [k, v] of Object.entries(mudancas)) dados[k] = v === '' || v === null ? deleteField() : v;
  const lote = writeBatch(db);
  lote.update(doc(db, 'pets', pet.id), dados);
  const ref = doc(db, 'animaisPerdidos', pet.id);
  if (perdido) {
    const { acao, ...resto } = perdido;
    if (acao === 'remover') lote.delete(ref);
    if (acao === 'encerrar') lote.update(ref, { animalPerdido: false });
    if (acao === 'atualizar') lote.update(ref, resto);
    if (acao === 'criar') {
      lote.set(ref, {
        petId: pet.id, userId: pet.userId, nomePet: pet.nome, imageUrl: pet.imageUrl || null,
        ...camposRecorte(pet.recorte, 'cropX', 'cropY', 'cropSize'),
        ...resto, animalPerdido: true, dataPerda: serverTimestamp(), criadoEm: serverTimestamp(),
      });
    }
  }
  await lote.commit();
}

/** Pede ao tutor de `parente` para registrá-lo como pai ou mãe de `pet`, e o avisa. */
export async function pedirFiliacao(pet, parente, tipo) {
  const pendentes = await buscarPedidosFiliacao(pet.id);
  if (pendentes.some((d) => d.petParenteId === parente.id && d.tipoParente === tipo)) return;
  const ref = doc(collection(db, 'solicitacoesPaiMae'));
  await setDoc(ref, {
    solicitacaoId: ref.id,
    petFilhoId: pet.id, petFilhoNome: pet.nome, petFilhoImageUrl: pet.imageUrl || '', petFilhoUserId: pet.userId,
    ...camposRecorte(pet.recorte, 'petFilhoCropX', 'petFilhoCropY', 'petFilhoCropSize'),
    petParenteId: parente.id, petParenteNome: parente.nome, petParenteImageUrl: parente.imageUrl || '', petParenteUserId: parente.userId || '',
    ...camposRecorte(parente.recorte, 'petParenteCropX', 'petParenteCropY', 'petParenteCropSize'),
    tipoParente: tipo, status: 'pendente', acao: 'vincular', criadoEm: serverTimestamp(),
  });
  if (!parente.userId) return;
  // O pedido já vale sem o aviso, então uma falha aqui não desfaz nada
  await setDoc(doc(collection(db, 'notificacoes')), {
    userId: parente.userId, type: 'vinculo', title: 'Nova solicitação de parentesco',
    message: `${pet.nome || 'um pet'} quer registrar ${parente.nome || 'seu pet'} como ${tipo === 'pai' ? 'pai' : 'mãe'}.`,
    timestamp: serverTimestamp(), read: false, sent: false,
  }).catch((e) => console.warn('Falha ao avisar o tutor', e));
}

/**
 * Exclui o pet e tudo o que é dele (PetImageRepository.deletarPetCompleto no
 * app) pela Cloud Function excluirPetSite. Repetir depois de uma falha é seguro.
 */
export const excluirPet = (petId) => chamarFuncao('excluirPetSite', { petId },
  'Não foi possível concluir a exclusão. Verifique sua conexão e tente novamente.');

// ─── Configurações (ConfiguracoesFragment e telas ligadas a ela) ─────────
/** Sem conexão o Firestore espera para sempre em vez de falhar; aqui vira erro. */
function comPrazo(acao, ms = 15000) {
  if (navigator.onLine === false) return Promise.reject(new Error('sem conexão'));
  return Promise.race([acao(), new Promise((_, erro) => setTimeout(() => erro(new Error('tempo esgotado')), ms))]);
}

/** Falso para quem entra só pelo Google: não há senha para trocar nem conferir. */
export const temSenha = () => Boolean(auth.currentUser?.providerData.some((p) => p.providerId === 'password'));

export const alterarNome = (uid, nome) => comPrazo(() => updateDoc(doc(db, 'usuarios', uid), { nome }));

/** Confere a senha atual. Devolve null se estiver certa ou a mensagem do erro. */
async function conferirSenha(senha) {
  const user = auth.currentUser;
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, senha));
    return null;
  } catch (e) {
    return credencialInvalida(e) ? 'Senha atual incorreta' : mensagemErro(e);
  }
}

/** Devolve null no sucesso, { erroAtual } ou { erroNova } com a mensagem do campo. */
export async function alterarSenha(atual, nova) {
  const erroAtual = await conferirSenha(atual);
  if (erroAtual) return { erroAtual };
  try {
    await updatePassword(auth.currentUser, nova);
    return null;
  } catch (e) {
    return { erroNova: mensagemErro(e) };
  }
}

/**
 * Desativa a conta e os pets e encerra a sessão; a exclusão definitiva é feita
 * 30 dias depois pela função excluirContasDesativadas. `senha` é null para
 * quem só usa o Google. Devolve null no sucesso ou a mensagem do erro.
 */
export async function desativarConta(uid, senha) {
  if (senha !== null) {
    const erro = await conferirSenha(senha);
    if (erro) return erro;
  }
  fluxoEmAndamento = true;   // a página avisa e redireciona por conta própria
  try {
    await comPrazo(async () => {
      const pets = (await getDocs(query(collection(db, 'pets'), where('userId', '==', uid)))).docs;
      // A conta vai no último lote: se algo falhar antes, ela continua ativa
      const grupos = pedacos(pets, 400);
      if (!grupos.length) grupos.push([]);
      for (const [i, grupo] of grupos.entries()) {
        const lote = writeBatch(db);
        for (const p of grupo) lote.update(p.ref, { ativo: false });
        if (i === grupos.length - 1) lote.update(doc(db, 'usuarios', uid), { ativo: false, desativadoEm: serverTimestamp() });
        await lote.commit();
      }
    });
    await sair();
    return null;
  } catch (e) {
    console.error('Erro ao desativar a conta', e);
    fluxoEmAndamento = false;
    return 'Erro ao desativar conta. Verifique sua conexão e tente novamente.';
  }
}

/** Quem o usuário bloqueou: [{ id, nome, quando }], por nome. */
export async function buscarListaBloqueados(uid) {
  const snaps = await getDocs(collection(db, 'usuarios', uid, 'bloqueios'));
  if (snaps.empty && snaps.metadata.fromCache) throw new Error('sem conexão');
  const nomes = new Map();
  const partes = await Promise.all(pedacos(snaps.docs.map((s) => s.id))
    .map((c) => getDocs(query(collection(db, 'usuarios'), where(documentId(), 'in', c)))));
  for (const r of partes) for (const s of r.docs) nomes.set(s.id, s.get('nome'));
  return snaps.docs.map((s) => ({ id: s.id, nome: nomes.get(s.id) || '—', quando: s.get('bloqueadoEm')?.toDate?.() || null }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Desfaz o bloqueio nas duas pontas (BloqueioHelper.desbloquear). */
export function desbloquear(uid, outroId) {
  const lote = writeBatch(db);
  lote.delete(doc(db, 'usuarios', uid, 'bloqueios', outroId));
  lote.delete(doc(db, 'usuarios', outroId, 'bloqueadoPor', uid));
  return comPrazo(() => lote.commit());
}

/** Transferências concluídas em que o usuário foi doador ou recebedor, das mais recentes para as mais antigas. */
export async function buscarHistoricoTransferencias(uid) {
  const partes = await Promise.all(['doadorId', 'recebedorId'].map((campo) => (
    getDocs(query(collection(db, 'transferencias'), where(campo, '==', uid), where('status', '==', 'aceito'))))));
  if (partes.every((r) => r.empty && r.metadata.fromCache)) throw new Error('sem conexão');
  const porId = new Map();
  for (const r of partes) {
    for (const s of r.docs) {
      const d = s.data();
      porId.set(s.id, { ...d, id: s.id, recorte: lerRecorte(d), enviou: d.doadorId === uid, quando: (d.atualizadoEm || d.criadoEm)?.toDate?.() || null });
    }
  }
  return [...porId.values()].sort((a, b) => (b.quando || 0) - (a.quando || 0));
}

// ─── Transferência de tutela (TransferirAnimalFragment e PerfilFragment) ───
/** Impedimento que a tela explica ao usuário: `motivo` diz qual. */
const impedimento = (motivo) => Object.assign(new Error(motivo), { motivo });

const avisoTransferencia = (userId, title, message) => ({
  userId, type: 'transferencia', title, message, timestamp: serverTimestamp(), read: false, sent: false,
});

/** Já existe um pedido de transferência sem resposta para este pet? */
export async function temTransferenciaPendente(petId) {
  const r = await comPrazo(() => getDocs(query(collection(db, 'transferencias'),
    where('petId', '==', petId), where('status', '==', 'pendente'), limit(1))));
  if (r.empty && r.metadata.fromCache) throw new Error('sem conexão');
  return !r.empty;
}

/**
 * Usuário com este e-mail ({ id, email, nome, foto, recorte }), ou null. Quem
 * procura é a Cloud Function: o site não consulta `usuarios` por e-mail. Se
 * falhar, a mensagem do erro está pronta para mostrar.
 */
export async function buscarUsuarioPorEmail(email) {
  const { usuario } = await chamarFuncao('buscarUsuarioPorEmail', { email },
    'Erro ao buscar usuário. Verifique sua conexão e tente novamente.', 20000);
  return usuario && { id: usuario.id, email, nome: usuario.nome, foto: usuario.fotoPerfil, recorte: lerRecorte(usuario) };
}

/**
 * Pede a transferência do pet para `destino`, que ainda precisa aceitar.
 * Rejeita com `motivo` 'perdido' ou 'pendente'. É uma transação para o pedido
 * e o aviso saírem juntos e nunca ficarem na fila de quem está sem conexão.
 */
export async function pedirTransferencia(sessao, pet, destino) {
  if (await temTransferenciaPendente(pet.id)) throw impedimento('pendente');
  await comPrazo(() => runTransaction(db, async (t) => {
    const perdido = await t.get(doc(db, 'animaisPerdidos', pet.id));
    if (perdido.exists() && perdido.get('animalPerdido') === true) throw impedimento('perdido');
    t.set(doc(collection(db, 'transferencias')), {
      petId: pet.id, nomePet: pet.nome || null, imageUrl: pet.imageUrl || null,
      ...camposRecorte(pet.recorte, 'cropX', 'cropY', 'cropSize'),
      nomeComumPet: pet.nomeComumPet || pet.nomeComum || null,
      doadorId: sessao.uid, doadorEmail: sessao.email || null, doadorNome: sessao.nome || null,
      recebedorId: destino.id, recebedorEmail: destino.email, recebedorNome: destino.nome || null,
      status: 'pendente', criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp(),
    });
    t.set(doc(collection(db, 'notificacoes')), avisoTransferencia(destino.id,
      `${sessao.nome || 'Alguém'} quer te transferir ${pet.nome || 'um pet'}`,
      `${pet.nome || 'um pet'} está aguardando sua resposta.`));
  }));
}

/** Transferências pendentes em tempo real; `campo`: 'recebedorId' (recebidas) ou 'doadorId' (enviadas). */
export function ouvirTransferencias(uid, campo, cb, aoErro) {
  return onSnapshot(query(collection(db, 'transferencias'), where(campo, '==', uid), where('status', '==', 'pendente')), (snaps) => {
    cb(snaps.docs.map((s) => {
      const d = s.data({ serverTimestamps: 'estimate' });
      return { ...d, id: s.id, recorte: lerRecorte(d), quando: instante(d.criadoEm) };
    }).sort((a, b) => (b.quando || 0) - (a.quando || 0)));
  }, aoErro);
}

// Motivos gravados por verificarFotoSite (functions/verificacaoFotos.js)
const MOTIVOS_FOTO = {
  outro_animal: 'não parece ser o mesmo animal',
  sem_animal: 'não aparece nenhum animal',
  sexual: 'imagem imprópria por cena sexual ou nudez',
  violencia: 'imagem imprópria por violência',
  sangue: 'imagem imprópria por sangue ou ferimentos',
  crueldade: 'imagem imprópria por maus-tratos a animais',
  improprio: 'imagem imprópria',
};

/** Avisos de foto reprovada do usuário, do mais novo ao mais antigo: { id, petId, texto }. */
export function ouvirAvisosFotos(uid, cb, aoErro) {
  return onSnapshot(query(collection(db, 'avisosFotos'), where('userId', '==', uid)), (snaps) => {
    cb(snaps.docs.map((s) => {
      const d = s.data({ serverTimestamps: 'estimate' });
      const foto = d.tipo === 'perfil' ? 'A foto de perfil' : 'Uma foto do álbum';
      const animal = d.nomePet ? `do seu animal ${d.nomePet}` : 'do seu animal';
      return {
        id: s.id, petId: d.petId, quando: instante(d.criadoEm),
        texto: `${foto} ${animal} não foi aprovada. Motivo: ${MOTIVOS_FOTO[d.motivo] || MOTIVOS_FOTO.improprio}.`,
      };
    }).sort((a, b) => (b.quando || 0) - (a.quando || 0)));
  }, aoErro);
}

export const fecharAvisoFoto = (id) => deleteDoc(doc(db, 'avisosFotos', id));

/** Geohash de 10 caracteres, igual ao GeoHashHelper do app. */
function geohash(latitude, longitude) {
  const faixas = [[-180, 180], [-90, 90]];
  const valores = [longitude, latitude];
  let hash = '';
  for (let i = 0, bits = 0; i < 50; i++) {
    const faixa = faixas[i % 2];
    const meio = (faixa[0] + faixa[1]) / 2;
    const acima = valores[i % 2] > meio;
    faixa[acima ? 0 : 1] = meio;
    bits = bits * 2 + (acima ? 1 : 0);
    if (i % 5 === 4) { hash += '0123456789bcdefghjkmnpqrstuvwxyz'[bits]; bits = 0; }
  }
  return hash;
}

/**
 * Responde a um pedido pendente: 'aceito' ou 'recusado' (quem recebe) e
 * 'cancelado' (quem enviou). Ao aceitar, o pet passa para a conta do usuário,
 * sai da adoção e fica em `posicao` ({ latitude, longitude }), se houver. A
 * Cloud Function limparPetTransferido encerra matches, curtidas e conversas.
 * Rejeita com `motivo` 'nao_pendente' se o pedido já não vale.
 */
export function responderTransferencia(uid, transferencia, status, posicao = null) {
  const ref = doc(db, 'transferencias', transferencia.id);
  return comPrazo(() => runTransaction(db, async (t) => {
    const atual = await t.get(ref);
    if (atual.get('status') !== 'pendente') throw impedimento('nao_pendente');
    const { petId, doadorId, recebedorNome, nomePet } = atual.data();
    if (status === 'aceito') {
      const pet = await t.get(doc(db, 'pets', petId));
      if (pet.get('userId') !== doadorId) throw impedimento('nao_pendente');
      const temPosicao = posicao && (posicao.latitude !== 0 || posicao.longitude !== 0);
      t.update(pet.ref, {
        userId: uid, adocaoPet: false, atualizadoEm: serverTimestamp(),
        ...(temPosicao ? { latitude: posicao.latitude, longitude: posicao.longitude, geohash: geohash(posicao.latitude, posicao.longitude) } : {}),
      });
    }
    t.update(ref, { status, atualizadoEm: serverTimestamp() });
    if (status === 'cancelado') return;
    const quem = recebedorNome || 'O destinatário';
    const qual = nomePet || 'seu pet';
    t.set(doc(collection(db, 'notificacoes')), status === 'aceito'
      ? avisoTransferencia(doadorId, 'Transferência aceita! 🎉', `${quem} aceitou ${qual}.`)
      : avisoTransferencia(doadorId, 'Transferência recusada', `${quem} recusou a transferência de ${qual}.`));
  }));
}

/** Mensagem para o suporte (SuporteFragment). */
export const enviarSuporte = (sessao, tipo, descricao) => comPrazo(() => setDoc(doc(collection(db, 'suportes')), {
  userId: sessao.uid, nomeUsuario: sessao.nome || 'Usuário', emailUsuario: sessao.email || '',
  tipo, descricao, status: 'pendente', plataforma: PLATAFORMA, versaoApp: VERSAO_SITE, criadoEm: serverTimestamp(),
}));

// ─── Chat (ChatViewModel, ChatAdocaoActivity e ChatCombinacaoActivity) ───
const instante = (t) => (t && typeof t.toDate === 'function' ? t.toDate() : null);
const COLECAO_CHAT = {
  adocao: ['adocaoConversas', 'adocaoMensagens'],
  match: ['combinacaoConversas', 'combinacaoMensagens'],
};
const colecaoMensagens = (tipo, id) => collection(db, COLECAO_CHAT[tipo][0], id, COLECAO_CHAT[tipo][1]);

/**
 * Escuta as conversas de adoção e as combinações do usuário. `cb(lista)`, da
 * mais recente para a mais antiga: { tipo: 'adocao' | 'match', id, outroId,
 * outroNome, pet, meuPet, ultima, quando, iniciada, oculta }. `pet` é o animal
 * em adoção ou o do outro tutor; `meuPet` só existe em 'match'; `oculta` é a
 * que o usuário excluiu. Encerradas e inativas ficam de fora.
 */
export function ouvirConversas(uid, cb, aoErro) {
  const dados = { interessado: null, tutor: null, match1: null, match2: null };
  const ultimas = new Map();   // match → { parar, valor }; undefined enquanto carrega
  const pets = new Map();
  const nomes = new Map();
  let vez = 0;
  let fim = false;

  const completar = async (mapa, colecao, ids) => {
    const faltam = [...new Set(ids)].filter((id) => id && !mapa.has(id));
    const partes = await Promise.all(pedacos(faltam).map((c) => getDocs(query(collection(db, colecao), where(documentId(), 'in', c)))));
    if (partes.some((r) => r.empty && r.metadata.fromCache)) throw new Error('sem conexão');
    for (const id of faltam) mapa.set(id, null);
    for (const r of partes) for (const s of r.docs) mapa.set(s.id, s);
  };

  async function montar() {
    if (fim || Object.values(dados).some((l) => !l)) return;
    const minha = ++vez;
    const adocoes = new Map([...dados.interessado, ...dados.tutor].map((s) => [s.id, s]));
    const matches = new Map([...dados.match1, ...dados.match2].map((s) => [s.id, s]));
    for (const [id, s] of matches) if (s.get('ativo') === false || !s.get('petId1') || !s.get('petId2')) matches.delete(id);
    for (const [id, s] of adocoes) if (s.get('encerrada') === true || !s.get('petId')) adocoes.delete(id);

    // A última mensagem das combinações fica só na subcoleção
    for (const [id, u] of ultimas) if (!matches.has(id)) { u.parar(); ultimas.delete(id); }
    for (const [id, s] of matches) {
      if (s.get('conversaIniciada') !== true || ultimas.has(id)) continue;
      const u = { valor: undefined, parar: () => {} };
      ultimas.set(id, u);
      u.parar = onSnapshot(query(colecaoMensagens('match', id), orderBy('timestamp', 'desc'), limit(1)), (r) => {
        const d = r.docs[0]?.data({ serverTimestamps: 'estimate' });
        u.valor = d ? { texto: d.message || '', quando: instante(d.timestamp) } : null;
        montar();
      }, (e) => { console.warn('Sem a última mensagem', e); u.valor = null; montar(); });
    }
    if ([...ultimas.values()].some((u) => u.valor === undefined)) return;

    const outroDe = (s) => (s.get('tutorId') === uid ? s.get('interessadoId') : s.get('tutorId'));
    const outroDoMatch = (s) => (s.get('userId1') === uid ? s.get('userId2') : s.get('userId1'));
    try {
      await Promise.all([
        completar(pets, 'pets', [...[...adocoes.values()].map((s) => s.get('petId')), ...[...matches.values()].flatMap((s) => [s.get('petId1'), s.get('petId2')])]),
        completar(nomes, 'usuarios', [...[...adocoes.values()].map(outroDe), ...[...matches.values()].map(outroDoMatch)]),
      ]);
    } catch (e) { if (minha === vez && !fim) aoErro(e); return; }
    if (minha !== vez || fim) return;

    const nome = (id) => nomes.get(id)?.get('nome') || '';
    const petCurto = (s) => { const p = petDe(s); return { id: p.id, nome: p.nome || 'Pet', imageUrl: p.imageUrl || '', recorte: p.recorte }; };
    const lista = [];
    for (const [id, s] of adocoes) {
      const d = s.data({ serverTimestamps: 'estimate' });
      const p = pets.get(d.petId);
      const outroId = outroDe(s);
      lista.push({
        tipo: 'adocao', id, outroId, outroNome: nome(outroId) || (outroId === d.interessadoId ? d.interessadoNome : '') || '',
        tutorId: d.tutorId, interessadoId: d.interessadoId, souTutor: d.tutorId === uid, meuPet: null,
        pet: p ? petCurto(p) : { id: d.petId, nome: d.petNome || 'Pet', imageUrl: d.petImageUrl || '', recorte: null },
        perdido: d.perdido === true, ultima: d.ultimaMensagem || '', quando: instante(d.ultimaMensagemTime), iniciada: Boolean(d.ultimaMensagem),
        oculta: Array.isArray(d.deletadaPor) && d.deletadaPor.includes(uid),
      });
    }
    for (const [id, s] of matches) {
      const d = s.data();
      const [p1, p2] = [pets.get(d.petId1), pets.get(d.petId2)];
      if (!p1 || !p2) continue;
      const [meu, outro] = p1.get('userId') === uid ? [p1, p2] : [p2, p1];
      if (meu.get('userId') !== uid) continue;   // o pet já não é deste usuário
      const u = ultimas.get(id)?.valor;
      const outroId = outroDoMatch(s);
      lista.push({
        tipo: 'match', id, outroId, outroNome: nome(outroId), souTutor: false, pet: petCurto(outro), meuPet: petCurto(meu),
        ultima: u?.texto || '', quando: u?.quando || instante(d.dataMatch), iniciada: d.conversaIniciada === true,
        oculta: Array.isArray(d.deletadaPor) && d.deletadaPor.includes(uid),
      });
    }
    cb(lista.sort((a, b) => (b.quando || 0) - (a.quando || 0)));
  }

  const escutar = (chave, colecao, campo) => onSnapshot(
    query(collection(db, colecao), where(campo, '==', uid)), { includeMetadataChanges: true }, (r) => {
      // Sem conexão a resposta vem vazia do cache; espera a do servidor
      if (r.metadata.fromCache && r.empty) { if (!dados[chave]) aoErro(new Error('sem conexão')); return; }
      if (dados[chave] && !r.docChanges().length) return;
      dados[chave] = r.docs;
      montar();
    }, aoErro);
  const parar = [
    escutar('interessado', 'adocaoConversas', 'interessadoId'), escutar('tutor', 'adocaoConversas', 'tutorId'),
    escutar('match1', 'matches', 'userId1'), escutar('match2', 'matches', 'userId2'),
  ];
  return () => { fim = true; parar.forEach((f) => f()); ultimas.forEach((u) => u.parar()); };
}

/** Escuta as últimas `n` mensagens: `cb([{ id, minha, texto, quando, enviando }], temMais)`. */
export function ouvirMensagens(uid, conversa, n, cb, aoErro) {
  return onSnapshot(query(colecaoMensagens(conversa.tipo, conversa.id), orderBy('timestamp'), limitToLast(n)), { includeMetadataChanges: true }, (r) => {
    if (r.empty && r.metadata.fromCache) return;   // ainda sem a resposta do servidor
    cb(r.docs.map((s) => {
      const d = s.data({ serverTimestamps: 'estimate' });
      return { id: s.id, minha: d.senderId === uid, texto: d.message || '', quando: instante(d.timestamp), enviando: s.metadata.hasPendingWrites };
    }).filter((m) => m.texto), r.size >= n);
  }, aoErro);
}

/** Cria a conversa sobre um pet em adoção ou perdido (`perdido` é só do site, para a etiqueta; só na primeira mensagem) e devolve o id. */
export async function criarConversaAdocao(sessao, conversa) {
  const ref = doc(collection(db, 'adocaoConversas'));
  await comPrazo(() => setDoc(ref, {
    conversaId: ref.id, petId: conversa.pet.id, tutorId: conversa.tutorId,
    interessadoId: sessao.uid, interessadoNome: sessao.nome || '',
    petNome: conversa.pet.nome, petImageUrl: conversa.pet.imageUrl,
    criadoEm: serverTimestamp(), ultimaMensagem: '', ultimaMensagemTime: serverTimestamp(),
    ...(conversa.perdido ? { perdido: true } : {}),
  }));
  return ref.id;
}

/**
 * Envia a mensagem, atualiza a conversa e cria a notificação que a função
 * enviarNotificacaoPush manda ao celular do outro, tudo junto. Quem tinha
 * excluído a conversa e volta a escrever nela torna a vê-la na lista.
 */
export function enviarMensagem(sessao, conversa, texto) {
  const { tipo, id, pet, meuPet, outroId } = conversa;
  const lote = writeBatch(db);
  const ref = doc(colecaoMensagens(tipo, id));
  const mensagem = { senderId: sessao.uid, receiverId: outroId, message: texto, timestamp: serverTimestamp() };
  const ultima = { ultimaMensagem: texto, ultimaMensagemTime: serverTimestamp() };
  const aviso = {
    userId: outroId, message: texto.length > 80 ? texto.slice(0, 80) + '…' : texto,
    timestamp: serverTimestamp(), read: false, sent: false,
  };
  if (tipo === 'adocao') {
    lote.set(ref, mensagem);
    lote.update(doc(db, 'adocaoConversas', id), { ...ultima, ...(conversa.oculta ? { deletadaPor: arrayRemove(sessao.uid) } : {}) });
    lote.set(doc(collection(db, 'notificacoes')), {
      ...aviso, type: 'mensagem_adocao', title: `Nova mensagem sobre ${pet.nome || 'um pet'}`,
      petId: pet.id, tutorId: conversa.tutorId, interessadoId: conversa.interessadoId,
      petNome: pet.nome, petImageUrl: pet.imageUrl, conversaId: id,
    });
  } else {
    lote.set(ref, { ...mensagem, messageId: ref.id, matchId: id, senderPetId: meuPet.id, receiverPetId: pet.id });
    lote.set(doc(db, 'combinacaoConversas', id), { matchId: id, ...ultima }, { merge: true });
    if (!conversa.iniciada || conversa.oculta) {
      lote.update(doc(db, 'matches', id), { conversaIniciada: true, ...(conversa.oculta ? { deletadaPor: arrayRemove(sessao.uid) } : {}) });
    }
    // "my" e "other" do ponto de vista de quem recebe
    lote.set(doc(collection(db, 'notificacoes')), {
      ...aviso, type: 'mensagem', title: `${meuPet.nome || 'Alguém'} te enviou uma mensagem`, matchId: id,
      myPetId: pet.id, myPetName: pet.nome, myPetImageUrl: pet.imageUrl,
      otherPetId: meuPet.id, otherPetName: meuPet.nome, otherPetImageUrl: meuPet.imageUrl,
    });
  }
  return lote.commit();
}

/** Tira a conversa da lista de quem excluiu; o outro continua a vê-la. */
export const excluirConversa = (uid, conversa) => comPrazo(() => updateDoc(
  doc(db, conversa.tipo === 'adocao' ? 'adocaoConversas' : 'matches', conversa.id), { deletadaPor: arrayUnion(uid) }));

/** Denuncia e bloqueia nas duas pontas (DenunciaBottomSheet / BloqueioHelper.bloquear). */
export function denunciarEBloquear(uid, conversa, motivo, descricao) {
  const outro = conversa.outroId;
  const lote = writeBatch(db);
  lote.set(doc(collection(db, 'denuncias')), {
    denuncianteId: uid, denunciadoId: outro, conversaId: conversa.id || '', tipo: conversa.tipo === 'adocao' ? 'adocao' : 'combinacao',
    motivo, descricao, status: 'pendente', criadoEm: serverTimestamp(),
  });
  lote.set(doc(db, 'usuarios', uid, 'bloqueios', outro), { bloqueadoId: outro, bloqueadoEm: serverTimestamp() });
  lote.set(doc(db, 'usuarios', outro, 'bloqueadoPor', uid), { bloqueadorId: uid, bloqueadoEm: serverTimestamp() });
  return comPrazo(() => lote.commit());
}

/** Dados para começar a conversa com o tutor de um pet em adoção ou perdido, ou null se não for possível. */
export async function prepararConversaAdocao(sessao, petId) {
  const [[p], alerta] = await Promise.all([buscarPetsPorIds([petId]), getDoc(doc(db, 'animaisPerdidos', petId))]);
  const perdido = alerta.exists() && alerta.get('animalPerdido') !== false;
  if (!p || (p.adocaoPet !== true && !perdido) || p.ativo === false || p.falecido || !p.userId || p.userId === sessao.uid) return null;
  const tutor = await getDoc(doc(db, 'usuarios', p.userId));
  if (!tutor.exists() || tutor.get('ativo') === false) return null;
  return {
    tipo: 'adocao', id: null, outroId: p.userId, outroNome: tutor.get('nome') || '', tutorId: p.userId, interessadoId: sessao.uid,
    souTutor: false, meuPet: null, pet: { id: p.id, nome: p.nome || 'Pet', imageUrl: p.imageUrl || '', recorte: p.recorte },
    perdido, ultima: '', quando: null, iniciada: false, oculta: false,
  };
}

// ─── Tinpet (TinpetFragment / TinpetViewModel) ───────────────────────────
/** Compara textos livres sem acentos, espaços nem maiúsculas (PetUtils.normalizar). */
export const chaveTexto = (t) => normalizar(t).replace(/[^a-z0-9]/g, '');
/** 'macho', 'femea' ou o texto normalizado; o app já gravou o sexo de formas diferentes. */
export function sexoDe(sexo) {
  const k = chaveTexto(sexo);
  return SEXOS.pai.includes(k) ? 'macho' : SEXOS.mae.includes(k) ? 'femea' : k;
}
const podeCombinar = (p) => p.ativo !== false && !p.falecido && p.adocaoPet !== true && chaveTexto(String(p.adocaoPet)) !== 'sim' && Boolean(p.nome.trim() && (p.nomeCientifico || '').trim() && chaveTexto(p.sexoPet));

/** Espécie igual, sexo diferente e, quando as duas estão preenchidas, a mesma raça. */
export function saoCompativeis(a, b) {
  const [racaA, racaB] = [chaveTexto(a.raca), chaveTexto(b.raca)];
  return chaveTexto(a.nomeCientifico) === chaveTexto(b.nomeCientifico) && sexoDe(a.sexoPet) !== sexoDe(b.sexoPet) && (!racaA || !racaB || racaA === racaB);
}

/**
 * O que define os pares do usuário: { temPets, meus, feitas, bloqueados, parentes }.
 * `meus` são os pets que podem combinar; `feitas` tem "meuPet>outroPet" de cada
 * curtida ou descarte; `parentes` são ancestrais, descendentes e irmãos deles.
 */
export async function prepararTinpet(uid) {
  const [pets, interacoes, bloqueados] = await Promise.all([
    getDocs(query(collection(db, 'pets'), where('userId', '==', uid))),
    getDocs(query(collection(db, 'interacoes'), where('fromUserId', '==', uid))),
    buscarBloqueados(uid),
  ]);
  if ([pets, interacoes].some((r) => r.empty && r.metadata.fromCache)) throw new Error('sem conexão');
  const meus = pets.docs.map(petDe).filter(podeCombinar);
  const pais = [...new Set(meus.flatMap((p) => [p.paiId, p.maeId]).filter(Boolean))];
  const parentes = new Set(pais);

  const descer = async () => {
    const vistos = new Set(meus.map((p) => p.id));
    for (let nivel = [...vistos]; nivel.length;) {
      nivel = (await buscarFilhosDe(nivel)).map((p) => p.id).filter((id) => !vistos.has(id));
      nivel.forEach((id) => { vistos.add(id); parentes.add(id); });
    }
  };
  const subir = async () => {
    const vistos = new Set(pais);
    for (let nivel = pais; nivel.length;) {
      nivel = [...new Set((await buscarPetsPorIds(nivel)).flatMap((p) => [p.paiId, p.maeId]))].filter((id) => id && !vistos.has(id));
      nivel.forEach((id) => { vistos.add(id); parentes.add(id); });
    }
  };
  const irmaos = async () => { (await buscarFilhosDe(pais)).forEach((p) => parentes.add(p.id)); };
  await Promise.all([descer(), subir(), irmaos()]);

  return {
    temPets: !pets.empty, meus, bloqueados, parentes,
    feitas: new Set(interacoes.docs.map((s) => `${s.get('fromPetId')}>${s.get('toPetId')}`)),
  };
}

/** Início da busca: uma posição para cada grupo de até 30 espécies. */
export const iniciarBuscaTinpet = (meus) => pedacos([...new Set(meus.map((p) => p.nomeCientifico.trim()))])
  .map((especies) => ({ especies, depois: null, fim: false }));

/**
 * Próxima página (50 por grupo) dos pets que passam em `serve`, sem os de
 * contas desativadas. Avança as posições em `busca`; acabou quando todas têm `fim`.
 */
export async function buscarPaginaTinpet(uid, busca, serve) {
  const PAGINA = 50;
  const abertos = busca.filter((g) => !g.fim);
  const paginas = await Promise.all(abertos.map((g) => getDocs(query(collection(db, 'pets'), where('nomeCientifico', 'in', g.especies),
    orderBy(documentId()), ...(g.depois ? [startAfter(g.depois)] : []), limit(PAGINA)))));
  if (paginas.some((r) => r.metadata.fromCache && r.size < PAGINA)) throw new Error('sem conexão');
  const pets = paginas.flatMap((r) => r.docs.map(petDe))
    .filter((p) => p.userId && p.userId !== uid && podeCombinar(p) && String(p.imageUrl || '').trim() && serve(p));
  const ativos = await semDonosInativos(pets);
  paginas.forEach((r, i) => { abertos[i].fim = r.size < PAGINA; abertos[i].depois = r.docs.at(-1)?.id ?? abertos[i].depois; });
  return ativos;
}

/** Grava a curtida ('like') ou o descarte ('dislike') com os campos do app e devolve o id. */
export async function registrarInteracao(uid, meu, outro, tipo) {
  const ref = doc(collection(db, 'interacoes'));
  await setDoc(ref, {
    interactionId: ref.id, fromPetId: meu.id, fromUserId: uid, toPetId: outro.id, toUserId: outro.userId,
    interactionType: tipo, timestamp: serverTimestamp(),
  });
  return ref.id;
}

/**
 * Espera até 20 s pelo matchId que a função criarMatchAoCurtir anota na curtida
 * quando ela é recíproca. Depois disso o match ainda chega pelo Chat.
 */
export function aguardarMatch(interacaoId, cb) {
  let prazo = 0;
  const parar = onSnapshot(doc(db, 'interacoes', interacaoId), (s) => {
    const matchId = s.get('matchId');
    if (!matchId) return;
    clearTimeout(prazo);
    parar();
    cb(matchId);
  }, (e) => console.warn('Escuta do match encerrada', e));
  prazo = setTimeout(parar, 20000);
}

// ─── Login com e-mail e senha ────────────────────────────────────────────
/**
 * Devolve { perfil } no sucesso, { erroSenha } quando o e-mail ou a senha
 * estão errados (para marcar o campo) ou { aviso } para os demais casos.
 */
export async function entrarComEmail(email, senha) {
  if (!configurado) return { aviso: MSG.indisponivel };
  const espera = bloqueioRestante(email);
  if (espera > 0) return { aviso: `Muitas tentativas de login. Tente novamente em ${formatarEspera(espera)}.` };

  fluxoEmAndamento = true;
  try {
    const { user } = await signInWithEmailAndPassword(auth, email, senha);
    registrarSucesso(email);
    const perfil = await concluirLogin(user);
    return perfil ? { perfil } : {};
  } catch (e) {
    if (credencialInvalida(e)) {
      registrarFalha(email);
      return { erroSenha: MSG.credenciaisInvalidas };
    }
    return { aviso: mensagemErro(e) };
  } finally {
    marcarConectado(Boolean(auth.currentUser));
    fluxoEmAndamento = false;
  }
}

// ─── Login com Google ────────────────────────────────────────────────────
export async function entrarComGoogle() {
  if (!configurado) return { aviso: MSG.indisponivel };
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  fluxoEmAndamento = true;
  try {
    const resultado = await signInWithPopup(auth, provider);
    const user = resultado.user;
    const snap = await getDoc(doc(db, 'usuarios', user.uid));
    if (snap.exists()) {
      const perfil = await concluirLogin(user);
      return perfil ? { perfil } : {};
    }
    // Primeiro acesso: aceite dos termos antes de criar a conta
    return await criarContaGoogle(user);
  } catch (e) {
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return {};
    if (e.code === 'auth/account-exists-with-different-credential') return await vincularGoogle(e);
    return { aviso: mensagemErro(e) };
  } finally {
    marcarConectado(Boolean(auth.currentUser));
    fluxoEmAndamento = false;
  }
}

async function criarContaGoogle(user) {
  const caixa = document.createElement('label');
  caixa.className = 'termos';
  caixa.innerHTML = '<input type="checkbox"/> <span>Li e aceito os <a href="/privacidade/" target="_blank" rel="noopener">Termos de Uso e Política de Privacidade</a></span>';
  const cbx = caixa.querySelector('input');
  const nome = user.displayName || 'Usuário';

  const r = await dialogo({
    titulo: `Bem-vindo, ${user.displayName || 'você'}!`,
    mensagem: 'Antes de criar sua conta, leia e aceite nossos Termos de Uso e Política de Privacidade.',
    conteudo: caixa,
    botoes: [{ id: 'cancelar', texto: 'Cancelar' }, { id: 'continuar', texto: 'Continuar', principal: true }],
    validar: (id) => {
      if (id === 'continuar' && !cbx.checked) { toast(MSG.aceitarTermos); return false; }
      return true;
    },
    fechavel: false,
  });

  if (r !== 'continuar') {
    // Recusou os termos: apaga o registro recém-criado no Auth, sem deixar conta órfã
    await deleteUser(user).catch((e) => console.warn('Não foi possível apagar a conta recusada', e));
    await signOut(auth);
    return {};
  }

  try {
    await setDoc(doc(db, 'usuarios', user.uid), {
      userId: user.uid,
      nome,
      email: user.email || '',
      fotoPerfil: user.photoURL || null,
      loginGoogle: true,
      provedor: 'google',
      criadoEm: serverTimestamp(),
      ultimoAcesso: serverTimestamp(),
      ativo: true,
      versaoApp: VERSAO_SITE,
      plataforma: PLATAFORMA,
      tipoUsuario: 'cliente',
      emailVerificado: true, // o Google já verifica o e-mail
      termoAceito: true,
      termoVersao: TERMO_VERSAO,
      termoAceitoEm: serverTimestamp(),
    });
    toast(`Bem-vindo, ${nome}!`, 'sucesso');
    return { perfil: { uid: user.uid, nome, email: user.email }, novo: true };
  } catch (e) {
    console.error('Erro ao criar usuário Google', e);
    await signOut(auth);
    return { aviso: 'Não foi possível criar sua conta. Tente novamente.' };
  }
}

/**
 * O e-mail do Google já tem conta com senha: pede a senha, entra e vincula
 * o Google à conta existente (cenário 2 da LoginActivity).
 */
async function vincularGoogle(erro) {
  const pendente = GoogleAuthProvider.credentialFromError(erro);
  const email = erro.customData && erro.customData.email;
  if (!pendente || !email) return { aviso: MSG.erroInesperado };

  const { wrap, input } = campoDialogo({ rotulo: 'Senha', tipo: 'password', autocomplete: 'current-password' });
  let perfil = null;
  const r = await dialogo({
    titulo: 'Vincular conta Google',
    mensagem: `Já existe uma conta com o e-mail ${email}.\n\nDigite a senha dela para vincular o acesso pelo Google.`,
    conteudo: wrap,
    botoes: [{ id: 'cancelar', texto: 'Cancelar' }, { id: 'vincular', texto: 'Vincular', principal: true }],
    fechavel: false,
    validar: async (id) => {
      if (id !== 'vincular') return true;
      if (input.value.length < SENHA_MIN) { erroCampo(input, MSG.senhaCurta); return false; }
      const espera = bloqueioRestante(email);
      if (espera > 0) { erroCampo(input, `Muitas tentativas. Tente novamente em ${formatarEspera(espera)}.`); return false; }
      try {
        const { user } = await signInWithEmailAndPassword(auth, email, input.value);
        registrarSucesso(email);
        await linkWithCredential(user, pendente);
        perfil = await concluirLogin(user);
        return true;
      } catch (e) {
        if (credencialInvalida(e)) { registrarFalha(email); erroCampo(input, 'Senha inválida'); return false; }
        erroCampo(input, mensagemErro(e));
        return false;
      }
    },
  });
  if (r !== 'vincular') return {};
  if (perfil) toast('Contas vinculadas com sucesso!', 'sucesso');
  return perfil ? { perfil } : {};
}

// ─── Recuperação de senha ────────────────────────────────────────────────
export async function esqueciSenha(emailInicial = '') {
  if (!configurado) { toast(MSG.indisponivel); return; }
  const { wrap, input } = campoDialogo({ rotulo: 'E-mail', tipo: 'email', autocomplete: 'email', valor: emailInicial });
  let enviadoPara = null;
  const r = await dialogo({
    titulo: 'Recuperar senha',
    mensagem: 'Digite seu e-mail para receber as instruções de recuperação:',
    conteudo: wrap,
    botoes: [{ id: 'cancelar', texto: 'Cancelar' }, { id: 'enviar', texto: 'Enviar', principal: true }],
    validar: async (id) => {
      if (id !== 'enviar') return true;
      const email = input.value.trim();
      if (!email) { erroCampo(input, MSG.emailObrigatorio); return false; }
      if (!emailValido(email)) { erroCampo(input, MSG.emailInvalido); return false; }
      try {
        await sendPasswordResetEmail(auth, email);
        enviadoPara = email;
        return true;
      } catch (e) {
        erroCampo(input, e.code === 'auth/user-not-found'
          ? 'Este email não está cadastrado em nosso sistema.'
          : (e.code === 'auth/network-request-failed' ? 'Erro de conexão. Verifique sua internet.' : 'Erro ao enviar email. Tente novamente.'));
        return false;
      }
    },
  });
  if (r === 'enviar' && enviadoPara) {
    await dialogo({
      titulo: 'Email enviado!',
      mensagem: `As instruções para recuperar sua senha foram enviadas para:\n\n${enviadoPara}\n\nVerifique sua caixa de entrada e também a pasta de spam.`,
      botoes: [{ id: 'ok', texto: 'OK', principal: true }],
    });
  }
}

// ─── Cadastro com e-mail e senha ─────────────────────────────────────────
/**
 * Devolve { perfil } no sucesso, { erroEmail } / { erroSenha } para marcar
 * o campo, ou { aviso } para os demais casos.
 */
export async function cadastrar(nome, email, senha) {
  if (!configurado) return { aviso: MSG.indisponivel };
  const bloqueio = motivoBloqueioCadastro();
  if (bloqueio) return { aviso: bloqueio };

  fluxoEmAndamento = true;
  try {
    let user;
    try {
      ({ user } = await createUserWithEmailAndPassword(auth, email, senha));
    } catch (e) {
      if (e.code === 'auth/email-already-in-use') return { erroEmail: MSG.emailExistente };
      if (e.code === 'auth/invalid-email') return { erroEmail: MSG.emailInvalido };
      if (e.code === 'auth/weak-password') return { erroSenha: MSG.senhaFraca };
      return { aviso: mensagemErro(e) };
    }
    registrarCadastro();

    const dados = {
      userId: user.uid,
      nome: nome.trim(),
      email: email.trim(),
      fotoPerfil: null,
      criadoEm: serverTimestamp(),
      ultimoAcesso: serverTimestamp(),
      ativo: true,
      versaoApp: VERSAO_SITE,
      plataforma: PLATAFORMA,
      tipoUsuario: 'cliente',
      loginGoogle: false,
      provedor: 'email',
      emailVerificado: user.emailVerified,
      // Registro do aceite dos Termos de Uso — obrigatório para fins legais (LGPD)
      termoAceito: true,
      termoVersao: TERMO_VERSAO,
      termoAceitoEm: serverTimestamp(),
    };

    // Se gravar os dados falhar, oferece tentar de novo; desistindo, apaga o
    // registro no Auth para o e-mail não ficar preso a uma conta sem dados.
    for (;;) {
      try {
        await setDoc(doc(db, 'usuarios', user.uid), dados);
        break;
      } catch (e) {
        console.error('Erro ao salvar usuário', e);
        const r = await dialogo({
          titulo: MSG.erroRede,
          mensagem: 'Não foi possível salvar seus dados. Deseja tentar novamente?',
          botoes: [{ id: 'nao', texto: 'Não' }, { id: 'sim', texto: 'Sim', principal: true }],
          fechavel: false,
        });
        if (r !== 'sim') {
          await deleteUser(user).catch(() => signOut(auth));
          return { aviso: 'Cadastro cancelado. Tente novamente mais tarde.' };
        }
      }
    }

    sendEmailVerification(user).catch((e) => console.warn('Falha ao enviar e-mail de verificação', e));
    await dialogo({
      titulo: 'Verifique seu e-mail',
      mensagem: `Conta criada com sucesso!\n\nEnviamos um e-mail de verificação para:\n${email.trim()}\n\nVerifique sua caixa de entrada (e a pasta de spam) para confirmar seu endereço. Você já pode usar o app normalmente.`,
      botoes: [{ id: 'ok', texto: 'Continuar', principal: true }],
      fechavel: false,
    });
    return { perfil: { uid: user.uid, nome: dados.nome, email: dados.email }, novo: true };
  } finally {
    marcarConectado(Boolean(auth.currentUser));
    fluxoEmAndamento = false;
  }
}
