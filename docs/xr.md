# 在 PICO 里切第一刀

**切自己桌上的物品，请使用 Space Pro 的原生应用。** 头显浏览器中的 MR / VR 试玩使用预制模型。两种入口共享部分界面，输入方式和相机能力不同。

## Space Pro 实景切割

1. 使用 PICO Space Pro 真机和 PICO OS 6。进入应用后，点「实景切割」，只在需要采集时允许相机权限。确认取景画面随头部转动而更新。
2. 选一个与桌面颜色有明显反差的物品。让它完整落在画面里，周围留出一圈空白。若先拍空桌，放入物品后尽量保持原来的头部位置和朝向。
3. 在面板中选中物品，点「对齐实物」。拖动外壳到原物位置，按住「按住看原物」比较，调节远近与大小。点击「锁定位置」，在透明面板上捏合向下轻划或点「切一刀」。**不要拿真刀，也不需要让手柄碰到实物。**
4. 也可以在取景框里直接划过目标，观察分开的外壳是否保留了物品的颜色与纹理。在自由模式点击「放入空间」，查看同一实物的两半。可用左右转按钮和「重播切开」细看，再点「回到取景窗」恢复采集。
5. 退出取景或离开应用后确认相机停止。重新扫描需要再次主动发起。

### 在 Space Pro 上录制真实视野

在项目根目录安装 npm 依赖，确保 `adb` 和 FFmpeg 的 `ffprobe` 在 PATH 中。打开头显的开发者模式和 USB 调试，连接电脑，在头显上允许调试。先运行 `npm run pico`，从 `data.devices` 中复制目标头显的 `id`。设备须处于 `device` 状态，类型为 `real-device`。脚本还会核对厂商与 Space Pro 型号或 Swan 硬件代号。

```bash
serial='替换为目标头显的完整序列号'
npm run pico -- install "$serial"
```

`install` 安装并启动原生应用，优先使用本地构建的调试 APK，也可使用 `release/Is-It-Cake-Space-Pro-debug.apk`。已安装时可直接用 `npm run pico -- open "$serial"` 启动。下文的 `launch` 用于浏览器试玩。

戴上头显，进入「实景切割」，允许相机访问并准备好实物。录屏会收录当前系统视野，先移开包含隐私信息的物品。以下两次录制分别用于试拍和正式拍摄，先看完试拍再执行第二条。

```bash
npm run pico -- record "$serial" 5 3
npm run pico -- record "$serial" 30 8 recordings/my-cut.mp4
```

- 序列号后依次为录制秒数（1–1800，默认 30）、电脑端倒计时秒数（0–60，默认 5）和本地 MP4 路径。省略路径时自动保存至 `recordings/Space-Pro-日期-时间.mp4`，已有文件不会被覆盖。
- `record` 保留当前游戏进度。倒计时结束后，脚本调用本项目 PICO CLI 1.0.1 的 `app-function record` 录制系统视野并自动拉回电脑，随后用 `ffprobe` 检查视频流、画面尺寸、数据包和时长。请保持连接，直到终端显示保存路径。
- **务必回放试拍。** 确认头部转动时真实房间和虚拟切面同时可见。文件校验无法判断黑屏、受保护图层或透视画面缺失。若系统录屏服务不可用，检查头显权限及系统版本，或在头显内用系统录屏试拍。普通 ADB `screenrecord` 可能只录到应用图层，因此脚本不会自动降级。

### 手动对齐的边界

「对齐实物」会停止取帧，先显示合在一起的两半。初始位置在启动视点前方 65 厘米、下方 26 厘米。按住对比按钮可暂时隐藏模型。远近读数表示沿启动视线方向的深度，大小表示最长边，均为手动设置。调整深度时保持轮廓的视角大小，达到缩放上限后会有偏差。

背景补片仅保留物体轮廓内的空桌或修复像素。锁定后，划动会触发已生成的三维切面，不能从手部的三维轨迹推算刀刃角度。没有自动深度测量，补片只对原视角附近有效。为减少错位，请把实物放稳，按住对比按钮检查一遍再切。

### 相机帧如何进入游戏

