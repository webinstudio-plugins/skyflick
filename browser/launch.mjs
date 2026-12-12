import { mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { boothServer } from "../server.js";

const candidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

export async function launch() {
  const temp = resolve(".work/tmp");
  mkdirSync(temp, { recursive: true });
  Object.assign(process.env, { CUDA_VISIBLE_DEVICES: "", TEMP: temp, TMP: temp, TMPDIR: temp });
  const browser = await chromium.launch({
    executablePath: candidates.find((p) => p && existsSync(p)),
    headless: true,
    args: [
      "--disable-gpu",
      "--disable-gpu-compositing",
      "--disable-gpu-rasterization",
      "--disable-accelerated-2d-canvas",
      "--disable-accelerated-video-decode",
      "--disable-webgl",
      "--disable-webgpu",
      "--disable-software-rasterizer",
      "--autoplay-policy=document-user-activation-required",
    ],
  });
  const server = boothServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    browser,
    url: "http://127.0.0.1:" + server.address().port + "/",
    async close() {
      await browser.close();
      server.close();
    },
  };
}
