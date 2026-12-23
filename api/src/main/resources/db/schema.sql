-- Schema do cblolz.duckdb. Nomes de tabelas, colunas e valores de categoria em inglês; COMMENTs em
-- português. Os COMMENTs vão para o prompt do LLM: descrevem o significado, a unidade e os valores
-- possíveis de cada coluna, e traduzem os termos que o usuário usa nas perguntas. Um teste falha se
-- alguma coluna ficar sem COMMENT.
-- Regra do arquivo: cada comando termina com ";" no fim da linha, e nenhum texto de COMMENT usa ";".

CREATE TABLE teams (
  id INTEGER PRIMARY KEY,
  name VARCHAR NOT NULL,
  short_name VARCHAR,
  country VARCHAR,
  organization VARCHAR NOT NULL,
  all_names VARCHAR NOT NULL,
  leaguepedia_page VARCHAR NOT NULL
);
COMMENT ON TABLE teams IS 'Times, uma linha por nome com que um clube jogou.';
COMMENT ON COLUMN teams.id IS 'Identificador.';
COMMENT ON COLUMN teams.name IS 'Nome usado nos jogos, ex.: ''LOUD'', ''paiN Gaming'', ''Vivo Keyd Stars''.';
COMMENT ON COLUMN teams.short_name IS 'Sigla, ex.: ''PAIN'', ''FUR'', ''VKS''. NULL em nomes antigos.';
COMMENT ON COLUMN teams.country IS 'País, em inglês.';
COMMENT ON COLUMN teams.organization IS 'Clube: o mesmo em todos os nomes que ele teve (''Isurus'' reúne ''Isurus Estral'' e ''Isurus'').';
COMMENT ON COLUMN teams.all_names IS 'Nomes do time e do clube, já em minúsculas e números, só para filtrar por time: LIKE ''%intz%''. Acha também os nomes antigos. O RED é ''redcanids'' (''red'' acharia o Redemption).';
COMMENT ON COLUMN teams.leaguepedia_page IS 'Página atual do time no Leaguepedia.';

CREATE TABLE players (
  id INTEGER PRIMARY KEY,
  nickname VARCHAR NOT NULL,
  real_name VARCHAR,
  country VARCHAR,
  birth_date DATE,
  main_role VARCHAR,
  leaguepedia_page VARCHAR NOT NULL UNIQUE,
  retired BOOLEAN
);
COMMENT ON TABLE players IS 'Jogadores que atuaram em pelo menos um jogo.';
COMMENT ON COLUMN players.id IS 'Identificador.';
COMMENT ON COLUMN players.nickname IS 'Nick, ex.: ''tinowns'', ''Robo''.';
COMMENT ON COLUMN players.real_name IS 'Nome completo.';
COMMENT ON COLUMN players.country IS 'País de nascimento, em inglês, ex.: ''Brazil'', ''South Korea''.';
COMMENT ON COLUMN players.birth_date IS 'Data de nascimento.';
COMMENT ON COLUMN players.main_role IS 'Função mais jogada: ''top'' (topo), ''jungle'' (caçador/selva), ''mid'' (meio), ''adc'' (atirador) ou ''support'' (suporte).';
COMMENT ON COLUMN players.leaguepedia_page IS 'Página no Leaguepedia.';
COMMENT ON COLUMN players.retired IS 'Aposentado, na data da coleta.';

