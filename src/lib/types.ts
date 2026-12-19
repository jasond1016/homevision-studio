export type ApiProtocol = "gemini-native" | "openai-images" | "openai-chat";

export type AnalysisProtocol = "openai-chat" | "gemini-native";

export type ModelKey = "gemini" | "gpt";

export type AspectRatio = "16:9" | "4:3" | "3:4" | "1:1";

export type LightingMood = "daylight" | "warm-night" | "soft-overcast";

export interface ModelConfig {
  label: string;
  modelId: string;
  protocol: ApiProtocol;
  baseUrlOverride?: string;
  apiKeyOverride?: string;
}

export interface AnalysisModelConfig {
  modelId: string;
  protocol: AnalysisProtocol;
  baseUrlOverride?: string;
  apiKeyOverride?: string;
}

export interface ApiSettings {
  baseUrl: string;
  apiKey: string;
  defaultModel: ModelKey;
  models: Record<ModelKey, ModelConfig>;
  analysisModel: AnalysisModelConfig;
}

export interface PublicModelConfig {
  label: string;
  modelId: string;
  protocol: ApiProtocol;
  baseUrlOverride: string;
  hasApiKeyOverride: boolean;
  apiKeyOverrideMasked: string;
}

export interface PublicAnalysisModelConfig {
  modelId: string;
  protocol: AnalysisProtocol;
  baseUrlOverride: string;
  hasApiKeyOverride: boolean;
  apiKeyOverrideMasked: string;
}

export interface PublicApiSettings {
  baseUrl: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  defaultModel: ModelKey;
  models: Record<ModelKey, PublicModelConfig>;
  analysisModel: PublicAnalysisModelConfig;
  sources: {
    baseUrlFromEnv: boolean;
    apiKeyFromEnv: boolean;
  };
}

export interface StyleDNA {
  styles: string[];
  flooring: string;
  wallsAndCabinets: string;
  lightingPreference: string;
  exclusions: string[];
  notes: string;
}

export interface ReferenceImage {
  id: string;
  path: string;
  originalName: string;
  note: string;
  createdAt: string;
}

export interface FloorPlanAsset {
  path: string;
  originalName: string;
  width?: number;
  height?: number;
  isSample?: boolean;
  uploadedAt: string;
}

export interface RenderItem {
  id: string;
  kind: "overview" | "viewpoint";
  viewpointId?: string;
  parentId?: string;
  imagePath: string;
  annotatedPlanPath?: string;
  modelKey: ModelKey;
  modelId: string;
  protocol: ApiProtocol;
  promptSummary: string;
  fullPrompt: string;
  userInstruction: string;
  aspectRatio: AspectRatio;
  lighting: LightingMood;
  usedMasterOverview?: boolean;
  masterOverviewPath?: string;
  sitePhotoPath?: string;
  referenceIds?: string[];
  extraRefPaths?: string[];
  markupImagePath?: string;
  sourceViewpointRenderIds?: string[];
  rerunFromId?: string;
  createdAt: string;
}

export interface DesignBrief {
  content: string;
  modelId: string;
  generatedAt: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
  viewpointCount: number;
  finalizedCount: number;
}

export interface Viewpoint {
  id: string;
  label: string;
  roomType: string;
  /** Normalized horizontal position [0.02, 0.98] relative to floor plan image width */
  x: number;
  /** Normalized vertical position [0.02, 0.98] relative to floor plan image height */
  y: number;
  /** Camera viewing direction in degrees (0 = right/east, 90 = down/south, 180 = left/west, 270 = up/north) */
  angle: number;
  dimensions: string;
  notes: string;
  sitePhotoPath?: string;
  finalRenderId?: string;
  createdAt: string;
}

export interface ProjectState {
  name: string;
  updatedAt: string;
  floorPlan: FloorPlanAsset | null;
  styleDna: StyleDNA;
  references: ReferenceImage[];
  masterOverviewRenderId: string | null;
  overviewRenders: RenderItem[];
  viewpoints: Viewpoint[];
  viewpointRenders: RenderItem[];
  designBrief?: DesignBrief | null;
}
