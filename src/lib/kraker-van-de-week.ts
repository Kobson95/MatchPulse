import {
  filterByReeks,
  pickField,
  REEKSEN,
  toNumber,
  verrijkWedstrijdenMetSpeeldag,
} from "./sheets";

export interface KrakerVanDeWeek {
  reeks: string;
  thuis: string;
  uit: string;
  thuisPositie: number | null;
  uitPositie: number | null;
  thuisPunten: number | null;
  uitPunten: number | null;
  datum: string;
  speeldag: number;
  gespeeld: boolean;
  uitslag: string | null;
  tag: string;
  miniZin: string;
}

function normaalTeamNaam(naam: string): string {
  return String(naam || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function bepaalMiniZin(posA: number | null, posB: number | null): {
  tag: string;
  miniZin: string;
} {
  const paar = [posA, posB].filter((p): p is number => typeof p === "number" && p > 0).sort((a, b) => a - b);

  if (paar.length === 2) {
    const [a, b] = paar;
    if (a === 1 && b === 2) {
      return {
        tag: "Topper #1 vs #2",
        miniZin: "De rechtstreekse strijd om de koppositie ligt op tafel.",
      };
    }
    if (a === 1 && b === 3) {
      return {
        tag: "Leider tegen #3",
        miniZin: "De koploper krijgt een serieuze test van de nummer drie.",
      };
    }
    if (a === 2 && b === 3) {
      return {
        tag: "Subtop-kraker #2 vs #3",
        miniZin: "Bovenin wordt geen centimeter cadeau gedaan dit weekend.",
      };
    }
    if (a <= 3 || b <= 3) {
      return {
        tag: "Bovenin de stand",
        miniZin: "Een duel met directe gevolgen voor het klassement.",
      };
    }
  }

  return {
    tag: "Affiche van de week",
    miniZin: "Vuurwerk langs de lijn — deze wil je niet missen.",
  };
}

export function vindAutomatischeKraker(
  ploegenRecords: Record<string, string>[],
  wedstrijdenRecords: Record<string, string>[]
): KrakerVanDeWeek | null {
  if (!Array.isArray(wedstrijdenRecords) || wedstrijdenRecords.length === 0) {
    return null;
  }

  const reeksenUitData = Array.from(
    new Set([
      ...REEKSEN,
      ...wedstrijdenRecords
        .map((r) => pickField(r, ["reeks", "divisie", "competitie"], "").trim())
        .filter(Boolean),
    ])
  );

  const kandidaten: {
    prioriteit: number;
    kraker: KrakerVanDeWeek;
  }[] = [];

  for (const reeks of reeksenUitData) {
    const geklasseerd = filterByReeks(ploegenRecords, reeks, "ploegen");
    const topPosities = new Map<string, { positie: number; punten: number }>();

    geklasseerd.forEach((rij, index) => {
      const naam = normaalTeamNaam(pickField(rij, ["ploeg", "team", "naam"], ""));
      const punten = toNumber(pickField(rij, ["punten", "ptn", "pts"], "0"), 0);
      if (naam) {
        topPosities.set(naam, { positie: index + 1, punten });
      }
    });

    const reeksWedstrijdenRaw = wedstrijdenRecords.filter((r) => {
      const rowReeks = pickField(r, ["reeks", "divisie", "competitie"], "")
        .trim()
        .toLowerCase();
      return rowReeks === reeks.toLowerCase();
    });

    const verrijkt = verrijkWedstrijdenMetSpeeldag(reeksWedstrijdenRaw);

    for (const w of verrijkt) {
      const infoThuis = topPosities.get(normaalTeamNaam(w.thuis));
      const infoUit = topPosities.get(normaalTeamNaam(w.uit));

      const posThuis = infoThuis?.positie ?? null;
      const posUit = infoUit?.positie ?? null;

      const isTop3Duels =
        posThuis !== null &&
        posUit !== null &&
        posThuis >= 1 &&
        posThuis <= 3 &&
        posUit >= 1 &&
        posUit <= 3 &&
        posThuis !== posUit;

      const isMinimaalEenTop3 =
        (posThuis !== null && posThuis >= 1 && posThuis <= 3) ||
        (posUit !== null && posUit >= 1 && posUit <= 3);

      // Prioriteit:
      // 1 = Nog niet gespeelde top-3 clash
      // 2 = Reeds gespeelde top-3 clash
      // 3 = Nog niet gespeelde wedstrijd met minstens één top-3 ploeg
      // 4 = Overige wedstrijd als fallback
      let prioriteit = 4;
      if (isTop3Duels && !w.gespeeld) prioriteit = 1;
      else if (isTop3Duels && w.gespeeld) prioriteit = 2;
      else if (isMinimaalEenTop3 && !w.gespeeld) prioriteit = 3;
      else if (isMinimaalEenTop3 && w.gespeeld) prioriteit = 4;
      else prioriteit = 5;

      const { tag, miniZin } = bepaalMiniZin(posThuis, posUit);
      const uitslag =
        w.gespeeld && w.goalsThuis !== null && w.goalsUit !== null
          ? `${w.goalsThuis} - ${w.goalsUit}`
          : null;

      kandidaten.push({
        prioriteit,
        kraker: {
          reeks: w.reeks || reeks,
          thuis: w.thuis,
          uit: w.uit,
          thuisPositie: posThuis,
          uitPositie: posUit,
          thuisPunten: infoThuis?.punten ?? null,
          uitPunten: infoUit?.punten ?? null,
          datum: w.datum,
          speeldag: w.speeldag,
          gespeeld: w.gespeeld,
          uitslag,
          tag,
          miniZin,
        },
      });
    }
  }

  if (kandidaten.length === 0) return null;

  kandidaten.sort((a, b) => {
    if (a.prioriteit !== b.prioriteit) return a.prioriteit - b.prioriteit;
    const sdA = a.kraker.speeldag > 0 ? a.kraker.speeldag : 999;
    const sdB = b.kraker.speeldag > 0 ? b.kraker.speeldag : 999;
    return sdA - sdB;
  });

  return kandidaten[0].kraker;
}