CREATE TABLE champions (
  id INTEGER PRIMARY KEY,
  ddragon_key VARCHAR NOT NULL,
  name VARCHAR NOT NULL,
  title VARCHAR,
  classes VARCHAR[]
);
COMMENT ON TABLE champions IS 'Campeões de League of Legends.';
COMMENT ON COLUMN champions.id IS 'Identificador na Riot.';
COMMENT ON COLUMN champions.ddragon_key IS 'Chave sem espaços, ex.: ''MonkeyKing''.';
COMMENT ON COLUMN champions.name IS 'Nome no jogo, ex.: ''K''Sante'', ''Wukong''.';
COMMENT ON COLUMN champions.title IS 'Título, em português.';
COMMENT ON COLUMN champions.classes IS '''Fighter'' (lutador), ''Tank'' (tanque), ''Mage'' (mago), ''Assassin'' (assassino), ''Marksman'' (atirador), ''Support'' (suporte).';

CREATE TABLE items (
  id INTEGER PRIMARY KEY,
  name_pt VARCHAR NOT NULL,
  name_en VARCHAR,
  total_cost INTEGER
);
COMMENT ON TABLE items IS 'Itens de League of Legends.';
COMMENT ON COLUMN items.id IS 'Identificador na Riot.';
COMMENT ON COLUMN items.name_pt IS 'Nome em português, ex.: ''Gume do Infinito''.';
COMMENT ON COLUMN items.name_en IS 'Nome em inglês, ex.: ''Infinity Edge''.';
COMMENT ON COLUMN items.total_cost IS 'Preço em ouro.';

CREATE TABLE games (
  id VARCHAR PRIMARY KEY,
  series_id VARCHAR NOT NULL,
  game_in_series INTEGER NOT NULL,
  best_of INTEGER,
  league VARCHAR NOT NULL,
  tournament VARCHAR NOT NULL,
  year INTEGER NOT NULL,
  competition VARCHAR NOT NULL,
  split INTEGER,
  playoffs BOOLEAN NOT NULL,
  round_name VARCHAR,
  start_time_utc TIMESTAMP NOT NULL,
  patch VARCHAR,
  game_version VARCHAR,
  duration_seconds INTEGER NOT NULL,
  blue_team_id INTEGER NOT NULL REFERENCES teams (id),
  red_team_id INTEGER NOT NULL REFERENCES teams (id),
  winner_team_id INTEGER NOT NULL REFERENCES teams (id)
);
COMMENT ON TABLE games IS 'Uma linha por jogo (mapa). Os jogos de uma série (melhor de N) têm o mesmo series_id.';
COMMENT ON COLUMN games.id IS 'Identificador na Riot.';
COMMENT ON COLUMN games.series_id IS 'Série (confronto).';
COMMENT ON COLUMN games.game_in_series IS 'Número do jogo na série.';
COMMENT ON COLUMN games.best_of IS 'Melhor de 1, 3 ou 5.';
COMMENT ON COLUMN games.league IS '''CBLOL'' ou ''LTA South'' (LTA Sul): a mesma liga brasileira (em 2025 o CBLOL fez parte da LTA). Sem ano, ou em vários anos, não filtre league.';
COMMENT ON COLUMN games.tournament IS 'Ex.: ''CBLOL 2024 Split 2 Playoffs'', ''LTA South 2025 Split 3'', ''CBLOL Cup 2026''.';
COMMENT ON COLUMN games.year IS 'Ano da temporada, nem sempre o ano em que foi jogado: a promoção para 2027 foi jogada em 2026 e tem year = 2027. Ano do calendário: year(start_time_utc).';
COMMENT ON COLUMN games.competition IS '''split'' (com os playoffs dele), ''cup'' (Copa CBLOL 2026) ou ''promotion'' (promoção, vale vaga). Um ano inclui todas.';
COMMENT ON COLUMN games.split IS '1, 2 ou 3 (só em 2025), com os playoffs dele. NULL na Copa e na promoção.';
COMMENT ON COLUMN games.playoffs IS 'true no mata-mata (inclusive play-in e chave final da Copa), false na fase regular, nos desempates e na promoção. LTA South 2025 Split 1 não teve playoffs.';
COMMENT ON COLUMN games.round_name IS 'Ex.: ''Week 3'', ''Round 1'', ''Semifinals'', ''Finals'' (a final), ''Tiebreakers''. A fase é dada por playoffs.';
COMMENT ON COLUMN games.start_time_utc IS 'Início em UTC (Brasília = UTC - 3).';
COMMENT ON COLUMN games.patch IS 'Ex.: ''12.5'', ''25.S1.2''. Não ordena no tempo: use start_time_utc.';
COMMENT ON COLUMN games.game_version IS 'Versão do cliente.';
COMMENT ON COLUMN games.duration_seconds IS 'Duração em segundos.';
COMMENT ON COLUMN games.blue_team_id IS 'Lado azul (teams.id).';
COMMENT ON COLUMN games.red_team_id IS 'Lado vermelho (teams.id).';
COMMENT ON COLUMN games.winner_team_id IS 'Vencedor (teams.id).';

CREATE TABLE team_game_stats (
  game_id VARCHAR NOT NULL REFERENCES games (id),
  team_id INTEGER NOT NULL REFERENCES teams (id),
  opponent_team_id INTEGER NOT NULL REFERENCES teams (id),
  side VARCHAR NOT NULL,
  win BOOLEAN NOT NULL,
  kills INTEGER NOT NULL,
  deaths INTEGER NOT NULL,
  assists INTEGER NOT NULL,
  gold INTEGER NOT NULL,
  towers INTEGER NOT NULL,
  inhibitors INTEGER NOT NULL,
  dragons INTEGER NOT NULL,
  elder_dragons INTEGER NOT NULL,
  dragon_soul VARCHAR,
  barons INTEGER NOT NULL,
  rift_heralds INTEGER NOT NULL,
  void_grubs INTEGER NOT NULL,
  atakhans INTEGER NOT NULL,
  first_blood BOOLEAN NOT NULL,
  first_tower BOOLEAN NOT NULL,
  first_dragon BOOLEAN NOT NULL,
  first_baron BOOLEAN NOT NULL,
  first_inhibitor BOOLEAN NOT NULL,
  PRIMARY KEY (game_id, team_id)
);
COMMENT ON TABLE team_game_stats IS 'Estatísticas de time, 2 linhas por jogo. Para vitórias, objetivos e outras perguntas sobre times.';
COMMENT ON COLUMN team_game_stats.game_id IS 'games.id.';
COMMENT ON COLUMN team_game_stats.team_id IS 'Time da linha (teams.id).';
COMMENT ON COLUMN team_game_stats.opponent_team_id IS 'Adversário (teams.id).';
COMMENT ON COLUMN team_game_stats.side IS '''blue'' (azul) ou ''red'' (vermelho).';
COMMENT ON COLUMN team_game_stats.win IS 'Este time venceu.';
COMMENT ON COLUMN team_game_stats.kills IS 'Pode ter 1 a mais por execuções: para abates de um time, some player_game_stats.kills.';
COMMENT ON COLUMN team_game_stats.deaths IS 'Mortes, com execuções.';
COMMENT ON COLUMN team_game_stats.assists IS 'Assistências.';
COMMENT ON COLUMN team_game_stats.gold IS 'Ouro total.';
COMMENT ON COLUMN team_game_stats.towers IS 'Torres destruídas.';
COMMENT ON COLUMN team_game_stats.inhibitors IS 'Inibidores destruídos.';
COMMENT ON COLUMN team_game_stats.dragons IS 'Dragões elementais (sem o Ancião).';
COMMENT ON COLUMN team_game_stats.elder_dragons IS 'Dragões Anciões.';
COMMENT ON COLUMN team_game_stats.dragon_soul IS 'Alma de dragão, desde 2020: ''Infernal'', ''Mountain'' (montanha), ''Ocean'' (oceano), ''Cloud'' (nuvens), ''Hextech'', ''Chemtech''. NULL sem alma.';
COMMENT ON COLUMN team_game_stats.barons IS 'Barões.';
COMMENT ON COLUMN team_game_stats.rift_heralds IS 'Arautos.';
COMMENT ON COLUMN team_game_stats.void_grubs IS 'Vastilarvas, desde 2024.';
COMMENT ON COLUMN team_game_stats.atakhans IS 'Atakhans, desde 2025.';
COMMENT ON COLUMN team_game_stats.first_blood IS 'Fez o first blood.';
COMMENT ON COLUMN team_game_stats.first_tower IS 'Destruiu a primeira torre.';
COMMENT ON COLUMN team_game_stats.first_dragon IS 'Abateu o primeiro dragão.';
COMMENT ON COLUMN team_game_stats.first_baron IS 'Abateu o primeiro Barão.';
COMMENT ON COLUMN team_game_stats.first_inhibitor IS 'Destruiu o primeiro inibidor.';

