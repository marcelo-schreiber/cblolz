// Loads the shared fixtures. JSON is bundled; images become hashed assets (never inlined, for CSP img-src).
import answersJson from '../../../_fixtures/answers.json';
import gameJson from '../../../_fixtures/game.json';
import playersJson from '../../../_fixtures/players.json';
import eventsJson from '../../../_fixtures/events.json';
import teamFramesJson from '../../../_fixtures/team_frames.json';
import playerFramesJson from '../../../_fixtures/player_frames.json';
import purchasesJson from '../../../_fixtures/item_purchases.json';
import mapUrl from '../../../_fixtures/img/map/map11.png';
import type {
  AnswerFixture,
  Game,
  GameEvent,
  ItemPurchase,
  Player,
  PlayerFrame,
  TeamFrame,
} from './types';

export const answers = answersJson as unknown as AnswerFixture[];
export const game = (gameJson as unknown as Game[])[0]!;
export const players = playersJson as unknown as Player[];
export const events = eventsJson as unknown as GameEvent[];
export const teamFrames = teamFramesJson as unknown as TeamFrame[];
export const playerFrames = playerFramesJson as unknown as PlayerFrame[];
export const purchases = purchasesJson as unknown as ItemPurchase[];
export const mapImage: string = mapUrl;

const championGlob = import.meta.glob<string>('../../../_fixtures/img/champion/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const itemGlob = import.meta.glob<string>('../../../_fixtures/img/item/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});

function byBaseName(glob: Record<string, string>): Map<string, string> {
  const out = new Map<string, string>();
  for (const [path, url] of Object.entries(glob)) {
    const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.png$/, '');
    out.set(name, url);
  }
  return out;
}

const championImages = byBaseName(championGlob);
const itemImages = byBaseName(itemGlob);

export function championImage(ddragonKey: string): string | undefined {
  return championImages.get(ddragonKey);
}

export function itemImage(id: number): string | undefined {
  return itemImages.get(String(id));
}

/** Item names in pt-BR, taken from the purchase log (the only place the fixtures name items). */
const itemNames = new Map<number, string>();
for (const p of purchases) itemNames.set(p.item_id, p.item);
export function itemName(id: number): string {
  return itemNames.get(id) ?? `Item ${id}`;
}

export const blueTeamId = players.find((p) => p.side === 'blue')!.team_id;
export const redTeamId = players.find((p) => p.side === 'red')!.team_id;
export const bluePlayers = players.filter((p) => p.side === 'blue');
export const redPlayers = players.filter((p) => p.side === 'red');
export const playerByNick = new Map(players.map((p) => [p.nickname, p]));
export const lastMinute = Math.max(...teamFrames.map((f) => f.minute));

export function sideOfTeam(teamId: number): 'blue' | 'red' {
  return teamId === blueTeamId ? 'blue' : 'red';
}

export function answerById(id: string | null): AnswerFixture | undefined {
  return answers.find((a) => a.id === id);
}
