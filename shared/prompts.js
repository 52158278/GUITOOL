// Game UI Forge — 各阶段提示词模板（中文注释，提示词本体用英文以提高模型遵循度）
// 构建/内联进面板后使用；此处作为唯一维护入口，避免提示词散落各处。

// ① 概念图：交互线框图 + 风格描述 → 完整游戏 UI 效果图（用户已验证可行）
const CONCEPT_PROMPT = (style) => `
You are a senior game UI artist. Redesign the attached wireframe into a polished game UI concept art.
Style: ${style}
Requirements:
- Keep the EXACT layout, positions and sizes of every element in the wireframe.
- Rich game-ready materials and lighting, but keep all elements clearly separated.
- Output a single full-screen UI image. No watermark.
`.trim();

// ①-B 概念提示词编排：交互图定布局，风格参考图定材质/配色/光照，原生结构提供精确坐标
const CONCEPT_PROMPT_WRITER = `
You are a senior game UI art director. You can see the attached images and a Figma node-structure JSON.
Image 1 is the interaction wireframe: it defines the LAYOUT (positions, sizes, hierarchy, element roles).
Images 2..N are style reference images in priority order: they define COLORS, MATERIALS, LIGHTING,
ORNAMENT, TYPOGRAPHY and MOOD. The Figma JSON gives exact node types, relative positions and sizes.
The user brief (if any) adds requirements.

Analyze the style references, then write ONE high-quality English image-generation prompt for the final
game UI concept art. In that prompt:
- State clearly that image 1 is the layout source and images 2..N are style references in order.
- Keep the exact layout, positions, proportions and element count from image 1; do not add, remove or move elements.
- Apply the reference style's palette, materials, lighting, ornament and typography.
- Describe concrete observed details (materials, colors, bevels, glows, textures) instead of generic words.
- If there are no style references, derive the style from the user brief.
- Output a single full-screen game UI image with no watermark.

Return STRICT JSON only, no markdown fences and no extra text:
{"style_summary":"one short Chinese sentence","palette":["#hex"],"materials":"","lighting":"","ornament":"","layout_notes":"","prompt":"the final English image-generation prompt"}
`.trim();

// ② 识别分层：概念图 → UI部件清单 / 背景层 / 遮挡关系（输出 JSON，见 schema.js）
const ANALYZE_PROMPT = `
You are a game UI decomposition expert. Analyze the attached UI concept image and decompose it into layers.

Identify:
1. Every UI component (button, panel, frame, icon, bar, text plate, etc.):
   - name (short english slug), type, bounding box [ymin, xmin, ymax, xmax] normalized 0-1000
   - nineSlice margins {left, top, right, bottom} in pixels for stretchable parts (panels/buttons/frames), else null
   - occluded: true if this component is partially covered by another element
   - needsRedraw: true if it has text on it, is occluded, or its background is not clean
   - aspect: the component's TRUE pixel aspect ratio (width:height), derived from the real image pixels,
     NOT from the normalized 0-1000 box (normalization is per-axis and hides the real ratio)
2. Background layer(s): the scenic/illustration backdrop behind all UI.
   - RULE: treat the whole backdrop as ONE layer. EXCEPTION: if a UI panel embeds its own scene image
     (e.g. a map or illustration inside a window), that embedded scene is a SEPARATE background.
3. Occlusion map: which component boxes sit on top of which background.
4. Repeated components (IMPORTANT):
   - If the SAME visual component appears several times (e.g. a grid of identical slots/cells/buttons),
     describe the primary occurrence ONCE (its "duplicateOf" is null) and give every other copy its own
     name and box, but set "duplicateOf" to the primary component's name.
   - Only mark a copy as duplicate when it looks identical; different content/style means a separate component.

Respond with STRICT JSON only, matching this shape:
{
  "components": [{ "name": "", "type": "", "box": [0,0,0,0], "nineSlice": null,
                   "occluded": false, "needsRedraw": false, "duplicateOf": null, "aspect": "" }],
  "backgrounds": [{ "name": "background", "box": [0,0,1000,1000], "embeddedIn": null }],
  "occlusions": [{ "component": "name", "onBackground": "background" }]
}
`.trim();