CREATE TABLE player_game_stats (
  game_id VARCHAR NOT NULL REFERENCES games (id),
  player_id INTEGER NOT NULL REFERENCES players (id),
  team_id INTEGER NOT NULL REFERENCES teams (id),
  opponent_team_id INTEGER NOT NULL REFERENCES teams (id),
  role VARCHAR NOT NULL,
  side VARCHAR NOT NULL,
  win BOOLEAN NOT NULL,
  champion_id INTEGER NOT NULL REFERENCES champions (id),
  champion VARCHAR NOT NULL,
  kills INTEGER NOT NULL,
  deaths INTEGER NOT NULL,
  assists INTEGER NOT NULL,
  gold INTEGER NOT NULL,
  gold_spent INTEGER NOT NULL,
  cs INTEGER NOT NULL,
  jungle_cs INTEGER NOT NULL,
  champion_level INTEGER NOT NULL,
  damage_to_champions INTEGER NOT NULL,
  physical_damage_to_champions INTEGER NOT NULL,
  magic_damage_to_champions INTEGER NOT NULL,
  true_damage_to_champions INTEGER NOT NULL,
  total_damage INTEGER NOT NULL,
  damage_taken INTEGER NOT NULL,
  damage_mitigated INTEGER NOT NULL,
  damage_to_towers INTEGER NOT NULL,
  damage_to_objectives INTEGER NOT NULL,
  healing INTEGER NOT NULL,
  ally_healing INTEGER,
  ally_shielding INTEGER,
  cc_time_seconds INTEGER NOT NULL,
  vision_score INTEGER NOT NULL,
  wards_placed INTEGER NOT NULL,
  wards_killed INTEGER NOT NULL,
  control_wards_bought INTEGER NOT NULL,
  double_kills INTEGER NOT NULL,
  triple_kills INTEGER NOT NULL,
  quadra_kills INTEGER NOT NULL,
  penta_kills INTEGER NOT NULL,
  largest_killing_spree INTEGER NOT NULL,
  solo_kills INTEGER,
  first_blood_kill BOOLEAN NOT NULL,
  first_blood_assist BOOLEAN NOT NULL,
  first_tower_kill BOOLEAN NOT NULL,
  first_tower_assist BOOLEAN NOT NULL,
  turret_kills INTEGER NOT NULL,
  turret_plates INTEGER,
  objectives_stolen INTEGER,
  kill_participation DOUBLE,
  max_cs_advantage INTEGER,
  time_dead_seconds INTEGER,
  items INTEGER[] NOT NULL,
  trinket INTEGER,
  keystone VARCHAR,
  primary_rune_tree VARCHAR,
  secondary_rune_tree VARCHAR,
  summoner_spells VARCHAR[],
  PRIMARY KEY (game_id, player_id)
);
COMMENT ON TABLE player_game_stats IS 'Estatísticas de jogador, 10 linhas por jogo. Para perguntas sobre jogadores e campeões. NULL onde a Riot não informou: solo_kills, turret_plates e max_cs_advantage até o patch 12.2 (início de 2022), ally_healing, ally_shielding, objectives_stolen e time_dead_seconds antes de 2022.';
COMMENT ON COLUMN player_game_stats.game_id IS 'games.id.';
COMMENT ON COLUMN player_game_stats.player_id IS 'players.id.';
COMMENT ON COLUMN player_game_stats.team_id IS 'Time no jogo (teams.id).';
COMMENT ON COLUMN player_game_stats.opponent_team_id IS 'Adversário (teams.id).';
COMMENT ON COLUMN player_game_stats.role IS 'Função no jogo, mesmos valores de players.main_role.';
COMMENT ON COLUMN player_game_stats.side IS '''blue'' ou ''red''.';
COMMENT ON COLUMN player_game_stats.win IS 'Venceu.';
COMMENT ON COLUMN player_game_stats.champion_id IS 'champions.id.';
COMMENT ON COLUMN player_game_stats.champion IS 'champions.name do campeão jogado.';
COMMENT ON COLUMN player_game_stats.kills IS 'Abates.';
COMMENT ON COLUMN player_game_stats.deaths IS 'Mortes.';
COMMENT ON COLUMN player_game_stats.assists IS 'Assistências.';
COMMENT ON COLUMN player_game_stats.gold IS 'Ouro ganho.';
COMMENT ON COLUMN player_game_stats.gold_spent IS 'Ouro gasto.';
COMMENT ON COLUMN player_game_stats.cs IS 'Tropas e monstros abatidos.';
COMMENT ON COLUMN player_game_stats.jungle_cs IS 'Monstros da selva, já em cs.';
COMMENT ON COLUMN player_game_stats.champion_level IS 'Nível final.';
COMMENT ON COLUMN player_game_stats.damage_to_champions IS 'Dano a campeões.';
COMMENT ON COLUMN player_game_stats.physical_damage_to_champions IS 'Parte física.';
COMMENT ON COLUMN player_game_stats.magic_damage_to_champions IS 'Parte mágica.';
COMMENT ON COLUMN player_game_stats.true_damage_to_champions IS 'Parte verdadeira.';
COMMENT ON COLUMN player_game_stats.total_damage IS 'Dano a tudo.';
COMMENT ON COLUMN player_game_stats.damage_taken IS 'Dano recebido.';
COMMENT ON COLUMN player_game_stats.damage_mitigated IS 'Dano mitigado.';
COMMENT ON COLUMN player_game_stats.damage_to_towers IS 'Dano a torres.';
COMMENT ON COLUMN player_game_stats.damage_to_objectives IS 'Dano a objetivos e torres.';
COMMENT ON COLUMN player_game_stats.healing IS 'Cura total.';
COMMENT ON COLUMN player_game_stats.ally_healing IS 'Cura em aliados.';
COMMENT ON COLUMN player_game_stats.ally_shielding IS 'Escudo em aliados.';
COMMENT ON COLUMN player_game_stats.cc_time_seconds IS 'Segundos de controle de grupo aplicado.';
COMMENT ON COLUMN player_game_stats.vision_score IS 'Placar de visão.';
COMMENT ON COLUMN player_game_stats.wards_placed IS 'Sentinelas colocadas.';
COMMENT ON COLUMN player_game_stats.wards_killed IS 'Sentinelas destruídas.';
COMMENT ON COLUMN player_game_stats.control_wards_bought IS 'Sentinelas de controle compradas.';
COMMENT ON COLUMN player_game_stats.double_kills IS 'Double kills.';
COMMENT ON COLUMN player_game_stats.triple_kills IS 'Triple kills.';
COMMENT ON COLUMN player_game_stats.quadra_kills IS 'Quadra kills.';
COMMENT ON COLUMN player_game_stats.penta_kills IS 'Pentakills.';
COMMENT ON COLUMN player_game_stats.largest_killing_spree IS 'Maior sequência de abates sem morrer.';
COMMENT ON COLUMN player_game_stats.solo_kills IS 'Abates solo.';
COMMENT ON COLUMN player_game_stats.first_blood_kill IS 'Fez o first blood.';
COMMENT ON COLUMN player_game_stats.first_blood_assist IS 'Deu assistência no first blood.';
COMMENT ON COLUMN player_game_stats.first_tower_kill IS 'Golpe final na primeira torre.';
COMMENT ON COLUMN player_game_stats.first_tower_assist IS 'Ajudou na primeira torre.';
COMMENT ON COLUMN player_game_stats.turret_kills IS 'Golpes finais em torres.';
COMMENT ON COLUMN player_game_stats.turret_plates IS 'Placas de torre.';
COMMENT ON COLUMN player_game_stats.objectives_stolen IS 'Objetivos roubados.';
COMMENT ON COLUMN player_game_stats.kill_participation IS 'Participação em abates, de 0 a 1.';
COMMENT ON COLUMN player_game_stats.max_cs_advantage IS 'Maior vantagem de CS na rota.';
COMMENT ON COLUMN player_game_stats.time_dead_seconds IS 'Segundos morto.';
COMMENT ON COLUMN player_game_stats.items IS 'Inventário final (items.id).';
COMMENT ON COLUMN player_game_stats.trinket IS 'Trinket final (items.id).';
COMMENT ON COLUMN player_game_stats.keystone IS 'Runa principal, em inglês, ex.: ''Conqueror''.';
COMMENT ON COLUMN player_game_stats.primary_rune_tree IS '''Precision'', ''Domination'', ''Sorcery'', ''Resolve'' ou ''Inspiration''.';
COMMENT ON COLUMN player_game_stats.secondary_rune_tree IS 'Árvore secundária, mesmos valores.';
COMMENT ON COLUMN player_game_stats.summoner_spells IS 'Feitiços, em inglês, ex.: ''Flash'', ''Teleport'', ''Ignite''.';

