# 白凰 3D

用 Blender 4.5 打开 `Phoenix.blend`，切到材质预览或渲染预览。选中 `Phoenix` 骨架，在动作编辑器中切换动作。胸、腰、髋、双翼和尾羽在 Blender 中按部位分组；699 片羽毛各有名称，可在物体模式下逐片选中。场景的底模、头发、覆羽、飞羽、织物、首饰和鳞爪分层收纳，可在大纲视图里分别隐藏。网页模型把网格按部位合批。贴图已打包。

| 动作 | 内容 |
| --- | --- |
| Poise | 斜侧收翼，尾羽向后扬起 |
| Idle | 静立，发束和尾羽轻摆 |
| Walk | 双脚交替支撑，一个周期前移 0.4 米 |
| Wave | 单翼抬起招手 |
| Spread | 双翼展开再收回 |

网页在原站点解锁后点「3D」进入，也可用同一站点的 `#3d`。网页跟随行走的根骨骼，方便连续查看步态。拖动旋转，滚轮或双指缩放，右键拖动或双指平移。点击「Live2D」返回。

## 从本地素材重新生成

在工作树根目录运行。第一步用装有 Pillow 和 NumPy 的 Python 3，第二步用 Blender 自带的 Python。脚本会覆盖模型与网页资产，如有手工编辑，请先另存。

```sh
python3 modeling/reference.py
"$HOME/Applications/Blender.app/Contents/MacOS/Blender" -b --factory-startup --python-exit-code 1 --python modeling/build.py
npm ci
node --experimental-strip-types --test tests/*.test.mjs
npm run build
```

`reference.py` 从 `public/model/rig.json` 和切片合成正面参考与贴图，`sculpt.py` 定义曲面、羽片、饰品和权重，`animation.py` 定义动作，`build.py` 在 Blender 中绑定、导出、重开与渲染。网页模型为 `public/phoenix/Phoenix.glb`。多角度预览保存在本机 `.preview/`，不参与网页构建。

脸部的眼睑、眼球、眼角、鼻和唇线为静态建模；现有五套身体动作不含单独表情控制。背部羽列、后脑和侧面厚度由可见轮廓推定。绸带和链饰随骨骼变形，未做布料或链节碰撞模拟。

## 动态预览

```sh
"$HOME/Applications/Blender.app/Contents/MacOS/Blender" -b modeling/Phoenix.blend --python-exit-code 1 --python modeling/reel.py
```

视频保存在本机 `.preview/Phoenix-motion.mp4`，镜头依次是脸部、收展翼、行走、收翼全身和招手近景。脸颊与鼻梁的阴影边界按照头部朝向变化，Blender 与网页各自渲染；网页没有加载第三方 Blender 插件或参考模型。
