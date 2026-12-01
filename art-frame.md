# RobberyArt drawing interface

`art/atlas.js` defines `globalThis.RobberyAtlas`. Its `images` maps resource keys to project-relative PNG files and pixel dimensions. Its `assets` maps animation IDs to frame rectangles, durations, pivots and attachment anchors. The eleven original pages retain their keys. `web-actions-01` adds crouching, running with a stone, slingshot poses, Ctrl keycaps and the lightning warning. The three background keys are `bg.orchard`, `bg.sea` and `bg.port`.

`art-frame.js` defines `globalThis.RobberyArt` and also supports CommonJS. Call `RobberyArt.buildFrame(game, frame, openingPose, atlas, options)` once per render. Pass the live Chase instance and the final camera returned by `raceCamera` or `openingCamera`. Pass the live RobberyOpening pose for the title or ambush and `null` during the race. The function reads model geometry via `game.artWorld`. It does not advance clocks, claim items, or need a DOM.

The returned array is in painter's order. Screen units are logical viewport pixels, origin top left, positive y down. Apply device scaling once in the backend. Image sampling is nearest-neighbour.

| op | Fields |
| --- | --- |
| image | `key, src:[x,y,w,h], transform:[a,b,c,d,tx,ty], alpha`. Local (0,0) is the top left of the cropped source. Screen (x,y) = (a·u+c·v+tx,b·u+d·v+ty). |
| rect | `rect:[x,y,w,h], color, alpha` |
| poly | `points:[[x,y],...], color, alpha` |
| line | `points:[[x,y],...], width, color, alpha` |
| text | `text, x, y, size, align, color, alpha`. The y coordinate is the vertical centre. Align is left, center or right. |
| clip / pop | `clip` pushes a rectangular screen clip with `rect:[x,y,w,h]`. `pop` restores the previous clip. |

Colors are six-digit hex strings. Image commands also carry the diagnostic fields `asset` and `index` for the logical sprite ID and animation frame. Optional `owner` identifies unique carried items. Compositors can ignore these fields.

`options.stage` is `"title"`, `"intro"`, `"running"` or `"result"`. Use `options.hud.dial`, `.item` and `.weather` for three optional HUD rectangles, each in screen pixels as `[x,y,w,h]`. `options.aim` is an optional normalized pointer `{x,y}`. The browser paints commands marked `layer:"hud"` on a pointer-transparent surface above DOM buttons. A native backend can render the array in one pass. For a text command with `background`, measure the string using its font size and add `padding` pixels around its plate. The `Armory` flag uses size 11, bold sans-serif.

The resource key for the clean old-harbour background is `bg.port`. The runtime PNG uses the approved port sky and complete small roof/arch cutouts against a continuous far shore from the approved bay. This is one distant layer behind the six independently positioned playable buildings. `tools/pack-art.py` also removes the baked lettering inside the two flag animations in the runtime port sheet, retaining their frame outlines. English text is emitted at the pole's current location.

## Native integration

Load the simulation scripts in the order used by the root HTML, from `course.js` through `opening.js`. In a JS host without a browser, set `globalThis.chaseLayout = "long"` before loading `course.js`. Load `art/atlas.js` and `art-frame.js` next. The Canvas adapter and `game.js` are browser-only. Load the PNGs named by `RobberyAtlas.images` from the **runtime art directory**, including the localized port sheet.

```js
game.course.setViewport(width, height);
const pose = stage === "title" || stage === "intro" ? opening.pose() : null;
const camera = raceCamera(game, width, height);
const frame = pose ? openingCamera(camera, pose) : camera;
const commands = RobberyArt.buildFrame(game, frame, pose, RobberyAtlas, {
  stage, hud, aim, aimAge, resultAge
});
```

`aimAge` is the real time in seconds since the pointer last aimed, if supplied. `resultAge` is the presentation time since the result appeared. The race clock has stopped at that point. The title wordmark is part of the world canvas. Native start/retry controls, inventory text, weather/time text and accessible button labels can be drawn by the host. A missing HUD rectangle omits that icon. The main viewport (never the burrow inset) controls the crane and lightning rod in the simulation.

The image keys are `black-01`, `white-01`, `merchant-01`, `opening-01`, `items-01`, `orchard-01`, `orchard-02`, `sea-01`, `port-01`, `fx-01`, `ui-01`, `bg.orchard`, `bg.sea`, and `bg.port`. Background and terrain fragments can omit the diagnostic asset/index fields. Attachment rotations from the manifest are already composed into the supplied matrices, including pivot compensation and horizontal flips. Apply those matrices once.

The frozen file hashes and gameplay acceptance are available in the [runtime lock](level-study/实机验证/正式像素美术/runtime-lock.json) and [browser results](level-study/实机验证/正式像素美术/acceptance.json).
