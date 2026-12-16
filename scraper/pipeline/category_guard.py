"""Catch rows a shop filed under the wrong component category.

A row's category comes from the listing page it was scraped from, and the full Datatronic
crawl showed that the shop files all kinds of things on those pages: a Noctua cable adapter
on a memory page, fan grills and AIO coolers on graphics card pages, a power supply and a
motherboard on storage pages, floor mats on motherboard pages. Shown in the builder, those
rows are offered as a "memory module" or a "graphics card".

Datatronic names carry the Icecat product type in Finnish ("... virtalähdeyksikkö 750 W",
"... Tietokoneen jäähdytysjärjestelmän osa ja lisätarvike Kaapelisovitin"), which is a much
stronger signal than the page the row was found on. Three decisions, in this order:

1. `accessory` — the name says it is not a build component at all (cooler, fan, cable,
   thermal paste, speaker, ...). The row is excluded.
2. `move` — the name says it is a component of another category we carry, and nothing in
   it says it belongs where the shop put it. The row is parsed as that category instead.
3. `unverifiable` (after product-page specs are merged, see `lacks_identity`) — not one
   category-defining value is known and the name has no sign of the category either.

Every term below was observed in the real catalogue; the comment next to it names one.
"""
from __future__ import annotations
import re
from typing import Any, Dict, Optional, Tuple

# Not a component of a PC build, whichever category page it was found on.
ACCESSORY_TERMS = (
    r"lisätarvike",                       # Noctua NA-SC1 SX2 ... lisätarvike Kaapelisovitin
    r"tietokonekotelon osa",              # NZXT AB-RH175-B1 tietokonekotelon osa ...
    r"\btuuletin\b",                      # Montech HP140 ARGB PWM Tietokonekotelo Tuuletin
    r"tuuletusritilä", r"\bfan grills?\b",  # Noctua NA-FG1-20 Sx2 Fan Grills
    r"nesteenjäähdytin", r"ilmanjäähdytin",  # NZXT Kraken Plus 240 ... nesteenjäähdytin
    r"vesijäähdytin", r"vesiblokki", r"\bcpu-blokki\b", r"\bwater block\b",
    r"\bgpu block\b",                     # Thermal Grizzly DeltaMate GPU Block - ROG Astral RTX 5090
    r"lämpötahna", r"\bputty\b",          # Thermal Grizzly Putty Basic ... Lämpötahna
    r"\bmit backplate\b",                 # Core Geforce RTX 5080/5070Ti TUF Gaming (mit Backplate)
    r"kaiutin", r"\bsound blaster\b",     # Creative Pebble X Plus kaiutinsetti
    r"\bfloor pad\b",                     # Arozzi Zona Round Floor Pad
    r"\bac-adapter\b", r"paristolaturi",  # Lenovo AC-Adapter ADL45WCG
    r"liitäntäkortti", r"\bwlan\b",       # Xilence XZ107 liitäntäkortti/-sovitin
    r"\btpm-module\b",                    # GIGABYTE TPM-Module - Trusted Platform
    r"grafiikkakortin pidike",
    r"polkimen",                          # Moza Racing RS073 Polkimen kiinnityslevy
    r"pelikonsolin osa",                  # Seagate STJR1000400 pelikonsolin osa
    r"luokittelematon",                   # ASUS 90SB0CS0-M0UAY0 luokittelematon
    r"tallennusaseman kotelo", r"ssd-kotelo", r"\bez-adapter\b",
    r"\b5[.,]25\"? ?bay\b",               # 2x 2.5SATA HDD/SSD RAID 1 in 1x 5.25 bay
    r"\benhancement kit\b",               # CORSAIR VENGEANCE Enhancement Kit
    r"\bNA-SAVP?\d",                     # Noctua NA-SAV2 chromax.green (anti-vibration pads); the colour name alone is a cooler
    r"\bLGA ?\d+ Kit\b",                  # Cryorig LGA 1700 Kit Type A (cooler mount)
    r"\bTab M\d+\b",                      # Lenovo Tab M10 Plus (a tablet on a memory page)
    r"^Display \d",                       # Display 14.0 FHD IPS AG (a laptop panel)
    r"\bkailh\b",                         # Gamiac TKL90G ... Kailh Blue (a keyboard)
    # Mains hardware that a shop filed under a component page: a power strip sold as a PSU,
    # a surge protector, a USB charger. Observed on Proshop's power-supply listing.
    r"socket-outlet", r"\bpistorasia\b", r"\bwall outlet\b",
    r"ylivirtasuojaus", r"\bsurge (protector|strip)?\b", r"\bpower strip\b", r"\bjatkojohto\b",
    r"\busb ?charger\b", r"\bverkkolaturi\b", r"\bakkulaturi\b",
    # Industrial and network power supplies are not ATX units for a PC.
    r"\bdin[- ]?rail\b", r"\bpower adapter\b", r"\bstep-shape\b", r"\bdesktop phone\b",
    r"\bip phone\b", r"\bpoly (edge|com|studio)\b",
    r"\b5-way socket\b", r"\bminiature circuit\b", r"\bcircuit breaker\b",
    # A CPU's integrated heat spreader is not a cooler and not a processor you can buy alone.
    r"jäähdytyslevy", r"\bheat spreader\b",
    # Add-on kits and thermal interface material, sold next to coolers.
    r"\bretention kit\b", r"\bmounting kit\b", r"asennussarja",
    r"lämpölevy", r"\bthermal pads?\b",
    # Software: a game code or a bundle is not a graphics card.
    r"\bgame bundle\b", r"\bpelikoodi\b", r"\bdigital (code|key)\b", r"\bdlc\b",
)
# Coolers are accessories on every page except the cooler category: there they are the
# component the page exists to sell. Kept separate so a cooler category can keep them.
COOLER_TERMS = (r"nesteenjäähdytin", r"ilmanjäähdytin", r"vesijäähdytin", r"vesiblokki",
                r"\bcpu-blokki\b", r"\bwater block\b", r"\bgpu block\b")
