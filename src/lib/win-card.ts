"use client";

export interface WinCardInput {
  excuseTitle: string;
  microStep: string;
  languageLabel: string;
  streakDays: number;
  totalWins: number;
  source: "live" | "sample" | "cache";
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function splitGraphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(seg.segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

function truncateGraphemes(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const parts = splitGraphemes(text);
  while (parts.length > 0 && ctx.measureText(`${parts.join("")}...`).width > maxWidth) {
    parts.pop();
  }
  return `${parts.join("").trimEnd()}...`;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
      continue;
    }

    if (line) {
      lines.push(line);
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i).join(" ");
        lines.push(truncateGraphemes(ctx, rest, maxWidth));
        return lines;
      }
      line = "";
    }

    if (ctx.measureText(word).width <= maxWidth) {
      line = word;
    } else {
      // Break an overlong single token safely at grapheme boundaries.
      const chars = splitGraphemes(word);
      let chunk = "";
      for (let idx = 0; idx < chars.length; idx += 1) {
        const ch = chars[idx];
        if (ctx.measureText(chunk + ch).width <= maxWidth) {
          chunk += ch;
        } else {
          if (chunk) lines.push(chunk);
          if (lines.length === maxLines - 1) {
            lines.push(truncateGraphemes(ctx, chars.slice(idx).join(""), maxWidth));
            return lines;
          }
          chunk = ch;
        }
      }
      line = chunk;
    }
  }
  if (line) lines.push(truncateGraphemes(ctx, line, maxWidth));
  return lines.slice(0, maxLines);
}

/**
 * Generates a 1080x1080 warm-editorial "I Did It" Win Card PNG purely on canvas.
 * Zero external requests, so the canvas is never tainted.
 */
