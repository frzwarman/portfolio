import p from "./papers.module.css";

/** Pixy's paper: the photo lab's order envelope (CUCI CETAK), film looks ticked by hand, prints peeking out. */
const looks = ["Analog Gold", "Faded Print", "Disposable", "Washed 90s", "Cinema Gold"] as const;
const ticked = "Analog Gold";

/** A ballpoint tick, drawn past the box the way a hand does it. */
function Tick() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M3.5 13.2c1.6 1.1 3.2 2.7 4.6 5 2.4-5.6 6.4-10.6 12.4-15.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Envelope({ decorative = false }: { decorative?: boolean }) {
  return (
    <div className={p.envelope} aria-hidden={decorative || undefined}>
      <div className={p.prints}>
        <span />
        <span />
        <span />
      </div>
      <div className={`${p.sheet} ${p.env}`}>
        <div className={p.flap} />
        <div className={p.head}>
          <span className={p.printTitle}>Cuci Cetak</span>
          <span className={p.no}>2291</span>
        </div>
        <div className={p.field}>
          <span className={p.print}>Nama</span>
          <span className={`${p.hand} ${p.handS}`}>Fariz</span>
        </div>
        <p className={p.print}>Hasil warna</p>
        <div className={p.ticks}>
          {looks.map((look) => (
            <span key={look} className={`${p.tick} ${p.print}`}>
              <i>{look === ticked && <Tick />}</i>
              {look === ticked && <span className="sr-only">Ticked: </span>}
              {look}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