COOLER_PATTERN = re.compile("|".join(COOLER_TERMS), re.I)
# Every accessory term except the cooler ones, for deciding whether a cooler-page row is
# excluded for some other reason (a fan, a mount kit, thermal paste).
NON_COOLER_ACCESSORY_PATTERN = re.compile(
    "|".join(term for term in ACCESSORY_TERMS if term not in COOLER_TERMS), re.I)

ACCESSORY_PATTERN = re.compile("|".join(ACCESSORY_TERMS), re.I)

# The product type naming one of our categories. Checked in this order.
CATEGORY_TYPE_PATTERNS = {
    "cooler": re.compile(r"prosessorij.{1,2}hdytin|\bcpu[- ]cooler\b|\bj.{1,2}hdytyssiili\b|"
                         r"\bNH-[ULDP]\d|\bPeerless Assassin\b|\bPhantom Spirit\b|"
                         r"\bDark Rock\b|\bPure Rock\b|\bHyper 212\b|\bFreezer \d", re.I),
    "psu": re.compile(r"virtal.{1,2}hde|\bnetzteil\b|\bPSU\b|\bpower supply\b|"
                      r"\b\d{3,4} ?W\b.*\b(80\+|Bronze|Gold|Platinum|Titanium)\b", re.I),
    "motherboard": re.compile(r"emolevy|\b(pistoke|socket) (AM\d|LGA ?\d+|sTR\d|SP\d)\b", re.I),
    "case": re.compile(r"tietokonekotelo(?!n)|\b(midi|micro|mini|full)[ -]?tower\b|"
                       r"\bmid-tower\b|\bATX case\b", re.I),
    "storage": re.compile(r"\bSSD\b|ssd-massamuisti|kiintolevy|\bNVMe\b|\bM\.2 22\d0\b|"
                          r"\bSerial ATA\b", re.I),
    "gpu": re.compile(r"näytönohjain|\bgeforce\b|\bradeon rx\b|\bRTX \d{4}\b|\bArc [AB]\d{2,3}\b", re.I),
    "cpu": re.compile(r"prosessori|\bsuoritin \d|\bryzen \d|\bcore (i\d|ultra)\b|\bepyc\b|\bxeon\b", re.I),
}

# Any sign in the name that a row belongs to its own category. Broader than the type
# patterns: a name that says "AM5" or "DDR5" anywhere is not moved away.
OWN_CATEGORY_SIGNAL = {
    "cpu": re.compile(r"prosessori|suoritin|processor|ryzen|\bcore\b|epyc|xeon|threadripper|"
                      r"athlon|pentium|celeron|\bintel\b|\bamd\b", re.I),
    "gpu": re.compile(r"näytönohjain|geforce|radeon|\b[RG]TX\b|\bArc\b|gddr|\b\d+ ?GB\b|"
                      r"\bnvidia\b|quadro", re.I),
    "memory": re.compile(r"\bddr\d|dimm|\bram\b|\bCL\d+\b|\d+ ?MHz|MT/s|muistimoduuli", re.I),
    "motherboard": re.compile(r"emolevy|socket|pistoke|\bAM[45]\b|\bLGA\b|\b1[78]\d{2}\b|"
                              r"\b[ABHQXZW]R?X?\d{3}|\b(mini|micro|mikro)[ -]?ITX\b|\bm?ATX\b", re.I),
    "psu": re.compile(r"virtal|netzteil|\bPSU\b|power supply|\d+ ?W(att)?s?\b|80\+", re.I),
    "storage": re.compile(r"\bSSD\b|\bNVMe\b|\bHDD\b|kiintolevy|massamuisti|\bM\.2\b|"
                          # 3+ digit GB only: "12GB" on a storage page is a graphics card's VRAM
                          r"\d+ ?TB\b|\d{3,} ?GB\b|\bSN\d{3,4}\b|\bSATA\b|\bSAS\b", re.I),
    "case": re.compile(r"kotelo|tower|\bcase\b|chassis|\bITX\b|\bATX\b|small form factor|\bSFF\b|"
                       r"tempered glass|\bTG\b", re.I),
    "cooler": re.compile(r"jäähdytin|jäähdytys|cooler|\bNH-[ULDP]\d|Noctua|Thermalright|Scythe|"
                         r"DeepCool|be quiet|Arctic|Peerless|Phantom Spirit|\bAIO\b", re.I),
}

