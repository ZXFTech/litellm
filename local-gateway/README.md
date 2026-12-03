# 本机模型网关

这个目录管理独立的 LiteLLM 和 PostgreSQL 服务。项目名为 `llm-gateway`，默认监听本机 `127.0.0.1:4000`，数据库没有宿主端口

源码来自 `ZXFTech/litellm` fork，上游为 `BerriAI/litellm`。主网关运行 LiteLLM `1.111.1`。`Dockerfile` 固定官方镜像摘要，并在构建时应用 MiniMax 和人民币计费修复。`compose.yaml` 只读挂载本机图片适配器、计费回调、价格配置和人民币管理界面。升级时需要用目标镜像重新验证这些修复

在本目录运行以下命令。首次启动生成随机凭据，以后启动保留原凭据

```powershell
.\gateway.ps1 start
.\gateway.ps1 status
.\gateway.ps1 verify
.\gateway.ps1 logs
.\gateway.ps1 stop
```

人民币管理页为 [LiteLLM 管理界面](http://127.0.0.1:4000/ui/)，[Skills Hub](http://localhost:4001/ui/skills/) 使用同一网关数据库。两个管理页面均使用 `admin` 账号，密码保存在 `.local/admin-login.txt`。模型客户端使用虚拟 Key，管理主密钥用于管理操作

需要从局域网访问时，在 `.local/compose.lan.yaml` 为网关增加本机的局域网 IPv4 监听，再运行 `gateway.ps1 start`。将下例地址替换为这台电脑在路由器上保留的地址

```yaml
services:
  gateway:
    ports:
      - "192.168.0.105:4000:4000"
```

在 Windows 防火墙中，仅允许专用网络上的同网段设备访问这台电脑的 TCP 4000。同网段客户端使用 `http://192.168.0.105:4000/v1` 和虚拟 Key。可以从另一台设备打开 `http://192.168.0.105:4000/health/readiness` 检查连通性

## agent-platform 接入

2026-11-09 已将 MiniMax-M3、MiniMax-M3.1-Flash、image-01 导入网关数据库。agent-platform 使用仅允许这三个模型的虚拟密钥，保留业务配置、模型 ID 和历史记录。供应商凭据保存在 LiteLLM 加密数据库中

[调用日志](http://127.0.0.1:4000/ui/logs/) 可按平台回执中的 `gateway.gatewayCallId` 查询。元数据包含 `sessionId`、`attemptId`，图片调用还包含 `operationId`。请求与回复正文默认不写入 spend logs，基础日志保存在数据库，目前没有自动清理期限

这个独立网关统一使用人民币 CNY 账本。三个模型已配置中国区人民币价格，日志、用量合计和密钥预算按人民币解释。模型参考目录仍保留其原币种。历史用量不足以还原费用的记录显示“未确认”，不计入已确认费用。价格、历史回填、验证状态和界面重建方法见 [PRICING.md](PRICING.md)

`gateway_minimax.py` 将标准图片接口适配到 MiniMax image-01，每次请求只发送一次上游 POST，并保留实际返回图片数量。它区分业务拒绝与交付结果不明。`gateway_pricing.py` 为日志添加币种和价格版本，并阻止未登记在 `pricing.json` 中的模型调用

平台迁移、备份与回退说明保存在 agent-platform 的 `docs/reviews/litellm-gateway/develop.md`

## User Center 团队目录

版本一由 `user_center_team_directory.py` 给 LiteLLM 增加 `GET /user-center/v1/teams` 和 `GET /user-center/v1/teams/{teamId}`。实例通过 HTTPS 向 User Center 读取授权范围内的团队和成员角色。目录调用使用单独的读取凭据，常规推理继续使用现有虚拟 Key

在 LiteLLM 1.111.1 的运行环境内，从本目录启动独立实例。先在服务端注入 `USER_CENTER_TEAM_DIRECTORY_ORIGIN`、`USER_CENTER_TEAM_DIRECTORY_ISSUER`、`USER_CENTER_TEAM_DIRECTORY_TOKEN` 和 `LITELLM_TEAM_DIRECTORY_READ_TOKEN`，两种 Token 使用不同值。使用私有 CA 时设置 `USER_CENTER_TEAM_DIRECTORY_CA_FILE`

```powershell
python -m uvicorn user_center_team_directory:create_app --factory --host 127.0.0.1 --port 3491
```

读取接口接收 `Authorization: Bearer <LITELLM_TEAM_DIRECTORY_READ_TOKEN>`。User Center 凭据只用于此实例向中心发出的请求。现有 `gateway.ps1` 继续启动主模型网关

## 运行与数据

缓存、重试、fallback 和后台真实模型健康请求默认关闭，后续模型或请求配置仍需核对其覆盖行为。容器健康检查使用 `/health/readiness`，`gateway.ps1 verify` 只检查服务、界面、鉴权和模型列表，不调用模型。普通 `/health` 和管理页的模型测试会发送真实模型请求

PostgreSQL 数据保存在独立 Docker named volume。停止服务保留数据。Docker Desktop 必须运行，电脑睡眠或关机时网关不可用

`.env`、`.local`、数据库备份及生成的 `cny-ui` 均已排除 Git。保留并安全备份原 `.env`，其中 `LITELLM_SALT_KEY` 用于解密供应商凭据。升级前备份数据库及凭据，按目标版本处理迁移。数据库已迁移时，仅换回旧镜像不保证能够回滚。不要使用 `docker compose down -v` 删除数据卷

首次启动会在专用数据库应用 LiteLLM 自带迁移。后续构建仍使用固定的官方镜像摘要。新检出的工程按 [PRICING.md](PRICING.md) 构建本地人民币界面，生成 `cny-ui` 后再启动

已接入 M3 和 MM02 的本机，通过 `.local/compose.integrations.json` 保留验收通过的钩子、原有密钥来源及迁移后的数据库卷。`gateway.ps1` 自动读取这份私有配置。回退时同时恢复旧镜像和原数据库卷

如需并行预览，可在本目录运行 `docker compose -f compose.yaml -f compose.1.111.1.yaml up -d --build`。预览使用独立的 Compose 项目和数据库卷，API 和 [Skills Hub](http://localhost:4401/ui/skills/) 分别监听本机 `4400` 和 `4401`

个人多设备、内部多团队与对外付费服务的配置建议见 [网关 API 设置建议](API_SETTINGS_GUIDE.md)，其中也记录 LiteLLM 官方模型目录的刷新结果与人民币计费边界

个人档当前能力、缺口与分批实施步骤见 [个人模型网关完善计划](../docs/specs/0001-personal-gateway-readiness/index.md)，运行时检查的证据边界见其中的审计依据