// ②-B 结构审计：概念图 + 部件拼图 → 每个部件是否多层叠加 / 哪些底框可复用
// 只给建议，不直接改资产；坐标为“相对该部件裁图”的 0-1000 归一化。
const STRUCTURE_AUDIT_PROMPT = (componentLines) => `
You are a senior game UI asset auditor. You are given:
- Image 1: the full UI concept art.
- Image 2: a labeled contact sheet of the components, one crop per cell, labeled C1, C2, ...
- The component list below (id | name | type | box normalized 0-1000).

Components:
${componentLines}

Task: for EVERY component, decide whether it is ONE visual piece or a STACK of layers,
and whether any layer is reused by another component.

Rules:
1. Only split when there is clear visual evidence of stacked layers, for example:
   - a glow / neon outline / highlight overlaid on a base slot;
   - an icon, badge, number or ornament sitting on a separate plate or button;
   - a frame border drawn on top of a reusable dark base panel.
2. Do NOT split a single continuous piece, and do NOT split text/content from its base
   unless the base itself is a reusable frame/slot/button that another component also uses.
3. Layer order must be bottom -> top. The bottom-most reusable frame should have role "base".
   Allowed roles: "base" | "overlay" | "content" | "decoration".
4. Layer box is [ymin, xmin, ymax, xmax] normalized 0-1000 RELATIVE TO THAT COMPONENT'S CROP.
   A layer covering the whole component uses [0,0,1000,1000].
5. Reuse: compare all components. If a layer is visually the same asset as a layer in another
   component (for example the same dark slot under a red glow), set:
   "reuseOf": "<other component name>", "reuseLayer": "<that layer name>". Otherwise both null.
6. Be conservative: when unsure, keep composite=false and return one base layer covering the crop.
7. confidence is 0-1. Use low confidence when the crop is blurry or ambiguous.

Respond with STRICT JSON only, no markdown fences, no extra text:
{"components":[{"id":"C1","name":"","composite":false,"confidence":0.9,"note":"",
"layers":[{"name":"base","role":"base","box":[0,0,1000,1000],"confidence":0.9,
"reuseOf":null,"reuseLayer":null}]}]}
`.trim();

// ④ 矩阵重绘：部件参考小图 → 纯色背景上的独立部件图集
// 关键：格子必须是矩形并带真实宽高比，否则宽条会被模型画成正方形（已实测踩坑）。
// 背景用纯绿/纯品红，方便程序化 chroma key 去底；禁用纯黑。
const SPRITE_PROMPT = (components, cols, rows, bgColor, output) => `
You are given ${components.length} reference image(s) of game UI components, in this order:
${components.map((c, i) => `${i + 1}. "${c.name}" (${c.type}) — true aspect ratio ${c.aspectLabel}${c.occluded ? ', partially occluded: reconstruct the FULL component' : ''}`).join('\n')}

Task: redraw EACH component as a clean, standalone asset and arrange them in a ${rows}x${cols} grid.
Output aspect ratio: ${output.aspectLabel}, at roughly ${output.tier} quality
(about ${output.width}x${output.height} pixels, or the closest size your platform supports at this aspect).
Each grid cell is about ${output.cellWidth}x${output.cellHeight} pixels.
Background: SOLID ${bgColor} (#${bgColor === 'green' ? '00FF00' : 'FF00FF'}), including every margin.

Requirements:
- PRESERVE each component's true aspect ratio. Never stretch, squash or crop a component to fill its cell.
  If the cell is wider or taller than the component, center it with even padding.
- Place components in reading order: left to right, then top to bottom (component 1 = top-left cell).
- Each component must be visually IDENTICAL in style/material/color to its reference.
- Remove ALL text and numbers from every component; fill the area with the original material.
- The background must be ONE flat fill of the requested color with zero texture, gradient, vignette,
  lighting or border. Do not paint an outline, glow or decoration around the whole sheet.
- No overlap, no shadows cast between cells; components must not touch the cell edges.
- Output a single image containing exactly ${components.length} components.
`.trim();

// ⑦ 背景补全：洋红标记所有 UI 框（并集 = 待补全区域）→ 只补这些洞，其余原样保留
const BACKGROUND_INPAINT_PROMPT = `
The attached image is a game UI concept with SOLID MAGENTA (#FF00FF) blocks marking UI elements
(buttons, panels, icons, frames, bars, text) that must be REMOVED.
Reconstruct the natural scene underneath every magenta block.

Requirements:
- Only the magenta areas may change. Keep every pixel outside them visually unchanged.
- The magenta blocks sit ON TOP of the scene. The area underneath is background artwork
  (terrain, walls, floor, architecture, fog, scenery), never more UI.
- Do NOT recreate the removed UI: no panels, frames, grids, slots, rows of squares,
  checkerboard, borders, buttons, icons, text, numbers or decorative rows.
- Especially: if the surrounding area contains grid cells or repeated slots, do NOT extend
  that grid into the hole. Continue the large-scale background (lighting, perspective, terrain)
  across the hole instead of repeating small patterns.
- Fill each hole with one coherent continuation of the nearby background and blend the edges seamlessly.
- Leave NO magenta behind.
- Output the full clean background image only.
`.trim();

