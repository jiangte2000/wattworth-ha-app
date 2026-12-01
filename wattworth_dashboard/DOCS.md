# WattWorth 热水管理

Home Assistant 侧边栏应用。源码与容器镜像现已公开，安装和更新无需 GitHub 令牌。

## 在 HA 中添加

在“设置 → 应用 → 安装应用 → 右上角菜单 → 仓库”添加：

https://github.com/jiangte2000/wattworth-ha-index

安装目录只提供版本信息，应用从公开镜像 ghcr.io/jiangte2000/wattworth-dashboard 下载。当前版本 0.1.1，支持 amd64 和 aarch64。

## 保留原有设置

先保留当前本地应用并备份 HA。仓库版会使用不同的应用安装 ID，建议并行安装，读取并核对原有继电器、温度传感器、费率、暂停时段和温度上限后再切换入口。同一 HA 地址与浏览器的原有存储键保持不变；更换域名或浏览器时语言和登录状态不保证迁移。

应用容器只提供网页，没有挂载 HA 配置目录，也不初始化或重置实体。管理员主动保存时仍由原有后台负责持久化。WattWorth 自定义后台和实体需已安装；此仓库不包含后台升级，不包含 WattWorth 2，不适用于尚无该后台的全新 HA。

## 发布与更新

页面源文件在 wattworth_dashboard/www/。运行 npm test 验证发布内容和 Ingress。GitHub 验证流程已通过测试与 amd64、arm64 构建。

发布新版时同步修改 config.json、package.json；若页面改变，同时更新 HTML 的 watt-worth-build 和 version.json 中的 v。运行发布工作流 publish-private.yml（文件名保留，镜像现在是公开的）；确认镜像构建成功后，再更新 wattworth-ha-index 中的版本号。

每台独立 HA 都需要首次添加仓库并安装；之后可在应用页开启自动更新。GitHub 提交本身不会立即推送到设备，HA 需要检查到已发布的版本并下载。手机、电脑和平板共用同一台 HA 的应用，重新加载页面即可使用该 HA 上的新版本。

本次只公开源码与镜像，没有修改线上 HA 实体、设置或设备状态。实际 HA 仓库版迁移尚需验证。


0.1.2 新增三个测量实体配置，需要配套后台一次升级：请在源码仓库阅读 backend/README.md，替换单个 heater_relay.py 后手动重启 HA。单独更新应用不能升级 HA 后台。
