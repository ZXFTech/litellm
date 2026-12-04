import CopyButton from "@/components/shared/CopyButton";
import { FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field";
import { $api } from "@/lib/http/api";
import { extractProxyErrorMessage } from "@/lib/http/client";
import type { JwksPanel } from "./credential_federation";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    loading: "Loading JWKS...",
    public: "Public JWKS",
    copy: "Copy JWKS",
    afterSave:
      "Once saved, reopen this credential from LLM Credentials to copy the public JWKS you register in the Claude Console.",
    description:
      "Register this JWKS with the Issuer URL and Subject above as a federation rule under Settings > Workload identity in the Claude Console. Then fill in its Federation Rule ID and Organization ID at the top of this form and update the credential. The JWKS comes from the saved signing key, so update after changing the key and before copying.",
  },
  "zh-CN": {
    loading: "正在加载 JWKS…",
    public: "公开 JWKS",
    copy: "复制 JWKS",
    afterSave: "保存后，可在 LLM 凭据列表中重新打开此凭据，复制公开 JWKS 并在 Claude 控制台中注册。",
    description:
      "在 Claude 控制台的设置 > 工作负载身份中，将此 JWKS 与上方的签发者 URL 和主体一起注册成联合规则。然后在表单顶部填写联合规则 ID 和组织 ID，再更新凭据。JWKS 来自已保存的签名密钥。修改密钥后，请先更新凭据再复制。",
  },
};

const SavedJwks = ({ credentialName }: { credentialName: string }) => {
  const t = useMessages(copy);
  const jwks = $api.useQuery("get", "/credentials/{credential_name}/jwks", {
    params: { path: { credential_name: credentialName } },
  });
  if (jwks.isPending || !jwks.isFetchedAfterMount) {
    return <p className="text-sm text-muted-foreground">{t("loading")}</p>;
  }
  if (jwks.isError) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {extractProxyErrorMessage(jwks.error)}
      </p>
    );
  }
  const jwksText = JSON.stringify(jwks.data, null, 2);
  return (
    <div className="flex flex-col gap-2">
      <pre aria-label={t("public")} className="max-h-48 overflow-auto rounded-md border bg-muted p-3 text-xs">
        {jwksText}
      </pre>
      <CopyButton value={jwksText} label={t("copy")} variant="action" className="self-start" />
    </div>
  );
};

export default function InternalIssuerJwks({ panel }: { panel: JwksPanel }) {
  const t = useMessages(copy);
  switch (panel.kind) {
    case "hidden":
      return null;
    case "after_save":
      return <p className="mb-4 text-sm text-muted-foreground">{t("afterSave")}</p>;
    case "saved":
      return (
        <FieldSet className="mb-4 gap-2">
          <FieldLegend variant="label" className="mb-0">
            {t("public")}
          </FieldLegend>
          <FieldDescription>{t("description")}</FieldDescription>
          <SavedJwks credentialName={panel.credentialName} />
        </FieldSet>
      );
  }
}
