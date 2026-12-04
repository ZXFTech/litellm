import React, { useEffect, useState } from "react";
import { Ban, Clock3, Cloud, Database, Info, LoaderCircle, RefreshCw, TriangleAlert } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/cva.config";

import { toast } from "@/lib/toast";
import {
  cancelModelCostMapReload,
  getModelCostMapReloadStatus,
  getModelCostMapSource,
  reloadModelCostMap,
  scheduleModelCostMapReload,
} from "./networking";
import { useAppLocale, useMessages } from "@/i18n/locale";

const copy = {
  en: {
    revision: "Source revision:",
    etag: "ETag:",
    loadedAt: "Loaded at:",
    workerNote:
      "Reported by the worker that answered this request. Other workers pick up a reload on their next poll, and the Last run time is the latest reload any worker recorded",
    reload: "Reload Price Data",
    noToken: "No access token available",
    reloadOk: "Price data reloaded successfully! {count} models updated.",
    reloadError: "Failed to reload price data",
    reloadRetry: "Failed to reload price data. Please try again.",
    validHours: "Hours must be a whole number between 1 and 168",
    scheduledToast: "Periodic reload scheduled for every {hours} hours",
    scheduleError: "Failed to schedule periodic reload",
    scheduleRetry: "Failed to schedule periodic reload. Please try again.",
    cancelled: "Periodic reload cancelled successfully",
    cancelError: "Failed to cancel periodic reload",
    cancelRetry: "Failed to cancel periodic reload. Please try again.",
    notScheduled: "Not scheduled",
    ready: "Ready",
    active: "Active",
    hardRefresh: "Hard Refresh Price Data",
    hardRefreshConfirm: "This will immediately fetch the latest pricing information from the remote source. Continue?",
    no: "No",
    yes: "Yes",
    setSchedule: "Set Up Periodic Reload",
    cancelSchedule: "Cancel Periodic Reload",
    source: "Pricing Data Source",
    remote: "Remote",
    local: "Local",
    modelCount: "Models loaded:",
    loadedFrom: "Loaded from:",
    attemptedUrl: "Attempted URL:",
    fixedLocal: "Local mode forced via <code>LITELLM_LOCAL_MODEL_COST_MAP=True</code>",
    fallback: "Fell back to local: {reason}",
    scheduled: "Scheduled every {hours} hours",
    noSchedule: "No periodic reload scheduled",
    lastRun: "Last run:",
    nextRun: "Next run:",
    status: "Status:",
    never: "Never",
    scheduleDescription: "Set how often LiteLLM should fetch the latest pricing data from the remote source.",
    scheduleLabel: "Set up automatic reload of price data every:",
    interval: "Reload interval in hours",
    hours: "hours",
    schedulingHint: "This will automatically fetch the latest pricing data from the remote source every {hours} hours.",
    cancel: "Cancel",
    schedule: "Schedule",
  },
  "zh-CN": {
    revision: "源版本：",
    etag: "ETag：",
    loadedAt: "加载时间：",
    workerNote:
      "此信息由处理本次请求的进程报告。其他进程将在下次轮询时应用更新，最近运行时间为所有进程中最后一次重载的时间。",
    reload: "重新加载价格数据",
    noToken: "没有可用的访问令牌",
    reloadOk: "价格数据已重新加载，更新了 {count} 个模型。",
    reloadError: "无法重新加载价格数据",
    reloadRetry: "无法重新加载价格数据，请重试。",
    validHours: "小时数必须为 1 到 168 之间的整数",
    scheduledToast: "已安排每 {hours} 小时重新加载一次",
    scheduleError: "无法设置定期重载",
    scheduleRetry: "无法设置定期重载，请重试。",
    cancelled: "已取消定期重载",
    cancelError: "无法取消定期重载",
    cancelRetry: "无法取消定期重载，请重试。",
    notScheduled: "未安排",
    ready: "就绪",
    active: "运行中",
    hardRefresh: "强制刷新价格数据",
    hardRefreshConfirm: "这将立即从远程来源获取最新价格信息。继续吗？",
    no: "否",
    yes: "是",
    setSchedule: "设置定期重载",
    cancelSchedule: "取消定期重载",
    source: "价格数据来源",
    remote: "远程",
    local: "本地",
    modelCount: "已加载模型：",
    loadedFrom: "加载来源：",
    attemptedUrl: "尝试请求的地址：",
    fixedLocal: "已通过 <code>LITELLM_LOCAL_MODEL_COST_MAP=True</code> 强制使用本地模式",
    fallback: "已回退到本地数据：{reason}",
    scheduled: "每 {hours} 小时重载一次",
    noSchedule: "未设置定期重载",
    lastRun: "最近运行：",
    nextRun: "下次运行：",
    status: "状态：",
    never: "从未",
    scheduleDescription: "设置 LiteLLM 从远程来源获取最新价格数据的频率。",
    scheduleLabel: "设置自动重载价格数据的周期：",
    interval: "重载间隔（小时）",
    hours: "小时",
    schedulingHint: "每 {hours} 小时自动从远程来源获取最新价格数据。",
    cancel: "取消",
    schedule: "设置计划",
  },
};

