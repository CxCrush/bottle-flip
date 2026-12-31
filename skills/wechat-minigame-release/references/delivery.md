# 微信开发者工具与发布

## 选择已有授权的通道

优先使用本机已经授权的腾讯微信开发者工具。缺少工具时从[官方下载](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)取得适合当前架构的稳定版，核对来源和系统签名。首次打开 GUI 后再检查命令行。服务端口开关与开发者扫码登录是两个独立条件。工具没有该项目的开发权限时，让管理员在[成员管理](https://developers.weixin.qq.com/minigame/introduction/guide/permission.html)中核对角色。仅获取本次游戏所需信息。

同一操作选择一个通道。正在等待、超时、断线或退出状态不明时先核对原任务和后台版本，勿切换通道重传。

### 传统 CLI 与本 skill 脚本

参见[小游戏命令行](https://developers.weixin.qq.com/minigame/dev/devtools/cli.html)。下文 `S`、`C` 沿用 SKILL.md 的含义。脚本需 Python 3.9+。若 CLI 已在标准 macOS 位置，`WX_CLI` 可省略。检查本机版本 `--help`，以安装的实际参数为准。

```sh
R="$S/scripts/release.py"
export WX_CLI=/Applications/wechatwebdevtools.app/Contents/MacOS/cli
"$WX_CLI" --help
python3 "$R" check "$C"
python3 "$R" doctor
python3 "$R" open "$C"
```

- `doctor` 运行 `islogin` 且不向 stdin 输入确认。未开启「设置 → 安全设置 → 服务端口」时，由用户手动开启或按授权通过官方交互设置。未登录由用户在官方界面扫码。遇到版本不支持或解析结果未知，先看 GUI 及 CLI 帮助。
- 如只能手动，选择导入小游戏，目录是 `$C/project`，检查 AppID 和项目类型。游客导入仅用于可用的本地调试。若开发者工具改了被打包文件，重新对比、核对并打包。不要删除原始清单来掩盖差异。
- 已注册项目的 `WX_APP_ID` 必须匹配候选配置。AppID 不授予微信权限。完成模拟器验收后，发起已授权的微信预览。

```sh
python3 "$R" preview "$C"
```

预览图和详细回执在 `$C/private/preview-*/`，只供授权者本机使用。图像格式正确不能证明设备已经运行。确认扫码后的游戏标题、构建版本、首次体验、完整一局、重进和线上服务。记录设备、微信和基础库版本及问题。真实设备结果与模拟成绩分栏。

在用户要求上传或完整发布且身份、包和目标明确时，先核对后台是否已有同版本，再执行一次。`DESC` 是单行、与实际功能相符的更新说明。

```sh
python3 "$R" check "$C"
python3 "$R" upload "$C" --desc "$DESC"
```

- 上传前生成 `upload-pending.json`，有成功回执才落 `upload.json`。回执包含摘要，不代表已通过审核。确认后台实际开发版本、开发者、版本号、备注和时间。保留私有原始回执，交接只给必要信息。
- 超时或缺回执时保留等待标记，先核对工具和后台。已有开发版本就继续设置体验版。确认失败且没有产生版本，保留失败证据，修复原因后为下一次尝试创建独立目录。不要通过删标记自动重试。
- 若微信限制上传版本格式，保留原始 Git 标签，使用控制台接受且与现有版本无冲突的上传版本重新打包，记录两者映射。真实提交和包摘要不变也需核对版本。
- `manifest.json` 是本地核对清单，`wechat-game.zip` 用于分发工程。开发者工具上传读取的是工程目录，微信端打包、压缩后的大小和摘要可能不同。

### 新版 wechatide

若安装包提供 `wechatide`，先查同安装包的 `wechatide-skill/SKILL.md` 和各命令 `-h`。macOS 常见位置为应用内 `Contents/MacOS/wechatide` 和 `Contents/Resources/app.asar.unpacked/wechatide-skill`。使用其配套版本号，沿用本次应用的真实客户端名。下例供 Codex 环境按需逐条执行。

```sh
IDE=/Applications/wechatwebdevtools.app/Contents/MacOS/wechatide
"$IDE" -c codex check_wechatide_status --skill-version "$IDE_SKILL_VERSION"
```

检查兼容性、登录、工具授权和令牌要求。用户在官方窗口完成授权。仅在需要时用 `login --type window`。授权成功后，若 AppID 未明确且用户有相关授权，可用 `get_user_appids --type minigame` 在本机匹配游戏名称。存在多个目标时不要猜测。不要回显整份账号列表。

```sh
"$IDE" -c codex open_project_window --project "$C/project" --window-mode fullMode
"$IDE" -c codex simulator_refresh --project "$C/project"
"$IDE" -c codex get_simulator_console --project "$C/project" --command "grep -i error"
"$IDE" -c codex simulator_screenshot --project "$C/project"
```

刷新请求不表明编译成功。确认模拟器渲染和日志。真机使用 `create_preview_qrcode --project "$C/project" --qr-format window` 或 `auto_preview --project "$C/project"`。若选用此通道且还未上传，按已核对版本调用 `upload --project "$C/project" --upload-version "$VERSION" --desc "$DESC"`。新版通道不会自动写入上述 Python 回执，单独记录实际返回和任务编号。

收到 `pending` 时按配套工具异步规则处理。登录和授权可使用 `"$IDE" -c codex polling_task_result --task-id "$TASK_ID"` 等待结果。预览确认、上传等保留任务编号，提示用户在 IDE 确认，收到继续指令先查旧任务。拒绝、取消或超时后不要将 pending 当作成功。

### 已经授权的 CI

如已有合法 CI 链路，核对项目锁定的[官方 miniprogram-ci](https://developers.weixin.qq.com/miniprogram/dev/devtools/ci.html)、`type: 'miniGame'`、工程路径、AppID、上传专用密钥、安全存储、出口 IP 白名单、机器人编号和构建参数。只使用用户已有或批准配置的密钥。CI 的预览和上传同样不代表提审或发布，保留工具回执并在后台核对。不要为了临时联调关闭白名单或把 AppSecret 填作代码上传密钥。

## 从开发版到正式版

1. 进入[微信公众平台](https://mp.weixin.qq.com/)的目标小游戏，核对「版本管理 → 开发版本」。按界面选择体验版本，使用已授权体验者验证真实入口。开发者预览码、团队体验码与正式入口分开归档，避免混淆。
2. 参考 [提审资料](review.md) 核对资质、备案、内容和隐私。记录版本提交时间及实际受理状态。审批进行中只报告正在审核。若被驳回，保存具体原因和复现步骤，针对性修复，更新版本、说明和对应的测试结果。
3. 审核通过后检查其他发布条件、计划范围与授权。核对游戏、版本、已通过审核的那份代码，再在后台发布。若提供灰度且适用，按实际发布方案设置并记录覆盖范围。未达到全量就按实际状态报告。
4. 在后台核对线上版本和发布时间。在普通用户的正式入口冷启动复测，排除体验版缓存，检查存档、音频、核心环节、域名、异常和数据。发现严重回归时，先停止扩大范围，依平台当前可用的暂停或回退能力处理，保留上一个兼容包。若不可回退或首次上线，按授权处理服务开关，修复后重新上传和走审核。不要覆盖旧标签或回滚用户数据。
5. 发布记录至少包含 AppID 指纹、Git 版本、实际提交、包摘要、构建配置、设备记录、各阶段状态和时间、失败原因、下一动作。敏感原始材料留在受控本地位置。
