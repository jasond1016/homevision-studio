import type { LightingMood, ProjectState, StyleDNA, Viewpoint } from "./types";

function formatLightingMood(mood: LightingMood): string {
  switch (mood) {
    case "warm-night":
      return "Warm evening architectural lighting (3000K-3500K recessed spotlights, concealed cove strips, floor/table lamps glowing warmly, dusk blue-hour sky softly visible outside windows).";
    case "soft-overcast":
      return "Soft diffused overcast daylight entering evenly through the windows, calm gentle shadows, true-to-life neutral material colors.";
    case "daylight":
    default:
      return "Bright natural morning/afternoon daylight entering from the exact window positions, casting soft realistic directional shadows across the floor and walls.";
  }
}

export function formatStyleDnaBlock(styleDna: StyleDNA): string {
  const lines: string[] = [];
  if (styleDna.styles.length > 0) {
    lines.push(`- Overall aesthetic style: ${styleDna.styles.join(" + ")}`);
  }
  if (styleDna.flooring.trim()) {
    lines.push(`- Flooring: ${styleDna.flooring.trim()}`);
  }
  if (styleDna.wallsAndCabinets.trim()) {
    lines.push(`- Walls & built-in cabinetry: ${styleDna.wallsAndCabinets.trim()}`);
  }
  if (styleDna.lightingPreference.trim()) {
    lines.push(`- Lighting fixtures & ceiling strategy: ${styleDna.lightingPreference.trim()}`);
  }
  if (styleDna.exclusions.length > 0) {
    lines.push(`- Design elements to omit: ${styleDna.exclusions.join("; ")}`);
  }
  if (styleDna.notes.trim()) {
    lines.push(`- Homeowner design notes: ${styleDna.notes.trim()}`);
  }
  return lines.join("\n");
}

export function buildOverviewPrompt(options: {
  styleDna: StyleDNA;
  layoutNotes?: string;
  styleRefCount: number;
  viewpointRefLabels?: string[];
  lighting: LightingMood;
}): string {
  const {
    styleDna,
    layoutNotes,
    styleRefCount,
    viewpointRefLabels = [],
    lighting,
  } = options;

  let idx = 1;
  const imageMapLines = [
    `- Image ${idx++}: The raw 2D structural floor plan (walls, load-bearing columns, doors, windows, and room proportions — no furniture yet).`,
  ];
  if (viewpointRefLabels.length > 0) {
    viewpointRefLabels.forEach((label) => {
      imageMapLines.push(
        `- Image ${idx++}: Approved first-person interior render of "${label}". Reflect its furniture arrangement, built-in cabinetry, finishes, and color harmony accurately inside the matching room of the 3D isometric floor plan.`,
      );
    });
  }
  if (styleRefCount > 0) {
    const start = idx;
    const end = idx + styleRefCount - 1;
    imageMapLines.push(
      `- Image${styleRefCount > 1 ? `s ${start}–${end}` : ` ${start}`}: Aesthetic style reference image${styleRefCount > 1 ? "s" : ""}. Refer only to the color palette, textures, wood tone, and material mood while keeping the layout based on Image 1.`,
    );
  }

  return [
    "You are a senior architectural visualizer. Transform the attached raw 2D structural floor plan into a photorealistic 3D architectural cutaway isometric / elevated top-down interior render (with the roof removed so all rooms are clearly visible).",
    "",
    "### Reference Image Roles",
    ...imageMapLines,
    "",
    "### Architectural Layout Guidelines",
    "- Preserve the exact exterior boundary, load-bearing walls, interior partition walls, room proportions, door openings/swing logic, and window placements from Image 1.",
    "- Keep existing room divisions, bathroom/kitchen plumbing zones, windows, and doorway clearances unobstructed.",
    "- Propose an ergonomic, realistic residential furniture layout suitable for a modern residential apartment inside each labeled room.",
    "- Keep walls cut cleanly at ceiling height (~2.7m) with crisp architectural top caps.",
    "",
    "### Whole-Home Style DNA (Apply Consistently Across Every Room)",
    formatStyleDnaBlock(styleDna),
    "",
    layoutNotes?.trim()
      ? `### Specific Layout Wishes\n${layoutNotes.trim()}\n`
      : "",
    "### Lighting & Rendering Quality",
    `- ${formatLightingMood(lighting)}`,
    "- Neutral light studio background outside the apartment footprint.",
    "- Ultra-realistic materials, natural wood grain, matte plaster walls, soft fabric folds, subtle contact shadows, architectural photography realism.",
    "- No floating labels, no watermarks, no overlaid text, no dimension lines.",
  ]
    .filter((line) => line !== undefined)
    .join("\n")
    .trim();
}

