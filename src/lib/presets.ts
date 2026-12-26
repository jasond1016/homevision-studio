import type { AspectRatio, LightingMood, StyleDNA } from "./types";

export const MAX_OVERVIEW_VIEWPOINT_REFS = 8;

export const STYLE_PRESETS: string[] = [
  "现代简约",
  "奶油原木",
  "日系原木",
  "法式复古",
  "侘寂自然",
  "中古混搭",
  "意式极简",
];

export const ROOM_TYPE_PRESETS: string[] = [
  "客厅",
  "餐厅",
  "客餐厅一体",
  "开放式餐厨",
  "厨房",
  "主卧",
  "次卧",
  "儿童房",
  "书房",
  "衣帽间 / 储物间",
  "卫生间",
  "玄关",
  "阳台",
];

export const FLOORING_CHIPS: string[] = [
  "浅色柔光砖 750×1500 通铺",
  "自然原木色实木复合地板",
  "浅暖灰微水泥地面",
  "人字拼暖橡木地板",
  "哑光暖白素色瓷砖",
];

export const WALL_CABINET_CHIPS: string[] = [
  "珍珠白哑光乳胶漆 + 浅木定制柜",
  "奶白墙面 + 同色无拉手通顶柜",
  "杏子灰乳胶漆 + 胡桃木点缀",
  "浅米微水泥墙面 + 极简平板柜门",
];

export const LIGHTING_PREF_CHIPS: string[] = [
  "无主灯设计 + 3500K 暖白防眩射灯",
  "主灯 + 局部灯带与落地灯层次照明",
  "极简磁吸轨道灯 + 窗帘盒暗藏灯带",
  "柔和自然光优先 + 温润台灯氛围",
];

export const EXCLUSION_CHIPS: string[] = [
  "不要复杂电视背景墙",
  "不要岩板格栅拼贴",
  "不要过多石膏雕花",
  "不要深灰冷硬工业风",
  "不要高光亮面地板",
  "不要水晶吊灯",
];

export const VIEWPOINT_QUICK_CHIPS: string[] = [
  "双眼皮极简吊顶 + 无主灯",
  "通顶无拉手白色收纳柜",
  "大面积留白 + 柔和棉麻窗帘",
  "悬浮电视柜或极简低矮边柜",
  "圆润曲线单人椅与茶几",
  "木格栅或长虹玻璃局部点缀",
];

export const OVERVIEW_QUICK_CHIPS: string[] = [
  "客餐厅一体化打通，阳台封窗纳入客厅",
  "客厅做无主灯大沙发布局，餐厅配餐边柜",
  "厨房考虑半开放或玻璃推拉门提高采光",
  "次卧兼顾书房办公与临时客房收纳",
  "主卧床头留足动线并配置通顶大衣柜",
];

export const ASPECT_RATIO_OPTIONS: { value: AspectRatio; label: string }[] = [
  { value: "16:9", label: "16:9 宽屏空间" },
  { value: "4:3", label: "4:3 经典视角" },
  { value: "3:4", label: "3:4 竖构图" },
  { value: "1:1", label: "1:1 正方图" },
];

export const LIGHTING_MOOD_OPTIONS: {
  value: LightingMood;
  label: string;
  desc: string;
}[] = [
  { value: "daylight", label: "自然日光", desc: "晴朗柔和采光" },
  { value: "warm-night", label: "温馨夜灯", desc: "3000K-3500K 开灯氛围" },
  { value: "soft-overcast", label: "柔和阴天", desc: "无硬阴影均匀漫射" },
];

export const PROTOCOL_OPTIONS = [
  {
    value: "gemini-native" as const,
    label: "Gemini 原生 (/v1beta generateContent)",
    hint: "推荐给 gemini-nano-banana-3，支持多图参考与精准编辑",
  },
  {
    value: "openai-images" as const,
    label: "OpenAI Images (/v1/images/edits)",
    hint: "推荐给 gpt-image-2.6-flare，自动按是否有参考图切换 edits/generations",
  },
  {
    value: "openai-chat" as const,
    label: "OpenAI Chat 兼容 (/v1/chat/completions)",
    hint: "当你的中转站把生图模型包装在 chat 接口时选用",
  },
];

export const DEFAULT_STYLE_DNA: StyleDNA = {
  styles: ["奶油原木", "现代简约"],
  flooring: "浅色柔光砖 750×1500 通铺",
  wallsAndCabinets: "珍珠白哑光乳胶漆 + 同色无拉手通顶柜 + 少量原木点缀",
  lightingPreference: "无主灯设计 + 3500K 暖白防眩射灯与窗帘盒灯带",
  exclusions: ["不要复杂电视背景墙", "不要高光亮面地板"],
  notes: "整体保持通透、温润、好打理，收纳尽量隐形化，留出宽敞舒适的居住动线。",
};
