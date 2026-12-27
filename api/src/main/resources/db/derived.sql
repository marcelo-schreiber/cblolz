-- Tables derived from the ones schema.sql defines, built by the transformer after every row is in
-- (CREATE TABLE ... AS): what the LLM would otherwise compute in each query (sums over every frame,
-- unnest over every kill), which costs the query worker memory and time it does not have. Same
-- rules as schema.sql: every column has a COMMENT, each statement ends with ";" at the end of a
-- line, and no COMMENT text uses ";".

CREATE TABLE team_frames AS
WITH team_gold AS (
  SELECT game_id, team_id, minute, CAST(sum(total_gold) AS INTEGER) AS gold
  FROM player_frames
  GROUP BY game_id, team_id, minute
)
SELECT a.game_id, a.team_id, a.minute, a.gold, a.gold - b.gold AS gold_diff
FROM team_gold a
JOIN team_gold b ON b.game_id = a.game_id AND b.minute = a.minute AND b.team_id <> a.team_id
ORDER BY a.game_id, a.minute, a.team_id;
COMMENT ON TABLE team_frames IS 'Ouro de cada time em cada minuto completo. Para vantagem de ouro aos N minutos e viradas. Virada: JOIN games g ON g.id = f.game_id AND g.winner_team_id = f.team_id, com rank() OVER (ORDER BY min(f.gold_diff)) = 1. Ex., vitórias (%) de quem tinha 3 mil de vantagem aos 10 minutos: SELECT round(avg(CASE WHEN g.winner_team_id = f.team_id THEN 100.0 ELSE 0 END), 2) FROM team_frames f JOIN games g ON g.id = f.game_id WHERE f.minute = 10 AND f.gold_diff >= 3000.';
COMMENT ON COLUMN team_frames.game_id IS 'games.id.';
COMMENT ON COLUMN team_frames.team_id IS 'teams.id.';
COMMENT ON COLUMN team_frames.minute IS 'Minuto.';
COMMENT ON COLUMN team_frames.gold IS 'Ouro ganho pelo time até o minuto.';
COMMENT ON COLUMN team_frames.gold_diff IS 'gold menos o do adversário no mesmo minuto: positivo à frente, negativo atrás.';

CREATE TABLE kill_participants AS
SELECT * FROM (
  SELECT game_id, game_time_seconds, player_id, 'kill' AS involvement,
    len(assisting_player_ids) = 0 AS solo
  FROM game_events WHERE event_type = 'kill' AND player_id IS NOT NULL
  UNION ALL
  SELECT game_id, game_time_seconds, victim_player_id, 'death',
    player_id IS NOT NULL AND len(assisting_player_ids) = 0
  FROM game_events WHERE event_type = 'kill'
  UNION ALL
  SELECT game_id, game_time_seconds, unnest(assisting_player_ids), 'assist', false
  FROM game_events WHERE event_type = 'kill'
)
ORDER BY game_id, game_time_seconds, involvement, player_id;
COMMENT ON TABLE kill_participants IS 'Cada abate uma vez para cada envolvido. Para abates, mortes, assistências, abates solo e KDA num período do jogo. First blood não: está em player_game_stats.';
COMMENT ON COLUMN kill_participants.game_id IS 'games.id.';
COMMENT ON COLUMN kill_participants.game_time_seconds IS 'Segundo de jogo do abate.';
COMMENT ON COLUMN kill_participants.player_id IS 'players.id do envolvido.';
COMMENT ON COLUMN kill_participants.involvement IS '''kill'' (fez o abate), ''death'' (morreu) ou ''assist'' (deu assistência).';
COMMENT ON COLUMN kill_participants.solo IS 'Abate solo (ninguém deu assistência).';