export function buildViewpointPrompt(options: {
  styleDna: StyleDNA;
  viewpoint: Viewpoint;
  hasMasterOverview: boolean;
  hasSitePhoto: boolean;
  styleRefCount: number;
  lighting: LightingMood;
  customInstruction?: string;
}): string {
  const {
    styleDna,
    viewpoint,
    hasMasterOverview,
    hasSitePhoto,
    styleRefCount,
    lighting,
    customInstruction,
  } = options;

  let idx = 1;
  const roles: string[] = [];
  roles.push(
    `- Image ${idx++}: Annotated 2D raw structural floor plan. The blue circular viewpoint marker indicates the eye-level perspective origin inside the "${viewpoint.roomType}" (${viewpoint.label}), and the translucent blue viewing wedge and directional arrow indicate the viewing orientation and ~65° horizontal field of view.`,
  );
  if (hasMasterOverview) {
    roles.push(
      `- Image ${idx++}: Approved Whole-Home 3D Isometric Overview anchor. Match its proposed furniture placement, flooring continuity, cabinetry finish, wood tones, and overall palette consistently for this room and adjacent visible rooms.`,
    );
  }
  if (hasSitePhoto) {
    roles.push(
      `- Image ${idx++}: Actual unfinished site photo from this architectural viewpoint. Align ceiling height, beams, window frames, and structural walls to this real photo.`,
    );
  }
  if (styleRefCount > 0) {
    const start = idx;
    const end = idx + styleRefCount - 1;
    idx += styleRefCount;
    roles.push(
      `- Image${styleRefCount > 1 ? `s ${start}–${end}` : ` ${start}`}: Aesthetic style inspiration reference${styleRefCount > 1 ? "s" : ""}. Use solely for material mood, color harmony, and soft furnishing taste while keeping the floor layout and window placement from Image 1.`,
    );
  }

  return [
    `You are an award-winning interior architectural visualizer. Render a single photorealistic first-person eye-level interior perspective of the "${viewpoint.roomType}" (${viewpoint.label}), positioned from the marked blue architectural viewpoint indicator and directional cone drawn on Image 1.`,
    "",
    "### Reference Image Roles",
    ...roles,
    "",
    "### Perspective & Spatial Fidelity",
    "- Eye-level horizon height (~1.55m above the floor), upright vertical walls (two-point architectural perspective, zero fisheye distortion).",
    "- Reflect what lies straight ahead, on the left wall, on the right wall, and through adjacent doorways/openings according to Image 1's blue directional arrow.",
    "- Keep window positions, balcony sliders, structural columns, and room scale completely faithful to the floor plan.",
    viewpoint.dimensions.trim()
      ? `- Approximate room dimensions: ${viewpoint.dimensions.trim()} (maintain accurate compact-to-standard apartment proportions).`
      : "- Maintain realistic apartment proportions true to the floor plan scale.",
    viewpoint.notes.trim() ? `- Viewpoint spatial notes: ${viewpoint.notes.trim()}` : "",
    "",
    "### Whole-Home Style DNA",
    formatStyleDnaBlock(styleDna),
    "",
    customInstruction?.trim()
      ? `### Specific Design Requirements for This View\n${customInstruction.trim()}\n`
      : "",
    "### Lighting & Photographic Realism",
    `- ${formatLightingMood(lighting)}`,
    "- Editorial interior architectural photography (captured with a 24mm architectural tilt-shift lens, realistic dynamic range, natural micro-textures on plaster, timber, stone, linen, and matte metal).",
    "- Clean lived-in warmth with restrained tasteful styling. Unoccupied residential interior space, free of text, watermarks, or floor plan overlays.",
  ]
    .filter(Boolean)
    .join("\n")
    .trim();
}

export function buildIteratePrompt(options: {
  styleDna: StyleDNA;
  editInstruction: string;
  hasExtraRef: boolean;
  hasMarkupGuide?: boolean;
  lighting?: LightingMood;
}): string {
  const {
    styleDna,
    editInstruction,
    hasExtraRef,
    hasMarkupGuide = false,
    lighting,
  } = options;

  let nextIdx = 2;
  const roleLines = [
    "- Image 1: The clean original interior render to refine. Treat this image as the base composition and preserve clean pixels everywhere outside the requested change.",
  ];
  if (hasMarkupGuide) {
    roleLines.push(
      `- Image ${nextIdx++}: Spatial markup guide — identical to Image 1 except bright ORANGE rectangles or brush strokes highlight the exact region(s) to modify. Apply the requested revision ONLY inside the orange-marked area(s) and ensure zero orange markings remain in the final output.`,
    );
  }
  if (hasExtraRef) {
    roleLines.push(
      `- Image ${nextIdx}+: Reference image(s) showing the desired replacement material, finish, or furniture style. Apply only the specific requested adjustment.`,
    );
  }

  return [
    "You are performing a precise, structure-preserving interior design revision on Image 1.",
    "",
    "### Reference Image Roles",
    ...roleLines,
    "",
    "### Preserve Unchanged",
    "- Preserve the viewpoint position, lens perspective, room dimensions, ceiling height, walls, windows, doors, beams, and overall structural geometry identical to Image 1.",
    lighting
      ? "- Preserve every furniture piece, decor item, cabinetry silhouette, and neighboring room view faithfully while allowing shadows, illumination, and reflections to adapt naturally to the requested lighting mood."
      : "- Preserve every unmodified furniture piece, decor item, shadow direction, and neighboring room view faithfully.",
    "",
    "### Requested Adjustment",
    `- ${editInstruction.trim()}`,
    lighting ? `- Lighting mood target: ${formatLightingMood(lighting)}` : "",
    "",
    "### Whole-Home Consistency Guardrails",
    formatStyleDnaBlock(styleDna),
    "",
    "Output a clean photorealistic photograph with seamless lighting integration, zero artifacts, no text, no orange markup lines, and no watermarks.",
  ]
    .filter(Boolean)
    .join("\n")
    .trim();
}

