import { createElement as h, useRef, useState } from "react";

const url = (asset: unknown): string => {
  const a = asset as string | { uri?: string; default?: string };
  return typeof a === "string" ? a : a?.uri ?? a?.default ?? "";
};

const CSS = `
.ba{position:relative;width:100%;overflow:hidden;user-select:none;touch-action:pan-y;cursor:ew-resize;background:#000}
.ba img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;-webkit-user-drag:none}
.ba-top{position:absolute;inset:0;overflow:hidden;will-change:clip-path}
.ba-bar{position:absolute;top:0;bottom:0;width:4px;margin-left:-2px;background:#fff;box-shadow:0 0 12px rgba(0,0,0,.35);pointer-events:none}
.ba-knob{position:absolute;top:50%;left:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;background:#C9892B;border:4px solid #fff;display:flex;align-items:center;justify-content:center;color:#fff;font:700 18px/1 sans-serif;letter-spacing:-2px}
.ba-tag{position:absolute;top:16px;padding:6px 14px;border-radius:999px;background:rgba(7,16,46,.78);color:#fff;font:600 13px/1 sans-serif;pointer-events:none}
`;

/**
 * Move the mouse (or a finger) from right to left and the clean "after" photo takes over from the
 * "before" photo; move back to the right and the "before" photo returns.
 */
export function BeforeAfter({ before, after, height, labels }: { before: number; after: number; height: number; labels: { before: string; after: string } }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(50); // percent of the width where the shutter edge is
  const move = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (r) setPos(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)));
  };
  return h(
    "div",
    {
      ref: box,
      className: "ba",
      role: "img",
      "aria-label": `${labels.before} / ${labels.after}`,
      style: { height },
      onMouseMove: (e: { clientX: number }) => move(e.clientX),
      onTouchMove: (e: { touches: { clientX: number }[] }) => e.touches[0] && move(e.touches[0].clientX),
    },
    h("style", null, CSS),
    // "After" (clean) sits underneath; "before" (dirty) is cut away from the left as you move left.
    h("img", { src: url(after), alt: "" }),
    h("div", { className: "ba-top", style: { clipPath: `inset(0 ${100 - pos}% 0 0)` } }, h("img", { src: url(before), alt: "" })),
    h("div", { className: "ba-bar", style: { left: `${pos}%` } }, h("div", { className: "ba-knob" }, "‹›")),
    h("span", { className: "ba-tag", style: { left: 16 } }, labels.before),
    h("span", { className: "ba-tag", style: { right: 16 } }, labels.after),
  );
}
