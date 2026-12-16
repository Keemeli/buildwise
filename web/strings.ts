// All UI text lives here. Components never contain hard-coded strings.
// Product names are NEVER translated: they are shown exactly as the shop writes them.
// Spec values (socket, VRAM, wattage, form factor) are normalised and language-neutral.

type Params = Record<string, string | number>;

// "Emolevy" -> "emolevy", but "CPU-jäähdytin" stays as is.
const lowerFirst = (s: string) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

// Names of the compatibility check areas (lib/compat.js → CHECK_AREAS), for messages
// that list which checks could not run.
const FI_CHECKS: Record<string, string> = {
  cpuSocket: "prosessorin ja emolevyn kanta",
  memoryType: "muistin ja emolevyn muistityyppi",
  memoryForm: "onko muisti pöytäkoneeseen",
  coolerMount: "jäähdyttimen sopivuus kantaan",
  coolerHeight: "jäähdyttimen mahtuminen koteloon",
  formFactor: "emolevyn mahtuminen koteloon",
  gpuLength: "näytönohjaimen mahtuminen koteloon",
  psuPower: "virtalähteen riittävyys",
  cpuExtras: "tarvitaanko erillinen jäähdytin tai näytönohjain",
};
const EN_CHECKS: Record<string, string> = {
  cpuSocket: "CPU and motherboard socket",
  memoryType: "memory type",
  memoryForm: "whether the memory is for desktops",
  coolerMount: "cooler fitting the CPU socket",
  coolerHeight: "whether the cooler fits the case",
  formFactor: "whether the motherboard fits the case",
  gpuLength: "whether the graphics card fits the case",
  psuPower: "whether the power supply is enough",
  cpuExtras: "whether a separate cooler or graphics card is needed",
};
// Finnish genitive of each part ("kotelon mallia ei tiedetä")
const FI_GENITIVE: Record<string, string> = {
  cpu: "prosessorin",
  cooler: "jäähdyttimen",
  motherboard: "emolevyn",
  memory: "muistin",
  gpu: "näytönohjaimen",
  storage: "tallennustilan",
  psu: "virtalähteen",
  case: "kotelon",
};
const EN_PART: Record<string, string> = {
  cpu: "processor",
  cooler: "CPU cooler",
  motherboard: "motherboard",
  memory: "memory",
  gpu: "graphics card",
  storage: "storage",
  psu: "power supply",
  case: "case",
};
type OwnedParams = { category: string; checks: string[] };