CREATE TABLE picks_bans (
  game_id VARCHAR NOT NULL REFERENCES games (id),
  draft_order INTEGER NOT NULL,
  action VARCHAR NOT NULL,
  draft_phase INTEGER NOT NULL,
  team_id INTEGER NOT NULL REFERENCES teams (id),
  side VARCHAR NOT NULL,
  champion_id INTEGER REFERENCES champions (id),
  champion VARCHAR,
  role VARCHAR,
  player_id INTEGER REFERENCES players (id),
  PRIMARY KEY (game_id, draft_order)
);
COMMENT ON TABLE picks_bans IS 'Draft, 20 ações por jogo (10 bans e 10 picks) na ordem oficial: 1 a 6 bans e 7 a 12 picks (7 é o primeiro pick do jogo, sempre do lado azul), 13 a 16 bans e 17 a 20 picks.';
COMMENT ON COLUMN picks_bans.game_id IS 'games.id.';
COMMENT ON COLUMN picks_bans.draft_order IS '1 a 20.';
COMMENT ON COLUMN picks_bans.action IS '''ban'' ou ''pick''.';
COMMENT ON COLUMN picks_bans.draft_phase IS '1 (ações 1 a 12) ou 2 (13 a 20).';
COMMENT ON COLUMN picks_bans.team_id IS 'Time que fez a ação (teams.id).';
COMMENT ON COLUMN picks_bans.side IS '''blue'' ou ''red''.';
COMMENT ON COLUMN picks_bans.champion_id IS 'champions.id. NULL em ban perdido.';
COMMENT ON COLUMN picks_bans.champion IS 'champions.name. NULL em ban perdido.';
COMMENT ON COLUMN picks_bans.role IS 'Função, só em picks.';
COMMENT ON COLUMN picks_bans.player_id IS 'players.id, só em picks.';

