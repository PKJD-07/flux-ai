"""Checks that every amount, percentage and date in AI text was in the data we sent."""
import re
import unicodedata
from decimal import Decimal, ROUND_HALF_UP

from app.services.ai_data import NAME_LIMIT, group_indian

# These keys hold words the user typed, so numbers inside them are not figures
NAME_KEYS = {"category", "goal"}
NUMBER = r"\d[\d,]*(?:\.\d+)?"
SIGN = r"[-\u2212\u2013]"
SCALES = {"k": 1000, "thousand": 1000, "lakh": 100_000, "lakhs": 100_000, "lac": 100_000,
          "lacs": 100_000, "crore": 10_000_000, "crores": 10_000_000, "cr": 10_000_000,
          "million": 1_000_000, "billion": 1_000_000_000}
SCALE = r"(?:\s*(?P<scale>" + "|".join(sorted(SCALES, key=len, reverse=True)) + r")\b)?"

PERCENT = re.compile(
    rf"(?<![\w.])(?P<sign>{SIGN})?(?P<number>{NUMBER})\s*(?:%|per\s?cent\b|percent\b|percentage\b)", re.I
)
MONEY = re.compile(
    rf"(?:(?<!\w)(?P<sign>{SIGN}))?(?:\u20b9|\bRs\.?|\bINR)\s*(?P<sign2>{SIGN})?(?P<number>{NUMBER}){SCALE}", re.I
)
# "2050 rupees" is money whatever its size
SUFFIXED = re.compile(rf"(?<![\w.])(?P<number>{NUMBER}){SCALE}\s*(?:rupees?\b|rs\b|/-)", re.I)
# A number with no currency sign, such as "spent 4500" or "1.2 lakh"
BARE = re.compile(rf"(?<![A-Za-z\d.])(?P<number>{NUMBER}){SCALE}", re.I)
# Figures written in words cannot be checked, so they are never accepted
WORDS = re.compile(
    r"\b(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|"
    r"sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)"
    r"[\s-]+(?:hundred|thousand|lakhs?|crores?|million|billion|percent|per cent|rupees)\b"
    r"|\b(?:doubled|tripled|halved|twice as)\b|\b\d+(?:\.\d+)?x\b",
    re.I,
)
# Words that make "you overspent by \u20b9500" a fair way to say -\u20b9500
LOSS = re.compile(r"\b(?:overspent|overspending|short|shortfall|negative|deficit|loss|minus|more than you)", re.I)

MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December"
DATE = re.compile(
    rf"\b(?:(?P<d1>\d{{1,2}})(?:st|nd|rd|th)?\s+(?P<m1>{MONTHS})\b(?:,?\s+(?P<y1>\d{{4}}))?"
    rf"|(?P<m2>{MONTHS})\b(?:\s+(?P<d2>\d{{1,2}})(?:st|nd|rd|th)?(?![\d%]|[,.]\d))?(?:,?\s+(?P<y2>\d{{4}})\b)?)"
)


def clean(text: str) -> str:
    """Plain spaces and signs, with Indian commas after every \u20b9."""
    text = unicodedata.normalize("NFKC", text).replace("**", "").strip()

    def regroup(m: re.Match) -> str:
        whole, dot, paise = m["number"].rstrip(",").replace(",", "").partition(".")
        tail = "," if m["number"].endswith(",") else ""
        return f"\u20b9{group_indian(whole)}{dot}{paise}{tail}"

    return re.sub(rf"(?:\u20b9|\bRs\.?|\bINR)\s*(?P<number>{NUMBER})", regroup, text)


def dates_in(text: str) -> list[tuple]:
    """(day, month, year) for every date with a day or a year; a missing part is None."""
    found = []
    for m in DATE.finditer(text):
        day, year = m["d1"] or m["d2"], m["y1"] or m["y2"]
        if day or year:
            found.append((day and int(day), m["m1"] or m["m2"], year and int(year)))
    return found


