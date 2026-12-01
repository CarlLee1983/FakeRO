import type { Page } from "@playwright/test";

export async function hudRegion(page: Page, x: number, y: number, width = 0, height = 0) {
  const box = await page.locator("canvas").boundingBox();
  if (!box) throw new Error("找不到遊戲畫面");
  return {
    x: Math.round(box.x + (x / 960) * box.width),
    y: Math.round(box.y + (y / 540) * box.height),
    width: Math.max(1, Math.floor((width / 960) * box.width)),
    height: Math.max(1, Math.floor((height / 540) * box.height)),
  };
}

export async function hudScreenshot(page: Page, x: number, y: number, width?: number) {
  return page.screenshot({ scale: "css", clip: await hudRegion(page, x, y, width) });
}

export async function hudPixel(page: Page, x: number, y: number): Promise<number[]> {
  const frame = await hudScreenshot(page, x, y);
  return page.evaluate(async (image) => {
    const bitmap = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${image}`)).blob(),
    );
    const context = new OffscreenCanvas(1, 1).getContext("2d");
    if (!context) throw new Error("無法讀取遊戲畫面");
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    return Array.from(context.getImageData(0, 0, 1, 1).data);
  }, frame.toString("base64"));
}
