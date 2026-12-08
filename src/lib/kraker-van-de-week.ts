import { reeksenKomenOvereen } from "./reeks-routing";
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

const NL_MAANDEN: Record<string, number> = {
  januari: 0,
  jan: 0,
  februari: 1,
  feb: 1,
  maart: 2,
  mrt: 2,
  april: 3,
  apr: 3,
  mei: 4,
  juni: 5,
  jun: 5,
  juli: 6,
  jul: 6,
  augustus: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  oktober: 9,
  okt: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

function normaalTeamNaam(naam: string): string {
  return String(naam || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function parseWedstrijdDatum(datumRaw: string, referentie: Date): Date | null {
  const schoon = String(datumRaw || "")
    .toLowerCase()
    .replace(/\b(ma|di|wo|do|vr|za|zo|maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!schoon) return null;

  // 1. ISO: YYYY-MM-DD
  const isoMatch = schoon.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const jaar = Number(isoMatch[1]);
    const maand = Number(isoMatch[2]) - 1;
    const dag = Number(isoMatch[3]);
    const d = new Date(jaar, maand, dag);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // 2. Numeriek: DD-MM-YYYY of DD/MM/YYYY
  const numMatch = schoon.match(/^(\d{1,2})[-/](\d{1,2})(?:[-/](\d{2,4}))?$/);
  if (numMatch) {
    const dag = Number(numMatch[1]);
    const maand = Number(numMatch[2]) - 1;
    let jaar = numMatch[3] ? Number(numMatch[3]) : referentie.getFullYear();
    if (jaar < 100) jaar += 2000;
    const d = new Date(jaar, maand, dag);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // 3. Tekstdatum: "12 december 2026" of "12 dec"
  const tekstMatch = schoon.match(/^(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?$/);
  if (tekstMatch) {
    const dag = Number(tekstMatch[1]);
    const maand = NL_MAANDEN[tekstMatch[2]];
    if (typeof maand === "number") {
      let jaar = tekstMatch[3] ? Number(tekstMatch[3]) : referentie.getFullYear();
      const kandidaat = new Date(jaar, maand, dag);
      if (!tekstMatch[3]) {
        const startNu = new Date(
          referentie.getFullYear(),
          referentie.getMonth(),
          referentie.getDate()
        );
        const verschilDagen =
          (kandidaat.getTime() - startNu.getTime()) / (1000 * 60 * 60 * 24);
        if (verschilDagen < -120) {
          jaar += 1;
        }
      }
      const d = new Date(jaar, maand, dag);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }

  return null;
}

function isInKomendWeekend(datum: Date, beginVandaag: Date): boolean {
  const dagMs = 1000 * 60 * 60 * 24;
  const diffDagen = Math.floor(
    (new Date(datum.getFullYear(), datum.getMonth(), datum.getDate()).getTime() -
      beginVandaag.getTime()) /
      dagMs
  );

  // Vandaag t/m 8 dagen vooruit dekt het eerstvolgende weekend ruim af
  if (diffDagen < 0 || diffDagen > 8) return false;

  const weekdag = datum.getDay(); // 0 = zondag, 6 = zaterdag
  return weekdag === 0 || weekdag === 6;
}

function isInKomendePeriode(datum: Date, beginVandaag: Date): boolean {
  const dagMs = 1000 * 60 * 60 * 24;
  const diffDagen = Math.floor(
    (new Date(datum.getFullYear(), datum.getMonth(), datum.getDate()).getTime() -
      beginVandaag.getTime()) /
      dagMs
  );
  return diffDagen >= 0 && diffDagen <= 10;
}

function isToekomstig(datum: Date, beginVandaag: Date): boolean {
  const dagMs = 1000 * 60 * 60 * 24;
  const diffDagen = Math.floor(
    (new Date(datum.getFullYear(), datum.getMonth(), datum.getDate()).getTime() -
      beginVandaag.getTime()) /
      dagMs
  );
  return diffDagen >= 0;
}

function bepaalMiniZin(
  posA: number | null,
  posB: number | null,
  isKomendeMatch: boolean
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
        miniZin: isKomendeMatch
          ? "De rechtstreekse strijd om de koppositie staat komend weekend op het programma."
          : "De rechtstreekse strijd om de koppositie ligt op tafel.",
      };
    }
    if (a === 1 && b === 3) {
      return {
        tag: "Leider tegen #3",
        miniZin: isKomendeMatch
          ? "De koploper krijgt komend weekend een serieuze test van de nummer drie."
          : "De koploper kreeg een serieuze test van de nummer drie.",
      };
    }
    if (a === 2 && b === 3) {
      return {
        tag: "Subtop-kraker #2 vs #3",
        miniZin: "Bovenin wordt komend weekend geen centimeter cadeau gedaan.",
      };
    }
    if (a <= 3 || b <= 3) {
      return {
        tag: "Bovenin de stand",
        miniZin: isKomendeMatch
          ? "Een affiche van komend weekend met directe gevolgen bovenin."
          : "Een duel met directe gevolgen voor het klassement.",
      };
    }
  }

  return {
    tag: isKomendeMatch ? "Komend weekend" : "Affiche van de week",
    miniZin: isKomendeMatch
      ? "Een mooie afspraak voor komend weekend langs de lijn."
      : "Vuurwerk langs de lijn — deze wil je niet missen.",
  };
}

export function vindAutomatischeKraker(
  ploegenRecords: Record<string, string>[],
  wedstrijdenRecords: Record<string, string>[],
  referentieDatum: Date = new Date()
): KrakerVanDeWeek | null {
  if (!Array.isArray(wedstrijdenRecords) || wedstrijdenRecords.length === 0) {
    return null;
  }

  const beginVandaag = new Date(
    referentieDatum.getFullYear(),
    referentieDatum.getMonth(),
    referentieDatum.getDate()
  );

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
    dagAfstand: number;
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
      const rowReeks = pickField(r, ["reeks", "divisie", "competitie"], "").trim();
      return reeksenKomenOvereen(rowReeks, reeks);
    });

    const verrijkt = verrijkWedstrijdenMetSpeeldag(reeksWedstrijdenRaw);

    for (const w of verrijkt) {
      const datumObj = parseWedstrijdDatum(w.datum, referentieDatum);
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

      const dagAfstand = datumObj
        ? Math.round(
            (new Date(
              datumObj.getFullYear(),
              datumObj.getMonth(),
              datumObj.getDate()
            ).getTime() -
              beginVandaag.getTime()) /
              (1000 * 60 * 60 * 24)
          )
        : 9999;

      const inWeekend = datumObj ? isInKomendWeekend(datumObj, beginVandaag) : false;
      const inPeriode = datumObj ? isInKomendePeriode(datumObj, beginVandaag) : false;
      const toekomstig = datumObj ? isToekomstig(datumObj, beginVandaag) : false;

      // Prioriteit:
      // 1 = Komend weekend top-3 clash (nog niet gespeeld)
      // 2 = Komend weekend duel met minstens 1 top-3 ploeg (nog niet gespeeld)
      // 3 = Komend weekend overige wedstrijd (nog niet gespeeld)
      // 4 = Komende 10 dagen top-3 / top-3 betrokken match (nog niet gespeeld)
      // 5 = Toekomstige match (nog niet gespeeld)
      // 6 = Ongedateerde niet-gespeelde match (fallback)
      // 7 = Reeds gespeelde of verleden match (laatste redmiddel)
      let prioriteit = 7;
      if (!w.gespeeld && inWeekend && isTop3Duels) prioriteit = 1;
      else if (!w.gespeeld && inWeekend && isMinimaalEenTop3) prioriteit = 2;
      else if (!w.gespeeld && inWeekend) prioriteit = 3;
      else if (!w.gespeeld && inPeriode && (isTop3Duels || isMinimaalEenTop3)) {
        prioriteit = 4;
      } else if (!w.gespeeld && toekomstig) prioriteit = 5;
      else if (!w.gespeeld && !datumObj) prioriteit = 6;
      else prioriteit = 7;

      const isKomendeMatch = !w.gespeeld && (!datumObj || toekomstig);
      const { tag, miniZin } = bepaalMiniZin(posThuis, posUit, isKomendeMatch);
      const uitslag =
        w.gespeeld && w.goalsThuis !== null && w.goalsUit !== null
          ? `${w.goalsThuis} - ${w.goalsUit}`
          : null;

      kandidaten.push({
        prioriteit,
        dagAfstand: dagAfstand >= 0 ? dagAfstand : 9999 + Math.abs(dagAfstand),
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
    if (a.dagAfstand !== b.dagAfstand) return a.dagAfstand - b.dagAfstand;
    if (a.speeldag !== b.speeldag) return a.speeldag - b.speeldag;
    return 0;
  });

  return kandidaten[0].kraker;
}