export function buildAnalysisBriefPrompt(project: ProjectState): string {
  const lines: string[] = [
    "你是一位拥有 15 年住宅落地经验的资深室内建筑师与施工监理。",
    "请结合附带的图片（第 1 张为原始户型结构图，后续为各空间已定稿效果图）以及下面的业主需求清单，输出一份**可直接发给设计师和施工方交底的中文 Markdown 落地深化与尺寸避坑报告**。",
    "",
    "### 项目概况",
    `- 方案名称：${project.name}`,
    `- 主风格：${project.styleDna.styles.join(" + ") || "待定"}`,
    `- 地面通铺：${project.styleDna.flooring || "待定"}`,
    `- 墙面与柜体：${project.styleDna.wallsAndCabinets || "待定"}`,
    `- 灯光与吊顶：${project.styleDna.lightingPreference || "待定"}`,
    `- 明确避坑项：${project.styleDna.exclusions.join("；") || "无"}`,
    `- 业主补充备注：${project.styleDna.notes || "无"}`,
    "",
    "### 各空间机位与业主具体要求",
  ];

  if (project.viewpoints.length === 0) {
    lines.push("- 暂无已建立的机位，请仅基于户型图与风格基因提供全屋规划建议。");
  } else {
    project.viewpoints.forEach((vp, idx) => {
      const targetRender =
        (vp.finalRenderId
          ? project.viewpointRenders.find((r) => r.id === vp.finalRenderId)
          : undefined) ??
        [...project.viewpointRenders]
          .filter((r) => r.viewpointId === vp.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

      lines.push(
        `${idx + 1}. **${vp.label}（${vp.roomType}）**${vp.dimensions ? ` · 尺寸：${vp.dimensions}` : ""}${vp.finalRenderId ? " [已定稿]" : " [未定稿]"}`,
      );
      if (vp.notes.trim()) {
        lines.push(`   - 视角说明：${vp.notes.trim()}`);
      }
      if (targetRender?.userInstruction.trim()) {
        lines.push(`   - 业主具体要求：${targetRender.userInstruction.trim()}`);
      }
    });
  }

  lines.push(
    "",
    "### 输出要求（严格使用以下 4 个 Markdown 二级标题，语言务实具体、直奔施工重点）",
    "## 一、空间尺寸与动线避坑核查",
    "重点结合户型图上的真实毫米尺寸（如开间、通道、柱体、窗位）与业主提出的家具/设备清单（如定制衣柜/储物架、餐桌岛台、书桌、大型家电、卫浴干湿分离区等），给出具体的净距数值校验、高风险翻车点及替代优化建议。",
    "",
    "## 二、拆改、水电与隐蔽工程点位清单",
    "分空间列出：墙体/下沉区/防水处理、给排水与地漏要求、强弱电插座预留（注明数量、离地高度或回路建议，例如厨房大功率家电、洗烘设备、书桌办公区、卫浴智能设备、灯带变压器检修口）、吊顶与窗帘盒预留尺寸。",
    "",
    "## 三、全屋主材、配色与定制要点",
    "围绕定稿效果与风格基因，梳理瓷砖/地板通铺规格与排版、乳胶漆/微水泥、无拉手通顶柜、定制柜体、玻璃隔断与五金、无主灯色温与防眩指标等可直接对标采购的参数要点。",
    "",
    "## 四、设计师 & 施工方交底确认清单",
    "用 `- [ ] ...` 复选框形式整理 10–15 条开工前必须当面逐条核对确认的关键事项。",
    "",
    "直接输出 Markdown 正文，不要加多余寒暄或外层代码围栏。",
  );

  return lines.join("\n");
}

export function summarizePrompt(raw: string, maxLen = 72): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}
