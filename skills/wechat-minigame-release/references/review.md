# 后台材料与提审

只填写已经核实的事实。基本信息、地域、主体、支付意向和监管要求会改变流程。发版当日查[小游戏接入指南](https://developers.weixin.qq.com/minigame/introduction/guide/)和[微信公众平台](https://mp.weixin.qq.com/)对应账号的实际提示。材料不全时先完成代码和草稿，明确缺少哪一项，不推测办结时间。

## 首次接入

1. 先核实是否已有[小游戏账号](https://developers.weixin.qq.com/minigame/introduction/guide/register.html)。已有账号确认 AppID、项目成员和开发权限。新注册要选一级类目「游戏」，核对[类目限制](https://developers.weixin.qq.com/minigame/introduction/guide/type.html)，尤其二级类目发布后不能随意变更。
2. 核对[名称、简称、头像和介绍](https://developers.weixin.qq.com/minigame/introduction/guide/name.html)。保持界面、备案、证书和平台名称一致。检查版权、商标、素材、字体、引擎和合作授权。按主体进行[微信认证](https://developers.weixin.qq.com/minigame/introduction/guide/wxrz.html)并核对[适龄提示](https://developers.weixin.qq.com/minigame/introduction/guide/slts.html)。年龄、资质及商业选择由实际主体确认。
3. 根据支付计划选资质路径。参见 [IAA 流程](https://developers.weixin.qq.com/minigame/introduction/guide/iaa.html)与[资质审核](https://developers.weixin.qq.com/minigame/introduction/guide/zzsh-iaa.html)。平台的“当前及未来均不需要开通虚拟支付”涉及长期承诺，仅凭当前代码里没有内购无法作出该选择。计划开通支付时走[接入指南](https://developers.weixin.qq.com/minigame/introduction/guide/)对应 IAP 路径。核对资质、主体授权和签署材料，实际广告、支付、用户内容和分享功能按规则独立验收。
4. 分开跟踪[小游戏备案](https://developers.weixin.qq.com/minigame/introduction/guide/nrjs.html)与[小程序备案](https://developers.weixin.qq.com/minigame/introduction/guide/xcxba.html)。小游戏备案需如实说明玩法、场景、功能及对应截图，尺寸和版本统一。首次报送前确认名称和主体，审批途中遵守编辑限制。主体和身份材料交由管理员在后台办理。不要把纯离线构建自动认定为备案豁免。
5. 允许并行的材料和开发工作同时推进。记录各自状态、官方退回原因、补正截止日。只有收到后台受理、通过或备案结果，才给出对应结论。

## 隐私与数据核对

- 从请求和存储实现倒推。包括 SDK 默认行为、设备信息、IP、账号标识、昵称、日志、成绩、历史记录、分析、广告、支付、分享、客服及外部服务。标明哪些本机保存、哪些由后台持有、哪些会公开，核查目的、最少字段、地域、接收方、期限、删除与联系渠道。
- 依据[隐私保护指引](https://developers.weixin.qq.com/minigame/introduction/guide/privacy.html)在后台如实配置。确认用户主动选择、授权上报、拒绝以及声明变更后重新授权。测试 [wx.requirePrivacyAuthorize](https://developers.weixin.qq.com/minigame/dev/api/open-api/privacy/wx.requirePrivacyAuthorize.html) 和 [wx.getPrivacySetting](https://developers.weixin.qq.com/minigame/dev/api/open-api/privacy/wx.getPrivacySetting.html) 的实际结果。无弹窗或 `needAuthorization=false` 不能证明后台已完整申报。不要把随机标识自动写作不可识别的匿名数据。
- 未取得所需信息时列成待确认项。凡涉及主体联系方式、隐私条款承诺、委托处理和留存周期，都使用运营方核实的材料。用户拒绝、关闭和撤销后核对请求队列、缓存及历史数据处理规则。

## 版本材料与审核

准备一份可以直接审核的短稿，包含下列内容。

| 项目 | 要求 |
| --- | --- |
| 入口与版本 | 小游戏名称、开发版本、引擎、提交、候选包摘要和体验入口权限 |
| 介绍与更新 | 一句话亮点，首次或增量更新，不写尚未开放的功能 |
| 试玩路线 | 第一局核心操作、成功和失败、奖励、重入和可选联网功能路径。需要账号时仅用受控测试账号 |
| 画面 | 同一实际候选版的同尺寸清晰截图。模拟图先标为草稿，移除真实玩家信息和二维码 |
| 声明 | 与实包相符的联网、授权、广告、支付、分享、用户内容和适龄资料 |
| 开发者信息 | 管理员核实账号、主体、联系人、苹果开发者账号等实际要求，按后台填写 |

按[版本审核](https://developers.weixin.qq.com/minigame/introduction/guide/bbsh.html)在「版本管理 → 开发版本 → 提交审核」逐项确认。保存受理、拒绝、撤回或通过的真实记录。版本审核通过后仍需核实备案及其他上线条件。按 [发布与回退](delivery.md) 完成最后一步。
