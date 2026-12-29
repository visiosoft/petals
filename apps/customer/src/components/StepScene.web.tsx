import { createElement as h, useEffect, useState } from "react";
import { Pressable } from "react-native";
import { T, useTheme } from "@petals/mobile";
import { serviceImage, siteRoom, siteTeam } from "../lib/images";
import { useT } from "../lib/i18n";

const url = (asset: unknown): string => {
  const a = asset as string | { uri?: string; default?: string };
  return typeof a === "string" ? a : a?.uri ?? a?.default ?? "";
};

const door = url(require("../../assets/video/door.mp4"));
const mop = url(require("../../assets/video/mop.mp4"));

const CSS = `
.ps-fill{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ps-wash{position:absolute;inset:0;background:linear-gradient(rgba(233,238,249,.88),rgba(233,238,249,.76) 60%,rgba(233,238,249,.6))}
.ps-beam{position:absolute;top:-10%;bottom:-10%;width:110px;left:-150px;transform:skewX(-12deg);background:linear-gradient(90deg,transparent,rgba(255,246,214,.9),transparent);mix-blend-mode:screen;animation:ps-beam 11s ease-in-out infinite}
.ps-spark{position:absolute;border-radius:50%;opacity:0;background:radial-gradient(circle,#fff 0 12%,rgba(255,214,120,.95) 28%,transparent 70%);animation:ps-spark ease-in-out infinite}
@keyframes ps-beam{0%,65%{left:-150px;opacity:0}70%,95%{opacity:.8}100%{left:100%;opacity:0}}
@keyframes ps-spark{0%,100%{opacity:0;transform:translateY(8px) scale(.3)}50%{opacity:1;transform:translateY(-14px) scale(1)}}
@media(prefers-reduced-motion:reduce){.ps-beam,.ps-spark{display:none}}
`;

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Real pictures and clips behind a booking step, with a light sweep and sparkles. */
export function StepScene({ step }: { step: number }) {
  const clip = step === 1 ? door : step === 2 ? mop : null;
  const photo = url(step === 1 ? siteRoom : step === 2 ? serviceImage("deep-cleaning") : step === 3 ? serviceImage("move-in-out") : siteTeam);
  return h(
    "div",
    { "aria-hidden": true, style: { position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" } },
    h("style", null, CSS),
    clip
      ? h("video", { key: clip, className: "ps-fill", src: clip, poster: photo, muted: true, playsInline: true, loop: step === 2, autoPlay: !still() })
      : h("img", { key: photo, className: "ps-fill", src: photo, alt: "" }),
    h("div", { className: "ps-wash" }),
    h("div", { className: "ps-beam" }),
    Array.from({ length: 16 }, (_, i) =>
      h("i", {
        key: i,
        className: "ps-spark",
        style: { left: `${(i * 53 + 7) % 96}%`, top: `${(i * 37 + 11) % 88}%`, width: 8 + ((i * 5) % 14), height: 8 + ((i * 5) % 14), animationDuration: `${2.6 + (i % 5) * 0.6}s`, animationDelay: `${-i * 0.47}s` },
      }),
    ),
  );
}

let muted = false;

/** The swish of a mop, made in the browser while the mopping clip is showing. Can be switched off. */
export function SoundButton() {
  const theme = useTheme();
  const { t } = useT();
  const [off, setOff] = useState(muted);
  useEffect(() => {
    if (off) return;
    const audio = new AudioContext();
    const swish = () => {
      void audio.resume();
      if (audio.state !== "running" || document.hidden) return;
      const len = 1.4;
      const buf = audio.createBuffer(1, audio.sampleRate * len, audio.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / data.length) ** 2;
      const src = audio.createBufferSource();
      const filter = audio.createBiquadFilter();
      const gain = audio.createGain();
      src.buffer = buf;
      filter.type = "bandpass";
      filter.Q.value = 0.8;
      filter.frequency.setValueAtTime(900, audio.currentTime);
      filter.frequency.linearRampToValueAtTime(2600, audio.currentTime + len);
      gain.gain.value = 0.1;
      src.connect(filter).connect(gain).connect(audio.destination);
      src.start();
    };
    swish();
    const id = setInterval(swish, 3000);
    return () => {
      clearInterval(id);
      void audio.close();
    };
  }, [off]);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: !off }}
      onPress={() => setOff((muted = !off))}
      style={{ borderWidth: 1.5, borderColor: theme.border, backgroundColor: theme.surface, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}
    >
      <T variant="caption" style={{ fontWeight: "700" }}>{t(off ? "book.soundOff" : "book.soundOn")}</T>
    </Pressable>
  );
}