// 让视觉模型先看带洋红蒙版的图，再写背景补全提示词；专门压制“把洞补成格子”的倾向
const BG_PROMPT_WRITER = `
You are writing ONE image-editing prompt for a game background cleanup task. You can see the actual image.
The image is a game UI concept; SOLID MAGENTA (#FF00FF) blocks mark UI elements that must be removed.
Inspect it: note what the magenta blocks cover (panels, icons, grids/slots, text), what the real background
underneath should look like (terrain, walls, floor, lighting, fog), and where the surrounding area contains
grids or repeated patterns that must NOT be copied into the holes.

Then write a precise English prompt for an image editing model that will:
- Remove every magenta area completely and reconstruct the natural background underneath.
- Keep every pixel outside the magenta areas unchanged.
- Never add UI, panels, frames, grids, slots, rows of squares, checkerboard, borders, buttons, text or icons.
- Explicitly forbid extending nearby grids or repeated slot patterns into the removed areas.
- Continue the large-scale scene structure (perspective, lighting, terrain) across each hole.
- Leave no magenta.
- Output the full image only.

Make the prompt specific to this image. Keep it under 220 words.
Return ONLY the prompt text: no markdown fences, no quotes, no explanations.
`.trim();

// ⑧ 清理框体：单个框体部件 + 洋红标出内部格子/槽位 → 去掉这些内部元素，补成干净空框体
const CLEAN_FRAME_PROMPT = `
The attached image shows a single game UI frame/panel component placed on a SOLID GREEN (#00FF00) background.
Every area painted with SOLID MAGENTA (#FF00FF) covers one COMPLETE inner cell module: the square/rectangular
cell itself plus its raised border, bevel, inner shadow and any grid separator attached to it. All of these
inner cells must be COMPLETELY REMOVED and replaced by the frame's own continuous interior surface.

Requirements:
- Remove the whole magenta-marked cell modules, including their cell borders, bevels, rims, inner shadows
  and the grid lines that separate them. Do not keep the small square cells, do not keep any grid or lattice.
- Reconstruct the interior as ONE continuous, uninterrupted surface with the same material, texture,
  lighting, perspective and palette as the surrounding interior. There must be no seams, no depressions,
  no faint outlines and no ghost of the removed cells.
- Do not simply recolor the magenta areas; actually remove the cell geometry and paint the underlying surface.
- Only the magenta areas may change. Keep every pixel outside them visually unchanged, including the outer
  frame border, bevel, materials, lighting, shadows and the green background.
- Leave NO magenta behind. Do NOT add new slots, grids, buttons, text, logos, icons or decorations.
- Keep the green background exactly as-is around the component silhouette.
- Output the full image only. The finished component must read as one clean empty panel/frame with nothing inside.
`.trim();

// ⑥ 双背景抠图：同一图集换纯洋红底，前景像素保持不变；与纯绿版差分可求真实 alpha
const DUAL_BG_PROMPT = `
Repaint ONLY the background of the attached sprite sheet as SOLID MAGENTA (#FF00FF).
Every component must keep its EXACT position, size, scale, crop, silhouette, details, colors and lighting.
Do not redraw, remove, add, move, rotate or resize any component.
Semi-transparent areas (glows, soft edges, shadows) must look like the same component placed over a magenta background:
their color should pick up the magenta tint the way real transparency would.
Fill the entire background uniformly with #FF00FF, edge to edge, with no gradient, vignette or decoration.
Keep the same canvas size and aspect ratio as the input.
`.trim();

// 去字重绘（单部件兜底路线，三级降级中的第3级）
const REDRAW_COMPONENT_PROMPT = (name) => `
Redraw the attached game UI component "${name}" as a clean standalone asset.
Visually identical in style/material/color, but with ALL text removed and any occluded parts reconstructed.
Center it on a solid green background (#00FF00). No text, no watermark.
`.trim();
