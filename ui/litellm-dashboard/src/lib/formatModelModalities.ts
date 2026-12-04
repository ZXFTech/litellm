import type { AppLocale } from "@/i18n/locale";

const modalityLabels: ReadonlyMap<string, string> = new Map([
  ["text", "文本"],
  ["image", "图像"],
  ["audio", "音频"],
  ["video", "视频"],
  ["file", "文件"],
  ["embedding", "向量嵌入"],
]);

export function formatModelModalities(
  modalities: readonly string[] | null | undefined,
  locale: AppLocale,
  unknown: string,
): string {
  if (!modalities?.length) return unknown;
  return locale === "en"
    ? modalities.join(", ")
    : modalities.map((modality) => modalityLabels.get(modality) ?? modality).join("、");
}
