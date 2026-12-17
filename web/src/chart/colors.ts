// Colors shared by charts and the replay. Team colors (blue/red side) never appear in the
// categorical palette, so a series is never mistaken for a side.
export const SERIES = ["#0ac8b9", "#c8aa6e", "#b48cff", "#f0e6d2", "#e879f9", "#fb923c", "#a3e635"];

/** Dragon colors by Riot subtype and by the Portuguese name the answers use. */
export const DRAGON: Record<string, string> = {
  Mountain: "#c08a4a",
  Cloud: "#b9d8f0",
  Infernal: "#ff6a2f",
  Ocean: "#2fb5ff",
  Hextech: "#4fe0d0",
  Chemtech: "#8ad13b",
  Elder: "#c9b6ff",
};
export const DRAGON_PT: Record<string, string> = {
  Montanha: DRAGON.Mountain!,
  Nuvem: DRAGON.Cloud!,
  Infernal: DRAGON.Infernal!,
  Oceano: DRAGON.Ocean!,
  Hextec: DRAGON.Hextech!,
  Quimtec: DRAGON.Chemtech!,
  Ancião: DRAGON.Elder!,
};
