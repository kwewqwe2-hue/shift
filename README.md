# 100% Chance of Robbery

An automatic, four-minute chase through an orchard, a stretch of open water and an old harbour. Hold Shift to wind the weather back. The runners and the race clock keep moving forward.

[Windows builds](https://github.com/kwewqwe2-hue/shift/releases) · [Godot project](godot/project.godot) · [Music and sound credits](audio/CREDITS.txt)

## Play

Open `index.html` locally, or serve the repository root with `python -m http.server 4177` and open `http://127.0.0.1:4177/`. The artwork, music and effects ship with the game.

| Input | Action |
| --- | --- |
| Space | Jump |
| Hold Shift | Rewind the environment at 5× |
| Hold Ctrl | Crouch |
| Left mouse / tap the scene | Use the held item at the selected point |
| Click the inventory | Cycle through available items |

Lightning strikes repeat every 8.6 environment seconds during a storm. A red mark gives 1.5 seconds of warning. Wind can release a suspended crate, rain can flood the rabbit burrow, and an exposed metal pole can attract a strike.

## Godot

Open `godot/project.godot` in Godot 4.7.2 and press F5. The engine project includes its Windows x64 native rules library. The portable release contains an EXE, the companion DLL and the notices. Keep the three files together after extracting. [Project and export instructions](godot/README.md)

