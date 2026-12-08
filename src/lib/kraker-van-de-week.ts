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

function bepaalMiniZin(
  posA: number | null,
  posB: number | null,
  isKomendeSpeeldag: boolean
): {
  tag: string;
  miniZin: string;
} {
  const paar = [posA, posB]
    .filter((p): p is number => typeof p === "number" && p > 0)
    .sort((a, b) => a - b);

  if (paar.length === 2) {
    const [a, b] = paar;
    if (a === 1 && b === 2) {
      return {
        tag: "Topper #1 vs #2",
        miniZin: isKomendeSpeeldag
          ? "De rechtstreekse strijd om de koppositie staat op het programma."
          : "De rechtstreekse strijd om de koppositie ligt op tafel.",
      };
    }
    if (a === 1 && b === 3) {
      return {
        tag: "Leider tegen #3",
        miniZin: isKomendeSpeeldag
          ? "De koploper krijgt komende speeldag een serieuze test van de nummer drie."
          : "De koploper kreeg een serieuze test van de nummer drie.",
      };
    }
    if (a === 2 && b === 3) {
      return {
        tag: "Subtop-kraker #2 vs #3",
        miniZin: "Bovenin wordt geen centimeter cadeau gedaan.",
      };
    }
    if (a <= 3 || b <= 3) {
      return {
        tag: "Bovenin de stand",
        miniZin: isKomendeSpeeldag
          ? "Een affiche van de komende speeldag met directe gevolgen bovenin."
          : "Een duel met directe gevolgen voor het klassement.",
      };
    }
  }

  return {
    tag: isKomendeSpeeldag ? "Komende speeldag" : "Affiche van de week",
    miniZin: isKomendeSpeeldag
      ? "Een mooie afspraak op de eerstvolgende speeldag."
      : "Vuurwerk langs de lijn — deze wil je niet missen.",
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
    speeldag: number;
    kraker: KrakerVanDeWeek;
  }[] = [];

  for (const reeks of reeksenUitData) {
    const geklasseerd = filterByReeks(ploegenRecords, reeks, "ploegen");
    const standInfo = new Map<string, { positie: number; punten: number }>();

    geklasseerd.forEach((rij, index) => {
      const naam = normaalTeamNaam(pickField(rij, ["ploeg", "team", "naam"], ""));
      const punten = toNumber(pickField(rij, ["punten", "ptn", "pts"], "0"), 0);
      if (naam) {
        standInfo.set(naam, { positie: index + 1, punten });
      }
    });

    const reeksWedstrijdenRaw = wedstrijdenRecords.filter((r) => {
      const rowReeks = pickField(r, ["reeks", "divisie", "competitie"], "")
        .trim()
        .toLowerCase();
      return rowReeks === reeks.toLowerCase();
    });

    const verrijkt = verrijkWedstrijdenMetSpeeldag(reeksWedstrijdenRaw);

    // Bepaal de eerstvolgende nog te spelen speeldag binnen deze reeks
    const komendeWedstrijden = verrijkt.filter((w) => !w.gespeeld);
    const komendeSpeeldagen = komendeWedstrijden
      .map((w) => w.speeldag)
      .filter((sd) => sd > 0);
    const eerstvolgendeSpeeldag =
      komendeSpeeldagen.length > 0 ? Math.min(...komendeSpeeldagen) : null;

    for (const w of verrijkt) {
      const infoThuis = standInfo.get(normaalTeamNaam(w.thuis));
      const infoUit = standInfo.get(normaalTeamNaam(w.uit));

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

      const isEerstvolgendeSpeeldag =
        !w.gespeeld &&
        eerstvolgendeSpeeldag !== null &&
        w.speeldag === eerstvolgendeSpeeldag;

      // Prioriteit:
      // 1 = Nog niet gespeelde top-3 clash op de eerstvolgende speeldag van de reeks
      // 2 = Nog niet gespeelde match met minstens 1 top-3 ploeg op de eerstvolgende speeldag
      // 3 = Overige nog niet gespeelde match op de eerstvolgende speeldag
      // 4 = Overige nog niet gespeelde match (bijv. zonder speeldagnummer)
      // 5 = Fallback: reeds gespeelde wedstrijd als er nergens meer een komende match is
      let prioriteit = 5;
      if (isEerstvolgendeSpeeldag && isTop3Duels) prioriteit = 1;
      else if (isEerstvolgendeSpeeldag && isMinimaalEenTop3) prioriteit = 2;
      else if (isEerstvolgendeSpeeldag) prioriteit = 3;
      else if (!w.gespeeld) prioriteit = 4;
      else prioriteit = 5;

      const isKomendeMatch = !w.gespeeld;
      const { tag, miniZin } = bepaalMiniZin(posThuis, posUit, isKomendeMatch);
      const uitslag =
        w.gespeeld && w.goalsThuis !== null && w.goalsUit !== null
          ? `${w.goalsThuis} - ${w.goalsUit}`
          : null;

      kandidaten.push({
        prioriteit,
        speeldag: w.speeldag > 0 ? w.speeldag : 999,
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
    if (a.speeldag !== b.speeldag) return a.speeldag - b.speeldag;
    return 0;
  });

  return kandidaten[0].kraker;
}