- 混合空间由 PICO Spatial SDK 6.3.4 的 `DefaultStage` 显示。启动时读取一次头部位置和朝向，把 1100 × 850 dp 的 [AttachmentPanel](https://developer.picoxr.com/document/spatial-sdk/attach-2d-panels-to-3d-entities/) 放在前方约 1.35 米、低于眼睛约 36 厘米的位置。面板内的 [AndroidView](https://developer.android.com/develop/ui/compose/migrate/interoperability-apis/views-in-compose) 承载透明背景的 [WebView](https://developer.picoxr.com/document/web/web-platform/)。切割在取景窗内操作，支持小幅二维位移跟踪。
- 「放入空间」将抠图外壳、截面及独立左右节点导出为自包含 GLB，停止相机并让取景窗透明。[SpatialCut.kt](../native/app/src/main/java/studio/slicelab/cake/content/SpatialCut.kt) 将模型放在启动视线前方 65 厘米，在原生混合空间里独立渲染。两半绕实际切线各旋转 54°。物品位置固定，未用双目深度与原物对齐，背面和厚度为估算。
- [VstCamera.kt](../native/app/src/main/java/studio/slicelab/cake/VstCamera.kt) 使用 SpatialML **Readback** 模式。获得 Android 相机权限后，通过 [rectifiedVSTAccess](https://developer.picoxr.com/spatial-api/6.2.8/spatialml/securemr/com.pico.spatial.ml.securemr/-pipeline/rectified-v-s-t-access.html) 取右眼校正后的 RGB 画面，转换为 512 × 512 RGBA 全局张量，在后台 [读取快照](https://developer.picoxr.com/spatial-api/6.1.9/spatialml/readback/com.pico.spatial.ml.readback/readback-content.html) 并立即关闭共享内存映射。提交上限约 12 帧/秒，实际速率依设备与处理负载而定。
- 页面调用 `window.CakeCamera.start()` 和 `stop()`。原生端用 `window.cakeFrame(dataURL)` 传入内存中的 JPEG 图像。前一帧尚未送达时丢弃多余帧，避免积压。异常通过 `window.cakeError(message)` 通知页面。暂停时取消提交并通知 `window.cakeClear()` 释放页内数据。SDK 6.3.4 会话与图句柄由 SDK 管理，应用负责停止任务和关闭每个 `TensorContent`。
- `https://cake.local/index.html` 只映射到 APK 内的 `assets/web/`。应用不需要开发服务器。WebView 禁止网络、文件和 content URI 访问，拒绝外部导航和子框架。相机桥只传递内存中的图像，不写相册、不上传。原生运行不使用云端识别。
- 参考 [PICO 官方 SpatialML Kotlin 示例](https://github.com/Pico-Developer/PICO-Spatial-SDK-Sample-SpatialML/tree/5730a02c9fc07119b32d42dc4d74defa9cbfa0e5) 的 SpatialMLHelloApp、SuperResolutionApp 和 MnistWildPipelineApp。SDK 版本、相机许可、Full Space 状态和设备型号都可能影响结果。[官方验收说明](https://developer.picoxr.com/document/pico-kotlin-spatialml/workflows-end-to-end-app/)要求使用实际头显验证传感器。模拟器无法替代这项检查。

### 为什么单独使用原生相机

| 路径 | 能力与限制 |
| --- | --- |
| Space Pro 原生 SpatialML | 只需显示受保护结果时可用 Secure 模式。此玩法需要应用端分割轮廓，采用授权后的 Readback 模式，并只导出一张右眼图像。 |
| [PICO 浏览器 WebXR](https://developer.picoxr.com/document/web/webxr/) | 系统透视让玩家看见房间。PICO 的公开支持清单未列出 [WebXR Raw Camera Access](https://immersive-web.github.io/raw-camera-access/) 扩展。只有在运行时获得 `camera-access`、非空 `XRView.camera` 及可用的相机纹理后，才能确认浏览器可以取帧。 |
| [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) | 取决于浏览器向网页暴露的媒体设备和用户授权。没有找到 PICO 将 Space Pro 外向透视相机暴露给此 API 的公开保证。独立视频流也不保证与 XR 姿态同步。 |
| [PICO Unity 的用户设备相机 API](https://developer.picoxr.com/zh/document/pico-unity-pico-xr-guide/camera-image-data-management/) | 另一个有文档的方案。支持机型可使用 `PXR_CameraImage` 枚举 RGB 相机、取内外参和图像。需要对应的 OpenXR 扩展和相机授权。 |
| [PICO Business 企业 SDK](https://business.picoxr.com/us/pricing) | Enterprise SDK 提供主相机接口。具体设备和版本需按对应 SDK 核对。本项目通过用户设备 SpatialML 的权限流程采集，不依赖企业服务。 |

### 原生真机验收清单

- [ ] 「对齐实物」后确认启动时两半合拢，按住对比隐藏所有切片和补片，松开恢复。检查拉近、缩小、拖动和锁定后划切。比较正面与侧移视角，记录原物漏出和背景色差。

- [ ] 「放入空间」后确认相机停止、面板透明、左右切片具备双目立体感。斜切、旋转和重播后返回取景，确认恢复取帧且没有重影。

- [ ] 记录机型、OS 构建号和实际会话模式。在无网络环境冷启动，确认模型、字体和控制区均加载，面板周围可见真实房间。
- [ ] 首次进入不请求相机。点实景切割后先拒绝权限，再允许。检查授权弹窗收起后才开始传入帧。设备不支持时应出现可理解的错误。
- [ ] 使用有文字和红蓝标记的实物，核实方向、镜像、颜色、有效刷新率、取景延迟和物品边界。移动实物，确认重新采集的图像随之改变。
- [ ] 比较单张提取和先拍空桌的结果。分别试切浅色、深色、反光和有孔隙的物体，留意轮廓缺口、遮挡和阴影残留。
- [ ] 在扫描中切回系统菜单、摘下头显、撤销权限和关闭应用，确认没有新的回调，旧画面被清理。连续开关至少十次，检查内存和共享内存映射是否持续增长。
- [ ] 检查生成 APK 的合并清单和离线行为，确认无 `INTERNET` 权限、相机画面落盘或外部页面访问。

## 头显浏览器里的模型试玩

模型试玩可以通过 PICO 浏览器运行 Three.js WebXR。MR 用 `immersive-ar` 显示系统透视，VR 用 `immersive-vr` 显示虚拟桌面。进入前分别探测两种会话，按当前头显、浏览器和权限提供入口。[PICO WebXR 支持范围](https://developer.picoxr.com/document/web/webxr/)列出了透视、手柄和手部输入等能力。

### 摆放与操作

1. 清空挥动范围，戴好手柄腕带。只拿手柄，切勿拿真刀。VR 会挡住现实画面，请在远离实物的空处体验。参见 [PICO 手柄安全说明](https://www.picoxr.com/cn/neo3/pdf/PicoNeo3UserGuide.pdf#page=2)。
2. 面向希望摆放物品的方向进入 MR 或 VR。首次定位在视线正前方约 54 厘米、眼睛下方 43 厘米。绿框约 82 × 42 厘米。MR 中让绿框略高于真实桌面，给手柄留出余量。
3. 摇杆上下调高度，左右调远近。按住侧握键拖动整张桌面。用持刀手扣扳机确认，随后指向空间按钮选择挑战或自由试切。
4. 用小幅向下的动作让刀刃扫过目标。**不必碰触实体桌面。** 低矮、较远或不方便挥动时，直接用射线指向物品，看到薄荷绿光点后扣扳机。手部追踪可用时，浏览器发出的捏合选择事件也能操作射线。挥刀需要有握持姿态的手柄。

| 需要做的事 | 操作 |
| --- | --- |
| 暂停或继续 | 短按持刀手的侧握键 |
| 换手 | 短按另一只手的侧握键，或用这只手第一次扣扳机换手 |
| 重新摆桌 | 面向新方向，按住 B 或 Y 约 0.75 秒，再按扳机确认 |
| 回到游戏 | 会话失焦、追踪中断或系统重置后，确认位置，再主动继续 |

### 在头显浏览器中调试模型

先完成项目依赖安装。开发机运行 `npm run dev`，另一终端用 `npm run pico` 查看设备，再执行 `npm run pico -- launch <PICO序列号>`。脚本通过 ADB 转发 5173 端口，使用 PICO CLI 打开头显本机地址。调试结束可执行 `npm run pico -- disconnect <PICO序列号>`。直接部署时使用 HTTPS，普通局域网 HTTP 地址通常无法获得 `navigator.xr`。参见 [WebXR 会话与安全上下文](https://developer.mozilla.org/en-US/docs/Web/API/WebXR_Device_API/Startup_and_shutdown)。

- 浏览器里的 MR 试玩把虚拟物品放在手动定位的桌面上。使用会话内的 `local` 参考空间，转头时桌面留在原地。没有实体物体识别、遮挡扫描或跨会话持久锚点。重新进入时需要重新校准。
- 根据 [PICO 的输入空间定义](https://developer.picoxr.com/document/web/introduce-webxr-standards/)，刀柄跟随 `gripSpace`，按钮和辅助切割取 `targetRaySpace`。摇杆和 B/Y 使用 [PICO 4 的 xr-standard 布局](https://github.com/immersive-web/webxr-input-profiles/blob/main/packages/registry/profiles/pico/pico-4.json)。触觉只在浏览器提供相应执行器时生效。
- 对连续两帧的刃口连成两个三角形，变换到物品局部坐标，与完整外观的包围盒相交。向刀刃方向累计运动至少 12 毫米，速度超过 0.14 米/秒才响应。丢弃抬刀、静止抖动、姿态突跳和大间隔帧。每次连续挥动只接受一次命中。包围盒会覆盖模型的少量空隙，尤其是弧形边缘和两个拖鞋之间。
- 以刀轴相对物体的偏角选择预切网格。几何采用预制的直切和斜切两档，落点不改变切面的偏移。局内有效切割后，揭晓阶段暂停计时，便于看清截面。

## 交互参考

调研使用商店公开介绍和 YouTube 视频页资料。以下播放量是检索时页面显示的约数，作为选取参考的依据。

| 参考 | 落到本游戏的设计 |
| --- | --- |
| PICO 官方 [MR 游戏展示](https://www.picoxr.com/global/products/pico4-ultra)中的 [Demeo](https://store-global.picoxr.com/global/detail/1/3565) 和 [Puzzling Places](https://store-global.picoxr.com/global/detail/1/2870) | 将游戏集中到一块能移动的桌面，允许坐姿和站姿，主要操作无需在房间内走动。 |
| [BeatSaber – Rasputin 全身追踪视频](https://www.youtube.com/watch?v=A_pn2PFsWKc)，约 698 万次 | 让持刀动作和结果容易对应。向下切一次只能命中一个目标，向上收刀不会再次触发。 |
| [Fruit Ninja VR 玩法预告](https://www.youtube.com/watch?v=hPY4TRRHwZc)，约 75 万次 | 刃口命中立即反馈，切开的两个半片让观众直接看到反差。 |
| [First Encounters 透视体验](https://www.youtube.com/watch?v=BM0CZUHrbcw)，约 55 万次 | 保留真实环境作为参照，反转发生在熟悉的小物品内部。 |

[PICO 设计指南](https://developer.picoxr.com/document/spatial-design/pico-design-guidelines/)强调可自定义摆放和清晰、克制的反馈。游戏用短提示、指向光点和短振动表达状态。校准结束后移除绿框和引导牌，避免遮住物品。

## WebXR 试玩验收清单

`npm test` 包含几何扫掠和模拟 WebXR 会话测试。下面各项需要在目标头显上实际确认。

- [ ] 记录机型、系统和浏览器版本，分别进入 MR、VR，确认 MR 周围能看见房间，VR 里的桌面与物品齐全。拒绝授权后可以重新进入。
- [ ] 分别试用坐姿和站姿，向左右转头，确认桌面保持稳定。检查绿框对比度、双眼文字清晰度以及边缘物体的可达性。
- [ ] 左右手各完成一次挥刀与一次射线切割，检查刀柄方向、刀刃对位、按钮命中范围和振动。快速扫过薄手机、轻抬回刀和空挥，核对计分次数。
- [ ] 试切汽水罐、相机和草莓蛋糕，确认直斜切面、夹层、零件及分数提示。切换自由试切、暂停、继续、换手、重定位和重开。
- [ ] 摘下头显或打开系统菜单，确认计时停止。断开手柄后重连，确认没有补切。退出再进入，确认无重复输入、相机缩放异常或重复校准牌。
- [ ] 记录实际刷新率和最繁忙揭晓帧的耗时，检查双眼渲染、透明物和碎屑开销。72 Hz 的单帧预算约为 13.9 ms，90 Hz 约为 11.1 ms。参见 [PICO WebXR 性能说明](https://developer.picoxr.com/document/web/webxr-performance/)。
