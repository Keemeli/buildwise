import json
import pathlib
import unicodedata

# Curated, not scraped: each title maps to one of the five measured benchmark sets by load
# profile. "measured" means fps tables exist for that game in data/benchmarks.json; "proxy"
# means the numbers come from the named measured game and the UI must say so.
# Never add a title here as "measured" without a matching entry in benchmarks.json.
G = [
    ("A Plague Tale: Requiem", 2022, "rpg", "cyberpunk2077"),
    ("Age of Empires IV", 2021, "strategy", "cyberpunk2077"),
    ("Apex Legends", 2019, "battle-royale", "fortnite"),
    ("Arma 3", 2013, "fps", "cyberpunk2077"),
    ("Assassin's Creed Mirage", 2023, "rpg", "cyberpunk2077"),
    ("Assassin's Creed Valhalla", 2020, "rpg", "cyberpunk2077"),
    ("Baldur's Gate 3", 2023, "rpg", "cyberpunk2077"),
    ("Battlefield 2042", 2021, "fps", "cyberpunk2077"),
    ("Battlefield V", 2018, "fps", "cyberpunk2077"),
    ("Black Myth: Wukong", 2024, "rpg", "cyberpunk2077"),
    ("Borderlands 3", 2019, "fps", "cyberpunk2077"),
    ("Call of Duty: Black Ops 6", 2024, "fps", "cyberpunk2077"),
    ("Call of Duty: Modern Warfare III", 2023, "fps", "cyberpunk2077"),
    ("Call of Duty: Warzone", 2020, "battle-royale", "fortnite"),
    ("Cities: Skylines II", 2023, "simulation", "cyberpunk2077"),
    ("Company of Heroes 3", 2023, "strategy", "cyberpunk2077"),
    ("Counter-Strike 2", 2023, "esports", "cs2"),
    ("Cyberpunk 2077", 2020, "rpg", "cyberpunk2077"),
    ("Dark Souls III", 2016, "rpg", "cyberpunk2077"),
    ("Days Gone", 2021, "survival", "cyberpunk2077"),
    ("Dead by Daylight", 2016, "horror", "fortnite"),
    ("Death Stranding", 2020, "survival", "cyberpunk2077"),
    ("Destiny 2", 2017, "fps", "cyberpunk2077"),
    ("Devil May Cry 5", 2019, "rpg", "cyberpunk2077"),
    ("Diablo IV", 2023, "rpg", "cyberpunk2077"),
    ("Dota 2", 2013, "moba", "valorant"),
    ("Dragon Age: The Veilguard", 2024, "rpg", "cyberpunk2077"),
    ("Dying Light 2 Stay Human", 2022, "survival", "cyberpunk2077"),
    ("EA Sports FC 25", 2024, "sports", "fortnite"),
    ("Elden Ring", 2022, "rpg", "cyberpunk2077"),
    ("Escape from Tarkov", 2017, "fps", "cyberpunk2077"),
    ("Euro Truck Simulator 2", 2012, "simulation", "minecraft"),
    ("Fallout 4", 2015, "rpg", "cyberpunk2077"),
    ("Far Cry 6", 2021, "fps", "cyberpunk2077"),
    ("Final Fantasy XIV", 2013, "mmo", "fortnite"),
    ("Final Fantasy XVI", 2024, "rpg", "cyberpunk2077"),
    ("Forza Horizon 5", 2021, "racing", "cyberpunk2077"),
    ("Fortnite", 2017, "battle-royale", "fortnite"),
    ("Frostpunk 2", 2024, "strategy", "cyberpunk2077"),
    ("Ghost of Tsushima", 2024, "rpg", "cyberpunk2077"),
    ("God of War", 2022, "rpg", "cyberpunk2077"),
    ("God of War Ragnarök", 2024, "rpg", "cyberpunk2077"),
    ("Grand Theft Auto V", 2015, "rpg", "cyberpunk2077"),
    ("Ground Branch", 2021, "fps", "cs2"),
    ("GTFO", 2021, "horror", "cyberpunk2077"),
    ("Hades II", 2024, "indie", "minecraft"),
    ("Half-Life: Alyx", 2020, "fps", "cyberpunk2077"),
    ("Halo Infinite", 2021, "fps", "cyberpunk2077"),
    ("Helldivers 2", 2024, "fps", "cyberpunk2077"),
    ("Hogwarts Legacy", 2023, "rpg", "cyberpunk2077"),
    ("Horizon Forbidden West", 2024, "rpg", "cyberpunk2077"),
    ("Hunt: Showdown 1896", 2024, "fps", "cyberpunk2077"),
    ("It Takes Two", 2021, "indie", "minecraft"),
    ("Jedi: Survivor", 2023, "rpg", "cyberpunk2077"),
    ("Just Cause 4", 2018, "rpg", "cyberpunk2077"),
    ("League of Legends", 2009, "moba", "valorant"),
    ("Left 4 Dead 2", 2009, "fps", "cs2"),
    ("Lethal Company", 2023, "horror", "minecraft"),
    ("Lies of P", 2023, "rpg", "cyberpunk2077"),
    ("Marvel Rivals", 2024, "esports", "fortnite"),
    ("Microsoft Flight Simulator 2024", 2024, "simulation", "cyberpunk2077"),
    ("Minecraft", 2011, "sandbox", "minecraft"),
    ("Monster Hunter Wilds", 2025, "rpg", "cyberpunk2077"),
    ("Mount & Blade II: Bannerlord", 2022, "strategy", "cyberpunk2077"),
    ("Naraka: Bladepoint", 2021, "battle-royale", "fortnite"),
    ("Nier: Automata", 2017, "rpg", "cyberpunk2077"),
    ("No Man's Sky", 2016, "survival", "cyberpunk2077"),
    ("Overwatch 2", 2022, "esports", "fortnite"),
    ("Palworld", 2024, "survival", "fortnite"),
    ("Path of Exile 2", 2024, "rpg", "cyberpunk2077"),
    ("Phasmophobia", 2020, "horror", "minecraft"),
    ("Portal 2", 2011, "indie", "minecraft"),
    ("PUBG: Battlegrounds", 2017, "battle-royale", "fortnite"),
    ("Rainbow Six Siege", 2015, "esports", "cs2"),
    ("Ready or Not", 2023, "fps", "cyberpunk2077"),
    ("Red Dead Redemption 2", 2019, "rpg", "cyberpunk2077"),
    ("Remnant II", 2023, "rpg", "cyberpunk2077"),
    ("Resident Evil 4", 2023, "horror", "cyberpunk2077"),
    ("Resident Evil Village", 2021, "horror", "cyberpunk2077"),
    ("Rocket League", 2015, "sports", "cs2"),
    ("Rust", 2018, "survival", "cyberpunk2077"),
    ("Sea of Thieves", 2020, "survival", "fortnite"),
    ("Sekiro: Shadows Die Twice", 2019, "rpg", "cyberpunk2077"),
    ("Sons of the Forest", 2024, "survival", "cyberpunk2077"),
    ("Spider-Man: Miles Morales", 2022, "rpg", "cyberpunk2077"),
    ("Spider-Man Remastered", 2022, "rpg", "cyberpunk2077"),
    ("Star Wars Jedi: Fallen Order", 2019, "rpg", "cyberpunk2077"),
    ("Starfield", 2023, "rpg", "cyberpunk2077"),
    ("Stardew Valley", 2016, "indie", "minecraft"),
    ("Stellaris", 2016, "strategy", "minecraft"),
    ("Terraria", 2011, "sandbox", "minecraft"),
    ("The Callisto Protocol", 2022, "horror", "cyberpunk2077"),
    ("The Elder Scrolls V: Skyrim", 2011, "rpg", "cyberpunk2077"),
    ("The Finals", 2023, "esports", "fortnite"),
    ("The Last of Us Part I", 2023, "rpg", "cyberpunk2077"),
    ("The Last of Us Part II Remastered", 2024, "rpg", "cyberpunk2077"),
    ("The Sims 4", 2014, "simulation", "minecraft"),
    ("The Witcher 3: Wild Hunt", 2015, "rpg", "cyberpunk2077"),
    ("Throne and Liberty", 2024, "mmo", "fortnite"),
    ("Tom Clancy's The Division 2", 2019, "fps", "cyberpunk2077"),
    ("Total War: Warhammer III", 2022, "strategy", "cyberpunk2077"),
    ("Valheim", 2021, "survival", "minecraft"),
    ("Valorant", 2020, "esports", "valorant"),
    ("V Rising", 2024, "survival", "fortnite"),
    ("Warframe", 2013, "fps", "fortnite"),
    ("Warhammer 40,000: Space Marine 2", 2024, "fps", "cyberpunk2077"),
    ("World of Warcraft", 2004, "mmo", "fortnite"),
    ("World of Tanks", 2010, "strategy", "fortnite"),
    ("X4: Foundations", 2018, "simulation", "cyberpunk2077"),
    ("Zelda: Tears of the Kingdom (emu)", 2023, "rpg", "minecraft"),
    ("A Way Out", 2018, "indie", "minecraft"),
    ("Aliens: Fireteam Elite", 2021, "fps", "cyberpunk2077"),
    ("Anno 1800", 2019, "strategy", "cyberpunk2077"),
    ("Atomic Heart", 2023, "fps", "cyberpunk2077"),
    ("Batman: Arkham Knight", 2015, "rpg", "cyberpunk2077"),
    ("Control", 2019, "rpg", "cyberpunk2077"),
    ("Deep Rock Galactic", 2020, "fps", "fortnite"),
    ("Doom Eternal", 2020, "fps", "cyberpunk2077"),
    ("Dragon's Dogma 2", 2024, "rpg", "cyberpunk2077"),
    ("Factorio", 2020, "simulation", "minecraft"),
    ("Hi-Fi Rush", 2023, "indie", "minecraft"),
    ("Indiana Jones and the Great Circle", 2024, "rpg", "cyberpunk2077"),
    ("Kingdom Come: Deliverance II", 2025, "rpg", "cyberpunk2077"),
    ("Satisfactory", 2024, "simulation", "cyberpunk2077"),
]

