/** Localização usada nas buscas por perto (Adoção): GPS do navegador ou cidade escolhida. */
const semAcento = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

let cidades = null;
/** Municípios do Brasil: [{ rotulo, latitude, longitude, ... }]. */
async function carregarCidades() {
  if (cidades) return cidades;
  const r = await fetch('/conta/municipios.json');
  if (!r.ok) throw new Error(`municipios: HTTP ${r.status}`);
  cidades = Object.entries(await r.json()).flatMap(([uf, { cidades: nomes }]) => Object.entries(nomes).map(([nome, [latitude, longitude]]) => (
    { nome, uf, latitude, longitude, chave: semAcento(nome), rotulo: `${nome}, ${uf}` })));
  return cidades;
}

/** Até 8 cidades para o texto digitado ("campinas" ou "campinas, sp"), as que começam com ele primeiro. */
export async function buscarCidades(texto) {
  const [nome, uf = ''] = semAcento(texto).split(',').map((x) => x.trim());
  const ordem = (c) => (c.chave === nome ? 0 : c.chave.startsWith(nome) ? 1 : 2);
  return (await carregarCidades())
    .filter((c) => c.chave.includes(nome) && c.uf.toLowerCase().startsWith(uf.slice(0, 2)))
    .sort((a, b) => ordem(a) - ordem(b) || a.nome.localeCompare(b.nome, 'pt-BR'))
    .slice(0, 8);
}

/** Posição atual pelo navegador; rejeita se a pessoa negar ou se não houver sinal. */
export function pedirPosicao() {
  return new Promise((ok, erro) => {
    if (!navigator.geolocation) { erro(new Error('sem geolocalização')); return; }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => ok({ latitude: coords.latitude, longitude: coords.longitude }),
      erro, { timeout: 15000, maximumAge: 600000 });
  });
}

const valida = (p) => typeof p.latitude === 'number' && typeof p.longitude === 'number' && !(p.latitude === 0 && p.longitude === 0);
/** Distância em km (Haversine, como no app), ou Infinity se faltar a posição de um dos dois. */
export function distanciaKm(a, b) {
  if (!valida(a) || !valida(b)) return Infinity;
  const rad = Math.PI / 180;
  const h = Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2
    + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