interface ReloadStatus {
  scheduled: boolean;
  interval_hours: number | null;
  last_run: string | null;
  next_run: string | null;
}

interface CostMapSourceInfo {
  source: "local" | "remote";
  url: string | null;
  is_env_forced: boolean;
  fallback_reason: string | null;
  loaded_at: string | null;
  source_revision: string | null;
  etag: string | null;
  model_count: number;
}

const SHORT_REVISION_LENGTH = 12;

const shortRevision = (revision: string) => revision.slice(0, SHORT_REVISION_LENGTH);

const EMPTY_RELOAD_STATUS: ReloadStatus = {
  scheduled: false,
  interval_hours: null,
  last_run: null,
  next_run: null,
};

interface PriceDataReloadProps {
  accessToken: string;
  onReloadSuccess?: () => void;
  buttonText?: string;
  showIcon?: boolean;
  size?: "small" | "middle" | "large";
  type?: "primary" | "default" | "dashed" | "link" | "text";
  className?: string;
}

const buttonVariants = {
  primary: "default",
  default: "outline",
  dashed: "outline",
  link: "link",
  text: "ghost",
} as const;

const buttonSizes = {
  small: "sm",
  middle: "default",
  large: "lg",
} as const;

const isValidReloadInterval = (value: number) => {
  if (!Number.isFinite(value)) return false;
  if (!Number.isInteger(value)) return false;
  return value >= 1 && value <= 168;
};

const formatDateTime = (dateTimeString: string, locale: string) => {
  const parsed = new Date(dateTimeString);
  return Number.isNaN(parsed.getTime()) ? dateTimeString : parsed.toLocaleString(locale);
};

const CostMapProvenanceRows: React.FC<{ sourceInfo: CostMapSourceInfo }> = ({ sourceInfo }) => {
  const t = useMessages(copy);
  const { locale } = useAppLocale();
  return (
    <>
      {sourceInfo.source_revision && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground">{t("revision")}</span>
          <Tooltip>
            <TooltipTrigger render={<code className="font-mono" />}>
              {shortRevision(sourceInfo.source_revision)}
            </TooltipTrigger>
            <TooltipContent>{sourceInfo.source_revision}</TooltipContent>
          </Tooltip>
        </div>
      )}

      {sourceInfo.etag && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground">{t("etag")}</span>
          <Tooltip>
            <TooltipTrigger render={<code className="max-w-60 truncate font-mono" />}>{sourceInfo.etag}</TooltipTrigger>
            <TooltipContent>{sourceInfo.etag}</TooltipContent>
          </Tooltip>
        </div>
      )}

      {sourceInfo.loaded_at && (
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">{t("loadedAt")}</span>
          <span className="font-medium">{formatDateTime(sourceInfo.loaded_at, locale)}</span>
        </div>
      )}

      {sourceInfo.loaded_at && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Info className="size-3.5 shrink-0" />
          <span>{t("workerNote")}</span>
        </div>
      )}
    </>
  );
};

