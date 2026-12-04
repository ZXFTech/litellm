"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import React from "react";

import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/locale";

const messages = {
  en: { light: "Switch to light mode", dark: "Switch to dark mode" },
  "zh-CN": { light: "切换到浅色模式", dark: "切换到深色模式" },
};

const ThemeToggle: React.FC = () => {
  const { setTheme, resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const t = useMessages(messages);
  const label = t(isDark ? "light" : "dark");

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      className="text-muted-foreground"
      onClick={() => setTheme(isDark ? "light" : "dark")}
    >
      {isDark ? <Moon /> : <Sun />}
    </Button>
  );
};

export default ThemeToggle;
