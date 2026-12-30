// What the images people save have in common ("Baixar imagem").
import { t } from "../i18n";

/** The data's license asks for it. */
export const credit = () => t("chart.credit");

/** At most two lines of the question. */
export function titleLines(text: string): string[] {
  const lines = text.match(/\S{76}|\S.{0,74}(?=\s|$)/g) ?? [];
  return lines.length > 2 ? [lines[0]!, `${lines[1]}…`] : lines;
}

export function save(image: string) {
  const link = document.createElement("a");
  link.href = image;
  link.download = t("chart.file");
  link.click();
}
