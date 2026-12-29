import { createElement as h, useEffect, useState } from "react";
import { serviceImage } from "../lib/images";

const url = (asset: unknown): string => {
  const a = asset as string | { uri?: string; default?: string };
  return typeof a === "string" ? a : a?.uri ?? a?.default ?? "";
};

const clip = url(require("../../assets/video/hero.mp4"));
const poster = url(serviceImage("deep-cleaning"));

const CSS = `
.hv-card{position:absolute;left:54%;margin-left:-150px;bottom:56px;width:300px;height:200px;border:6px solid #fff;background:#000;cursor:pointer;padding:0;box-shadow:0 12px 30px rgba(11,31,91,.25);z-index:3}
.hv-card video{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
.hv-play{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;border:4px solid #fff;background:#C9892B;display:flex;align-items:center;justify-content:center;transition:transform .2s}
.hv-card:hover .hv-play,.hv-card:focus-visible .hv-play{transform:scale(1.1)}
.hv-play:after{content:"";margin-left:4px;border-left:18px solid #fff;border-top:11px solid transparent;border-bottom:11px solid transparent}
.hv-back{position:fixed;inset:0;z-index:1000;background:rgba(7,18,52,.86);display:flex;align-items:center;justify-content:center;padding:24px}
.hv-back video{max-width:min(960px,100%);max-height:100%;background:#000}
.hv-x{position:absolute;top:16px;right:20px;width:44px;height:44px;border:0;border-radius:50%;background:#fff;font-size:26px;cursor:pointer}
`;

/** A card with a play button, straddling the hero text and photo. It opens the clip full screen. */
export function HeroVideo() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return h(
    "div",
    null,
    h("style", null, CSS),
    h(
      "button",
      { type: "button", className: "hv-card", "aria-label": "Play video", onClick: () => setOpen(true) },
      h("video", { src: clip, poster, muted: true, loop: true, playsInline: true, autoPlay: true, preload: "metadata" }),
      h("span", { className: "hv-play" }),
    ),
    open
      ? h(
          "div",
          { className: "hv-back", role: "dialog", "aria-modal": true, onClick: () => setOpen(false) },
          h("video", { src: clip, poster, controls: true, autoPlay: true, playsInline: true, onClick: (e: { stopPropagation: () => void }) => e.stopPropagation() }),
          h("button", { type: "button", className: "hv-x", "aria-label": "Close video", onClick: () => setOpen(false) }, "×"),
        )
      : null,
  );
}
