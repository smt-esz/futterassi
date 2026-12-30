// Artikelverzeichnis für die Einkaufsliste.
//
// Rezepte nennen dieselbe Sache unterschiedlich ("Tomate", "Tomaten, gehackt").
// Hier steht, welcher Artikel im Laden gemeint ist, in welcher Abteilung er
// liegt und wie Stück, Gramm und Löffel zusammengerechnet werden.
// Die Stückgewichte und Dosengrößen sind grobe Richtwerte zum Einkaufen.
//
// Zeile: [Schlüssel, Name, Abteilung, Muster, Angaben]
//   Muster  wird auf den kleingeschriebenen Namen ohne Umlaute angewendet (ä = ae).
//           Die erste passende Zeile gewinnt, Genaueres steht deshalb weiter oben.
//   ganz    Muster prüft den ganzen Namen, sonst nur den Teil vor Komma und "oder".
//   roh     Muster prüft den ganzen Namen samt Klammern.
//   st      Gramm je Stück. Der Artikel wird in Stück eingekauft.
//   pack    [Einzahl, Mehrzahl, Gramm]. Der Artikel wird in dieser Packung eingekauft.
//   bund, scheibe, stueck, el, tl: Gramm je Einheit zum Umrechnen
//   vorrat  gehört von Haus aus zum Grundvorrat
//   viel    ab so viel Gramm fragt die App beim Grundvorrat nach
//   ohne    Menge ist beim Einkaufen egal, es steht nur der Name auf der Liste
const ABTEILUNGEN = [
  ["obst", "Obst und Gemüse"],
  ["brot", "Brot und Wraps"],
  ["fleisch", "Fleisch und Fisch"],
  ["kuehl", "Kühlregal"],
  ["trocken", "Nudeln, Reis, Hülsenfrüchte"],
  ["dosen", "Dosen, Saucen, Gläser"],
  ["gewuerz", "Öl, Essig, Gewürze"],
  ["backen", "Backen und Nüsse"],
  ["snack", "Süßes und Snacks"],
  ["tk", "Tiefkühl"],
  ["sonst", "Sonstiges"]
];

// Wie viele Tage nach dem letzten Einkauf etwas noch im Haus sein kann.
const ABTEILUNG_HALTBAR = { trocken: 120, dosen: 180, gewuerz: 180, backen: 120, tk: 60 };

const STAPEL = { vorrat: true, ohne: true };
const KRAUT = { pack: ["Bund", "Bund", 30], el: 4, tl: 1.5, stueck: 0.5, zweig: 2 };