MEASURED = {"cs2", "fortnite", "valorant", "cyberpunk2077", "minecraft"}
# The measured games keep the ids their benchmark tables use, not a slug of their title.
BENCHMARK_IDS = {"Counter-Strike 2": "cs2", "Cyberpunk 2077": "cyberpunk2077",
                 "Fortnite": "fortnite", "Minecraft": "minecraft", "Valorant": "valorant"}
seen, out = set(), []
for name, year, genre, proxy in G:
    folded = unicodedata.normalize("NFKD", name.lower()).encode("ascii", "ignore").decode()
    slug = "".join(c if c.isalnum() else "-" for c in folded.replace("'", ""))
    slug = "-".join([p for p in slug.split("-") if p])
    slug = BENCHMARK_IDS.get(name, slug)
    if slug in seen:
        continue
    seen.add(slug)
    kind = "measured" if slug in MEASURED else "proxy"
    out.append({"id": slug, "name": name, "year": year, "genre": genre,
                "benchmark": {"kind": kind, "game": slug if kind == "measured" else proxy}})

out.sort(key=lambda g: g["name"].casefold())
pathlib.Path("data/games.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
print("  kirjoitettu", len(out), "peliä;", sum(1 for g in out if g["benchmark"]["kind"] == "measured"), "mitattua")
from collections import Counter
print("  genret:", dict(Counter(g["genre"] for g in out)))
