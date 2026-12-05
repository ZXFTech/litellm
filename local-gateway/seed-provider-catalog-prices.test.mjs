import assert from "node:assert/strict";
import { test } from "node:test";
import { seedProviderCatalogPrices } from "./seed-provider-catalog-prices.mjs";

const providersPath = "/provider-catalog/providers";
const modelsPath = `${providersPath}/profile-id/models`;
const modelPath = `${modelsPath}/example-model`;
const fixture = {
  currency: "CNY",
  verified_on: "2026-11-10",
  providers: {
    example: {
      source_url: "https://example.com/prices",
      models: {
        "example-model": {
          rates_per_million_tokens: { input_cost_per_token: 1, cache_read_input_token_cost: 0 },
        },
      },
    },
  },
};

function catalog({ rejectWrite = false, alternateProfile = false, modelExists = true } = {}) {
  const profiles = [{ id: "profile-id", provider: "example" }];
  if (alternateProfile) profiles.push({ id: "alternate", provider: "example" });
  let model = {
    id: "example-model",
    version: 7,
    pricing: null,
    name: "Curated name",
    parameters: { untouched: true },
    capabilities: { tools: true },
  };
  const writes = [];
  const request = async (path, update) => {
    if (path === providersPath && update === undefined) return { data: profiles };
    if (path === modelsPath && update === undefined) return { data: modelExists ? [model] : [] };
    assert.equal(path, modelPath);
    writes.push(update);
    if (rejectWrite) {
      model = { ...model, version: model.version + 1, name: "Concurrent edit" };
      throw new Error("HTTP 409");
    }
    assert.equal(update.version, model.version);
    model = {
      ...model,
      ...update,
      version: model.version + 1,
      pricing: {
        off_peak_pricing: null,
        off_peak_holidays: [],
        ...update.pricing,
        rates: { cache_creation_input_token_cost: null, ...update.pricing.rates },
      },
    };
    return model;
  };
  return { request, writes, current: () => model };
}

test("preview reports pending rates without mutating the catalog", async () => {
  const { request, writes, current } = catalog();

  assert.deepEqual(await seedProviderCatalogPrices(request, fixture), [
    { provider: "example", model: "example-model", status: "would_update" },
  ]);
  assert.deepEqual(writes, []);
  assert.equal(current().pricing, null);
});

test("apply merges normalized token rates using the model revision and skips matching rates", async () => {
  const { request, writes, current } = catalog();
  const before = current();

  assert.equal((await seedProviderCatalogPrices(request, fixture, true))[0].status, "updated");
  assert.deepEqual(Object.keys(writes[0]).sort(), ["pricing", "version"]);
  assert.equal(writes[0].version, before.version);
  assert.equal(current().pricing.currency, fixture.currency);
  assert.equal(current().pricing.rates.input_cost_per_token, 0.000001);
  assert.equal(current().pricing.rates.cache_read_input_token_cost, 0);
  assert.equal(current().name, before.name);
  assert.deepEqual(current().parameters, before.parameters);
  assert.deepEqual(current().capabilities, before.capabilities);
  assert.equal((await seedProviderCatalogPrices(request, fixture, true))[0].status, "unchanged");
  assert.equal(writes.length, 1);
});

test("apply keeps the off-peak schedule and expands inclusive calendar dates", async () => {
  const { request, writes } = catalog();
  const provider = fixture.providers.example;
  const holidays = {
    ...fixture,
    providers: {
      example: {
        ...provider,
        off_peak_windows: { hours_utc: ["10:00-01:00"], weekday_timezone: "Asia/Shanghai" },
        holiday_calendars: [{ date_ranges: [["2026-12-31", "2027-01-02"]] }],
        models: {
          "example-model": {
            ...provider.models["example-model"],
            off_peak_rates_per_million_tokens: { input_cost_per_token: 0.5 },
          },
        },
      },
    },
  };

  await seedProviderCatalogPrices(request, holidays, true);
  const { off_peak_pricing: schedule, off_peak_holidays: dates } = writes[0].pricing;
  assert.deepEqual(schedule, {
    hours_utc: ["10:00-01:00"],
    weekday_timezone: "Asia/Shanghai",
    input_cost_per_token: 0.0000005,
  });
  assert.deepEqual(dates, ["2026-12-31", "2027-01-01", "2027-01-02"]);
});

test("apply leaves a concurrent edit intact after a version conflict", async () => {
  const { request, writes, current } = catalog({ rejectWrite: true });

  await assert.rejects(seedProviderCatalogPrices(request, fixture, true), /HTTP 409/);
  assert.equal(writes.length, 1);
  assert.equal(current().name, "Concurrent edit");
  assert.equal(current().pricing, null);
});

test("apply rejects ambiguous profiles or missing model rows before making changes", async () => {
  const ambiguous = catalog({ alternateProfile: true });
  const missing = catalog({ modelExists: false });

  await assert.rejects(seedProviderCatalogPrices(ambiguous.request, fixture, true), /found 2/);
  await assert.rejects(seedProviderCatalogPrices(missing.request, fixture, true), /Missing versioned catalog model/);
  assert.deepEqual(ambiguous.writes, []);
  assert.deepEqual(missing.writes, []);
});
