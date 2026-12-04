"use client";
// Maquette 3D du bâtiment (CSS 3D, sans bibliothèque) : un bloc par niveau, coloré selon le verdict 2030 de l'EFA qui l'occupe.
// Glisser pour tourner ; survoler un niveau ou la légende pour lire l'EFA. Mouvement automatique coupé si l'utilisateur a
// demandé moins d'animations. La légende (liens) porte toute l'information : la scène elle-même est décorative.
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { BuildingModel, BuildingSegment } from "./building-model";
import styles from "./Building3D.module.css";

type Props = {
  model: BuildingModel;
  selectedEfaId?: string | null;
  /** Page vers laquelle mènent les liens de la légende (?efa=…) ; sans valeur, pas de lien. */
  linkBase?: string;
  caption?: string;
  compact?: boolean;
};

const W = 184; // largeur de façade (px)
const D = 124; // profondeur
const fmt = (n: number) => Math.round(n).toLocaleString("fr-FR");

export function Building3D({ model, selectedEfaId = null, linkBase, caption, compact = false }: Props) {
  const levelH = Math.max(20, Math.min(36, Math.floor(200 / model.levels.length)));
  const [angle, setAngle] = useState(-32);
  const [tilt, setTilt] = useState(-22);
  const [hover, setHover] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number; a: number; t: number } | null>(null);
  const userMoved = useRef(false);

  // Léger balancement tant que personne n'a tourné la maquette.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      if (!userMoved.current) setAngle(-32 + 14 * Math.sin((now - start) / 2600));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  // Survol : les autres EFA s'estompent. Sans survol, l'EFA affichée par les pages est seulement surlignée dans la légende.
  const focus = hover ?? model.segments.find((s) => s.efaId === selectedEfaId)?.key ?? null;
  const height = model.levels.length * levelH;

  const onDown = (e: React.PointerEvent) => {
    userMoved.current = true;
    drag.current = { x: e.clientX, y: e.clientY, a: angle, t: tilt };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    setAngle(drag.current.a + (e.clientX - drag.current.x) * 0.5);
    setTilt(Math.max(-50, Math.min(-6, drag.current.t - (e.clientY - drag.current.y) * 0.25)));
  };
  const onUp = () => { drag.current = null; };

  return (
    <figure className={`${styles.figure} ${compact ? styles.compact : ""}`} data-testid="building-3d">
      <div className={styles.stage} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        aria-hidden="true" style={{ "--stage-h": `${height + 170}px` } as CSSProperties}>
        <div className={styles.rig} style={{ transform: `translateY(${height / 2 - 10}px) rotateX(${tilt}deg) rotateY(${angle}deg)` }}>
          <div className={styles.ground} style={{ width: W * 2.1, height: D * 2.1 }} />
          {model.levels.map((seg, i) => {
            const s = model.segments[seg];
            const top = i === model.levels.length - 1;
            const dim = hover !== null && s.key !== hover;
            return (
              <Level key={i} y={-(i + 0.5) * levelH} h={levelH} tone={s.tone} top={top} dim={dim}
                firstOfSegment={i === 0 || model.levels[i - 1] !== seg}
                onEnter={() => setHover(s.key)} onLeave={() => setHover(null)} />
            );
          })}
          <RoofUnit y={-height} />
        </div>
      </div>
      <figcaption className={styles.caption}>
        {caption && <p className={styles.title}>{caption}</p>}
        <ul className={styles.legend}>
          {model.segments.map((s) => (
            <li key={s.key} onMouseEnter={() => setHover(s.key)} onMouseLeave={() => setHover(null)}
              className={s.key === focus ? styles.legendOn : ""}>
              <span className={`${styles.swatch} ${styles[`tone_${s.tone}`]}`} aria-hidden="true" />
              <SegmentText s={s} linkBase={linkBase} onFocus={() => setHover(s.key)} onBlur={() => setHover(null)} />
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}

function SegmentText({ s, linkBase, onFocus, onBlur }: { s: BuildingSegment; linkBase?: string; onFocus: () => void; onBlur: () => void }) {
  const text = (
    <>
      <span className={styles.legendLabel}>{s.label}</span>
      <span className={styles.legendSub}>{s.statusLabel} · {fmt(s.surfaceM2)} m²{s.kwhPerM2 !== null ? ` · ${fmt(s.kwhPerM2)} kWh/m² brut` : ""}</span>
    </>
  );
  if (!linkBase || !s.efaId) return <span className={styles.legendText}>{text}</span>;
  return (
    <Link href={`${linkBase}?efa=${encodeURIComponent(s.efaId)}`} className={styles.legendText} onFocus={onFocus} onBlur={onBlur}>
      {text}
    </Link>
  );
}

type LevelProps = { y: number; h: number; tone: string; top: boolean; dim: boolean; firstOfSegment: boolean; onEnter: () => void; onLeave: () => void };

function Level({ y, h, tone, top, dim, firstOfSegment, onEnter, onLeave }: LevelProps) {
  const cls = `${styles.face} ${styles[`tone_${tone}`]} ${dim ? styles.dim : ""}`;
  const at = (extra: string, w: number, hh: number): CSSProperties => ({ width: w, height: hh, transform: `translate(-50%, -50%) translateY(${y}px) ${extra}` });
  return (
    <div className={styles.level} onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <div className={`${cls} ${styles.front} ${firstOfSegment ? styles.slab : ""}`} style={at(`translateZ(${D / 2}px)`, W, h)} />
      <div className={`${cls} ${styles.back}`} style={at(`rotateY(180deg) translateZ(${D / 2}px)`, W, h)} />
      <div className={`${cls} ${styles.side} ${firstOfSegment ? styles.slab : ""}`} style={at(`rotateY(90deg) translateZ(${W / 2}px)`, D, h)} />
      <div className={`${cls} ${styles.side}`} style={at(`rotateY(-90deg) translateZ(${W / 2}px)`, D, h)} />
      {top && <div className={`${cls} ${styles.roof}`} style={at(`rotateX(90deg) translateZ(${h / 2}px)`, W, D)} />}
    </div>
  );
}

/** Centrale de traitement d'air sur le toit (clin d'œil aux systèmes techniques suivis par le BACS). */
function RoofUnit({ y }: { y: number }) {
  const w = 38, d = 26, h = 12;
  const at = (extra: string, ww: number, hh: number): CSSProperties => ({ width: ww, height: hh, transform: `translate(-50%, -50%) translateY(${y - h / 2}px) translateX(-30px) ${extra}` });
  return (
    <div className={styles.level}>
      <div className={`${styles.face} ${styles.unit}`} style={at(`translateZ(${d / 2}px)`, w, h)} />
      <div className={`${styles.face} ${styles.unit} ${styles.side}`} style={at(`rotateY(90deg) translateZ(${w / 2}px)`, d, h)} />
      <div className={`${styles.face} ${styles.unit} ${styles.side}`} style={at(`rotateY(-90deg) translateZ(${w / 2}px)`, d, h)} />
      <div className={`${styles.face} ${styles.unit}`} style={at(`rotateY(180deg) translateZ(${d / 2}px)`, w, h)} />
      <div className={`${styles.face} ${styles.unitTop}`} style={at(`rotateX(90deg) translateZ(${h / 2}px)`, w, d)} />
    </div>
  );
}
