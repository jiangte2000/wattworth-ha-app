# WattWorth 热水管理

WattWorth Home Assistant 侧边栏应用的私有源码仓库。0.1.1 基于当前已安装的 0.1.0 应用代码与网页资源整理，网页行为、实体 ID、后台 API 名称和浏览器存储键保持原样。

## 更新范围

应用容器只提供静态网页，不挂载 HA 配置目录，不导入、重置或写入 `.storage`、实体、费率、温度上限或自动化。已有 WattWorth 后台必须继续安装在各台 HA 中；本仓库不安装、不升级该自定义集成。WattWorth 2 不在本应用内。

管理员在页面主动保存设置时，仍由现有 HA 后台负责持久化。应用启动和版本更新没有初始化实体或恢复默认设置的步骤。历史统计及默认能耗传感器依赖原安装环境；本版本不声称可在任意全新 HA 上直接运行。

## 私有仓库与设备更新

私有仓库保存代码不等于设备已经可以访问它。各台 HA 目前的 `local_wattworth_dashboard` 是本地安装，不会随 GitHub 提交自动更新，也不要为了迁移先卸载它。

本阶段交付私有源码和可构建应用。设备私有分发尚未配置、未启用自动更新。不要把 GitHub 密码或访问令牌放进源码、仓库地址或安装说明。私有分发可后续采用经过授权的版本下载服务，或私有镜像加可访问的版本目录；必须完成每台 HA 的首次接入及升级验证后，才可以称为统一自动更新。

同一台 HA 的手机、电脑、平板共用该 HA 上运行的应用；更新一次应用后，各客户端通过原入口重新加载即可。多个独立 HA 实例需要分别接入更新源。

## 保留设置的迁移步骤

1. 先在 HA 创建备份，保留当前本地应用和原 WattWorth 页面。
2. 后续分发接入只替换应用代码和静态资源。保持已有 HA 后台存储键、实体 ID、账号权限和浏览器存储键；不复制某一台机器的实际设置到其他 HA。
3. 如改为仓库安装，新仓库前缀会让应用安装 ID 与 Ingress 入口变化；不能把“重新安装”当作原地升级。先并行安装验证，再由用户决定是否隐藏旧入口。
4. 使用相同 HA 地址和浏览器访问，核对温度传感器、继电器、费率、暂停时段、温度上限及 Enabled/Disabled 状态；换域名或浏览器时，本地语言与登录状态不保证迁移。
5. 只做页面和设置读取验证，不为验收切换实际热水器。先在一台 HA 试点，然后推广到其余 HA。

## 开发与发布

- 页面：`wattworth_dashboard/www/index.html`；静态资源：同目录 `assets/`。
- 容器入口：`wattworth_dashboard/server.js`；Ingress 账号跳转适配：`wattworth-app-bridge.js`。
- 运行 `npm test`。GitHub Actions 同时执行测试并构建 amd64、arm64 镜像，默认不推送镜像、不部署设备。
- 正式发版时更新 `config.json` 和应用 `package.json` 版本；页面变化时同时更新 HTML 的 `watt-worth-build` 和 `www/version.json` 的 `v`。当前页面保留原构建标识，以明确此版本未改页面逻辑。
- 不修改 slug，不更换持久化键，不打包 HA 配置、令牌、录制数据库或设备的真实存储快照。

Docker 构建需 Docker；本次本地环境没有 Docker，只运行了 Node 测试与内容校验。GitHub CI 和实际 HA 升级仍需验证。

参考：[HA 应用发布](https://contributors.home-assistant.io/apps/guides/publishing/)、[HA 应用配置](https://contributors.home-assistant.io/apps/reference/configuration/)。