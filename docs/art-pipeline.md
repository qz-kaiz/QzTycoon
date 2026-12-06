# Art pipeline

## Characters: scripted Blender models
Characters are built by Python scripts that run in Blender with no UI, so a model can be regenerated
or tweaked by editing numbers in code. The exported `.glb` files are committed next to the client.

| Model | Script | Output |
|---|---|---|
| Player dwarf | `tools/blender/build_dwarf.py` | `client/public/models/dwarf.glb` |

Regenerate (Blender 4.x on PATH; on Ubuntu `apt install blender python3-numpy`):

```
npm run models
```

### Conventions the client relies on
- **Units:** 1 Blender unit = 1 block. The dwarf is about 1.9 blocks tall and stands on the origin.
- **Facing:** model faces Blender −Y, which the glTF exporter turns into +Z (the client's forward).
- **Rig:** rigid parts parented to bones, no skinning. Three.js only animates the joint nodes, which
  keeps 8+ animated players cheap, and parts never stretch.
- **Clips:** `Idle` (loop, 2 s), `Walk` (loop, 0.67 s; the client speeds it up with movement speed),
  `Jump` (plays once and holds while airborne).
- **Tintable material:** the tunic and sleeves use the material named `Tunic`. The client clones it
  per player and sets the player's color.
- **Budget:** about 15k triangles and 400 KB per character. Check with the inspector in the script
  header or the dev viewer below.

### Dev model viewer
`npm run dev`, then open http://localhost:5173/dev/model-viewer.html.
Query parameters: `model=dwarf`, `anim=Walk`, `yaw=30` (degrees), `dist=4`, `color=4ecdc4`,
`t=0.5` (freeze at a time, for screenshots).

## World: code-built
The island, volcano, plots and props are built in code from Three.js primitives
(`client/src/world/`), with flat shading and bevelled blocks. Palette: basalt greys and browns,
glowing orange lava, teal sky, warm accents.

## Style reference
Loose inspiration from Kaiz (project files, `style-inspiration/`): a chubby, soft cartoon dwarf with a
big white beard, round glasses, brown cap and orange tunic; friendly cartoon dinos; volcanoes with
glowing lava cracks, including a low-poly one. Vibe: cute, rounded, warm colors, glowing lava contrast.