def _value(match: re.Match) -> Decimal:
    groups = match.groupdict()
    value = Decimal(groups["number"].rstrip(",").replace(",", ""))
    value *= SCALES.get((groups.get("scale") or "").lower(), 1)
    return -value if groups.get("sign") or groups.get("sign2") else value


def _strings(data, key=None):
    if isinstance(data, dict):
        for k, v in data.items():
            yield from _strings(v, k)
    elif isinstance(data, list):
        for v in data:
            yield from _strings(v, key)
    elif isinstance(data, str) and key not in NAME_KEYS:
        yield data


def read_figures(text: str, names=()) -> tuple[list, list, list]:
    """(amounts, percentages, unreadable). Each figure is (as written, value, its sentence)."""
    text = unicodedata.normalize("NFKC", text).replace("_", " ").replace("*", " ")
    text = re.sub(r"\bRs\.|\bINR\b", "\u20b9", text)
    # A name is matched whole, as cut short for the AI, and as clean() would rewrite it
    forms = {form for name in names if name for form in (name, name[:NAME_LIMIT], clean(name[:NAME_LIMIT]))}
    for name in sorted(filter(None, forms), key=len, reverse=True):
        # Only where it stands alone, so a name such as "00" cannot cut up an amount
        text = re.sub(rf"(?<![\w.,\u20b9]){re.escape(name)}(?!\w|[.,]\d|%)", " ", text, flags=re.I)
    unreadable = [m[0] for m in WORDS.finditer(text)]
    text = DATE.sub(" ", text)  # checked on their own
    text = re.sub(rf"({NUMBER})[-\u2013](?={NUMBER}\s*%)", r"\1% to ", text)  # "40-90%" is two figures

    amounts, percents = [], []
    for sentence in re.split(r"(?<=[.!?])\s+|\n", text):
        rest = sentence
        percents += [(m[0], _value(m), sentence) for m in PERCENT.finditer(rest)]
        rest = PERCENT.sub(" ", rest)
        for pattern in (MONEY, SUFFIXED):
            amounts += [(m[0], _value(m), sentence) for m in pattern.finditer(rest)]
            rest = pattern.sub(" ", rest)
        for m in BARE.finditer(rest):
            value = _value(m)
            number = m["number"].rstrip(",")
            is_year = (
                re.fullmatch(r"(19|20)\d\d", number) and not m["scale"]
                and re.search(r"\b(?:in|since|by|until|during|year)\s+$", rest[:m.start()], re.I)
            )
            # Small plain numbers are counts ("6 months")
            if value >= 100 and not is_year:
                amounts.append((m[0], value, sentence))
    return amounts, percents, unreadable


def _known(value: Decimal, allowed: set) -> bool:
    if value in allowed:
        return True
    # Dropping the paise, or the decimal of a percentage, is fine
    return value == value.to_integral_value() and any(
        a.quantize(Decimal("1"), rounding=ROUND_HALF_UP) == value for a in allowed
    )


def invented_figures(text: str, data, names=()) -> list[str]:
    """Every figure or date in the text that is not in the data. Empty means the text passes."""
    allowed_amounts, allowed_percents, allowed_dates = set(), set(), []
    for string in _strings(data):
        allowed_percents.update(_value(m) for m in PERCENT.finditer(string))
        allowed_amounts.update(_value(m) for m in MONEY.finditer(string))
        allowed_dates += dates_in(string)

    amounts, percents, unreadable = read_figures(text, names)
    bad = []
    for figures, allowed in ((amounts, allowed_amounts), (percents, allowed_percents)):
        for written, value, sentence in figures:
            loss = value > 0 and LOSS.search(sentence) and _known(-value, allowed)
            if not _known(value, allowed) and not loss:
                bad.append(written.strip())
    for date in dates_in(unicodedata.normalize("NFKC", text)):
        if not any(all(part is None or part == known[i] for i, part in enumerate(date)) for known in allowed_dates):
            bad.append(" ".join(str(part) for part in date if part is not None))
    return bad + unreadable
