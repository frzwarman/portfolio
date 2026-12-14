import { describe, expect, it } from "vitest";
import { TAKAR_ORDER, lineTotal, orderTotal, rupiah } from "./order";

describe("rupiah", () => {
  it("uses a dot as the thousands separator and no decimals", () => {
    expect(rupiah(101000)).toBe("Rp101.000");
    expect(rupiah(6000)).toBe("Rp6.000");
    expect(rupiah(1234567)).toBe("Rp1.234.567");
  });

  it("gives Rp0 for zero, negative and non-finite input", () => {
    expect(rupiah(0)).toBe("Rp0");
    expect(rupiah(-5)).toBe("Rp0");
    expect(rupiah(NaN)).toBe("Rp0");
    expect(rupiah(Infinity)).toBe("Rp0");
  });
});

describe("the Takar order", () => {
  it("is the brief's order, in its order", () => {
    expect(TAKAR_ORDER.map((l) => [l.id, l.name, l.qty, l.price])).toEqual([
      ["l1", "Ayam bakar madu", 2, 32000],
      ["l2", "Nasi goreng kampung", 1, 25000],
      ["l3", "Es teh manis", 2, 6000],
    ]);
  });

  it("adds up", () => {
    expect(lineTotal(TAKAR_ORDER[0])).toBe(64000);
    expect(orderTotal(TAKAR_ORDER)).toBe(101000);
    expect(rupiah(orderTotal(TAKAR_ORDER))).toBe("Rp101.000");
  });
});
