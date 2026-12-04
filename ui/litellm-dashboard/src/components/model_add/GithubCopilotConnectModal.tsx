"use client";

import { useEffect, useReducer } from "react";

import useAuthorized from "@/app/(dashboard)/hooks/useAuthorized";
import { userConnectionPollCall, userConnectionStartCall } from "@/components/networking";
import CopyButton from "@/components/shared/CopyButton";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { extractProxyErrorMessage } from "@/lib/http/client";

import { connectFlowReducer, initialConnectFlowState } from "./github_copilot_connect_flow";
import { useMessages } from "@/i18n/locale";

const copy = {
  en: {
    title: "Connect GitHub Copilot",
    credential: "Credential: {name}",
    requesting: "Requesting a device code from GitHub...",
    request: "Open <link>{url}</link> and enter this code:",
    copy: "Copy code",
    copied: "Code copied",
    waiting: "Waiting for you to approve the request on GitHub...",
    connected: "Connected as @{login}",
    expired: "The device code expired before it was approved. Start again to get a new code.",
    denied: "The request was denied on GitHub. Start again if this was a mistake.",
    no_copilot_seat: "This GitHub account does not have GitHub Copilot access, so nothing was saved.",
    error: "Something went wrong while connecting to GitHub.",
    startAgain: "Start again",
    disconnect: "Disconnect",
    done: "Done",
    close: "Close",
  },
  "zh-CN": {
    title: "连接 GitHub Copilot",
    credential: "凭据：{name}",
    requesting: "正在向 GitHub 请求设备验证码…",
    request: "打开 <link>{url}</link>，然后输入此验证码：",
    copy: "复制验证码",
    copied: "已复制验证码",
    waiting: "正在等待你在 GitHub 上批准请求…",
    connected: "已连接账户 @{login}",
    expired: "设备验证码已过期。请重试以获取新验证码。",
    denied: "GitHub 上的连接请求已被拒绝。若误操作，可重新发起请求。",
    no_copilot_seat: "此 GitHub 账户没有 GitHub Copilot 权限，连接未保存。",
    error: "连接 GitHub 时发生错误。",
    startAgain: "重试",
    disconnect: "断开连接",
    done: "完成",
    close: "关闭",
  },
};

interface GithubCopilotConnectModalProps {
  readonly credentialName: string;
  readonly onClose: () => void;
  readonly onConnected: () => void;
  readonly onDisconnect: () => void;
}

export default function GithubCopilotConnectModal({
  credentialName,
  onClose,
  onConnected,
  onDisconnect,
}: GithubCopilotConnectModalProps) {
  const t = useMessages(copy);
  const { accessToken } = useAuthorized();
  const [state, dispatch] = useReducer(connectFlowReducer, initialConnectFlowState);

  useEffect(() => {
    if (state.kind !== "starting" || !accessToken) {
      return;
    }
    let cancelled = false;
    userConnectionStartCall(accessToken, credentialName)
      .then((response) => !cancelled && dispatch({ type: "started", response, now: Date.now() }))
      .catch((error: unknown) => !cancelled && dispatch({ type: "errored", message: extractProxyErrorMessage(error) }));
    return () => {
      cancelled = true;
    };
  }, [state, accessToken, credentialName]);

  useEffect(() => {
    if (state.kind !== "awaiting" || !accessToken) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      if (Date.now() >= state.expiresAt) {
        dispatch({ type: "timed_out" });
        return;
      }
      userConnectionPollCall(accessToken, credentialName, state.flowHandle)
        .then((response) => !cancelled && dispatch({ type: "polled", response }))
        .catch(
          (error: unknown) => !cancelled && dispatch({ type: "errored", message: extractProxyErrorMessage(error) }),
        );
    }, state.intervalSeconds * 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [state, accessToken, credentialName]);

  useEffect(() => {
    if (state.kind === "connected") {
      onConnected();
    }
  }, [state.kind, onConnected]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("credential", { name: credentialName })}</DialogDescription>
        </DialogHeader>

        {state.kind === "starting" && <p className="text-sm">{t("requesting")}</p>}

        {state.kind === "awaiting" && (
          <div className="flex flex-col gap-3">
            <p className="text-sm">
              {t.rich("request", {
                url: state.verificationUri,
                link: (content) => (
                  <a
                    href={state.verificationUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {content}
                  </a>
                ),
              })}
            </p>
            <div className="flex items-center gap-2">
              <code data-testid="github-device-code" className="rounded-md bg-muted px-3 py-2 font-mono text-lg">
                {state.userCode}
              </code>
              <CopyButton value={state.userCode} label={t("copy")} copiedLabel={t("copied")} />
            </div>
            <p className="text-sm text-muted-foreground">{t("waiting")}</p>
          </div>
        )}

        {state.kind === "connected" && <p className="text-sm">{t("connected", { login: state.githubLogin })}</p>}

        {state.kind === "failed" && (
          <p role="alert" className="text-sm text-destructive">
            {state.reason === "error" ? state.message ?? t("error") : t(state.reason)}
          </p>
        )}

        <DialogFooter>
          {state.kind === "failed" && (
            <Button variant="outline" onClick={() => dispatch({ type: "restarted" })}>
              {t("startAgain")}
            </Button>
          )}
          {state.kind === "connected" && (
            <Button variant="destructive" onClick={onDisconnect}>
              {t("disconnect")}
            </Button>
          )}
          <Button onClick={onClose}>{state.kind === "connected" ? t("done") : t("close")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
