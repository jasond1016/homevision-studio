import type { LightingMood, StyleDNA, Viewpoint } from "./types";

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
  lighting: LightingMood;
}): string {
  const { styleDna, layoutNotes, styleRefCount, lighting } = options;

  const imageMapLines = [
    "- Image 1: The raw 2D structural floor plan (walls, load-bearing columns, doors, windows, and room proportions — no furniture yet).",
  ];
  if (styleRefCount > 0) {
    imageMapLines.push(
      `- Image${styleRefCount > 1 ? `s 2–${styleRefCount + 1}` : " 2"}: Aesthetic style reference image${styleRefCount > 1 ? "s" : ""}. Refer only to the color palette, textures, wood tone, and material mood while keeping the layout based on Image 1.`,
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
  lighting?: LightingMood;
}): string {
  const { styleDna, editInstruction, hasExtraRef, lighting } = options;

  return [
    "You are performing a precise, structure-preserving interior design revision on Image 1.",
    "",
    "### Reference Image Roles",
    "- Image 1: The current interior render to refine. Treat this image as the base composition.",
    hasExtraRef
      ? "- Image 2+: Reference image(s) showing the desired replacement material, color, or furniture style. Apply only the specific requested adjustment."
      : "",
    "",
    "### Preserve Unchanged",
    "- Preserve the viewpoint position, lens perspective, room dimensions, ceiling height, walls, windows, doors, beams, and overall structural geometry identical to Image 1.",
    "- Preserve every unmodified furniture piece, decor item, shadow direction, and neighboring room view faithfully.",
    "",
    "### Requested Adjustment",
    `- ${editInstruction.trim()}`,
    lighting ? `- Lighting mood target: ${formatLightingMood(lighting)}` : "",
    "",
    "### Whole-Home Consistency Guardrails",
    formatStyleDnaBlock(styleDna),
    "",
    "Output a clean photorealistic photograph with seamless lighting integration, zero artifacts, no text, and no watermarks.",
  ]
    .filter(Boolean)
    .join("\n")
    .trim();
}

export function summarizePrompt(raw: string, maxLen = 72): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}
