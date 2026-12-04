import { createTranslator } from "use-intl/core";
import type { Dayjs } from "dayjs";
import { extractProxyErrorMessage } from "@/lib/http/client";
import { toast } from "@/lib/toast";
import { addModelMessages } from "./messages";
import { modelCreateCall } from "../networking";
import { resolveLitellmProviderSlug } from "../provider_info_helpers";
import { ptuPickerToUtcIso } from "../../utils/ptuDatetime";

type ModelMapping = { readonly public_name: string; readonly litellm_model: string };

const isSet = (value: unknown) => value !== undefined && value !== null && value !== "";
const pricePerToken = (value: unknown) => (isSet(value) ? Number(value) / 1_000_000 : undefined);

export const prepareModelAddRequest = async (
  formValues: Readonly<Record<string, unknown>>,
  _accessToken: string,
  _form: unknown,
  locale: keyof typeof addModelMessages = "en",
) => {
  const t = createTranslator({ locale, messages: addModelMessages[locale] });
  try {
    const { model_mappings, ...draftParams } = formValues;
    const draftMappings: readonly ModelMapping[] = Array.isArray(model_mappings) ? model_mappings : [];
    const selection = draftParams.model;
    const wildcard = selection === "all-wildcard" || (Array.isArray(selection) && selection.includes("all-wildcard"));
    const wildcardModel = wildcard ? resolveLitellmProviderSlug(draftParams.custom_llm_provider as string) + "/*" : null;
    const modelMappings = wildcardModel
      ? [{ public_name: wildcardModel, litellm_model: wildcardModel }]
      : draftMappings;

    const inputPrice = pricePerToken(draftParams.input_cost_per_token);
    const params: Readonly<Record<string, unknown>> = {
      ...draftParams,
      input_cost_per_token: inputPrice,
      output_cost_per_token: pricePerToken(draftParams.output_cost_per_token),
      cache_read_input_token_cost: pricePerToken(draftParams.cache_read_input_token_cost) ?? inputPrice,
      cache_creation_input_token_cost: pricePerToken(draftParams.cache_creation_input_token_cost),
    };

    return modelMappings.map((mapping) => {
      const litellmParamsObj: Record<string, unknown> = { model: mapping.litellm_model };
      const modelInfoObj: Record<string, unknown> = {};

      for (const [key, value] of Object.entries(params)) {
        if (value === "" || (key === "litellm_credential_name" && value == null)) continue;

        switch (key) {
          case "custom_pricing":
          case "pricing_model":
          case "cache_control":
          case "model":
          case "custom_model_name":
            break;
          case "model_name":
            if (!wildcard) litellmParamsObj.model = value;
            break;
          case "custom_llm_provider":
            litellmParamsObj.custom_llm_provider = resolveLitellmProviderSlug(value as string);
            break;
          case "base_model":
          case "team_id":
            modelInfoObj[key] = value;
            break;
          case "model_access_group":
            modelInfoObj.access_groups = value;
            break;
          case "mode":
            modelInfoObj.mode = value;
            delete litellmParamsObj.mode;
            break;
          case "litellm_extra_params": {
            if (typeof value !== "string") break;
            const extraParams: unknown = JSON.parse(value);
            for (const [extraKey, extraValue] of Object.entries(extraParams as Record<string, unknown>)) {
              if (extraKey === "litellm_credential_name" && params.litellm_credential_name) continue;
              litellmParamsObj[extraKey] = extraValue;
            }
            break;
          }
          case "model_info_params":
            if (typeof value === "string") Object.assign(modelInfoObj, JSON.parse(value));
            break;
          case "input_cost_per_token":
          case "output_cost_per_token":
          case "input_cost_per_second":
          case "cache_read_input_token_cost":
          case "cache_creation_input_token_cost":
            if (isSet(value)) litellmParamsObj[key] = Number(value);
            break;
          case "ptu_count":
          case "cost_per_ptu_per_hour":
            if (isSet(value)) modelInfoObj[key] = Number(value);
            break;
          case "ptu_effective_from":
          case "ptu_effective_to": {
            const iso = ptuPickerToUtcIso(value as Dayjs | null | undefined);
            if (iso !== null) modelInfoObj[key] = iso;
            break;
          }
          default:
            litellmParamsObj[key] = value;
        }
      }

      return { litellmParamsObj, modelInfoObj, modelName: mapping.public_name.trim() };
    });
  } catch (error) {
    toast.error(t("modelPrepareFailure", { error: extractProxyErrorMessage(error) }));
  }
};

type SubmitResult =
  | { readonly status: "complete" }
  | { readonly status: "partial"; readonly failedIndices: readonly number[] }
  | { readonly status: "failed" };

export const handleAddModelSubmit = async (
  values: Readonly<Record<string, unknown>>,
  accessToken: string,
  form: { resetFields: () => void } | null,
  callback?: () => void,
  locale: keyof typeof addModelMessages = "en",
): Promise<SubmitResult> => {
  const t = createTranslator({ locale, messages: addModelMessages[locale] });
  const deployments = await prepareModelAddRequest(values, accessToken, form, locale);
  if (!deployments) return { status: "failed" };
  if (deployments.length === 0) {
    toast.error(t("requiredMapping"));
    return { status: "failed" };
  }

  const failures: { index: number; model: string; error: unknown }[] = [];
  for (const [index, { litellmParamsObj, modelInfoObj, modelName }] of deployments.entries()) {
    try {
      await modelCreateCall(
        accessToken,
        { model_name: modelName, litellm_params: litellmParamsObj, model_info: modelInfoObj },
        { notifySuccess: false },
      );
    } catch (error) {
      failures.push({ index, model: modelName, error });
    }
  }

  const created = deployments.length - failures.length;
  if (failures.length === 0) {
    toast.success(t("modelSubmitSuccess", { count: created }));
    callback?.();
    form?.resetFields();
    return { status: "complete" };
  }

  const description = failures
    .map(({ model, error }) => t("modelSubmitErrorDetails", { model, error: extractProxyErrorMessage(error) }))
    .join(" · ");
  if (created === 0) {
    toast.error(t("modelSubmitFailure", { count: failures.length }), { description });
    return { status: "failed" };
  }

  toast.warning(t("modelSubmitPartial", { created, total: deployments.length, failed: failures.length }), {
    description,
  });
  return { status: "partial", failedIndices: failures.map(({ index }) => index) };
};
