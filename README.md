# Is It Cake? · 万物皆可切

面向 PICO Space Pro / PICO OS 6 的实景切割原型。选中桌上的实物，按它的轮廓和现场纹理生成两片外壳，切出奶油、抹茶、黑森林或草莓夹层。进入限时挑战还可能切出金属齿轮或电路板。

[观看两刀慢放 · 16 秒模拟](https://raw.githubusercontent.com/stvlynn/is-it-cake/main/docs/results/soft-cut.mp4) · [完整第一人称模拟 · 24 秒](https://raw.githubusercontent.com/stvlynn/is-it-cake/main/docs/results/tabletop-simulation.mp4) · [Space Pro 部署和录屏](docs/xr.md#在-space-pro-上录制真实视野)

[![三维模拟的压入、切缝、分离和回弹](docs/cut-simulation.jpg)](docs/results/soft-cut.mp4)

两段视频均为三维模拟。录制时按已知几何切开同一件物体，从而保留罐沿和底座。前一刀是草莓奶油，后一刀是黑森林夹层里的机械表芯。两次挥刀、视角和提示都由脚本控制。[模拟方法与复现](scripts/mr/README.md)

Space Pro 应用使用相机采集的像素，从轮廓推断厚度，支持手动对齐。取景窗已加入直壁容器平底识别、轻微压缩和独立切面碎屑。模拟中的局部刀压和奶油拉伸仍未在头显上实现。

## 浏览器功能验证

[观看 36.6 秒微距实录](docs/results/gameplay.mp4) · [下载 MP4](https://raw.githubusercontent.com/stvlynn/is-it-cake/main/docs/results/gameplay.mp4) · [运行与打包](#运行与打包)

这段无声视频录自浏览器。前 30 秒使用苹果实拍照片，约第 17 秒开始展示运转中的齿轮组。结尾用模拟相机验证移动目标的追踪和限时挑战。画面上的光标表示操作位置。Space Pro 真机体验仍待验证。

![游戏画面中的草莓奶油与动态表芯](docs/closeups.png)

点「放大切面」近看草莓纤维和糕体孔隙。用「换口味」切换到金属齿轮，观察三个齿轮传动和摆轮往复。再切换一次可查看金线、焊点和交错闪烁的指示灯。参见[渲染调研、性能预算与验收方法](docs/rendering.md)。

![实拍苹果的点选和切开截图](docs/photo-test.png)

[验证截图原图](docs/results/index.html)使用 [mali maeder 的 CC0 实拍照片](https://commons.wikimedia.org/wiki/File:Apple15112024.jpg)。这是浏览器里的照片测试，未用头显录制。

## 先试一刀

- **电脑**　在项目目录执行 `npm ci` 和 `npm run dev`，再用支持 WebGL 2 的浏览器打开 [本机游戏](http://127.0.0.1:5173/)，点「实景切割」。授权摄像头或选一张本地照片。可使用[示例苹果](tests/assets/apple.jpg)复现视频里的切割效果。
- **Space Pro**　按[原生版说明](#space-pro-原生版)构建并安装 APK。点击「实景切割」后才请求相机权限。原生透视图由 SpatialML 提供。网页中的「PICO MR」入口用于浏览器手柄试玩。
- **操作**　让目标出现在取景窗中，选择背景简单、与物品反差明显的位置。自由模式可直接从上往下划过目标。也可以先点选、框选或手描轮廓，再斜划或点「切一刀」。拖动查看切面，用「换口味」替换夹心。只需做小幅手势，切勿使用真刀或接触实物。
- **复杂桌面**　先取一帧空桌，尽量保持镜头不动，放上物品后点选。没有空桌帧时，用周围像素补出切开后露出的区域，杂乱背景可能有接缝。
- **在实物位置切开（Space Pro 实验功能）**　自由模式先点选实物，再点「对齐实物」。在透明操作区拖动采集到的外壳，调节远近和大小，按住「按住看原物」比较。重合后点「锁定位置」，向下划动或点「切一刀」。这时物品固定在房间里，移动实物后须重新取景。默认从中间切开，想保留斜切角度可先在取景窗里斜切，再点「对齐实物」重播。
- **空间展示**　原生自由模式切开后点击「放入空间」，相机停止，当前物品在独立三维实体上展开。可旋转、重播或回到取景窗。模型最长边约 20 厘米，位于初始视线前方约 65 厘米。摆放点与实物位置分开。
- **限时挑战**　点选一个目标，听敲击声并看提示，猜测它是蛋糕还是硬物。切开或选「不是蛋糕」，答对加 100 分，答错扣 50 分。60 秒仅计算选择时间。夹心由游戏随机分配，敲击提示有 78% 概率符合夹心。应用不会测量真实材质。

## 采集与几何

1. [相机采集](native/app/src/main/java/studio/slicelab/cake/VstCamera.kt)读右眼校正画面。原生端以 512 × 512 为目标，每 84 毫秒最多提交一次。实际速率取决于设备。浏览器端可接受用户授权的相机流或本地照片。
2. [分割](src/vision.ts)根据局部背景和连通区域计算掩膜。目标跟随小幅平移，跟踪失败时保留最后可靠画面。大幅转动摄像头、遮挡或显著改变距离后需要重新选取。每次选择一件物品。
3. [动态切面](src/liveMesh.ts)用掩膜逐行构建网格，保留把手孔洞等轮廓。单视角只能估算厚度，背面复用采集纹理。刀划的位置与方向决定切线，落点过于靠边会向内收，未穿过有效网格时选择较宽位置。实景物品无需匹配任何预制类别。
4. [空间导出](src/spatial.ts)把抠出的物品和截面打包到内存里的 GLB。原生 [SpatialCut](native/app/src/main/java/studio/slicelab/cake/content/SpatialCut.kt) 将两半沿同一条线打开。[Clockwork](native/app/src/main/java/studio/slicelab/cake/content/Clockwork.kt) 驱动独立的齿轮、摆轮和指示灯节点。手动对齐模式另加一张仅覆盖选区的背景补片，以遮住切开后露出的实物。相机在进入空间视图后停止，没有自动深度配准，侧移或绕行可能露出原物。原生划动由透明面板接收，触发预先计算的切线。
5. 相机数据在设备内存中处理。退出取景或切到后台会停止采集。原生应用仅加载打包资源，无需联网。独立的「模型试玩」提供 [11 件 Blender 示例](docs/models.png)及 WebXR 挥刀练习。

## 运行与打包

需要 Node 22.18+ 或 24+。在项目目录执行以下命令。

```sh
npm ci
npm run dev
```

打开 [本机游戏](http://127.0.0.1:5173/)。`npm run build` 生成静态目录 `dist/`，`npm run portable` 同时生成离线 HTML。项目自带已烘焙的贴图和刀具。

### Space Pro 原生版

**已有调试包时**　启用头显 USB 调试，连接电脑并在头显上确认授权。确保 ADB 可用，在项目目录执行 `npm ci`、`npm run pico`，再用 `npm run pico -- install PICO_SERIAL` 安装。脚本优先选择本地编译的 APK，未编译时查找 `release/Is-It-Cake-Space-Pro-debug.apk`。Git 仓库不含调试安装包和签名密钥。

**从源码构建**　工程由 PICO CLI 1.0.1 的 Spatial Stage 模板创建，使用 Spatial SDK 6.3.4、Kotlin 2.1.20、Android API 35。准备 JDK 21、Android SDK Platform 35、Build Tools 和 ADB。设置 `ANDROID_HOME` 或 `native/local.properties` 的 `sdk.dir`，首次构建需联网解析 Gradle 依赖。

```sh
npm run apk
npm run pico
npm run pico -- install PICO_SERIAL
```

用头显的实际 ADB 序列号替换 `PICO_SERIAL`。`apk` 先编译前端，再将 `dist/` 打包为离线资源。输出 `native/app/build/outputs/apk/debug/app-debug.apk`。`install` 会用 PICO CLI 安装或更新同包名应用并启动，相机权限仍由佩戴者决定。脚本拒绝向未识别为 PICO 的设备写入。

仅在需要浏览器试玩时，先运行开发服务，再用 `npm run pico -- launch PICO_SERIAL` 通过 ADB 转发端口。结束后执行 `npm run pico -- disconnect PICO_SERIAL`。参见[交互调研、输入说明和真机验收](docs/xr.md)。

### 录制浏览器版

安装支持 libx264 的 FFmpeg。完成 `npm ci` 后运行以下命令。

```sh
npx playwright install chromium
npm run portable
npm run record
```

输出文件为 `release/Is-It-Cake-Closeups.mp4`，重复执行会覆盖它。脚本只录制独立的 Chromium 游戏页面，使用 Playwright 操作实际的游戏界面，在 30 fps 下逐帧采集。输入为仓库里的示例照片和模拟相机流，不读取桌面、麦克风或物理摄像头。自由模式从草莓奶油开始。限时挑战随机分配夹心和声音提示。

### 验证

| 命令 | 检查内容 |
| --- | --- |
| `bash scripts/verify-apk.sh` | 在构建后验证 APK 签名、包名、权限、对齐与离线资源。需要 Android Build Tools 与 Python 3 |
| `npm test` | 分割、跟踪、计时、计分、真实像素投影、两半网格、碎屑与模拟 XR 会话 |
| `npm run check:native` | 用 Android 35、PICO SDK、Kotlin 和 Compose 编译 Kotlin 源码，在 JVM 验证空间切割姿态。首次运行会将依赖放到 .tools/compile |
| `npm run check:browser` | 先启动 dev 服务。使用 Playwright 和模拟摄像头，验证取景、切割、GLB 导出、对齐与对比操作、退出和小屏布局。可用 CHROMIUM_PATH 指定 Chromium 或先运行 npx playwright install chromium。照片用例读取 tests/assets/apple.jpg |
| `npm run models` | Blender 4.5 无头生成刀具与模型试玩的预切网格。可设 BLENDER_BIN 指定可执行文件 |
| `blender -b --factory-startup --python-exit-code 1 -P art/slice.py` | 重现早期版本的 6 款截面贴图。当前实景版使用 public/pastry 下的 4 张新底图及程序化机芯和电路板 |

已通过前端生产构建、39 项自动测试、离线浏览器测试，以及 [9 个原生文件的编译、机芯和指示灯、320 组对齐与 1,098 组切割姿态验证](docs/results/kotlin.txt)。模拟相机验证样本包括[独立展示](docs/results/bridge-test.glb)和[带背景补片的手动对齐](docs/results/aligned.glb)。已用 Android 35 和 Gradle 8.13 成功构建 arm64-v8a 调试 APK。[验包结果](docs/results/apk.txt)确认签名有效，打包的 33 个网页资源与生产构建逐字节一致，清单声明相机权限且没有联网权限。未连接 PICO 头显，尚未真机部署。Space Pro 的实际授权、取帧、手势和空间显示需要在头显上验收。

字体和 Three.js 的授权文件见 [public/licenses](public/licenses/)。原生采集参考了 [PICO SpatialML 示例](https://github.com/Pico-Developer/PICO-Spatial-SDK-Sample-SpatialML)，附[示例许可声明](docs/PICO-Sample-License.txt)。