CREATE TABLE game_events (
  game_id VARCHAR NOT NULL REFERENCES games (id),
  game_time_seconds INTEGER NOT NULL,
  event_type VARCHAR NOT NULL,
  subtype VARCHAR,
  team_id INTEGER REFERENCES teams (id),
  player_id INTEGER REFERENCES players (id),
  victim_player_id INTEGER REFERENCES players (id),
  assisting_player_ids INTEGER[] NOT NULL,
  lane VARCHAR,
  first_blood BOOLEAN NOT NULL,
  bounty_gold INTEGER,
  shutdown_gold INTEGER,
  position_x INTEGER,
  position_y INTEGER
);
COMMENT ON TABLE game_events IS 'Eventos com o momento em que aconteceram: abates, objetivos, torres, inibidores e placas. Para perguntas com tempo ou sobre quem matou quem. Totais por jogo já estão em team_game_stats e player_game_stats. Sentinelas e o momento de cada habilidade não estão no banco.';
COMMENT ON COLUMN game_events.game_id IS 'games.id.';
COMMENT ON COLUMN game_events.game_time_seconds IS 'Segundo de jogo (15 minutos = 900).';
COMMENT ON COLUMN game_events.event_type IS '''kill'' (abate), ''dragon'' (inclui o Ancião), ''baron'', ''rift_herald'', ''void_grub'', ''atakhan'', ''tower'', ''inhibitor'' ou ''turret_plate'' (placa, desde 2022).';
COMMENT ON COLUMN game_events.subtype IS 'Em ''dragon'': ''Infernal'', ''Mountain'', ''Ocean'', ''Cloud'', ''Hextech'', ''Chemtech'' ou ''Elder'' (Ancião). Em ''tower'': ''outer'' (primeira da rota), ''inner'', ''base'' (do inibidor) ou ''nexus''.';
COMMENT ON COLUMN game_events.team_id IS 'Time que abateu ou destruiu (teams.id). NULL se o jogador morreu só para monstros.';
COMMENT ON COLUMN game_events.player_id IS 'Quem deu o golpe final (players.id). NULL em execução ou estrutura destruída por tropas.';
COMMENT ON COLUMN game_events.victim_player_id IS 'Abatido (players.id), só em ''kill''.';
COMMENT ON COLUMN game_events.assisting_player_ids IS 'players.id de quem deu assistência. Filtre com list_contains(assisting_player_ids, p.id). Para contar por jogador: SELECT a.player_id, count(*) FROM (SELECT unnest(assisting_player_ids) AS player_id FROM game_events WHERE event_type = ''kill'') a GROUP BY a.player_id';
COMMENT ON COLUMN game_events.lane IS 'Rota da estrutura: ''top'', ''mid'' (inclui o nexus) ou ''bot''.';
COMMENT ON COLUMN game_events.first_blood IS 'true só no primeiro abate do jogo.';
COMMENT ON COLUMN game_events.bounty_gold IS 'Ouro do abate, só em ''kill'' e desde 2022.';
COMMENT ON COLUMN game_events.shutdown_gold IS 'Ouro extra de shutdown, só em ''kill'' e desde 2022.';
COMMENT ON COLUMN game_events.position_x IS 'X no mapa (0 a 15000, da base azul à vermelha).';
COMMENT ON COLUMN game_events.position_y IS 'Y no mapa (0 a 15000).';

CREATE TABLE player_frames (
  game_id VARCHAR NOT NULL REFERENCES games (id),
  player_id INTEGER NOT NULL REFERENCES players (id),
  team_id INTEGER NOT NULL REFERENCES teams (id),
  role VARCHAR NOT NULL,
  minute INTEGER NOT NULL,
  total_gold INTEGER NOT NULL,
  current_gold INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  level INTEGER NOT NULL,
  cs INTEGER NOT NULL,
  jungle_cs INTEGER NOT NULL,
  damage_to_champions INTEGER,
  position_x INTEGER NOT NULL,
  position_y INTEGER NOT NULL,
  PRIMARY KEY (game_id, player_id, minute)
);
COMMENT ON TABLE player_frames IS 'Estado de cada jogador em cada minuto completo (valores acumulados, o fim do jogo está em player_game_stats). Diferença de ouro aos 15 minutos contra o oponente de rota: junte a tabela com ela mesma pelo mesmo game_id, minute e role, com times diferentes, ex.: SELECT a.player_id, a.total_gold - b.total_gold FROM player_frames a JOIN player_frames b ON b.game_id = a.game_id AND b.minute = a.minute AND b.role = a.role AND b.team_id <> a.team_id WHERE a.minute = 15.';
COMMENT ON COLUMN player_frames.game_id IS 'games.id.';
COMMENT ON COLUMN player_frames.player_id IS 'players.id.';
COMMENT ON COLUMN player_frames.team_id IS 'teams.id. Lado azul: team_id = games.blue_team_id do mesmo jogo.';
COMMENT ON COLUMN player_frames.role IS 'Função no jogo.';
COMMENT ON COLUMN player_frames.minute IS 'Minuto, de 0 em diante.';
COMMENT ON COLUMN player_frames.total_gold IS 'Ouro ganho até o minuto (base do gold diff).';
COMMENT ON COLUMN player_frames.current_gold IS 'Ouro não gasto.';
COMMENT ON COLUMN player_frames.xp IS 'Experiência.';
COMMENT ON COLUMN player_frames.level IS 'Nível.';
COMMENT ON COLUMN player_frames.cs IS 'Tropas e monstros.';
COMMENT ON COLUMN player_frames.jungle_cs IS 'Monstros da selva, já em cs.';
COMMENT ON COLUMN player_frames.damage_to_champions IS 'Dano a campeões. NULL antes de 2022.';
COMMENT ON COLUMN player_frames.position_x IS 'Posição X no mapa no minuto exato (0 a 15000, da base azul, embaixo à esquerda, à vermelha). Morto: o local da morte.';
COMMENT ON COLUMN player_frames.position_y IS 'Posição Y (0 a 15000). Lado de cima do mapa (do topo): position_y > position_x. Lado de baixo (do bot): position_y < position_x. O rio é position_x + position_y = 15000: metade azul abaixo, vermelha acima.';

CREATE TABLE item_purchases (
  game_id VARCHAR NOT NULL REFERENCES games (id),
  player_id INTEGER NOT NULL REFERENCES players (id),
  team_id INTEGER NOT NULL REFERENCES teams (id),
  game_time_seconds INTEGER NOT NULL,
  item_id INTEGER NOT NULL REFERENCES items (id)
);
COMMENT ON TABLE item_purchases IS 'Uma linha por item comprado (compras desfeitas já removidas, consumíveis incluídos). Vendas em item_sales. Itens destruídos e consumidos não estão no banco. Inventário final em player_game_stats.items.';
COMMENT ON COLUMN item_purchases.game_id IS 'games.id.';
COMMENT ON COLUMN item_purchases.player_id IS 'players.id.';
COMMENT ON COLUMN item_purchases.team_id IS 'teams.id.';
COMMENT ON COLUMN item_purchases.game_time_seconds IS 'Segundo de jogo da compra.';
COMMENT ON COLUMN item_purchases.item_id IS 'items.id.';

CREATE TABLE item_sales (
  game_id VARCHAR NOT NULL REFERENCES games (id),
  player_id INTEGER NOT NULL REFERENCES players (id),
  team_id INTEGER NOT NULL REFERENCES teams (id),
  game_time_seconds INTEGER NOT NULL,
  item_id INTEGER NOT NULL REFERENCES items (id)
);
COMMENT ON TABLE item_sales IS 'Uma linha por item vendido (vendas desfeitas já removidas).';
COMMENT ON COLUMN item_sales.game_id IS 'games.id.';
COMMENT ON COLUMN item_sales.player_id IS 'players.id.';
COMMENT ON COLUMN item_sales.team_id IS 'teams.id.';
COMMENT ON COLUMN item_sales.game_time_seconds IS 'Segundo de jogo da venda.';
COMMENT ON COLUMN item_sales.item_id IS 'items.id.';

CREATE TABLE level_ups (
  game_id VARCHAR NOT NULL REFERENCES games (id),
  player_id INTEGER NOT NULL REFERENCES players (id),
  team_id INTEGER NOT NULL REFERENCES teams (id),
  game_time_seconds INTEGER NOT NULL,
  level INTEGER NOT NULL
);
COMMENT ON TABLE level_ups IS 'Uma linha por nível alcançado, do 2 em diante (todos começam no 1), com o segundo exato. Só desde 2022.';
COMMENT ON COLUMN level_ups.game_id IS 'games.id.';
COMMENT ON COLUMN level_ups.player_id IS 'players.id.';
COMMENT ON COLUMN level_ups.team_id IS 'teams.id.';
COMMENT ON COLUMN level_ups.game_time_seconds IS 'Segundo de jogo em que chegou ao nível.';
COMMENT ON COLUMN level_ups.level IS 'Nível alcançado.';

CREATE TABLE spell_casts (
  game_id VARCHAR NOT NULL REFERENCES games (id),
  player_id INTEGER NOT NULL REFERENCES players (id),
  team_id INTEGER NOT NULL REFERENCES teams (id),
  spell VARCHAR NOT NULL,
  casts INTEGER NOT NULL
);
COMMENT ON TABLE spell_casts IS 'Usos de habilidades e feitiços no jogo inteiro (sem o momento), 6 linhas por jogador por jogo. Só desde 2022.';
COMMENT ON COLUMN spell_casts.game_id IS 'games.id.';
COMMENT ON COLUMN spell_casts.player_id IS 'players.id.';
COMMENT ON COLUMN spell_casts.team_id IS 'teams.id.';
COMMENT ON COLUMN spell_casts.spell IS 'Habilidade do campeão: ''Q'', ''W'', ''E'' ou ''R'' (ultimate). Ou o feitiço, como em player_game_stats.summoner_spells: ''Flash'', ''Smite'' (Golpear), ''Teleport'', ''Ignite'' (Incendiar), ''Heal'' (Curar), ''Exhaust'' (Exaustão), ''Barrier'', ''Cleanse'', ''Ghost''.';
COMMENT ON COLUMN spell_casts.casts IS 'Usos.';

CREATE TABLE tournament_results (
  tournament VARCHAR NOT NULL,
  year INTEGER NOT NULL,
  competition VARCHAR NOT NULL,
  split INTEGER,
  phase VARCHAR NOT NULL,
  team_id INTEGER NOT NULL REFERENCES teams (id),
  place INTEGER,
  champion BOOLEAN NOT NULL,
  qualified BOOLEAN
);
COMMENT ON TABLE tournament_results IS 'Classificação final de cada torneio, uma linha por time: campeões, títulos, vices e colocações. Título é do clube: junte teams e conte por organization.';
COMMENT ON COLUMN tournament_results.tournament IS 'Como games.tournament.';
COMMENT ON COLUMN tournament_results.year IS 'Como games.year.';
COMMENT ON COLUMN tournament_results.competition IS 'Como games.competition.';
COMMENT ON COLUMN tournament_results.split IS 'Como games.split.';
COMMENT ON COLUMN tournament_results.phase IS '''playoffs'' (termina em mata-mata), ''regular_season'' (só fase de pontos: o 1º não é campeão) ou ''promotion''.';
COMMENT ON COLUMN tournament_results.team_id IS 'teams.id.';
COMMENT ON COLUMN tournament_results.place IS 'Colocação (empate em 5º e 6º vira 5). NULL na promoção.';
COMMENT ON COLUMN tournament_results.champion IS 'true no campeão. Vice: phase = ''playoffs'' AND place = 2.';
COMMENT ON COLUMN tournament_results.qualified IS 'Só na promoção: ficou com a vaga.';

