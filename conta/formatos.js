/** Textos das informações do pet (PetUtils do app), usados em tinpet/ e perfil/pet/. */
const vazio = (v) => v === undefined || v === null || String(v).trim() === '';
function lerData(t) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec((t || '').trim());
  return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
}
export function idadeEntre(nasc, fim) {
  const n = lerData(nasc);
  if (!n) return '';
  const f = (fim && lerData(fim)) || new Date();
  let anos = f.getFullYear() - n.getFullYear();
  let meses = f.getMonth() - n.getMonth();
  if (f.getDate() < n.getDate()) meses--;
  if (meses < 0) { anos--; meses += 12; }
  if (anos < 0) return '';
  const partes = [];
  if (anos > 0) partes.push(anos === 1 ? '1 ano' : `${anos} anos`);
  if (meses > 0) partes.push(meses === 1 ? '1 mês' : `${meses} meses`);
  return partes.length ? partes.join(' e ') : 'Menos de 1 mês';
}
export function formatarSexo(s) {
  const v = (s || '').trim();
  const k = v.toLowerCase();
  if (['m', 'macho', 'masculino'].includes(k)) return 'Macho';
  if (['f', 'femea', 'fêmea', 'feminino'].includes(k)) return 'Fêmea';
  return v ? v[0].toUpperCase() + v.slice(1) : '';
}
const num = (n, casas) => n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
export function formatarPeso(p) {
  if (vazio(p)) return '';
  const kg = parseFloat(String(p).trim().replace(/kg|ton|t|g|\s/gi, '').replace(',', '.'));
  if (Number.isNaN(kg)) return `${p} kg`;
  if (kg >= 1000) return kg / 1000 >= 10 ? `${num(kg / 1000, 0)} t` : `${num(kg / 1000, 2)} t`;
  if (kg >= 1) return `${num(kg, 0)} kg`;
  return `${num(kg * 1000, 0)} g`;
}
export function formatarAltura(a) {
  if (vazio(a)) return '';
  const cm = parseFloat(String(a).trim().replace(/mm|cm|m|\s/gi, '').replace(',', '.'));
  if (Number.isNaN(cm)) return `${a} cm`;
  if (cm >= 100) return `${num(cm / 100, 2)} m`;
  if (cm >= 1) return `${num(cm, 1)} cm`;
  return `${num(cm * 10, 0)} mm`;
}