const ARTIKEL = [
  // Getrocknet, gemahlen, tiefgekühlt: entscheidet sich erst am ganzen Namen
  ["gewuerzmischung", "Gewürzmischung", "gewuerz", /gewuerzmischung|taco-gewuerz/, { ganz: true, ohne: true }],
  ["bruehe", "Gemüsebrühe", "gewuerz", /gemuesebruehe/, { ganz: true, ...STAPEL }],
  ["huehnerbruehe", "Hühnerbrühe", "gewuerz", /huehnerbruehe/, { ganz: true, ohne: true }],
  ["rinderbruehe", "Rinderbrühe", "gewuerz", /rinderbruehe/, { ganz: true, ohne: true }],
  ["rauchpaprika", "Rauchpaprika", "gewuerz", /rauchpaprika|paprika.*geraeuchert/, { ganz: true, ...STAPEL }],
  ["paprikapulver", "Paprikapulver", "gewuerz", /paprikapulver|paprikagewuerz|paprika.*(edelsuess|rosenscharf|suess)/, { ganz: true, ...STAPEL }],
  ["ingwer-gemahlen", "Ingwer, gemahlen", "gewuerz", /ingwer.*gemahlen/, { ganz: true, ...STAPEL }],
  ["koriander-gemahlen", "Koriander, gemahlen", "gewuerz", /koriander, gemahlen|gemahlener koriander/, { ganz: true, ...STAPEL }],
  ["thymian-trocken", "Thymian, getrocknet", "gewuerz", /thymian.*getrocknet|getrockneter thymian/, { ganz: true, ...STAPEL }],
  ["oregano", "Oregano", "gewuerz", /oregano/, { ganz: true, ...STAPEL }],
  ["basilikum-trocken", "Basilikum, getrocknet", "gewuerz", /getrockneter? basilikum|basilikum, getrocknet/, { ganz: true, ...STAPEL }],
  ["erbsen-tk", "Erbsen, TK", "tk", /^erbsen/, { ganz: true }],
  ["edamame", "Edamame, TK", "tk", /edamame/, { ganz: true }],
  ["brokkoli-tk", "Brokkoli, TK", "tk", /brokkoli.*\btk/, { ganz: true }],
  ["spinat-tk", "Spinat, gehackt, TK", "tk", /spinat.*\btk/, { ganz: true }],
  ["beeren-tk", "Beeren, TK", "tk", /(gefrorene|tk).*beeren|beeren.*(\btk|tiefgekuehlt)/, { ganz: true }],
  ["jalapeno-glas", "Jalapeños im Glas", "dosen", /jalapeno.*konserviert/, { ganz: true, ohne: true }],
  ["chili-dose", "Grüne Chilis, Dose", "dosen", /chilis aus der dose/, { ganz: true, pack: ["Dose", "Dosen", 115] }],

  ["buttermilch-dressing", "Buttermilch-Zitronen-Dressing", "dosen", /buttermilch-zitronen/],
  ["tomaten-dose", "Stückige Tomaten", "dosen", /tomaten.*dose|stueckige tomaten/, { roh: true, pack: ["Dose", "Dosen", 400] }],

  // Fleischersatz und Tofu vor Fleisch und Käse
  ["vegan-kaese", "Veganer Reibekäse", "kuehl", /veganer (kaese|cheddar)/],
  ["vegan-bacon", "Veganer Bacon", "kuehl", /veganer bacon/],
  ["vegan-chicken", "Veganer Chicken-Ersatz", "kuehl", /veganer chicken/],
  ["vegan-mayo", "Vegane Mayonnaise", "dosen", /vegane mayonnaise/, { ohne: true }],
  ["veggie-hack", "Veggie-Hack", "kuehl", /veggie-hack/],
  ["veggie-wurst", "Vegetarische Würstchen", "kuehl", /vegetarische wuerstchen/, { st: 50 }],
  ["raeuchertofu", "Räuchertofu", "kuehl", /raeuchertofu/],
  ["seidentofu", "Seidentofu", "kuehl", /seidentofu/],
  ["tofu", "Tofu, fest", "kuehl", /tofu/],
  ["falafel", "Falafel", "kuehl", /falafel/],
  ["tvp", "TVP (Sojagranulat)", "trocken", /^tvp|sojagranulat/],

  // Gewürze, Öl, Essig
  ["olivenoel", "Olivenöl", "gewuerz", /olivenoel/, STAPEL],
  ["sesamoel", "Sesamöl", "gewuerz", /sesamoel/, STAPEL],
  ["oel", "Öl zum Braten", "gewuerz", /^(pflanzliches oel|bratoel|oel|rapsoel|sonnenblumenoel)\b/, STAPEL],
  ["balsamico-hell", "Heller Balsamico", "gewuerz", /balsamico, hell|weisser balsam|^balsamico/, STAPEL],
  ["apfelessig", "Apfelessig", "gewuerz", /apfelessig/, STAPEL],
  ["rotweinessig", "Rotweinessig", "gewuerz", /rotweinessig/, STAPEL],
  ["reisessig", "Reisessig", "gewuerz", /reisessig/, STAPEL],
  ["essig", "Weißweinessig", "gewuerz", /weissweinessig|^essig/, STAPEL],
  ["salz", "Salz", "gewuerz", /^(wenig )?(meer)?salz\b/, STAPEL],
  ["pfeffer", "Pfeffer", "gewuerz", /^(schwarzer |frischer )?pfeffer/, STAPEL],
  ["chiliflocken", "Chiliflocken", "gewuerz", /chiliflocken|chilipulver|^chili$/, STAPEL],
  ["currypulver", "Currypulver", "gewuerz", /curry/, STAPEL],
  ["kreuzkuemmel", "Kreuzkümmel", "gewuerz", /kreuzkuemmel/, STAPEL],
  ["kuemmel", "Kümmel", "gewuerz", /^kuemmel/, STAPEL],
  ["kurkuma", "Kurkuma", "gewuerz", /kurkuma/, STAPEL],
  ["kardamom", "Kardamom", "gewuerz", /kardamom/, STAPEL],
  ["piment", "Piment", "gewuerz", /piment/, STAPEL],
  ["nelken", "Nelkenpulver", "gewuerz", /nelken/, STAPEL],
  ["zimt", "Zimt", "gewuerz", /zimt/, STAPEL],
  ["muskat", "Muskat", "gewuerz", /muskat/, STAPEL],
  ["lorbeer", "Lorbeerblätter", "gewuerz", /lorbeer/, STAPEL],
  ["knoblauchpulver", "Knoblauchpulver", "gewuerz", /knoblauchpulver|knoblauch, granuliert|knoblauchgranulat/, { ganz: true, ...STAPEL }],
  ["zwiebelpulver", "Zwiebelpulver", "gewuerz", /zwiebelpulver/, STAPEL],
  ["sojasauce", "Sojasauce, salzreduziert", "gewuerz", /sojaso(ss|s|uc)|sojasauce/, STAPEL],
  ["worcester", "Worcestershiresauce", "gewuerz", /worcester/, STAPEL],
  ["naehrhefe", "Hefeflocken (Nährhefe)", "gewuerz", /naehrhefe|hefeflocken/, STAPEL],
  ["harissa", "Harissa-Paste", "dosen", /harissa/, { ohne: true }],
  ["chipotle", "Chipotle-Paste", "dosen", /chipotle/, { ohne: true }],
  ["chilisauce", "Chilisauce", "dosen", /chilisauce|sweet-chili/, { ohne: true }],

  // Obst und Gemüse
  ["knoblauch", "Knoblauch", "obst", /knoblauch/, { pack: ["Knolle", "Knollen", 40], stueck: 4 }],
  ["zwiebel-rot", "Rote Zwiebeln", "obst", /rote zwiebel/, { st: 90 }],
  ["fruehlingszwiebel", "Frühlingszwiebeln", "obst", /fruehlingszwiebel/, { pack: ["Bund", "Bund", 100], stueck: 15 }],
  ["roestzwiebeln", "Röstzwiebeln", "dosen", /roestzwiebel/, { ohne: true }],
  ["zwiebel", "Zwiebeln", "obst", /zwiebel/, { st: 90 }],
  ["tomaten-passiert", "Passierte Tomaten", "dosen", /passierte tomaten/, { pack: ["Packung", "Packungen", 500] }],
  ["tomatenmark", "Tomatenmark", "dosen", /tomatenmark/, STAPEL],
  ["salsa", "Tomaten-Salsa", "dosen", /salsa/, { ohne: true }],
  ["kirschtomaten", "Kirschtomaten", "obst", /(kirsch|cherry|cocktail)tomate/, { stueck: 12 }],
  ["fleischtomaten", "Große Fleischtomaten", "obst", /fleischtomate/, { st: 250 }],
  ["tomaten", "Tomaten", "obst", /tomate/, { st: 100, scheibe: 15 }],
  ["paprika", "Paprika", "obst", /paprika/, { st: 160 }],
  ["gewuerzgurken", "Gewürzgurken", "dosen", /gewuerzgurke|salzgurke/, { pack: ["Glas", "Gläser", 360], stueck: 40 }],
  ["gurke", "Salatgurke", "obst", /gurke/, { st: 400, scheibe: 8 }],
  ["zucchini", "Zucchini", "obst", /zucchini/, { st: 220 }],
  ["aubergine", "Auberginen", "obst", /melanzani|aubergine/, { st: 300 }],
  ["karotte", "Karotten", "obst", /karotte|moehre/, { st: 90 }],
  ["suesskartoffel", "Süßkartoffeln", "obst", /suesskartoffel/, { st: 300 }],
  ["kartoffel-mehlig", "Kartoffeln, mehligkochend", "obst", /kartoffeln, mehlig|mehligkochende kartoffel/, { ganz: true }],
  ["kartoffel", "Kartoffeln, festkochend", "obst", /kartoffel/, { stueck: 120 }],
  ["avocado", "Avocados", "obst", /avocado/, { st: 160 }],
  ["brokkoli", "Brokkoli", "obst", /brokkoli/, { st: 400 }],
  ["fenchel", "Fenchel", "obst", /fenchel/, { st: 250 }],
  ["spinat", "Babyspinat", "obst", /spinat/],
  ["champignons", "Champignons", "obst", /champignon/],
  ["seitlinge", "Kräuterseitlinge", "obst", /seitling/],
  ["austernpilze", "Austernpilze", "obst", /austernpilz/],
  ["eisbergsalat", "Eisbergsalat", "obst", /eisbergsalat/, { st: 400 }],
  ["salatherz", "Romana-Salatherzen", "obst", /salatherz|roemersalat/, { st: 150 }],
  ["salatcreme", "Salatcreme", "dosen", /salatcreme/, { ohne: true }],
  ["salat", "Blattsalat", "obst", /pfluecksalat|salatblaett|^salat$/, { pack: ["Kopf", "Köpfe", 200], stueck: 20 }],
  ["bohnen-gruen", "Grüne Bohnen", "obst", /buschbohnen|gruene bohnen/],
  ["chilischote", "Frische Chilischote", "obst", /chilischote/, { st: 15 }],
  ["jalapeno", "Frische Jalapeño", "obst", /jalapeno/, { st: 20 }],
  ["ingwer", "Ingwer, frisch", "obst", /ingwer/, { pack: ["Stück", "Stücke", 60], stueck: 25 }],
  ["zitrone", "Zitronen", "obst", /zitrone/, { st: 40 }],
  ["limette", "Limetten", "obst", /limette/, { st: 30, tl: 5 }],
  ["orange", "Orangen", "obst", /orange/, { st: 200 }],
  ["banane", "Bananen", "obst", /banane/, { st: 120 }],
  ["wassermelone", "Wassermelone", "obst", /wassermelone/],
  ["beeren", "Beeren", "obst", /^beeren|heidelbeere|himbeere|erdbeere/],
  ["schnittlauch", "Schnittlauch", "obst", /schnittlauch/, KRAUT],
  ["petersilie", "Petersilie", "obst", /petersilie/, KRAUT],
  ["koriander", "Koriander, frisch", "obst", /koriander/, KRAUT],
  ["minze", "Minze", "obst", /^(frische )?minz/, KRAUT],
  ["dill", "Dill", "obst", /dill/, KRAUT],
  ["basilikum", "Basilikum", "obst", /basilikum/, KRAUT],
  ["thymian", "Thymian, frisch", "obst", /thymian/, { ...KRAUT, stueck: 2 }],

  // Kühlregal
  ["eier", "Eier", "kuehl", /^(ei|eier|eigelb|eiweiss)\b/, { st: 55 }],
  ["kraeuterfrischkaese", "Kräuterfrischkäse", "kuehl", /kraeuterfrischkaese/],
  ["ziegenfrischkaese", "Ziegenfrischkäse", "kuehl", /ziegenfrischkaese/],
  ["frischkaese", "Frischkäse", "kuehl", /frischkaese/],
  ["huettenkaese", "Hüttenkäse", "kuehl", /huettenkaese|koerniger frischkaese/],
  ["halloumi", "Halloumi", "kuehl", /halloumi/],
  ["feta", "Feta", "kuehl", /feta/],
  ["hirtenkaese", "Hirtenkäse", "kuehl", /hirtenkaese/],
  ["mozzarella", "Mozzarella", "kuehl", /mozzarella/],
  ["parmesan", "Parmesan oder Hartkäse", "kuehl", /parmesan|hartkaese/],
  ["cheddar", "Cheddar", "kuehl", /cheddar/],
  ["gouda", "Gouda", "kuehl", /gouda/],
  ["reibekaese", "Geriebener Käse", "kuehl", /geriebener kaese|reibekaese/],
  ["kraeuter-creme-fraiche", "Kräuter-Crème-fraîche", "kuehl", /kraeuter-creme/],
  ["creme-fraiche", "Crème fraîche", "kuehl", /creme fraiche/],
  ["saure-sahne", "Saure Sahne", "kuehl", /saure sahne/],
  ["schmand", "Schmand", "kuehl", /schmand/],
  ["sojajoghurt", "Sojajoghurt, ungesüßt", "kuehl", /sojajoghurt|soja-joghurt/],
  ["joghurt-griechisch", "Griechischer Joghurt", "kuehl", /griechischer joghurt|sahnejoghurt/],
  ["joghurt", "Naturjoghurt", "kuehl", /joghurt/],
  ["skyr", "Skyr", "kuehl", /skyr/],
  ["quark", "Magerquark", "kuehl", /quark/],
  ["schokopudding", "High-Protein-Schokopudding", "kuehl", /schokopudding/],
  ["sojamilch", "Sojamilch, ungesüßt", "kuehl", /sojamilch|sojadrink/],
  ["kokosmilch", "Kokosmilch", "dosen", /kokosmilch/, { pack: ["Dose", "Dosen", 400] }],
  ["buttermilch", "Buttermilch", "kuehl", /buttermilch/],
  ["milch", "Milch", "kuehl", /^(vollmilch|h-milch|milch)\b/],
  ["haferdrink", "Haferdrink, ungesüßt", "kuehl", /haferdrink|hafermilch/],
  ["kochsahne", "Kochsahne", "kuehl", /kochsahne|cuisine|^sahne\b/],
  ["ghee", "Ghee", "kuehl", /ghee|butterschmalz/, { ohne: true }],
  ["butter", "Butter", "kuehl", /^butter\b/, { vorrat: true, viel: 125 }],
  ["blaetterteig", "Blätterteig", "kuehl", /blaetterteig/, { pack: ["Rolle", "Rollen", 270], stueck: 270 }],
  ["ravioli", "Ravioli mit Pilzfüllung", "kuehl", /ravioli/],
  ["gnocchi", "Gnocchi", "kuehl", /gnocchi/],
  ["hefe-frisch", "Frische Hefe", "kuehl", /germ\b|frische hefe/, { pack: ["Würfel", "Würfel", 42] }],

  // Fleisch und Fisch
  ["lachs", "Lachsfilet", "fleisch", /lachs/],
  ["garnelen", "Garnelen", "fleisch", /garnele/],
  ["haehnchen", "Hähnchenbrust", "fleisch", /h(ae|ue)hnchen/],
  ["putenhack", "Putenhack", "fleisch", /putenhack/],
  ["pute", "Putenschnitzel", "fleisch", /pute/, { stueck: 80 }],
  ["rinderhack", "Rinderhack", "fleisch", /rinderhack/],
  ["hack", "Gemischtes Hack", "fleisch", /hackfleisch/],
  ["rind", "Rinderschmorfleisch", "fleisch", /rinderschmor|rindfleisch/],
  ["bacon", "Bacon", "fleisch", /bacon/, { scheibe: 15 }],

  // Brot und Wraps
  ["wraps-vollkorn", "Vollkorn-Tortillas", "brot", /vollkorn-(tortilla|wrap)/, { pack: ["Stück", "Stück", 60] }],
  ["tortilla-chips", "Tortilla-Chips", "snack", /tortilla-chips/],
  ["wraps", "Tortilla-Wraps", "brot", /tortilla|wrap/, { pack: ["Stück", "Stück", 60] }],
  ["hotdogbroetchen", "Vollkorn-Hotdogbrötchen", "brot", /hotdogbroetchen/, { st: 60 }],
  ["toast-vollkorn", "Vollkorn-Sandwichtoast", "brot", /vollkorn-sandwichtoast|vollkorntoast/, { pack: ["Scheibe", "Scheiben", 40], scheibe: 40 }],
  ["toast", "Sandwichtoast", "brot", /toast/, { pack: ["Scheibe", "Scheiben", 40], scheibe: 40 }],
  ["knaeckebrot", "Vollkorn-Knäckebrot", "brot", /knaeckebrot/, { ohne: true }],
  ["waffelbrot", "Waffelbrot", "brot", /waffelbrot/, { ohne: true }],
  ["vollkornbrot", "Vollkornbrot", "brot", /vollkornbrot/, { pack: ["Scheibe", "Scheiben", 50], scheibe: 50 }],

  // Trocken, Dosen, Gläser
  ["glasnudeln", "Glasnudeln", "trocken", /glasnudel/],
  ["lasagneplatten", "Lasagneplatten", "trocken", /lasagneplatte/],
  ["nudeln", "Vollkornnudeln", "trocken", /nudeln|spaghetti|penne/],
  ["kritharaki", "Kritharaki", "trocken", /kritharaki|orzo/],
  ["reis-vollkorn", "Vollkornreis", "trocken", /vollkornreis/],
  ["reis-jasmin", "Jasminreis", "trocken", /jasminreis/],
  ["reis-basmati", "Basmatireis", "trocken", /basmatireis/],
  ["reis-rund", "Rundkornreis", "trocken", /rundkornreis|risottoreis/],
  ["reis", "Reis", "trocken", /^reis\b/],
  ["bulgur", "Bulgur", "trocken", /bulgur/],
  ["couscous", "Vollkorn-Couscous", "trocken", /couscous/],
  ["haferflocken", "Haferflocken", "trocken", /haferflocken/],
  ["linsen-rot", "Rote Linsen", "trocken", /rote (oder braune )?linsen/, { ganz: true }],
  ["linsen", "Braune oder grüne Linsen", "trocken", /linsen/, { ganz: true }],
  ["spalterbsen", "Gelbe Spalterbsen", "trocken", /spalterbsen/],
  ["kichererbsen", "Kichererbsen", "dosen", /kichererbsen/, { pack: ["Dose", "Dosen", 240] }],
  ["kidneybohnen", "Kidneybohnen", "dosen", /kidneybohnen/, { pack: ["Dose", "Dosen", 240] }],
  ["bohnen-schwarz", "Schwarze Bohnen", "dosen", /schwarze bohnen/, { pack: ["Dose", "Dosen", 240] }],
  ["bohnen-weiss", "Weiße Bohnen", "dosen", /weisse (riesen)?bohnen/, { pack: ["Dose", "Dosen", 240] }],
  ["puffmais", "Popcornmais", "snack", /puffmais|popcornmais/],
  ["mais", "Mais", "dosen", /^mais/, { pack: ["Dose", "Dosen", 285] }],
  ["oliven", "Oliven", "dosen", /oliven/, { pack: ["Glas", "Gläser", 150], stueck: 4 }],
  ["enchiladasauce", "Enchiladasauce", "dosen", /enchiladasauce/],
  ["ketchup", "Ketchup", "dosen", /ketchup/, STAPEL],
  ["senf", "Senf", "dosen", /senf/, STAPEL],
  ["mayonnaise", "Mayonnaise", "dosen", /mayonnaise/, STAPEL],
  ["tahin", "Tahin", "dosen", /tahin/, STAPEL],
  ["preiselbeeren", "Wildpreiselbeeren", "dosen", /preiselbeer/, { ohne: true }],

  // Backen
  ["mehl-roggen", "Roggenvollkornmehl", "backen", /roggenvollkornmehl/],
  ["mehl-vollkorn", "Weizenvollkornmehl", "backen", /weizenvollkornmehl/],
  ["mehl-lupine", "Lupinenmehl", "backen", /lupinenmehl|sojamehl/],
  ["mehl", "Weizenmehl", "backen", /^(weizen)?mehl/, { vorrat: true, viel: 300 }],
  ["staerke", "Speisestärke", "backen", /speisestaerke/, STAPEL],
  ["zucker", "Zucker", "backen", /^zucker/, STAPEL],
  ["ahornsirup", "Ahornsirup", "backen", /ahornsirup/, STAPEL],
  ["semmelbroesel", "Semmelbrösel", "backen", /semmelbroesel|paniermehl/, STAPEL],
  ["backkakao", "Backkakao", "backen", /backkakao/, STAPEL],
  ["schokolade", "Zartbitterschokolade", "snack", /schokolade/],
  ["leinsamen", "Leinsamen, geschrotet", "backen", /leinsamen/, { ohne: true }],
  ["sesam", "Sesam", "backen", /^sesam/, STAPEL],
  ["saaten", "Saatenmischung", "backen", /saaten/],
  ["cashew", "Cashewkerne", "backen", /cashew/]
];

