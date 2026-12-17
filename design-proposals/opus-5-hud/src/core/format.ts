// pt-BR formatting and labels shared by every proposal.

const intFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const decFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

export function num(v: number): string {
  return Number.isInteger(v) ? intFmt.format(v) : decFmt.format(v);
}

export function compact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1000) return `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return intFmt.format(v);
}

export function signedK(v: number): string {
  const s = (Math.abs(v) / 1000).toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${s}k`;
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function cell(v: unknown): string {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'number') return num(v);
  return String(v);
}

/** SQL aliases are unaccented snake_case: restore the accents of common pt-BR words. The real
    fix is a display label per column in the chart contract (roadmap 16.1). */
const ACCENTS: Record<string, string> = {
  medio: 'médio', media: 'média', medios: 'médios', medias: 'médias', colocacao: 'colocação', diferenca: 'diferença',
  dragao: 'dragão', dragoes: 'dragões', vitima: 'vítima', vitimas: 'vítimas', vitoria: 'vitória', vitorias: 'vitórias',
  campeao: 'campeão', campeoes: 'campeões', posicao: 'posição', regiao: 'região', duracao: 'duração', numero: 'número',
  participacao: 'participação', assistencias: 'assistências', assistencia: 'assistência', barao: 'barão', baroes: 'barões',
  arauto: 'arauto', inibidor: 'inibidor', ouro: 'ouro', visao: 'visão', estatistica: 'estatística', pontuacao: 'pontuação',
  minimo: 'mínimo', maximo: 'máximo', proporcao: 'proporção', funcao: 'função', partidas: 'partidas', temporada: 'temporada',
};

/** Column names come from SQL aliases (snake_case); show them readable. */
export function columnLabel(c: string): string {
  const t = c
    .split('_')
    .map((w) => ACCENTS[w.toLowerCase()] ?? w)
    .join(' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export const dragonNames: Record<string, string> = {
  Cloud: 'Nuvem',
  Mountain: 'Montanha',
  Infernal: 'Infernal',
  Ocean: 'Oceano',
  Hextech: 'Hextec',
  Chemtech: 'Quimtec',
  Elder: 'Ancião',
};

export const roleNames: Record<string, string> = {
  top: 'Topo',
  jungle: 'Selva',
  mid: 'Meio',
  adc: 'Atirador',
  support: 'Suporte',
};

export const laneNames: Record<string, string> = { top: 'topo', mid: 'meio', bot: 'inferior' };

export const towerNames: Record<string, string> = {
  outer: 'externa',
  inner: 'interna',
  base: 'da base',
  nexus: 'do Nexus',
};

/** Short pt-BR label of an event, e.g. "Dragão Montanha", "Torre externa (meio)". */
export function eventLabel(type: string, subtype: string | null, lane: string | null): string {
  switch (type) {
    case 'kill':
      return 'Abate';
    case 'dragon':
      return `Dragão ${dragonNames[subtype ?? ''] ?? subtype ?? ''}`.trim();
    case 'void_grub':
      return 'Larva do Vazio';
    case 'rift_herald':
      return 'Arauto';
    case 'baron':
      return 'Barão';
    case 'atakhan':
      return 'Atakhan';
    case 'tower':
      return `Torre ${towerNames[subtype ?? ''] ?? ''}${lane ? ` (${laneNames[lane] ?? lane})` : ''}`.trim();
    case 'inhibitor':
      return `Inibidor${lane ? ` (${laneNames[lane] ?? lane})` : ''}`;
    case 'turret_plate':
      return 'Placa';
    default:
      return type;
  }
}