CREATE TABLE awards (
  tournament VARCHAR NOT NULL,
  year INTEGER NOT NULL,
  competition VARCHAR NOT NULL,
  split INTEGER,
  award VARCHAR NOT NULL,
  team_rank INTEGER,
  player_id INTEGER REFERENCES players (id),
  name VARCHAR NOT NULL,
  team_id INTEGER REFERENCES teams (id)
);
COMMENT ON TABLE awards IS 'Prêmios individuais, uma linha por premiado. Muitos torneios não têm.';
COMMENT ON COLUMN awards.tournament IS 'Como games.tournament.';
COMMENT ON COLUMN awards.year IS 'Como games.year.';
COMMENT ON COLUMN awards.competition IS 'Como games.competition.';
COMMENT ON COLUMN awards.split IS 'Como games.split.';
COMMENT ON COLUMN awards.award IS '''Most Valuable Player'' (MVP), ''Finals MVP'' (MVP da final), ''All Pro Team'' (seleção), ''Rookie of the Year'' ou ''Outstanding Rookie'' (revelação), ''Most Fearless Player'' ou ''Coaching Staff'' (comissão técnica).';
COMMENT ON COLUMN awards.team_rank IS 'Na seleção: 1ª, 2ª ou 3ª.';
COMMENT ON COLUMN awards.player_id IS 'players.id. NULL em prêmio de comissão.';
COMMENT ON COLUMN awards.name IS 'Premiado.';
COMMENT ON COLUMN awards.team_id IS 'teams.id.';

CREATE TABLE player_teams (
  player_id INTEGER NOT NULL REFERENCES players (id),
  team_name VARCHAR NOT NULL,
  organization VARCHAR NOT NULL,
  joined_on DATE,
  left_on DATE
);
COMMENT ON TABLE player_teams IS 'Histórico de times de cada jogador (também antes de 2018, base e outras ligas), na data da coleta. Só para ''por quais times passou'' e ''onde está''. Quem jogou por um time nos jogos: player_game_stats.';
COMMENT ON COLUMN player_teams.player_id IS 'players.id.';
COMMENT ON COLUMN player_teams.team_name IS 'Time, como se chamava.';
COMMENT ON COLUMN player_teams.organization IS 'Clube, como teams.organization.';
COMMENT ON COLUMN player_teams.joined_on IS 'Entrada.';
COMMENT ON COLUMN player_teams.left_on IS 'Saída. NULL: ainda está.';

-- Not for the LLM: the media schema stays out of the prompt and the validator (both read only
-- main), so no link can reach an answer. Read by fixed, non-LLM queries (the replay).
CREATE SCHEMA media;
CREATE TABLE media.game_vods (
  game_id VARCHAR PRIMARY KEY,
  vod_url VARCHAR,
  game_start_url VARCHAR,
  draft_url VARCHAR,
  postgame_url VARCHAR
);
COMMENT ON TABLE media.game_vods IS 'YouTube links per game, from Leaguepedia MatchScheduleGame; only https YouTube links are kept. Not shown to the LLM.';
COMMENT ON COLUMN media.game_vods.game_id IS 'games.id.';
COMMENT ON COLUMN media.game_vods.vod_url IS 'Vod: a video of this game (older years).';
COMMENT ON COLUMN media.game_vods.game_start_url IS 'VodGameStart: the broadcast at the game start, t in seconds.';
COMMENT ON COLUMN media.game_vods.draft_url IS 'VodPB: the broadcast at the draft.';
COMMENT ON COLUMN media.game_vods.postgame_url IS 'VodPostgame: the broadcast after the game.';
