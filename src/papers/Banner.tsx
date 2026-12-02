import p from "./papers.module.css";

/** SiteOS's paper: the shop's printed banner, on HVS white, folded once below the lettering. */
export function Banner({ decorative = false }: { decorative?: boolean }) {
  return (
    <div className={`${p.sheet} ${p.banner}`} aria-hidden={decorative || undefined}>
      <div className={p.creaseH} />
      <div>
        <p className={`${p.printTitle} ${p.bannerTitle}`}>Kopi Sudut</p>
        <p className={p.tagline}>Coffee, but slower</p>
      </div>
      <p className={p.print}>Specialty coffee · Bogor · since 2019</p>
    </div>
  );
}