export const strings = {
  fi: {
    locale: "fi-FI",

    languageName: "Suomi",
    switchLanguage: "Kieli",
    a11y: { skipToContent: "Siirry sisältöön" },
    nav: { builder: "Kokoaja" },
    landing: {
      title: "Pelikone budjettiisi suomalaisilla hinnoilla",
      // The part of the title shown in the accent colour; must appear in `title` as written.
      titleAccent: "suomalaisilla hinnoilla",
      lead: "Kerro budjetti ja peli. Saat yhteensopivan kokoonpanon kauppojen ajantasaisilla hinnoilla ja rehellisen FPS-arvion.",
      budgetTitle: "Hae budjetilla",
      builderPrompt: "Haluatko valita osat itse?",
      openBuilder: "Avaa kokoaja →",
      upgradeNote: "Päivitätkö vanhaa konetta? Merkitse kokoajassa omat osasi, niin niitä ei lasketa hintaan.",
      compatTitle: "Yhteensopivuus",
      compatText: "Kanta, muisti, mitat ja virta. Kerromme myös, mitä ei voitu tarkistaa.",
      fpsTitle: "Rehellinen FPS",
      fpsText: "Arvio vaihteluvälinä, ei yhtenä lupauksena.",
      catalogTitle: (n: number) => `${n.toLocaleString("fi-FI")} osaa`,
      catalogText: (shops: string, date: string) => `${shops} · päivitetty ${date}`,
      example: "esimerkki",
      moreParts: (n: number) => `+ ${n} muuta osaa`,
      allFit: "Kaikki osat sopivat yhteen",
    },
    meta: {
      title: "BuildWise",
      description: "PC-kokoonpanot suomalaisten kauppojen hinnoilla ja rehellisellä FPS-arviolla",
    },
    footer: (shops: string, date: string) => `Hinnat: ${shops}. Päivitetty ${date}.`,

    categories: {
      cpu: "Prosessori",
      cooler: "CPU-jäähdytin",
      motherboard: "Emolevy",
      memory: "Muisti",
      gpu: "Näytönohjain",
      storage: "Tallennustila",
      psu: "Virtalähde",
      case: "Kotelo",
    },

    // Country the build is priced in: the shops, currency and tax of that market.
    countries: {
      label: "Maa",
      fi: "Suomi",
      id: "Indonesia",
      sg: "Singapore",
      kr: "Etelä-Korea",
      jp: "Japani",
    },

    builder: {
      title: "Kokoonpanosi",
      clearAll: "Tyhjennä",
      choose: (category: string) => `+ Valitse ${lowerFirst(category)}`,
      driveN: (n: number) => `Tallennustila ${n}`,
      addDrive: (rows: number, max: number) => `+ Lisää tallennustila (${rows}/${max})`,
      change: "Vaihda",
      remove: (category: string) => `Poista ${lowerFirst(category)}`,
      total: "Yhteensä",
      powerDraw: "Arvioitu virrankulutus",
      partsChosen: "Osia valittu",
      // "I already have this part" (owned parts are not counted in the price or the budget)
      ownedBadge: "Oma osa",
      ownedNoModel: "Oma osa, malli ei tiedossa",
      ownedNoModelHint: "Valitse malli, jos haluat, että tarkistamme yhteensopivuuden.",
      chooseModel: "Valitse malli",
      notOwned: "ostan uuden",
      ownedParts: "Omat osat (ei hintaan)",
      budgetOwnedNote: (parts: string[]) =>
        `Budjettia ei käytetä omistamiisi osiin. Omia osia valittu: ${parts.length}${parts.length > 0 ? ` (${parts.map(lowerFirst).join(", ")})` : ""}.`,
      budgetKeptNote: (parts: string[]) =>
        `Valitsemasi osat pidetään kokoonpanossa ja lasketaan budjettiin: ${parts.map(lowerFirst).join(", ")}.`,
      budgetKeptOver: (price: string) => `Valitsemasi osat (${price}) maksavat enemmän kuin budjetti.`,
      compatibility: "Yhteensopivuus",
      addPartsToCheck: "Lisää osia, niin tarkistamme yhteensopivuuden.",
      checksSummary: (p: Params) => `✓ ${p.done}/${p.total} tarkistusta tehtiin, ei ongelmia.`,
      checksNone: "Yhtään tarkistusta ei voitu vielä tehdä.",
      checksWaiting: (p: Params) => `Odottaa osia: ${p.parts}.`,
      powerFromMinimum: "Näytönohjaimen valmistajan vähimmäissuositus koko kokoonpanolle.",
      fpsTitle: "FPS-arvio",
      fpsMockNote: "Valedataan perustuva arvio, joka huomioi vain näytönohjaimen.",
      chooseGpuForFps: "Valitse näytönohjain, niin näet arvion.",
      budgetCard: "Et tiedä mistä aloittaa? Valitse osat budjetin mukaan",
    },

    picker: {
      title: (category: string) => `Valitse ${lowerFirst(category)}`,
      searchPlaceholder: "Hae nimellä…",
      close: "Sulje",
      add: "Lisää",
      shops: (n: number) => `${n} kauppaa`,
      noMatches: (query: string) => `Haulla ”${query}” ei löytynyt osia.`,
      emptyCategory: "Tämän kategorian osia ei ole vielä haettu kaupoista.",
      // The category has parts, but none of them is sold in the chosen country.
      emptyMarket: "Tämän maan kaupoissa ei ole vielä yhtään tämän kategorian osaa.",
      // Spec filters (issue #25)
      facets: {
        socket: "Kanta",
        memoryType: "Muistityyppi",
        formFactor: "Koko",
        vendor: "Valmistaja",
        interface: "Liitäntä",
        wattage: "Teho",
        caseSize: "Kotelon koko",
        capacity: "Koko",
        cpuVendor: "Valmistaja",
        cpuSeries: "Sarja",
        boardVendor: "Valmistaja",
        chipset: "Piirisarja",
        wifi: "WiFi",
        moduleCount: "Kampojen määrä",
        moduleSize: "Kamman koko",
        gpuGeneration: "Sukupolvi",
        vram: "Muistin määrä",
        cabling: "Kaapelointi",
        modularType: "Modulaarisuus",
      } as Record<string, string>,
      cabling: { modular: "Modulaarinen", non_modular: "Ei-modulaarinen" } as Record<string, string>,
      modularType: {
        fully_modular: "Täysin",
        semi_modular: "Puoli",
        modular: "Ei tarkennettu",
      } as Record<string, string>,
      gpuGeneration: {
        "rtx-50": "RTX 50",
        "rtx-40": "RTX 40",
        "rtx-30": "RTX 30",
        "rtx-20": "RTX 20",
        "gtx-16": "GTX 16",
        "gtx-10": "GTX 10",
        "nvidia-other": "Muu NVIDIA",
        "rx-9000": "RX 9000",
        "rx-7000": "RX 7000",
        "rx-6000": "RX 6000",
        "amd-other": "Muu AMD",
        "arc-b": "Arc B",
        "arc-a": "Arc A",
        "intel-other": "Muu Intel",
      } as Record<string, string>,
      vramOver16: "Yli 16 GB",
      wifi: { yes: "Kyllä", no: "Ei" } as Record<string, string>,
      cpuSeries: {
        "ryzen-3": "Ryzen 3",
        "ryzen-5": "Ryzen 5",
        "ryzen-7": "Ryzen 7",
        "ryzen-9": "Ryzen 9",
        threadripper: "Threadripper",
        "amd-other": "Muu AMD",
        "core-i3": "Core i3",
        "core-i5": "Core i5",
        "core-i7": "Core i7",
        "core-i9": "Core i9",
        "core-ultra-5": "Core Ultra 5",
        "core-ultra-7": "Core Ultra 7",
        "core-ultra-9": "Core Ultra 9",
        "intel-other": "Muu Intel",
      } as Record<string, string>,
      price: "Hinta",
      priceMin: "min",
      priceMax: "max",
      priceRange: (min: string | null, max: string | null) =>
        min !== null && max !== null ? `Hinta ${min}–${max} €` : min !== null ? `Hinta yli ${min} €` : `Hinta alle ${max} €`,
      priceInverted: "Minimi on suurempi kuin maksimi",
      sortLabel: "Järjestys",
      sort: { cheapest: "Halvin ensin", priciest: "Kallein ensin", name: "Nimi A–Ö" } as Record<string, string>,
      unknown: "Ei tiedossa",
      wattage: {
        "w-lt600": "alle 600 W",
        "w-600-749": "600–749 W",
        "w-750-999": "750–999 W",
        "w-gte1000": "1000 W tai yli",
      } as Record<string, string>,
      capacity: {
        "c-lt500": "alle 500 GB",
        "c-500": "500 GB",
        "c-1tb": "1 TB",
        "c-2tb": "2 TB",
        "c-4tb": "4 TB",
        "c-gt4tb": "yli 4 TB",
      } as Record<string, string>,
      interfaceGroups: {
        sata: "SATA",
        "pcie-3": "PCIe 3.0",
        "pcie-4": "PCIe 4.0",
        "pcie-5": "PCIe 5.0",
      } as Record<string, string>,
      other: "Muu",
      moreOptions: (hidden: number) => `Näytä ${hidden} muuta`,
      // Dropdown button with ticked options: "Valmistaja: ASUS, MSI", "Valmistaja: ASUS +2"
      filterSummary: (label: string, values: string[]) =>
        values.length <= 2 ? `${label}: ${values.join(", ")}` : `${label}: ${values[0]} +${values.length - 1}`,
      filters: "Suodattimet",
      clearFilters: "Tyhjennä suodattimet",
      resultCount: (shown: number, total: number) => `${shown} / ${total} osaa`,
      showMore: (hidden: number) => `Näytä lisää (${hidden} jäljellä)`,
      loading: "Ladataan osia…",
      loadError: "Osien lataus epäonnistui. Sulje ikkuna ja yritä uudelleen.",
      compatibleOnly: (hidden: number) =>
        `Näytetään vain kokoonpanoon sopivat osat. ${hidden} ${hidden === 1 ? "osa" : "osaa"} piilotettu.`,      showAll: "Näytä kaikki",
      showingAll: "Näytetään myös osat, jotka eivät sovi kokoonpanoon.",
      showCompatibleOnly: "Näytä vain yhteensopivat",
      noFilterMatches: "Valituilla suodattimilla ei löytynyt osia.",
      // "I already have this part"
      haveIt: (category: string) => `Minulla on jo ${lowerFirst(category)}`,
      haveItHint: "ei lasketa hintaan eikä budjettiin",
      haveItHelp: "Valitse oma mallisi listasta, niin tarkistamme yhteensopivuuden.",
      noModel: "En tiedä mallia",
      addOwned: "Minun",
    },

    // Explanations behind the small "i" buttons
    info: {
      label: "Lisätietoa",
      haveIt:
        "Merkitse tästä osa, jonka omistat jo, esimerkiksi vanhasta koneestasi. Omaa osaa ei lasketa hintaan eikä budjettiin. Jos valitset myös mallin, tarkistamme, että se sopii muihin osiin.",
      budgetSearch:
        "suosittelee sinulle osat budjettisi perusteella. Jos haluat kokoonpanoon jonkin tietyn osan, esimerkiksi tietyn näytönohjaimen, valitse se ensin yllä. Valitsemasi osat pidetään mukana ja lasketaan budjettiin. Omiksi merkittyjä osia ei lasketa.",
    },

    // Share link for a build in the builder
    share: {
      button: "Jaa kokoonpano",
      copied: "Linkki kopioitu ✓",
      copyByHand: "Kopioi linkki:",
      opening: "Avataan jaettua kokoonpanoa…",
      opened: (date: string | null) =>
        date ? `Avattu jaettu kokoonpano. Hinnat on haettu ${date}.` : "Avattu jaettu kokoonpano.",
      missing: (n: number) =>
        n === 1
          ? "1 osa ei enää löytynyt valikoimasta, joten sen paikka on tyhjä."
          : `${n} osaa ei enää löytynyt valikoimasta, joten niiden paikat ovat tyhjiä.`,
      broken: "Linkki on rikki tai vanhentunut, joten kokoonpanoa ei voitu avata.",
    },

    specs: {
      coresThreads: (cores: number, threads: number) => `${cores} ydintä / ${threads} säiettä`,
      coolerIncluded: "jäähdytin mukana",
      height: (mm: number) => `${mm} mm korkea`,
      upToWatts: (w: number) => `enintään ${w} W`,
      vram: (gb: number) => `${gb} GB VRAM`,
      cabling: {
        fully_modular: "täysin modulaarinen",
        semi_modular: "puolimodulaarinen",
        modular: "modulaarinen",
        non_modular: "ei-modulaarinen",
      } as Record<string, string>,
      gpuUpTo: (mm: number) => `näytönohjain enintään ${mm} mm`,
      coolerUpTo: (mm: number) => `jäähdytin enintään ${mm} mm`,
      clock: (ghz: number) => `${ghz.toLocaleString("fi-FI")} GHz`,
      cache: (mb: number) => `${mb} MB välimuisti`,
      colors: { black: "musta", white: "valkoinen", grey: "harmaa", wood: "puu" } as Record<string, string>,
    },

    preview: {
      label: "Kuva kokoonpanosta kotelon sivuikkunan läpi",
      cpu: "CPU",
      cooler: "Jäähdytin",
      storage: "SSD",
      psu: "PSU",
      owned: "katkoviiva = oma osa",
    },

    budget: {
      budget: "Budjetti",
      game: "Peli",
      submit: "Hae kokoonpano",
      searchPlaceholder: "Esim. 1200 € pelikone CS2:lle",
      minimum: (p: Params) => `Pienin budjetti, jolla ${p.game} yltää 60 fps:ään 1080p:llä: ${p.amount}.`,
      belowMinimum: (p: Params) =>
        `Budjetti on liian pieni: halvin kokoonpano, jolla ${p.game} yltää 60 fps:ään 1080p:llä, maksaa ${p.amount}.`,
      useMinimum: (amount: string) => `Käytä minimibudjettia (${amount})`,
    },

    result: {
      changeSearch: "← Muuta hakua",
      loading: "Lasketaan kokoonpanoa…",
      totalPrice: "Kokonaishinta",
      leftInBudget: "Budjettia jää",
      ownedParts: (parts: string[]) => `Omat osat, ei budjetissa: ${parts.map(lowerFirst).join(", ")}.`,
      keptParts: (parts: string[]) => `Kokoonpano on rakennettu valitsemiesi osien ympärille: ${parts.map(lowerFirst).join(", ")}.`,
      keptBadge: "Valintasi",
      ownedBadge: "Oma osa",
      editInBuilder: "Muokkaa kokoajassa",
      editInBuilderHint: "Etkö pidä jostain osasta? Avaa kokoonpano kokoajassa ja vaihda se.",
      fpsAt: (resolution: string) => `FPS, ${resolution}`,
      components: "Komponentit",
      fpsEstimate: "FPS-arvio",
      table: { part: "Osa", product: "Tuote", shop: "Kauppa", price: "Hinta" },
      why: "Miksi tämä kokoonpano",
      reasonsBasis: "Prosessoriluokitus ja prosessoripainotteisten pelien tavoiteluvut ovat oma arviomme, eivät mitattua tietoa.",
      noBuild: (p: Params) =>
        `Tällä budjetilla ei saa kokoonpanoa, joka yltää ${p.fps} fps:ään 1080p:llä. Halvin sellainen maksaa ${p.amount}.`,
      noBuildAtAll: (p: Params) =>
        `Valikoimasta ei löytynyt kokoonpanoa, joka yltäisi ${p.fps} fps:ään 1080p:llä valituilla osilla.`,
      noMarketCatalogue: (p: Params) =>
        `${p.country}: tälle maalle ei ole vielä vahvistettuja osia eikä hintoja, joten emme voi laskea kokoonpanoa emmekä antaa FPS-arviota.`,
      showFinland: "Siirry Suomen hintoihin",
      noBuildWithKept: (p: Params) =>
        `Valitsemasi osat eivät mahdu tähän budjettiin: halvin kokonainen kokoonpano niiden kanssa maksaa ${p.amount}.`,
      showMinimum: (amount: string) => `Näytä halvin kokoonpano (${amount})`,
      reasons: {
        boardForCpu: (p: Params) =>
          `Emolevy (${p.board}) valittiin prosessorin mukaan: halvin kantaan sopiva olisi ollut alemman sarjan piirisarja, jonka väylä ja virransyöttö rajoittaisivat tätä prosessoria.`,
        cpuFirst: (p: Params) =>
          `${p.game} on prosessoripainotteinen peli, joten prosessori (${p.cpu}) valittiin ennen näytönohjainta. Näytönohjaimen arvio on ${p.fps} fps 1440p:llä, jolla kokoonpano valitaan (tavoite ${p.target}).`,
        fasterOverBudgetSameCpu: (p: Params) =>
          `Samantasoisella prosessorilla ${p.card} olisi ollut ${p.pct} % nopeampi 1440p:llä, jolla kokoonpano valitaan, mutta se olisi ylittänyt budjetin ${p.over}:lla.`,
        fasterOverBudget: (p: Params) =>
          `${p.card} olisi ollut ${p.pct} % nopeampi 1440p:llä, jolla kokoonpano valitaan, mutta se olisi ylittänyt budjetin ${p.over}:lla.`,
        closeButCheaper: (p: Params) =>
          `${p.card} olisi ollut vain ${p.pct} % nopeampi mutta ${p.more} kalliimpi, joten valittiin edullisempi.`,
        fastestAvailable: (p: Params) => `${p.card} on nopein näytönohjain, jonka valikoimasta saa tähän kokoonpanoon.`,
      },
      notes: {
        noCooler: (p: Params) =>
          `Jäähdytin ei sisälly hintaan: prosessorin ${p.cpu} mukana ei tule jäähdytintä, joten hanki se erikseen.`,
        coolerUnknown: (p: Params) =>
          `Jäähdytin ei välttämättä sisälly hintaan: tarkista kaupasta, tuleeko prosessorin ${p.cpu} mukana jäähdytin.`,
        upgrades: (p: Params) => `Ylijäämä käytettiin: ${p.upgrades}.`,
        leftover: (p: Params) =>
          `Budjetista jää käyttämättä ${p.leftover}: sillä ei saa nopeampaa näytönohjainta eikä muita parannuksia.`,
      },
      upgradeNames: { cpu: "nopeampi prosessori", memory: "32 Gt muistia", psu: "Gold-tason virtalähde", latency: "pienemmän latenssin muistiin", storage: "lisää tallennustilaa" },
    },

    fps: {
      estimate: "Arvio",
      gameSearch: "Peli",
      gameSearchPlaceholder: "Hae peliä…",
      noGames: "Ei osumia.",
      groupMeasured: "Mitattu",
      groupEstimated: "Arvio",
      proxyNote: (p: Params) =>
        `Tälle pelille ei ole omia mittauksia: arvio perustuu ${p.game}-mittauksiin.`,
      noEstimate: "Tälle näytönohjaimelle ei ole vielä arviota.",
      settings: { low: "Matala", medium: "Keskitaso", high: "Korkea", ultra: "Ultra" },
      average: "Keskiarvo",
      low1: "1 % low",
      frameTime: "Kuvan aika",
      lowFrameTime: "Kuvan aika (1 % low)",
      tableSettings: "Asetus",
      frameTimeNote:
        "Kuvan ajat on laskettu kuvataajuudesta (1000 ÷ fps), ei mitattu erikseen. Lähteet eivät julkista 0,1 %:n low -lukua, joten sitä ei näytetä.",
      noLow: "Tälle yhdistelmälle ei ole 1 %:n low -lukua lähteessä, joten sitä ei näytetä.",
      cpuBound: "Prosessori rajoittaa tässä: nopeampi näytönohjain ei nosta lukua.",
      standIn: (card: string) =>
        `Tälle näytönohjaimelle ei ole omaa lähdettä, joten arvio perustuu ${card}:n tuloksiin (lähes sama suorituskyky).`,
      ramNeed: (p: Params) => `Peli ilmoittaa tarvitsevansa ${p.gb} GB muistia.`,
      reference: (p: Params) =>
        `Arvio on laskettu valitulle näytönohjaimelle. Prosessorin oletetaan olevan vähintään ${p.cpu} -tasoa; hitaammalla fps voi jäädä pienemmäksi.`,
      source: (p: Params) => `Lähde: ${p.name}, haettu ${p.date}. Kyse on arviosta, ei laboratoriomittauksesta.`,
    },

    // Compatibility issues. The engine returns a code + params, the UI turns them into text.
    issues: {
      socketMismatch: (p: Params) => `Prosessorin kanta ${p.cpuSocket} ei sovi ${p.boardSocket}-emolevyyn.`,
      memoryMismatch: (p: Params) => `${p.memoryType}-muisti ei sovi ${p.boardType}-emolevyyn.`,
      coolerSocket: (p: Params) => `Jäähdytin ei tue ${p.socket}-kantaa.`,
      formFactor: (p: Params) => `${p.formFactor}-emolevy ei mahdu tähän koteloon.`,
      gpuLength: (p: Params) => `Näytönohjain on ${p.length} mm pitkä, koteloon mahtuu ${p.max} mm.`,
      coolerHeight: (p: Params) => `Jäähdytin on ${p.height} mm korkea, koteloon mahtuu ${p.max} mm.`,
      psuTooWeak: (p: Params) => `Virtalähde (${p.psu} W) on heikompi kuin arvioitu kulutus ${p.draw} W.`,
      psuLowHeadroom: (p: Params) =>
        `Virtalähteessä on vähän varaa: ${p.psu} W, kun kulutus on noin ${p.draw} W. Suositus ${p.recommended} W.`,
      psuBelowMinimum: (p: Params) =>
        `Virtalähde (${p.psu} W) on pienempi kuin näytönohjaimen valmistajan vähimmäissuositus ${p.minimum} W.`,
      needsCooler: () => "Tämän prosessorin mukana ei tule jäähdytintä. Lisää jäähdytin.",
      needsGpu: () => "Tässä prosessorissa ei ole integroitua grafiikkaa. Lisää näytönohjain.",
      ownedModelUnknown: (p: OwnedParams) =>
        `Ei voida tarkistaa, koska oman ${FI_GENITIVE[p.category] ?? p.category} mallia ei tiedetä: ${p.checks
          .map((c) => FI_CHECKS[c] ?? c)
          .join(", ")}. Valitse malli, niin tarkistamme.`,
      laptopMemory: () => "Tämä on kannettavan tietokoneen muisti (SO-DIMM), eikä se sovi pöytäkoneen emolevyyn.",
      socketUnknown: () => "Prosessorin ja emolevyn kantaa ei voitu verrata, koska tieto puuttuu.",
      memoryUnknown: () => "Muistin ja emolevyn muistityyppiä ei voitu verrata, koska tieto puuttuu.",
      coolerSocketUnknown: () => "Jäähdyttimen kantatukea ei voitu tarkistaa.",
      formFactorUnknown: () => "Emolevyn mahtumista koteloon ei voitu tarkistaa, koska kotelon tukemat emolevykoot puuttuvat.",
      gpuLengthUnknown: () => "Näytönohjaimen mahtumista koteloon ei voitu tarkistaa, koska mitat puuttuvat.",
      coolerHeightUnknown: () => "Jäähdyttimen mahtumista koteloon ei voitu tarkistaa, koska mitat puuttuvat.",
      powerUnknown: () => "Virtalähteen riittävyyttä ei voitu tarkistaa, koska osien virrankulutus puuttuu.",
    },
  },

  en: {
    locale: "en-IE",

    languageName: "English",
    switchLanguage: "Language",
    a11y: { skipToContent: "Skip to content" },
    nav: { builder: "Builder" },
    landing: {
      title: "A gaming PC for your budget, at Finnish prices",
      titleAccent: "at Finnish prices",
      lead: "Tell us your budget and the game you play. You get a compatible build with up-to-date prices from Finnish shops and an honest FPS estimate.",
      budgetTitle: "Search by budget",
      builderPrompt: "Rather pick the parts yourself?",
      openBuilder: "Open the builder →",
      upgradeNote: "Upgrading an old PC? Mark the parts you already have in the builder and they're left out of the price.",
      compatTitle: "Compatibility",
      compatText: "Socket, memory, dimensions and power. We also tell you what we couldn't check.",
      fpsTitle: "Honest FPS",
      fpsText: "An estimate as a range, not a single promise.",
      catalogTitle: (n: number) => `${n.toLocaleString("en-IE")} parts`,
      catalogText: (shops: string, date: string) => `${shops} · updated ${date}`,
      example: "example",
      moreParts: (n: number) => `+ ${n} more parts`,
      allFit: "All parts fit together",
    },
    meta: {
      title: "BuildWise",
      description: "PC builds with Finnish retailer prices and an honest FPS estimate",
    },
    footer: (shops: string, date: string) => `Prices from ${shops}. Updated ${date}.`,

    categories: {
      cpu: "Processor",
      cooler: "CPU cooler",
      motherboard: "Motherboard",
      memory: "Memory",
      gpu: "Graphics card",
      storage: "Storage",
      psu: "Power supply",
      case: "Case",
    },

    countries: {
      label: "Country",
      fi: "Finland",
      id: "Indonesia",
      sg: "Singapore",
      kr: "South Korea",
      jp: "Japan",
    },

    builder: {
      title: "Your build",
      clearAll: "Clear all",
      choose: (category: string) => `+ Choose ${lowerFirst(category)}`,
      driveN: (n: number) => `Storage ${n}`,
      addDrive: (rows: number, max: number) => `+ Add another drive (${rows}/${max})`,
      change: "Change",
      remove: (category: string) => `Remove ${lowerFirst(category)}`,
      total: "Total",
      powerDraw: "Estimated power draw",
      partsChosen: "Parts chosen",
      // "I already have this part" (owned parts are not counted in the price or the budget)
      ownedBadge: "Your part",
      ownedNoModel: "Your part, model not known",
      ownedNoModelHint: "Choose the model if you want us to check compatibility.",
      chooseModel: "Choose model",
      notOwned: "buy new",
      ownedParts: "Your own parts (not in price)",
      budgetOwnedNote: (parts: string[]) =>
        `The budget is not spent on parts you already own. Your own parts chosen: ${parts.length}${parts.length > 0 ? ` (${parts.map(lowerFirst).join(", ")})` : ""}.`,
      budgetKeptNote: (parts: string[]) =>
        `The parts you chose stay in the build and come out of the budget: ${parts.map(lowerFirst).join(", ")}.`,
      budgetKeptOver: (price: string) => `The parts you chose (${price}) cost more than the budget.`,
      compatibility: "Compatibility",
      addPartsToCheck: "Add parts to check compatibility.",
      checksSummary: (p: Params) => `✓ ${p.done}/${p.total} checks ran, no problems found.`,
      checksNone: "No check could run yet.",
      checksWaiting: (p: Params) => `Waiting for parts: ${p.parts}.`,
      powerFromMinimum: "The graphics card manufacturer's minimum for the whole build.",
      fpsTitle: "FPS estimate",
      fpsMockNote: "Mock estimate based on the graphics card only.",
      chooseGpuForFps: "Choose a graphics card to see an estimate.",
      budgetCard: "Not sure where to start? Pick parts for my budget",
    },

    picker: {
      title: (category: string) => `Choose ${lowerFirst(category)}`,
      searchPlaceholder: "Search by name…",
      close: "Close",
      add: "Add",
      shops: (n: number) => `${n} shops`,
      noMatches: (query: string) => `No parts match “${query}”.`,
      emptyCategory: "Parts in this category have not been scraped yet.",
      // The category has parts, but none of them is sold in the chosen country.
      emptyMarket: "No parts in this category are sold in this country yet.",
      // Spec filters (issue #25)
      facets: {
        socket: "Socket",
        memoryType: "Memory type",
        formFactor: "Size",
        vendor: "Vendor",
        interface: "Interface",
        wattage: "Wattage",
        caseSize: "Case size",
        capacity: "Capacity",
        cpuVendor: "Vendor",
        cpuSeries: "Series",
        boardVendor: "Vendor",
        chipset: "Chipset",
        wifi: "WiFi",
        moduleCount: "Modules",
        moduleSize: "Module size",
        gpuGeneration: "Generation",
        vram: "Memory",
        cabling: "Cabling",
        modularType: "Modularity",
      } as Record<string, string>,
      cabling: { modular: "Modular", non_modular: "Non-modular" } as Record<string, string>,
      modularType: {
        fully_modular: "Fully",
        semi_modular: "Semi",
        modular: "Not specified",
      } as Record<string, string>,
      gpuGeneration: {
        "rtx-50": "RTX 50",
        "rtx-40": "RTX 40",
        "rtx-30": "RTX 30",
        "rtx-20": "RTX 20",
        "gtx-16": "GTX 16",
        "gtx-10": "GTX 10",
        "nvidia-other": "Other NVIDIA",
        "rx-9000": "RX 9000",
        "rx-7000": "RX 7000",
        "rx-6000": "RX 6000",
        "amd-other": "Other AMD",
        "arc-b": "Arc B",
        "arc-a": "Arc A",
        "intel-other": "Other Intel",
      } as Record<string, string>,
      vramOver16: "Over 16 GB",
      wifi: { yes: "Yes", no: "No" } as Record<string, string>,
      cpuSeries: {
        "ryzen-3": "Ryzen 3",
        "ryzen-5": "Ryzen 5",
        "ryzen-7": "Ryzen 7",
        "ryzen-9": "Ryzen 9",
        threadripper: "Threadripper",
        "amd-other": "Other AMD",
        "core-i3": "Core i3",
        "core-i5": "Core i5",
        "core-i7": "Core i7",
        "core-i9": "Core i9",
        "core-ultra-5": "Core Ultra 5",
        "core-ultra-7": "Core Ultra 7",
        "core-ultra-9": "Core Ultra 9",
        "intel-other": "Other Intel",
      } as Record<string, string>,
      price: "Price",
      priceMin: "min",
      priceMax: "max",
      priceRange: (min: string | null, max: string | null) =>
        min !== null && max !== null ? `Price ${min}–${max} €` : min !== null ? `Price from ${min} €` : `Price up to ${max} €`,
      priceInverted: "Minimum is greater than maximum",
      sortLabel: "Sort by",
      sort: { cheapest: "Cheapest first", priciest: "Most expensive first", name: "Name A–Z" } as Record<string, string>,
      unknown: "Not known",
      wattage: {
        "w-lt600": "under 600 W",
        "w-600-749": "600–749 W",
        "w-750-999": "750–999 W",
        "w-gte1000": "1000 W or more",
      } as Record<string, string>,
      capacity: {
        "c-lt500": "under 500 GB",
        "c-500": "500 GB",
        "c-1tb": "1 TB",
        "c-2tb": "2 TB",
        "c-4tb": "4 TB",
        "c-gt4tb": "over 4 TB",
      } as Record<string, string>,
      interfaceGroups: {
        sata: "SATA",
        "pcie-3": "PCIe 3.0",
        "pcie-4": "PCIe 4.0",
        "pcie-5": "PCIe 5.0",
      } as Record<string, string>,
      other: "Other",
      moreOptions: (hidden: number) => `Show ${hidden} more`,
      // Dropdown button with ticked options: "Brand: ASUS, MSI", "Brand: ASUS +2"
      filterSummary: (label: string, values: string[]) =>
        values.length <= 2 ? `${label}: ${values.join(", ")}` : `${label}: ${values[0]} +${values.length - 1}`,
      filters: "Filters",
      clearFilters: "Clear filters",
      resultCount: (shown: number, total: number) => `${shown} / ${total} parts`,
      showMore: (hidden: number) => `Show more (${hidden} left)`,
      loading: "Loading parts…",
      loadError: "Couldn't load the parts. Close this window and try again.",
      compatibleOnly: (hidden: number) =>
        `Showing only parts that fit this build. ${hidden} ${hidden === 1 ? "part" : "parts"} hidden.`,      showAll: "Show all",
      showingAll: "Also showing parts that don't fit this build.",
      showCompatibleOnly: "Show compatible only",
      noFilterMatches: "No parts match the selected filters.",
      // "I already have this part"
      haveIt: (category: string) => `I already have my own ${lowerFirst(category)}`,
      haveItHint: "not counted in the price or the budget",
      haveItHelp: "Pick your model from the list so we can check compatibility.",
      noModel: "I don't know the model",
      addOwned: "Mine",
    },

    info: {
      label: "More info",
      haveIt:
        "Mark a part you already own here, for example from your old PC. Your own part is not counted in the price or the budget. If you also pick the model, we check that it fits the other parts.",
      budgetSearch:
        "suggests parts for you based on your budget. If you want a specific part in the build, such as a certain graphics card, choose it above first. The parts you choose stay in and count toward the budget. Parts marked as your own are not counted.",
    },

    share: {
      button: "Share build",
      copied: "Link copied ✓",
      copyByHand: "Copy the link:",
      opening: "Opening the shared build…",
      opened: (date: string | null) =>
        date ? `Opened a shared build. Prices as of ${date}.` : "Opened a shared build.",
      missing: (n: number) =>
        n === 1
          ? "1 part is no longer sold, so its slot is empty."
          : `${n} parts are no longer sold, so their slots are empty.`,
      broken: "The link is broken or out of date, so the build could not be opened.",
    },

    specs: {
      coresThreads: (cores: number, threads: number) => `${cores} cores / ${threads} threads`,
      coolerIncluded: "cooler included",
      height: (mm: number) => `${mm} mm tall`,
      upToWatts: (w: number) => `up to ${w} W`,
      vram: (gb: number) => `${gb} GB VRAM`,
      cabling: {
        fully_modular: "fully modular",
        semi_modular: "semi-modular",
        modular: "modular",
        non_modular: "non-modular",
      } as Record<string, string>,
      gpuUpTo: (mm: number) => `GPU up to ${mm} mm`,
      coolerUpTo: (mm: number) => `cooler up to ${mm} mm`,
      clock: (ghz: number) => `${ghz.toLocaleString("en-IE")} GHz`,
      cache: (mb: number) => `${mb} MB cache`,
      colors: { black: "black", white: "white", grey: "grey", wood: "wood" } as Record<string, string>,
    },

    preview: {
      label: "Picture of the build through the case side window",
      cpu: "CPU",
      cooler: "Cooler",
      storage: "SSD",
      psu: "PSU",
      owned: "dashed = your own part",
    },

    budget: {
      budget: "Budget",
      game: "Game",
      submit: "Find my build",
      searchPlaceholder: "e.g. €1200 gaming PC for CS2",
      minimum: (p: Params) => `The smallest budget that runs ${p.game} at 60 fps in 1080p: ${p.amount}.`,
      belowMinimum: (p: Params) =>
        `This budget is too small: the cheapest build that runs ${p.game} at 60 fps in 1080p costs ${p.amount}.`,
      useMinimum: (amount: string) => `Use the minimum budget (${amount})`,
    },

    result: {
      changeSearch: "← Change search",
      loading: "Putting your build together…",
      totalPrice: "Total price",
      leftInBudget: "Left in budget",
      ownedParts: (parts: string[]) => `Your own parts, not in the budget: ${parts.map(lowerFirst).join(", ")}.`,
      keptParts: (parts: string[]) => `Built around the parts you chose: ${parts.map(lowerFirst).join(", ")}.`,
      keptBadge: "Your pick",
      ownedBadge: "Your part",
      editInBuilder: "Edit in builder",
      editInBuilderHint: "Not happy with a part? Open the build in the builder and swap it.",
      fpsAt: (resolution: string) => `FPS, ${resolution}`,
      components: "Components",
      fpsEstimate: "FPS estimate",
      table: { part: "Part", product: "Product", shop: "Shop", price: "Price" },
      why: "Why this build",
      reasonsBasis: "The processor classes and the frame-rate targets for processor-heavy games are our own judgement, not measured data.",
      noBuild: (p: Params) =>
        `No build reaches ${p.fps} fps at 1080p on this budget. The cheapest one that does costs ${p.amount}.`,
      noBuildAtAll: (p: Params) =>
        `No build in the catalogue reaches ${p.fps} fps at 1080p with the parts you chose.`,
      noMarketCatalogue: (p: Params) =>
        `${p.country}: this country has no verified parts or prices yet, so we can't put a build together or give an FPS estimate.`,
      showFinland: "Switch to Finnish prices",
      noBuildWithKept: (p: Params) =>
        `The parts you chose do not fit this budget: the cheapest complete build with them costs ${p.amount}.`,
      showMinimum: (amount: string) => `Show the cheapest build (${amount})`,
      reasons: {
        boardForCpu: (p: Params) =>
          `The motherboard (${p.board}) was chosen for the processor: the cheapest board in that socket would have been a lower-series chipset whose slot and power delivery would hold this processor back.`,
        cpuFirst: (p: Params) =>
          `${p.game} is a processor-heavy game, so the processor (${p.cpu}) was chosen before the graphics card. The card's estimate is ${p.fps} fps at 1440p (target ${p.target}).`,
        fasterOverBudgetSameCpu: (p: Params) =>
          `With a processor of the same level, the ${p.card} would have been ${p.pct}% faster at 1440p, but it would have gone ${p.over} over budget.`,
        fasterOverBudget: (p: Params) =>
          `The ${p.card} would have been ${p.pct}% faster at 1440p, but it would have gone ${p.over} over budget.`,
        closeButCheaper: (p: Params) =>
          `The ${p.card} would have been only ${p.pct}% faster but ${p.more} more expensive, so the cheaper card was picked.`,
        fastestAvailable: (p: Params) => `The ${p.card} is the fastest graphics card in the catalogue for this build.`,
      },
      notes: {
        noCooler: (p: Params) =>
          `A cooler is not in the price: the ${p.cpu} comes without one, so buy one separately.`,
        coolerUnknown: (p: Params) =>
          `A cooler may not be in the price: check with the shop whether the ${p.cpu} comes with one.`,
        upgrades: (p: Params) => `The leftover budget went to: ${p.upgrades}.`,
        leftover: (p: Params) =>
          `${p.leftover} of the budget is left unspent: it does not buy a faster graphics card or any other upgrade.`,
      },
      upgradeNames: { cpu: "a faster processor", memory: "32 GB of memory", psu: "a Gold power supply", latency: "lower-latency memory", storage: "more storage" },
    },

    fps: {
      estimate: "Estimate",
      gameSearch: "Game",
      gameSearchPlaceholder: "Search for a game…",
      noGames: "No matches.",
      groupMeasured: "Measured",
      groupEstimated: "Estimated",
      proxyNote: (p: Params) =>
        `This game has no measurements of its own: the estimate uses the ${p.game} figures.`,
      noEstimate: "No estimate for this graphics card yet.",
      settings: { low: "Low", medium: "Medium", high: "High", ultra: "Ultra" },
      average: "Average",
      low1: "1% low",
      frameTime: "Frame time",
      lowFrameTime: "Frame time (1% low)",
      tableSettings: "Setting",
      frameTimeNote:
        "Frame times are computed from the frame rate (1000 ÷ fps), not measured separately. The sources publish no 0.1% low, so none is shown.",
      noLow: "The source has no 1% low for this combination, so none is shown.",
      cpuBound: "The processor is the limit here: a faster graphics card would not raise this.",
      standIn: (card: string) =>
        `The source does not list this card, so the estimate uses the ${card}'s figures (near-identical performance).`,
      ramNeed: (p: Params) => `The game states it needs ${p.gb} GB of memory.`,
      reference: (p: Params) =>
        `The estimate is for the chosen graphics card. It assumes a processor at least as fast as an ${p.cpu}; with a slower one, fps may be lower.`,
      source: (p: Params) => `Source: ${p.name}, retrieved ${p.date}. This is an estimate, not a lab measurement.`,
    },

    issues: {
      socketMismatch: (p: Params) => `CPU socket ${p.cpuSocket} does not fit a ${p.boardSocket} motherboard.`,
      memoryMismatch: (p: Params) => `${p.memoryType} memory does not fit a ${p.boardType} motherboard.`,
      coolerSocket: (p: Params) => `Cooler does not support the ${p.socket} socket.`,
      formFactor: (p: Params) => `An ${p.formFactor} motherboard does not fit this case.`,
      gpuLength: (p: Params) => `Graphics card is ${p.length} mm long, the case fits ${p.max} mm.`,
      coolerHeight: (p: Params) => `Cooler is ${p.height} mm tall, the case fits ${p.max} mm.`,
      psuTooWeak: (p: Params) => `Power supply (${p.psu} W) is below the estimated draw of ${p.draw} W.`,
      psuLowHeadroom: (p: Params) =>
        `Power supply has little headroom: ${p.psu} W for ~${p.draw} W. Aim for ${p.recommended} W.`,
      psuBelowMinimum: (p: Params) =>
        `Power supply (${p.psu} W) is below the minimum the graphics card manufacturer specifies (${p.minimum} W).`,
      needsCooler: () => "This CPU is sold without a cooler. Add one.",
      needsGpu: () => "This CPU has no integrated graphics. Add a graphics card.",
      ownedModelUnknown: (p: OwnedParams) =>
        `Can't check ${p.checks.map((c) => EN_CHECKS[c] ?? c).join(", ")}: the model of your own ${
          EN_PART[p.category] ?? p.category
        } isn't known. Choose the model to check it.`,
      laptopMemory: () => "This is laptop memory (SO-DIMM) and does not fit a desktop motherboard.",
      socketUnknown: () => "Could not compare CPU and motherboard sockets: data is missing.",
      memoryUnknown: () => "Could not compare memory types: data is missing.",
      coolerSocketUnknown: () => "Could not check the cooler's socket support.",
      formFactorUnknown: () => "Could not check if the motherboard fits the case: supported board sizes are missing.",
      gpuLengthUnknown: () => "Could not check if the graphics card fits the case: dimensions are missing.",
      coolerHeightUnknown: () => "Could not check if the cooler fits the case: dimensions are missing.",
      powerUnknown: () => "Could not check the power supply: power draw of the parts is missing.",
    },
  },
} as const;

export type Locale = keyof typeof strings;

// Default language: what the server renders and what a first-time visitor sees.
// The user can switch language in the header (lib/locale.js remembers the choice).
export const DEFAULT_LOCALE: Locale = "fi";

// Default-language texts for server-only code. Components use `useT()` from lib/locale.js.
export const t = strings[DEFAULT_LOCALE];