// Kommt aus dem Hahn oder steht als eigener Teig im Kühlschrank.
// Was man einfach zählt: "3 Avocados" statt "3 Stück Avocados". Hier steht die Einzahl.
const EINZAHL = {
  "veggie-wurst": "Vegetarisches Würstchen", "zwiebel-rot": "Rote Zwiebel", zwiebel: "Zwiebel", fleischtomaten: "Große Fleischtomate",
  tomaten: "Tomate", paprika: "Paprika", gurke: "Salatgurke", zucchini: "Zucchini", aubergine: "Aubergine", karotte: "Karotte",
  suesskartoffel: "Süßkartoffel", avocado: "Avocado", brokkoli: "Brokkoli", fenchel: "Fenchel", eisbergsalat: "Eisbergsalat",
  salatherz: "Romana-Salatherz", chilischote: "Frische Chilischote", jalapeno: "Frische Jalapeño", zitrone: "Zitrone", limette: "Limette",
  orange: "Orange", banane: "Banane", eier: "Ei", "wraps-vollkorn": "Vollkorn-Tortilla", wraps: "Tortilla-Wrap", hotdogbroetchen: "Vollkorn-Hotdogbrötchen"
};
// Mehrzahl, wo der Name im Verzeichnis in der Einzahl steht.
const MEHRZAHL = { gurke: "Salatgurken", eisbergsalat: "Eisbergsalate", chilischote: "Frische Chilischoten", jalapeno: "Frische Jalapeños" };

const KEIN_EINKAUF = /^(kochendes |heisses |kaltes |lauwarmes |leitungs)?wasser\b|anstellgut|belag nach vorrat/;

// Beiwerk in Aufzählungen ohne Menge ("Pfeffer, frisch gemahlen").
const BEIWERK = /^(frisch |fein |grob )?(wenig|gemahlen|gehackt|gerieben|abgezupft|nach (bedarf|wunsch|geschmack)|zum .*|frisch|etwas|optional)?$/;