# Values that only a real component of the category has. Dimensions, colour and voltage
# are not on the list: a floor mat has a width and a fan has a voltage.
DEFINING_FIELDS = {
    "cpu": ("socket", "cores", "threads", "boost_clock_mhz"),
    "gpu": ("vram_gb", "chipset", "graphics_chipset", "gpu_vendor", "memory_type"),
    "memory": ("memory_type", "speed_mhz", "cas_latency"),
    "motherboard": ("socket", "chipset", "memory_type", "memory_slots"),
    "psu": ("wattage_w", "efficiency"),
    "storage": ("kind", "interface", "nvme", "form_factor"),
    "cooler": ("sockets", "height_mm", "fan_size_mm"),
}



# A desktop power supply is never a 15 W wall adapter or a DIN-rail module, and every ATX/SFX
# unit sold for a PC states at least a couple of hundred watts. Shopify and Proshop both file
# adapters, strips and breakers under the power-supply listing; the wattage is what separates
# them from a real unit when the name carries no other clue.
PSU_MIN_WATTS = 200
PSU_ATX_MARKER = re.compile(r"\b(atx|sfx|tfx|flex)\b", re.I)


def _max_watts(name: str) -> Optional[float]:
    values = [float(m) for m in re.findall(r"(\d{2,4})\s?(?:w|watt)\b", name, re.I)]
    return max(values) if values else None

def classify(category: str, raw_name: str) -> Tuple[str, Optional[str]]:
    """("keep", None), ("move", new_category) or ("exclude", "accessory")."""
    if ACCESSORY_PATTERN.search(raw_name):
        # A cooler is an accessory everywhere except on the cooler listing, where it is the
        # component itself. It is still excluded there if it is some other kind of accessory
        # (a fan, a mount kit, thermal paste).
        if not (category == "cooler" and COOLER_PATTERN.search(raw_name)
                and not NON_COOLER_ACCESSORY_PATTERN.search(raw_name)):
            return "exclude", "accessory"
    # Only judge a power-supply row as a PSU if it is not obviously something else: a case,
    # a graphics card or a cooler filed under the PSU page should be moved, not deleted.
    names_other_category = any(pattern.search(raw_name)
                               for target, pattern in CATEGORY_TYPE_PATTERNS.items() if target != "psu")
    if category == "psu" and not names_other_category:
        watts = _max_watts(raw_name)
        atx = bool(PSU_ATX_MARKER.search(raw_name))
        # A real unit states its wattage (or names its ATX/SFX form factor); an adapter, a PoE
        # injector or a circuit breaker names neither. 112 of 1 517 Finnish rows fall out here.
        if not ((watts is not None and watts >= PSU_MIN_WATTS) or atx):
            return "exclude", "accessory"
    own = OWN_CATEGORY_SIGNAL.get(category)
    if own is None or own.search(raw_name):
        return "keep", None
    for target, pattern in CATEGORY_TYPE_PATTERNS.items():
        if target != category and pattern.search(raw_name):
            return "move", target
    return "keep", None


def lacks_identity(category: str, specs: Optional[Dict[str, Any]], raw_name: str) -> bool:
    """True when nothing known about the row says it is a component of its category.

    Cases are not checked: case names rarely carry any spec, so a real case without a data
    sheet looks exactly like this, and a case that is not checked is shown as "could not
    check" rather than offered as something it is not.
    """
    fields = DEFINING_FIELDS.get(category)
    if not fields:
        return False
    if any((specs or {}).get(field) not in (None, "", []) for field in fields):
        return False
    return not OWN_CATEGORY_SIGNAL[category].search(raw_name or "")
