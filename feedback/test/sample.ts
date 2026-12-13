/** A feedback body as the site sends it. */
export const VALID = {
  verdict: "wrong",
  comment: "  Faltou o Brance.  ",
  question: " Quem teve mais first bloods no split 2? ",
  answer: "Os líderes em first blood:",
  items: [{ label: "Tinowns", value: "9" }],
  assumptions: ["Split 2 inclui os playoffs."],
  notes: [],
  data: {
    columns: ["Jogador", "First bloods", "Times"],
    rows: [["Tinowns", 9, ["paiN Gaming"]]],
  },
};
