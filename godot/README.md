# 100% Chance of Robbery · Godot 版

用 Godot 4.7.2 打开同目录的 `project.godot`，按 F5 运行整个工程。也可以先双击 `main.tscn`，再按 F6 运行当前场景。Windows x64 玩家可直接启动导出目录里的游戏，保留可执行文件旁的 `match_rules.windows.x86_64.dll`。

正式比赛中自动向前跑。空格跳跃，按住 Ctrl 蹲伏，按住 Shift 以五倍速倒回环境时间。鼠标左键朝光标使用手中的石子、动物、弹弓或眩晕器，点左上角的持有物切换。触屏支持同时按住蹲伏或回拨按钮，再点跳跃或场景。倒计时和两名角色的动作持续向前。

## 工程结构

- `main.tscn` 包含世界画布、原生操作界面、片头声音和比赛混音。配乐在追逐开始时循环，五种天气、回拨和命中 NPC 的声音由比赛事件驱动。
- `scripts/` 是 Godot 的输入、绘制、HUD 和声音。图集指令在原生 CanvasItem 上绘制，兔洞特写使用独立裁切区域。
- `shared/` 保存追逐、关卡、天气、碰撞、角色 AI 与动画选帧脚本。`engine-match.js` 负责把引擎的输入和帧时间传给这套规则。每个物理步为 1/120 秒。
- `art/` 是本版本实际使用的定稿背景、透明图集和索引。
- `audio/` 包含循环音乐、环境录音、命中和回拨音效，两端使用同一份混音参数。[音源与许可](audio/CREDITS.txt)
- `addons/match_rules/` 带有 Windows x64 原生扩展。扩展在游戏进程内使用 QuickJS-NG 运行规则。C 源码和固定上游版本的重建脚本位于 `native/`。
- `tests/` 保存早期网页版的追逐回放、检查点及原生输入脚本。

同一工作区内，玩法脚本和正式美术的共同来源是上一级网页目录。共同文件编辑完成后，在本目录运行 `python tools/sync_web.py` 同步到引擎。运行 `python tools/sync_web.py --check` 检查两版内容。`scripts/` 和 `shared/engine-match.js` 由 Godot 版单独维护。

## 验证与导出

以下命令从本目录运行，`godot` 指本机的 Godot 4.7.2 可执行文件。

```text
godot --headless --path . --import
godot --headless --path . --script res://tests/verify.gd
godot --headless --path . --script res://tests/controls.gd
godot --headless --path . --export-release "Windows Desktop" "../builds/windows/100 Percent Chance of Robbery.exe"
```

如需同时生成可直接分发的 ZIP，可运行 `python tools/export_windows.py --godot <Godot可执行文件路径>`。Windows 导出模板须与编辑器版本匹配。发行目录同时保留游戏 EXE、原生 DLL 和第三方声明。使用工程中的预编译扩展即可打开并导出。重建扩展可运行 `python native/build.py --godot <Godot可执行文件路径>`，使用 64 位 MinGW GCC、Git 和固定提交的 QuickJS-NG 源码。

