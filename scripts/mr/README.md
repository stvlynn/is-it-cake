# 桌面切割 · 头显视角模拟

[24 秒视频](../../docs/results/tabletop-simulation.mp4)全程标有「头显视角模拟」。第 5 秒切开汽水罐，露出奶油夹层。第 14.45 秒切开草莓蛋糕，露出机械表芯。最后回到桌面全景。全片无声。

## 哪些步骤来自游戏

- [场景脚本](scene.ts)在三维房间里移动相机，用两次渲染得到有物体和空桌的画面。它保留相同的光照、接触阴影和相机姿态。这是理想条件，真实取景很难完全匹配。
- 切割前在模拟相机帧上调用 [extractObject](../../src/vision.ts) 和 [tracker](../../src/tracking.ts)。跟踪检查每个物体取 5 帧。刀落下时重新提取一次，用 [liveMesh](../../src/liveMesh.ts) 从轮廓和颜色重建两半并驱动夹心、碎屑和齿轮。原始三维模型只用于生成取景画面。
- 房间、物体、刀具和头部轨迹均为模拟。选取中心、深度、隐藏原物和落桌位置使用场景信息，录制前预计算两次分割。浮层、两刀计分和动作由脚本编排。视频没有运行 Space Pro 系统、原生 APK 或相机。实际应用需要手动选取和对齐。帧率仅表示播放速度。
- [真机录制步骤](../../docs/xr.md#在-space-pro-上录制真实视野)使用 PICO CLI 的系统视野录制。真机视频默认保存在 Git 忽略的 recordings 目录。

## 复现

在仓库根目录执行以下命令。需要 Node.js、curl、FFmpeg 和 Playwright Chromium。首次运行会下载并校验 [Poly Haven 的 Lebombo 光照](https://polyhaven.com/a/lebombo)和 [Wood Table 001 木纹](https://polyhaven.com/a/wood_table_001)，均按 [CC0](https://polyhaven.com/license) 提供。缓存保存在 .tools/mr。不会请求相机和麦克风权限。

```sh
npm ci
npx playwright install chromium
npm run record:mr
```

在 Apple Silicon 上可用 `METAL=1 npm run record:mr` 加速。完整输出为 `release/Tabletop-MR-Simulation.mp4`。传入秒数可只渲染指定画面，例如 `npm run record:mr -- 3.5 8 18 22.6`。结果位于 `.tools/mr/view-*.jpg`。仓库视频为相同片源的较小版本。
