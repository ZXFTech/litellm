import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it } from "vitest";
import { ModelPricing } from "./model_pricing";

const catalogPrice = {
  model: "example",
  source: "provider_catalog",
  currency: "CNY",
  rates: { input_cost_per_token: 0.000002, output_cost_per_token: 0, cache_read_input_token_cost: 0.0000004 },
  off_peak_pricing: { input_cost_per_token: 0.000001, hours_utc: "04:00-06:00" },
  fallback_fields: ["output_cost_per_token"],
  unit_rates: [],
} satisfies NonNullable<ComponentProps<typeof ModelPricing>["pricing"]>;

describe("ModelPricing", () => {
  it("shows the unit, explicit zero, and the source of a fallback rate in the details", async () => {
    const user = userEvent.setup();
    render(<ModelPricing pricing={catalogPrice} locale="zh-CN" />);

    expect(screen.getByText(/供应商目录费率 \+ 网关兜底/)).toBeVisible();
    expect(screen.getByText("CNY / 每百万 Token")).toBeVisible();
    expect(screen.getByText("输入 2")).toBeVisible();
    expect(screen.getByText("输出 0")).toBeVisible();

    await user.tab();
    expect(screen.getByRole("button", { name: "费率明细 (example)" })).toHaveFocus();
    await user.keyboard("{Enter}");
    const detail = await screen.findByRole("dialog", { name: "费率明细" });
    expect(within(detail).getByText("输出 · 网关兜底费率")).toBeVisible();
    expect(within(detail).getByText("缓存读取")).toBeVisible();
    expect(within(detail).getByText("低谷 · CNY / 每百万 Token")).toBeVisible();
    expect(within(detail).getByText("每天 · 04:00–06:00 UTC")).toBeVisible();
    await user.click(within(detail).getByRole("button", { name: "关闭" }));
    expect(screen.getByRole("button", { name: "费率明细 (example)" })).toHaveFocus();
  });

  it("preserves the underlying unit for a non-token fallback", () => {
    render(
      <ModelPricing
        locale="en"
        pricing={{
          model: "example-image",
          source: "gateway_fallback",
          currency: "USD",
          rates: null,
          unit_rates: [{ field: "output_cost_per_image", unit: "image", amount: 0.04 }],
        }}
      />,
    );

    expect(screen.getByText("Gateway fallback rate")).toBeVisible();
    expect(screen.getByText("USD / per image")).toBeVisible();
    expect(screen.getByText("Output 0.04")).toBeVisible();
  });

  it("distinguishes unavailable rates from a failed lookup", () => {
    const { rerender } = render(<ModelPricing locale="en" />);
    expect(screen.getByText("Rate unavailable")).toBeVisible();
    rerender(<ModelPricing locale="en" isError />);
    expect(screen.getByLabelText("Could not load rate")).toBeVisible();
  });

  it("shows an off-peak-only rate and its weekday calendar", async () => {
    const user = userEvent.setup();
    render(
      <ModelPricing
        locale="zh-CN"
        pricing={{
          ...catalogPrice,
          rates: null,
          fallback_fields: [],
          off_peak_holidays: ["2027-01-01"],
          off_peak_pricing: {
            input_cost_per_token: 0.000001,
            windows: [{ hours_utc: "00:00-00:00", weekdays: [1] }],
            weekday_timezone: "Asia/Shanghai",
          },
        }}
      />,
    );

    expect(screen.getByText("低谷", { exact: true })).toBeVisible();
    expect(screen.getByText("输入 1")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /费率明细/ }));
    expect(await screen.findByText("周一 (Asia/Shanghai) · 全天")).toBeVisible();
    expect(screen.getByText("含已配置的节假日 (Asia/Shanghai)")).toBeVisible();
  });

  it("keeps a finite amount in its original token unit if the million-token amount overflows", () => {
    render(
      <ModelPricing
        locale="en"
        pricing={{
          ...catalogPrice,
          rates: { input_cost_per_token: 1e308 },
          off_peak_pricing: null,
          fallback_fields: [],
        }}
      />,
    );

    expect(screen.getByText("CNY / per token")).toBeVisible();
    expect(screen.getByText("Input 1E308")).toBeVisible();
  });
});
