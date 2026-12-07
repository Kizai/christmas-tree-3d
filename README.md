<div align="center">

# 🎄 Christmas Tree 3D

**用手势、流场星尘与双向许愿点亮的 3D 粒子圣诞树**  
*An interactive 3D particle Christmas tree featuring GPU curl-noise morphing, double-sided Polaroid memories, finger sparkler trails, shooting-star wishes, and a zero-config SQLite Studio.*

![Three.js](https://img.shields.io/badge/Three.js-GLSL_Fluid_Particles-ff7eb9?style=flat-square)
![MediaPipe](https://img.shields.io/badge/MediaPipe-Dual_Hand_Tracking-ffb8d9?style=flat-square)
![SQLite](https://img.shields.io/badge/Node.js-Native_SQLite-38bdf8?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square)

<br />

<img src="./assets/preview.png" alt="Christmas Tree 3D Preview" width="880" />

</div>

---

## ✨ 特性亮点 (Features)

- **🎬 电影级一镜到底开场**：发光礼盒开启 → 连续螺旋光轨盘旋升空 → 星环冲击波与粉白银河漩涡绽放 → 自底向顶涌起雪浪逐层点亮 **56,000+ 丝绒感雪松粒子** → 樱花粉流光丝带缠绕与树顶跳动爱心凝聚。
- **🌊 GPU 旋度流场变形 & 隐藏爱心星环彩蛋**：粒子切换形态沿 3D 星河弧线丝滑流转；对着镜头比耶（✌️）或双手合拢比心（🫶），整棵圣诞树将化作**巨型 3D 跳动银河爱心**，所有拍立得呈土星光环倾斜公转并绽放庆典烟花。
- **🪄 指尖魔法仙女棒 & 粒子力场涟漪**：伸出单根食指在空中挥动（或移动鼠标），实时在 3D 空间喷射带重力下坠的花火光轨，拨动松枝粒子泛起星波涟漪。
- **📸 180° 双面翻转拍立得**：正面展示自适应高清照片与配文；捏合放大后点击相卡（按 `F` 键或翻转手腕），3D 相卡将 **180° 丝滑翻面**，呈现复古邮戳与手写体私密悄悄话。
- **🌠 许愿流星双向闭环**：访客可在页面写下心愿，化作金色流星划破夜空飞上树枝永久点亮；所有许愿与页面打开次数实时存入 **SQLite**，可在后台回信箱随时查看。
- **🎵 音乐频谱呼吸律动 & 四大高定色盘**：Web Audio `AnalyserNode` 实时提取圣诞歌曲节拍能量驱动树体辉光脉动；内置 **樱花初雪 / 黑金香槟 / 极光冰蓝 / 复古松绿** 四套电影级主题色盘实时平滑切换。
- **🗄️ 原生 SQLite 零配置后台 (`/admin`)**：基于 Node.js 内置 `node:sqlite`，单库落盘，**无需配置任何 `.env` 文件**——首次打开 `/admin` 直接网页引导初始化管理员密码（`scrypt` 加密存储），支持在线改密与多条独立专属链接管理。

---

## 🎮 交互方式 (Controls)

| 动作状态 | 摄像头手势 | 键盘 / 鼠标操作 | 视觉表现 |
| :--- | :--- | :--- | :--- |
| **聚合成树** | ✊ **握拳** | 按 `T` 键 / 点击按钮 | 星尘、丝带、树顶爱心与相框沿流场弧线聚拢成 3D 雪松 |
| **星云散开** | 🖐️ **张开五指**（挥手旋转） | 按 `S` 键 / 鼠标拖拽旋转 | 化作漫天浪漫星云，跟随手掌平滑转动 3D 视角 |
| **查看合照** | 🤏 **拇指与食指捏合** | 按 `P` 或 `Space` / 点击相框 | 拍立得居中飞至眼前；再次捏合切换下一张 |
| **拍立得翻面** | 🔄 **放大态下翻转手腕** | 按 `F` 键 / 点击放大的相卡 | 相卡 180° 翻转展示背面复古邮戳与手写悄悄话 |
| **爱心星环彩蛋** | ✌️ **比耶** 或 🫶 **双手比心** | 按 `L` 键 / 点击「💖 爱心星环」 | 整棵树化作巨型 3D 跳动银河爱心 + 土星拍立得光环公转 |
| **魔法仙女棒** | ☝️ **伸出单根食指挥动** | 鼠标/手指划过树身 | 绘制带重力坠落的璀璨花火轨迹，拨动松枝粒子涟漪 |
| **纯净画面** | — | 按 `H` 键 | 一键隐藏所有操作栏，仅保留星空、粒子树与祝福文案 |

---

## 🚀 快速启动 (Quick Start)

无需编译打包、无需配置 `.env` 文件（要求 Node.js `>= 22.5` 以启用内置 `node:sqlite`）：

```bash
git clone git@github.com:Kizai/christmas-tree-3d.git
cd christmas-tree-3d

# 启动全栈服务（自动创建 data/christmas.sqlite）
npm start
```

- **前台 3D 圣诞树**：`http://localhost:5173/`
- **Tree Studio 管理后台**：`http://localhost:5173/admin`（首次访问将在网页直接引导设置管理员密码）

---

## 📁 目录结构 (Project Structure)

```text
christmas-tree-3d/
├── server.mjs                    # 零依赖 Node 全栈入口（静态流式托管 + 会话鉴权 + REST API）
├── index.html                    # 3D 圣诞树主视图与许愿交互弹窗
├── admin.html                    # Tree Studio 可视化管理工作台 (/admin)
├── config/
│   └── order.js                  # 初始种子数据与四大高定主题色盘定义
├── styles/
│   ├── main.css                  # 3D 舞台叠层、双面翻牌胶囊与许愿卡片样式
│   └── admin.css                 # 管理后台工作台样式
├── assets/
│   ├── photos/                   # 默认示例照片资源
│   ├── audio/                    # 背景音乐资源
│   └── vendor/                   # 本地化 Three.js 与 MediaPipe WASM / 模型文件
└── src/
    ├── main.js                   # 前台状态编排与 API 协同
    ├── admin.js                  # 管理后台逻辑（初始化设密、双面相卡编辑、许愿回信箱）
    ├── server/db.mjs             # 原生 node:sqlite 数据库模型与事务封装
    ├── intro/director.js         # 开场一镜到底时间轴导演
    ├── scene/pinkTreeScene.js    # GLSL 流场着色器、仙女棒花火池与许愿流星系统
    ├── scene/photoFrames.js      # 双面 3D 拍立得纹理合成与空间翻转插值
    ├── gesture/handController.js # MediaPipe 双手五模态手势识别引擎
    ├── audio/bgm.js              # Web Audio 频谱节拍分析与水晶音效合成
    └── ui/overlay.js             # 代码敲击、打字机贺卡与主题切换控制器
```

---

## 📄 License

Released under the [MIT License](./LICENSE).
