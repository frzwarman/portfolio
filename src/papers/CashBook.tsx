import p from "./papers.module.css";

/** Arus's paper: a page of the family cash book (BUKU KAS), filled in by hand. */
const rows = [
  { date: "1/11", what: "Gaji", masuk: "6.500.000", keluar: "", saldo: "6.500.000" },
  { date: "2/11", what: "Belanja pasar", masuk: "", keluar: "185.000", saldo: "6.315.000" },
  { date: "3/11", what: "Token listrik", masuk: "", keluar: "200.000", saldo: "6.115.000" },
  { date: "5/11", what: "Uang sekolah", masuk: "", keluar: "450.000", saldo: "5.665.000" },
  { date: "7/11", what: "Jual kue", masuk: "120.000", keluar: "", saldo: "5.785.000" },
  { date: "8/11", what: "Bensin", masuk: "", keluar: "50.000", saldo: "5.735.000" },
] as const;

const blankRows = 3;

function Amount({ value }: { value: string }) {
  return <td className={p.amt}>{value && <span className={`${p.hand} ${p.handS}`}>{value}</span>}</td>;
}

export function CashBook({ decorative = false }: { decorative?: boolean }) {
  return (
    <div className={`${p.sheet} ${p.book}`} aria-hidden={decorative || undefined}>
      <div className={p.bookHead}>
        <span className={p.printTitle}>Buku Kas</span>
        <span className={p.print}>
          Bulan<span className={`${p.hand} ${p.month}`}>November</span>
        </span>
      </div>
      <table className={p.ledger}>
        <colgroup>
          <col className={p.colDate} />
          <col className={p.colDesc} />
          <col className={p.colAmt} />
          <col className={p.colAmt} />
          <col className={p.colAmt} />
        </colgroup>
        <thead>
          <tr>
            <th>Tanggal</th>
            <th>Keterangan</th>
            <th>Masuk</th>
            <th>Keluar</th>
            <th>Saldo</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.date}>
              <td><span className={`${p.hand} ${p.handS}`}>{row.date}</span></td>
              <td><span className={p.hand}>{row.what}</span></td>
              <Amount value={row.masuk} />
              <Amount value={row.keluar} />
              <Amount value={row.saldo} />
            </tr>
          ))}
          {Array.from({ length: blankRows }, (_, i) => (
            <tr key={`blank-${i}`}>
              <td />
              <td />
              <td />
              <td />
              <td />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
