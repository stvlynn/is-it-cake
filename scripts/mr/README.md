# 桌面切割 · 头显视角模拟

[24 秒完整模拟](../../docs/results/tabletop-simulation.mp4)中，第 5 秒切到底部，露出草莓奶油。第 14.45 秒切开黑森林蛋糕，露出机械表芯。另有[两刀慢放](../../docs/results/soft-cut.mp4)，分别采用 90 次/秒的动画采样，按 30 帧/秒播放。两个视频都无声，全程标明模拟。

[![两次切开的结果 · 头显视角模拟](../../docs/tabletop-simulation.jpg)](../../docs/results/tabletop-simulation.mp4)

## 如何保持接触连续

1. [场景](scene.ts)先渲染同机位的有物体和空桌画面，以游戏的 [extractObject](../../src/vision.ts) 和 [tracker](../../src/tracking.ts) 检查两次分割和短距离跟踪。使用已知的中心和匹配的阴影，分割结果仅用于验证，无法证明头显实拍准确度。
2. 模拟器已知物体的三维形状。[切分](bisect.ts)在首帧前沿刀面分割三角形，插值纹理、顶点色与法线。第一帧起两片就相互贴合，不在刀落下时用单帧重建结果替换外壳。
3. [形变](soft.ts)用高度和离刀距离控制压缩、两侧微鼓和回弹，桌面处的垂直位移为零。渐开的切缝跟随刃口。残留奶油拉细并分开，壳体绕竖轴转开。形变为参数动画，未求解软体力学。
4. [填充](filling.ts)使用游戏共用的糕体表面、碎屑网格和机芯。两半保留同一水果的位置，使用不同的奶油残痕和碎屑分布。模拟相机额外按深度计算近距离遮蔽与景深。

## 真机边界

视频没有运行 Space Pro 系统或 APK。实际应用从相机轮廓[估计平底](../../src/support.ts)并[重建网格](../../src/liveMesh.ts)，取景窗采用保持底线的整体压缩和缓动分离，空间导出保留静止形状和独立的表面细节。精确接触形变、奶油拉伸、头部与刀具轨迹仅用于本模拟。放入空间时仍需手动对齐。[真机录制步骤](../../docs/xr.md#在-space-pro-上录制真实视野)使用 PICO CLI 的系统视野录制。

## 复现

在仓库根目录执行以下命令。需要 Node.js、curl、FFmpeg 和 Playwright Chromium。首次运行会下载并校验 [Poly Haven 的 Lebombo 光照](https://polyhaven.com/a/lebombo)和 [Wood Table 001 木纹](https://polyhaven.com/a/wood_table_001)，均按 [CC0](https://polyhaven.com/license) 提供。缓存保存在 .tools/mr。不会请求相机和麦克风权限。

```sh
npm ci
npx playwright install chromium
npm run record:mr
npm run record:mr -- --slow
```

在 Apple Silicon 上可用 `METAL=1 npm run record:mr` 加速。完整输出为 `release/Tabletop-MR-Simulation.mp4`，慢放输出为 `release/Soft-Cut-Study.mp4`。传入秒数可只渲染指定画面，例如 `npm run record:mr -- 3.5 8 18 22.6`。结果位于 `.tools/mr/view-*.jpg`。仓库视频为相同片源的较小版本。
