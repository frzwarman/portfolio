"use client";

import dynamic from "next/dynamic";
import { useId, useState } from "react";
import { Spare } from "@/components/site/Spare";
import s from "./lab.module.css";

const ModelCanvas = dynamic(() => import("@/paper-gl/ModelCanvas"), { ssr: false });

/** SiteOS's banner as a Blender model: one range scrubs its fold from flat to folded and back. */
export function Fold() {
  const [p, setP] = useState(0.4);
  const [state, setState] = useState<"loading" | "gl" | "flat">("loading");
  const id = useId();

  return (
    <div className={s.fold}>
      <div className={s.foldStage}>
        {state !== "flat" && (
          <Spare onFail={() => setState("flat")}>
            <ModelCanvas src="/models/siteos.glb" progress={p} onState={setState} />
          </Spare>
        )}
      </div>
      <p className={s.sr}>
        A printed shop banner lying on the counter: Kopi Sudut, Coffee, but slower, specialty coffee, Bogor, since 2019. It folds once along the crease below
        the lettering.
      </p>
      {state === "flat" ? (
        <p className={s.line}>This browser cannot draw the banner in 3D, so there is nothing to fold here.</p>
      ) : (
        <div className={s.scrub}>
          <label className={s.label} htmlFor={id}>
            Fold <output htmlFor={id} aria-live="off">p {p.toFixed(2)}</output>
          </label>
          <input
            id={id}
            className={s.range}
            type="range"
            min={0}
            max={1000}
            step={5}
            value={Math.round(p * 1000)}
            aria-valuetext={`${Math.round(p * 100)} percent folded`}
            onChange={(e) => setP(Number(e.currentTarget.value) / 1000)}
          />
        </div>
      )}
    </div>
  );
}