const PriceDataReload: React.FC<PriceDataReloadProps> = ({
  accessToken,
  onReloadSuccess,
  buttonText,
  showIcon = true,
  size = "middle",
  type = "primary",
  className = "",
}) => {
  const t = useMessages(copy);
  const { locale } = useAppLocale();
  const [isLoading, setIsLoading] = useState(false);
  const [isScheduling, setIsScheduling] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [hours, setHours] = useState<number | "">(6);
  const [reloadStatus, setReloadStatus] = useState<ReloadStatus | null>(null);
  const [sourceInfo, setSourceInfo] = useState<CostMapSourceInfo | null>(null);

  const fetchReloadStatus = async () => {
    if (!accessToken) return;

    try {
      const status = await getModelCostMapReloadStatus(accessToken);
      setReloadStatus(status);
    } catch (error) {
      console.error("Failed to fetch reload status:", error);
      setReloadStatus(EMPTY_RELOAD_STATUS);
    }
  };

  const fetchSourceInfo = async () => {
    if (!accessToken) return;

    try {
      setSourceInfo(await getModelCostMapSource(accessToken));
    } catch (error) {
      console.error("Failed to fetch cost map source info:", error);
    }
  };

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => {
      fetchReloadStatus();
      fetchSourceInfo();
    }, 0);

    const interval = setInterval(() => {
      fetchReloadStatus();
      fetchSourceInfo();
    }, 30000);

    return () => {
      clearTimeout(initialRefresh);
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh functions intentionally follow the current access token
  }, [accessToken]);

  const handleHardRefresh = async () => {
    if (!accessToken) {
      toast.fromError(t("noToken"));
      return;
    }

    setIsLoading(true);
    try {
      const response = await reloadModelCostMap(accessToken);

      if (response.status === "success") {
        toast.success(t("reloadOk", { count: response.models_count || 0 }));
        onReloadSuccess?.();
        await fetchReloadStatus();
        await fetchSourceInfo();
      } else {
        toast.fromError(t("reloadError"));
      }
    } catch (error) {
      console.error("Error reloading price data:", error);
      toast.fromError(t("reloadRetry"));
    } finally {
      setIsLoading(false);
    }
  };

  const handleScheduleReload = async () => {
    if (!accessToken) {
      toast.fromError(t("noToken"));
      return;
    }

    const intervalHours = Number(hours);
    if (!isValidReloadInterval(intervalHours)) {
      toast.fromError(t("validHours"));
      return;
    }

    setIsScheduling(true);
    try {
      const response = await scheduleModelCostMapReload(accessToken, intervalHours);

      if (response.status === "success") {
        toast.success(t("scheduledToast", { hours: intervalHours }));
        setShowScheduleModal(false);
        await fetchReloadStatus();
      } else {
        toast.fromError(t("scheduleError"));
      }
    } catch (error) {
      console.error("Error scheduling reload:", error);
      toast.fromError(t("scheduleRetry"));
    } finally {
      setIsScheduling(false);
    }
  };

  const handleCancelReload = async () => {
    if (!accessToken) {
      toast.fromError(t("noToken"));
      return;
    }

    setIsCancelling(true);
    try {
      const response = await cancelModelCostMapReload(accessToken);

      if (response.status === "success") {
        toast.success(t("cancelled"));
        await fetchReloadStatus();
      } else {
        toast.fromError(t("cancelError"));
      }
    } catch (error) {
      console.error("Error cancelling reload:", error);
      toast.fromError(t("cancelRetry"));
    } finally {
      setIsCancelling(false);
    }
  };

  const getStatusText = () => {
    if (!reloadStatus?.scheduled) return t("notScheduled");
    if (!reloadStatus.last_run) return t("ready");
    return t("active");
  };

  return (
    <TooltipProvider>
      <div className={className}>
        <div className="mb-4 flex flex-wrap gap-3">
          <AlertDialog>
            <AlertDialogTrigger
              render={
                <Button
                  type="button"
                  variant={buttonVariants[type]}
                  size={buttonSizes[size]}
                  className={cn(type === "dashed" && "border-dashed")}
                  disabled={isLoading}
                />
              }
            >
              {isLoading ? (
                <LoaderCircle className="animate-spin" data-icon="inline-start" />
              ) : (
                showIcon && <RefreshCw data-icon="inline-start" />
              )}
              {buttonText ?? t("reload")}
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("hardRefresh")}</AlertDialogTitle>
                <AlertDialogDescription>{t("hardRefreshConfirm")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("no")}</AlertDialogCancel>
                <AlertDialogAction onClick={handleHardRefresh}>{t("yes")}</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          {!reloadStatus?.scheduled ? (
            <Button type="button" variant="outline" size={buttonSizes[size]} onClick={() => setShowScheduleModal(true)}>
              <Clock3 data-icon="inline-start" />
              {t("setSchedule")}
            </Button>
          ) : (
            <Button
              type="button"
              variant="destructive"
              size={buttonSizes[size]}
              disabled={isCancelling}
              onClick={handleCancelReload}
            >
              {isCancelling ? (
                <LoaderCircle className="animate-spin" data-icon="inline-start" />
              ) : (
                <Ban data-icon="inline-start" />
              )}
              {t("cancelSchedule")}
            </Button>
          )}
        </div>

        {sourceInfo && (
          <Card size="sm" className="mb-3 bg-muted/30">
            <CardContent className="space-y-2">
              <div className="flex items-center gap-2">
                {sourceInfo.source === "remote" ? <Cloud className="size-4" /> : <Database className="size-4" />}
                <span className="text-sm font-medium">{t("source")}</span>
                <Badge variant="secondary" className="ml-auto uppercase">
                  {sourceInfo.source === "remote" ? t("remote") : t("local")}
                </Badge>
              </div>

              <Separator />

              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{t("modelCount")}</span>
                <span className="font-medium">{sourceInfo.model_count.toLocaleString(locale)}</span>
              </div>

              {sourceInfo.url && (
                <div className="flex items-start justify-between gap-2 text-xs">
                  <span className="shrink-0 text-muted-foreground">
                    {sourceInfo.source === "remote" ? t("loadedFrom") : t("attemptedUrl")}
                  </span>
                  <Tooltip>
                    <TooltipTrigger render={<span className="max-w-60 truncate text-primary" />}>
                      {sourceInfo.url}
                    </TooltipTrigger>
                    <TooltipContent>{sourceInfo.url}</TooltipContent>
                  </Tooltip>
                </div>
              )}

              <CostMapProvenanceRows sourceInfo={sourceInfo} />

              {sourceInfo.is_env_forced && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Info className="size-3.5 shrink-0" />
                  <span>{t.rich("fixedLocal", { code: (content) => <code>{content}</code> })}</span>
                </div>
              )}

              {sourceInfo.fallback_reason && (
                <div className="flex items-start gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 px-2 py-1.5 text-xs">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                  <span>{t("fallback", { reason: sourceInfo.fallback_reason })}</span>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {reloadStatus && (
          <Card size="sm" className="bg-muted/30">
            <CardContent className="space-y-2">
              {reloadStatus.scheduled ? (
                <Badge variant="secondary">
                  <Clock3 />
                  {t("scheduled", { hours: reloadStatus.interval_hours ?? "" })}
                </Badge>
              ) : (
                <p className="text-sm text-muted-foreground">{t("noSchedule")}</p>
              )}

              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{t("lastRun")}</span>
                <span>{reloadStatus.last_run ? formatDateTime(reloadStatus.last_run, locale) : t("never")}</span>
              </div>

              {reloadStatus.scheduled && (
                <>
                  {reloadStatus.next_run && (
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">{t("nextRun")}</span>
                      <span>{formatDateTime(reloadStatus.next_run, locale)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">{t("status")}</span>
                    <Badge variant="outline">{getStatusText()}</Badge>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}

        <Dialog open={showScheduleModal} onOpenChange={setShowScheduleModal}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{t("setSchedule")}</DialogTitle>
              <DialogDescription>{t("scheduleDescription")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <p className="text-sm">{t("scheduleLabel")}</p>
              <InputGroup>
                <InputGroupInput
                  type="number"
                  aria-label={t("interval")}
                  min={1}
                  max={168}
                  value={hours}
                  onChange={(event) => setHours(event.target.value === "" ? "" : Number(event.target.value))}
                />
                <InputGroupAddon align="inline-end">{t("hours")}</InputGroupAddon>
              </InputGroup>
              <p className="text-sm text-muted-foreground">{t("schedulingHint", { hours })}</p>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowScheduleModal(false)}>
                {t("cancel")}
              </Button>
              <Button type="button" disabled={isScheduling} onClick={handleScheduleReload}>
                {isScheduling && <LoaderCircle className="animate-spin" data-icon="inline-start" />}
                {t("schedule")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
};

export default PriceDataReload;
