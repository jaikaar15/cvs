# Field CAD (perimeter and tiles)

Source: VEX's `228-2550-000 VIQC Full Field Perimeter and Tiles` STEP (2015, SolidWorks export, personal/educational use). Keep the STEP in `cad/field-perimeter/`, which git ignores. Don't redistribute it.

The assembly is the older 4 × 8 ft field: 32 tiles (`228-2550-001`), 20 straight wall pieces (`-003`), 4 corners (`-004`) and 256 tile clips (`-002`). Level Up uses the same tiles and perimeter on a 6 × 8 ft layout.

## Measured (CAD is Y-up, tile undersides at y = 0)

- **Tile:** 12 in on a 12 in pitch, with puzzle teeth out to ±6.31 in. It is 0.492 in thick, and the top is flat.
- **Wall height:** the wall top is 3.0 in above the tile undersides, so **2.5 in above the playing surface**.
- **Wall position:**
  - The wall base butts against the tile edge and is level with the tile top.
  - The vertical wall's inner face is **0.55–0.65 in outside the tile edge**. The enclosed area is therefore about 97.2 × 73.2 in for Level Up, matching the manual's 97 × 73 outline.
  - The outer face is 1.58 in outside the tile edge.
  - A foot reaches about 0.95 in under the tile edge, below the playing surface.
- **Pieces:** a straight wall piece is 12 in long. A corner covers the last 6 in of both sides it meets.
  - Long sides: 7 pieces + 2 corners = 96 in.
  - Short sides: 5 pieces + 2 corners = 72 in.

## In CVS

- **Physics:** `src/game/field.ts` → `PERIMETER` sets the collision walls 0.6 in outside the tiles, 0.98 in thick and 2.5 in tall. The match-load tables (`src/game/loader.ts`) sit outside the perimeter's outer face.
- **Models:** `node scripts/field-model/build.mjs` writes `public/models/field/{tile,wall,corner}.glb` in local frames, with the playing surface at z = 0 (see the script header).
- **Rendering:** `src/render/fieldCad.ts` lays out the walls and corners, simplifies them to the Graphics detail level, and merges them into one mesh, `field:perimeter-cad`. That mesh replaces the box walls and is visible to the native Metal field lighting. The floor stays the textured plane, which the Metal lighting also shades. The tile model is converted but not drawn: its top is flat, and its edges only show as seams.
