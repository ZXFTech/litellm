import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { LanguageSelector } from "@/components/LanguageSelector";
import { AppLocaleProvider, useMessages } from "./locale";

const messages = {
  en: { count: "{count, plural, one {# model} other {# models}}" },
  "zh-CN": { count: "{count} 个模型" },
};

function ModelCount() {
  const t = useMessages(messages);
  return <output>{t("count", { count: 2 })}</output>;
}

const renderLanguage = () =>
  render(
    <AppLocaleProvider>
      <LanguageSelector />
      <ModelCount />
    </AppLocaleProvider>,
  );

afterEach(() => {
  localStorage.removeItem("litellm_ui_locale");
  document.documentElement.lang = "en";
});

it("switches messages and document language, restores the preference and switches back", async () => {
  const user = userEvent.setup();
  const { unmount } = renderLanguage();
  expect(screen.getByRole("status")).toHaveTextContent("2 models");

  await user.click(screen.getByRole("radio", { name: "中文" }));
  expect(screen.getByRole("status")).toHaveTextContent("2 个模型");
  expect(document.documentElement).toHaveAttribute("lang", "zh-CN");

  unmount();
  renderLanguage();
  expect(screen.getByRole("radio", { name: "中文" })).toBeChecked();
  expect(screen.getByRole("status")).toHaveTextContent("2 个模型");

  await user.click(screen.getByRole("radio", { name: "English" }));
  expect(screen.getByRole("status")).toHaveTextContent("2 models");
  expect(document.documentElement).toHaveAttribute("lang", "en");
});
