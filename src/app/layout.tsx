import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "栖境 · HomeVision — AI 装修风格可视化工作台",
  description:
    "从原始户型结构图出发，打机位钉、定全屋风格基因、用 Gemini Nano Banana 3 与 GPT-Image-2.6 Flare 快速探索和对比装修效果。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
