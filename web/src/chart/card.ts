// What the images people save have in common ("Baixar imagem").

/** The data's license asks for it. */
export const CREDIT = "cblolz · Dados do Leaguepedia, CC BY-SA 3.0";

/** At most two lines of the question. */
export function titleLines(text: string): string[] {
  const lines = text.match(/\S{76}|\S.{0,74}(?=\s|$)/g) ?? [];
  return lines.length > 2 ? [lines[0]!, `${lines[1]}…`] : lines;
}

export function save(image: string) {
  const link = document.createElement("a");
  link.href = image;
  link.download = "cblolz-grafico.png";
  link.click();
}