export async function renderWinCardBlob(input: WinCardInput): Promise<Blob | null> {
  if (typeof document === "undefined") return null;

  const size = 1080;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Warm parchment backdrop
  const bg = ctx.createRadialGradient(540, 80, 40, 540, 540, 860);
  bg.addColorStop(0, "#FFFDF9");
  bg.addColorStop(1, "#F4ECE0");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle decorative terracotta top bar
  ctx.fillStyle = "#B84323";
  ctx.fillRect(0, 0, size, 16);

  // Inner editorial card
  const cardX = 72;
  const cardY = 86;
  const cardW = size - 144;
  const cardH = size - 172;
  ctx.save();
  ctx.shadowColor = "rgba(27, 25, 23, 0.10)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 14;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.strokeStyle = "#E6DDD1";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Top accent inside card
  drawRoundedRect(ctx, cardX + 2, cardY + 2, cardW - 4, 12, 6);
  ctx.fillStyle = "#175C41";
  ctx.fill();

  const left = cardX + 64;
  const innerW = cardW - 128;

  // Brand mark
  drawRoundedRect(ctx, left, cardY + 58, 66, 66, 18);
  ctx.fillStyle = "#1B1917";
  ctx.fill();
  ctx.fillStyle = "#FAF6F0";
  ctx.font = '800 28px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillText("BK", left + 33, cardY + 92);

  // Brand text
  ctx.textAlign = "left";
  ctx.fillStyle = "#1B1917";
  ctx.font = '700 30px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText("BolKeKaro", left + 86, cardY + 79);
  ctx.fillStyle = "#6B625A";
  ctx.font = '500 20px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText("Resolution 05 · Stop Procrastinating", left + 86, cardY + 111);

  // Status pill (right)
  const pillLabel = "2-MIN WIN";
  ctx.font = '700 20px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  const pillW = ctx.measureText(pillLabel).width + 44;
  const pillX = cardX + cardW - 64 - pillW;
  drawRoundedRect(ctx, pillX, cardY + 69, pillW, 46, 23);
  ctx.fillStyle = "#E3F2EB";
  ctx.fill();
  ctx.fillStyle = "#175C41";
  ctx.textAlign = "center";
  ctx.fillText(pillLabel, pillX + pillW / 2, cardY + 93);

  // Headline
  ctx.textAlign = "left";
  ctx.fillStyle = "#B84323";
  ctx.font = '700 22px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText("EXCUSE UNBLOCKED", left, cardY + 214);

  ctx.fillStyle = "#1B1917";
  ctx.font = '600 72px Georgia, "Times New Roman", serif';
  ctx.fillText("I did it.", left, cardY + 286);

  // Micro-step quote box
  const boxY = cardY + 356;
  const boxH = 248;
  drawRoundedRect(ctx, left, boxY, innerW, boxH, 22);
  ctx.fillStyle = "#FAF6F0";
  ctx.fill();
  ctx.strokeStyle = "#E6DDD1";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Left vertical bar inside quote box
  drawRoundedRect(ctx, left + 22, boxY + 28, 7, boxH - 56, 3.5);
  ctx.fillStyle = "#B84323";
  ctx.fill();

  ctx.fillStyle = "#6B625A";
  ctx.font = '700 18px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(`FIRST STEP · ${input.languageLabel.toUpperCase()}`, left + 52, boxY + 46);

  ctx.fillStyle = "#1B1917";
  ctx.font = '600 34px Georgia, "Noto Sans Devanagari", "Noto Sans Tamil", serif';
  const stepLines = wrapText(ctx, input.microStep, innerW - 88, 3);
  stepLines.forEach((line, idx) => {
    ctx.fillText(line, left + 52, boxY + 104 + idx * 48);
  });

  // Stats row
  const statsY = boxY + boxH + 54;
  const colW = (innerW - 24) / 2;

  // Streak tile
  drawRoundedRect(ctx, left, statsY, colW, 118, 18);
  ctx.fillStyle = "#E3F2EB";
  ctx.fill();
  ctx.fillStyle = "#175C41";
  ctx.font = '700 46px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(`${Math.max(1, input.streakDays)}d`, left + 28, statsY + 48);
  ctx.fillStyle = "#175C41";
  ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText("Active daily streak", left + 28, statsY + 90);

  // Total wins tile
  drawRoundedRect(ctx, left + colW + 24, statsY, colW, 118, 18);
  ctx.fillStyle = "#FCEEE9";
  ctx.fill();
  ctx.fillStyle = "#B84323";
  ctx.font = '700 46px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(`#${Math.max(1, input.totalWins)}`, left + colW + 52, statsY + 48);
  ctx.fillStyle = "#9E371B";
  ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText("2-minute wins logged", left + colW + 52, statsY + 90);

  // Footer
  ctx.strokeStyle = "#E6DDD1";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, cardY + cardH - 96);
  ctx.lineTo(cardX + cardW - 64, cardY + cardH - 96);
  ctx.stroke();

  const sourceLabel =
    input.source === "live"
      ? "Live Sarvam AI"
      : input.source === "cache"
        ? "Cached Sarvam AI"
        : "Demo Sample Mode";
  ctx.fillStyle = "#554D46";
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = "left";
  ctx.fillText(`${input.excuseTitle.slice(0, 38)} · ${sourceLabel}`, left, cardY + cardH - 52);

  ctx.fillStyle = "#1B1917";
  ctx.font = '700 22px "JetBrains Mono", ui-monospace, monospace';
  ctx.textAlign = "right";
  ctx.fillText("bolkekaro.vercel.app", cardX + cardW - 64, cardY + cardH - 52);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

export function downloadWinCard(blob: Blob, filename = "bolkekaro-win.png"): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Preserves Safari/WebKit user activation by constructing ClipboardItem with a
 * Blob Promise synchronously inside the click handler.
 */
export async function copyWinCardPromiseToClipboard(
  blobFactory: () => Promise<Blob | null>
): Promise<boolean> {
  if (
    typeof navigator === "undefined" ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== "function" ||
    typeof ClipboardItem === "undefined"
  ) {
    return false;
  }
  try {
    const item = new ClipboardItem({
      "image/png": blobFactory().then((blob) => {
        if (!blob) throw new Error("Could not render Win Card PNG.");
        return blob;
      }),
    });
    await navigator.clipboard.write([item]);
    return true;
  } catch {
    return false;
  }
}

export async function copyWinCardToClipboard(blob: Blob): Promise<boolean> {
  return copyWinCardPromiseToClipboard(async () => blob);
}
