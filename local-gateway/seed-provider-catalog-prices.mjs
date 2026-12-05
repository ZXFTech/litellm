import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual, parseArgs, parseEnv } from "node:util";

const PROVIDERS_PATH = "/provider-catalog/providers";
const DAY_MS = 24 * 60 * 60 * 1000;

function singleTokenRates(rates) {
  return Object.fromEntries(Object.entries(rates).map(([field, amount]) => [field, amount / 1_000_000]));
}

function holidayDates(calendars) {
  return calendars.flatMap(({ date_ranges }) => date_ranges.flatMap(([start, end]) => {
    const first = Date.parse(start);
    const last = Date.parse(end);
    if (!Number.isFinite(first) || !Number.isFinite(last) || last < first) {
      throw new Error("Invalid provider pricing holiday range");
    }
    return Array.from(
      { length: (last - first) / DAY_MS + 1 },
      (_, offset) => new Date(first + offset * DAY_MS).toISOString().slice(0, 10),
    );
  }));
}

function catalogPricing(document, provider, model) {
  const base = {
    currency: document.currency,
    source_url: provider.source_url,
    verified_on: document.verified_on,
    rates: singleTokenRates(model.rates_per_million_tokens),
  };
  if (!model.off_peak_rates_per_million_tokens) {
    return base;
  }
  return {
    ...base,
    off_peak_pricing: {
      ...provider.off_peak_windows,
      ...singleTokenRates(model.off_peak_rates_per_million_tokens),
    },
    off_peak_holidays: holidayDates(provider.holiday_calendars ?? []),
  };
}

function normalizePricing(value) {
  if (Array.isArray(value)) return value.map(normalizePricing);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, item]) => item !== null && !(key === "off_peak_holidays" && Array.isArray(item) && !item.length))
      .map(([key, item]) => [key, normalizePricing(item)]),
  );
}

function samePricing(left, right) {
  return isDeepStrictEqual(normalizePricing(left), normalizePricing(right));
}

export async function seedProviderCatalogPrices(request, document, apply = false) {
  const profiles = (await request(PROVIDERS_PATH)).data;
  const planByProvider = await Promise.all(Object.entries(document.providers).map(async ([provider, definition]) => {
    const matches = profiles.filter((profile) => profile.provider === provider);
    if (matches.length !== 1) {
      throw new Error(`Expected one catalog profile for ${provider}, found ${matches.length}`);
    }
    const modelsPath = `${PROVIDERS_PATH}/${encodeURIComponent(matches[0].id)}/models`;
    const models = (await request(modelsPath)).data;
    return Object.entries(definition.models).map(([model, rates]) => {
      const current = models.find(({ id }) => id === model);
      if (!current || !Number.isSafeInteger(current.version) || current.version < 0) {
        throw new Error(`Missing versioned catalog model ${provider}/${model}`);
      }
      const pricing = catalogPricing(document, definition, rates);
      return {
        provider,
        model,
        path: `${modelsPath}/${encodeURIComponent(model)}`,
        update: { version: current.version, pricing },
        unchanged: samePricing(current.pricing, pricing),
      };
    });
  }));

  const results = [];
  for (const { provider, model, path, update, unchanged } of planByProvider.flat()) {
    if (apply && !unchanged) {
      const saved = await request(path, update);
      if (!samePricing(saved.pricing, update.pricing)) {
        throw new Error(`Pricing did not persist for ${provider}/${model}`);
      }
    }
    results.push({ provider, model, status: unchanged ? "unchanged" : apply ? "updated" : "would_update" });
  }
  return results;
}

async function main() {
  const { values } = parseArgs({
    options: {
      apply: { type: "boolean", default: false },
      "base-url": { type: "string", default: "http://127.0.0.1:4000" },
      "env-file": { type: "string" },
    },
  });
  const document = JSON.parse(readFileSync(new URL("./provider-catalog-prices.cny.json", import.meta.url), "utf8"));
  const baseUrl = new URL(values["base-url"]);
  const key = process.env.LITELLM_MASTER_KEY
    || parseEnv(readFileSync(values["env-file"] ?? new URL("./.env", import.meta.url), "utf8")).LITELLM_MASTER_KEY;
  if (!key) throw new Error("LITELLM_MASTER_KEY is required");

  const request = async (path, update) => {
    const method = update === undefined ? "GET" : "PUT";
    const response = await fetch(new URL(path, baseUrl), {
      method,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: update === undefined ? undefined : JSON.stringify(update),
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`${method} ${path} returned HTTP ${response.status}`);
    }
    return response.json();
  };

  console.log(JSON.stringify(await seedProviderCatalogPrices(request, document, values.apply), null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
