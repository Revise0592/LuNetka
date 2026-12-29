# Nápady na vylepšení a nové funkce

Seznam z prohlídky celého kódu (22. 12. 2026). Chyby nalezené při prohlídce
jsou opravené (viz `CHANGELOG.md`); tady je to, co opravou na jeden řádek není:
rozhodnutí o chování, vylepšení a nové funkce. Seřazeno podle přidané hodnoty,
nejcennější nahoře. Pracnost: S = hodiny, M = den až dva, L = víc.

Plán fází zůstává v `docs/ROADMAP.md`; položky odsud se tam přesouvají, až se
na nich začne pracovat.

Druhá prohlídka (28. 12. 2026, verze 0.9.16) je na konci: oddíl E jsou nalezené
chyby, které zatím **nejsou opravené**, oddíl F návrhy pro Nastavení, průvodce
a hledání zařízení, oddíl G další nápady.

## Priorita: víc uživatelů z Home Assistantu

Zapsáno 24. 12. 2026. Do výchozí nabídky obchodu s aplikacemi se dnes přihlásit
nedá: HA ukazuje jen pět pevných zdrojů a Home Assistant Community Apps aplikace
třetích stran nepřijímají (podrobnosti v `docs/home-assistant-app.md`). Cesta je
proto vlastní zdroj s tlačítkem (hotovo) a dostat se tam, kde lidé aplikace
hledají. V tomhle pořadí:

- **Dokončit test na skutečném HA** (S): entity a notifikace HA, vypnutý „Přístup
  ze sítě“, obnova ze zálohy. Aktualizace vyzkoušená 24. 12. 2026 (0.9.12 → 0.9.13).
- **Tailscale v aplikaci pro HA** (M): **musí se vyřešit** (zadání uživatele
  24. 12. 2026). LuNetka v HA nevidí stav tailnetu, protože aplikace Tailscale
  drží svůj socket uvnitř vlastního kontejneru. Kontroly typu Tailscale jsou
  proto „neznámé“ a krok Tailscale v průvodci je prázdný; ping na `100.x` funguje.
  Návrh: nový zdroj „Tailscale API“ s OAuth klientem jen pro čtení, použitelný
  i jinde, kde socket chybí. Nejdřív ověřit, co API o zařízení řekne: online
  a adresy nejspíš ano, přímé nebo přes relay spojení nejspíš ne. Druhá možnost
  k prověření: požádat autory aplikace Tailscale pro HA o sdílení socketu.
- **Zrušit označení „Experimentální“** (S): `stage` v `config.yaml`, až test projde;
  upravit i text na webu.
- **Příspěvek na fóru HA**, kategorie „Share your Projects“ (S): nejspíš přinese
  nejvíc uživatelů. Text připraví asistent, zveřejní ho uživatel.
- **Zápis do neoficiálního seznamu** `Gluxur/ha-community-apps` (S).
- **Občas ověřit Community Apps** (S): jestli znovu nepřijímají cizí aplikace.
  Pomůže známost: uživatelé, hvězdičky na GitHubu, aktivní vývoj.

## A. Nejdřív rozhodnout (bezpečnost a spolehlivost hlídání)

Tohle nejsou nové funkce, ale místa, kde LuNetka dnes může mlčet nebo pustit
dál někoho, koho nemá. Každé potřebuje rozhodnutí o chování, proto nebylo
opraveno rovnou.

1. **Home Assistant: kdo je správce LuNetky** (S). Ověřeno ve zdrojovém kódu
   HA (22. 12. 2026): od Supervisoru 2026.10.2 HA běžného uživatele do panelu
   jen pro správce nepustí (403), starší verze položku jen skrývaly. Riziko
   zůstává u starších Supervisorů. Návrh pojistky: od 2026.10.4 posílá HA
   i skupiny uživatele, za správce brát jen skupinu správců; bez skupin chtít
   heslo LuNetky; `panel_admin: true` zapsat do `config.yaml` výslovně (dnes
   platí jen jako výchozí hodnota).
2. ~~**Výpadek celé vzdálené lokality se nehlásí**~~ **Hotovo 22. 12. 2026**
   (viz `CHANGELOG.md`): LuNetka si pamatuje, z jakých sítí lokalitu naposledy
   dosáhla, a kontroly fungující odkudkoli nepřepisuje na „neznámé“. Jedno
   souhrnné upozornění místo jednoho na každé zařízení je samostatný bod níže.
3. ~~**Chyba integrace není výpadek zařízení**~~ **Hotovo 22. 12. 2026**
   (viz `CHANGELOG.md`): zařízení za Home Assistantem jsou při jeho chybě
   „neznámá“ a přijde jedno upozornění za integraci. TrueNAS, který vůbec
   neodpoví, je nově nedostupný (dřív „neznámý“, bez upozornění).
4. **Veřejné demo s AI klíčem nemá limit útraty** (S). Na serveru
   `LUNETKA_DEMO=1` stačí k dotazu na asistenta hlavička, bez limitu na
   návštěvníka i celkově. Návrh: počet dotazů na návštěvníka za hodinu,
   denní strop, v demu vždy jen Haiku a nikdy uložený klíč.
5. **Dvě LuNetky nad stejnými daty na Macu** (S). Druhá kopie aplikace
   (spuštěná z `.dmg`, když ta z Aplikací běží) nastartuje druhý server na
   portu 8468 nad stejnou složkou: dvojí hlídání, dvojí upozornění, dva
   zapisovatelé. Návrh: zámek na složce s daty a soubor s PID starého serveru.
6. **Import dat na Macu bez návratu** (M). Když import selže v půlce, zůstane
   složka napůl naimportovaná a hlášení neřekne, kde je záloha. Návrh:
   importovat vedle a prohodit až po úspěchu; zálohy `backup-<datum>` umět
   obnovit z nabídky.
7. **Neuložené změny při odchodu z Nastavení** (S). Zavření karty a reload se
   teď zeptají; tlačítko Zpět, klik na logo a Odhlásit pořád ne. Rozepsaný
   formulář zařízení se nepočítá jako změna.

## B. Vysoká hodnota

8. **Kořenová příčina v upozorněních** (M). Když spadne switch a sedm
   zařízení za ním, poslat jedno „Switch je nedostupný (+7 za ním)“ místo
   osmi zpráv. Strom už je v `outages.py`.
9. **Fronta nedoručených upozornění** (S–M). Typický případ: spadne router,
   ntfy/Telegram není dosažitelný, zpráva „spadlo“ se ztratí a přijde jen
   „zase běží“. Uložit a poslat později s původním časem.
10. **Stav hlídání přežije restart** (M). Po restartu nebo aktualizaci se
    dnes ztratí „je dole od…“, takže nepřijde „zase běží“ a v deníku zůstane
    výpadek bez konce. Uložit stav do `history.sqlite`.
11. **Mac aplikace: dokončit aktualizace** (S, jednorázově od uživatele).
    Chybí vygenerovat klíč (`swift macos/updatesign.swift keygen --github`);
    do té doby se žádná stažená aplikace neaktualizuje a ani neví, že je
    novější verze.
12. **Okno údržby / ztišit zařízení** (M). „Neupozorňovat hodinu / do zítřka“
    z detailu zařízení; čas údržby se nepočítá do dostupnosti.
13. **Mapa se sama obnoví po změně konfigurace** (S–M). Nástěnný displej nebo
    druhý prohlížeč dnes neuvidí přidané zařízení, dokud se stránka nenačte
    znovu. Stačí číslo revize v `/api/status`.
14. **Hledání na mapě** (M). `/` nebo Ctrl+K, napsat název, mapa na zařízení
    najede a otevře detail.
15. **Platnost TLS certifikátu u HTTP kontrol** (M). „Certifikát NAS vyprší
    za 9 dní“ jako nález v rozboru a volitelné upozornění. Čtení certifikátu
    už je v průzkumu portů.
16. **Kontrola internetu samotné LuNetky** (S–M). Jedna levná vnější sonda za
    cyklus; při výpadku označit uzly „internet“ a upozornění odložit do fronty.
17. **Historie záloh konfigurace** (M). Posledních N verzí místo jednoho
    `.bak`, s „vrátit toto uložení“ přímo z deníku změn.
18. **Úplná záloha a obnova z rozhraní** (M). Jeden archiv: konfigurace,
    přihlašovací údaje (volitelně šifrované heslem), rychlosti linek, porty
    a konzistentní kopie historie. Dnes jde exportovat jen YAML.
19. **Za reverzní proxy** (S). Nastavení důvěryhodných proxy. Bez něj mají
    všichni návštěvníci stejnou IP: zámek přihlášení je společný (kdokoli
    může správce zamknout) a měření rychlosti se přiřadí špatnému zařízení.
20. **Co vidí veřejná mapa** (M). Volba „vše / jen stavy / nic bez
    přihlášení“. Dnes anonymní návštěvník dostane adresy, MAC, vlastní pole
    a blok upozornění.
21. **Asistent vidí historii** (M). Nástroje pro čtení: průběh dostupnosti,
    deník změn, poslední průzkum portů. Odpoví pak na „co se změnilo, než to
    spadlo“ bez nového rizika zápisu.
22. **Měsíční útrata za AI** (M). Součet v Integracích a volitelný strop,
    po kterém se asistent vypne.
23. **Vlastní diagnostika** (S). `/api/healthz` a rozbor hlásí: hlídací cyklus
    padá, historie se nezapisuje, soubor s údaji nejde přečíst. Dnes je to
    jen v logu.
24. **Zachytit chybu jedné části mapy** (S). Jeden špatný záznam nesmí shodit
    celou stránku; obalit mapu a panely hranicí s „zkusit znovu“.
25. **Nativní oznámení na Macu** (M). Zařízení spadlo / zase běží, klik
    otevře jeho detail.
26. **Mac: „Přesunout do Aplikací“ při prvním spuštění** (S). Ze složky
    Stažené nebo z `.dmg` nefunguje správně spouštění po přihlášení ani
    oprávnění k místní síti.

## C. Střední hodnota

27. **Upozornění na nové zařízení v síti** (S). Do deníku už jde, volitelně
    poslat i do kanálů.
28. ~~**mDNS/Bonjour v hledání zařízení**~~ **Hotovo 23. 12. 2026**
    (názvy z mDNS, LLMNR, NetBIOS a SNMP, zdroj názvu, odhad typu z mDNS).
29. **Zhoršený stav** (M). Odezva nebo ztráta paketů nad obvyklou hodnotou
    zařízení: 2–3 pingy, hlásit ztrátu.
30. **Kontrola DNS** (S). Nový typ: přelož jméno přes daný resolver. Výpadek
    Pi-hole/AdGuardu je častá domácí porucha.
31. **Víc ze SNMP** (M). Uptime (restart u každého SNMP zařízení), chyby
    na portech jako nález „špatný kabel“, příkon PoE.
32. **SNMP GETBULK** (S–M). Čtení tabulek 10–50× méně pakety.
33. **Opakování / tiché hodiny / priorita** (S–M). „Pořád nedostupné“ po N
    hodinách, noční klid, důležitost zařízení.
34. **Detekce kmitání** (M). Víc než N změn za hodinu → jedno „X je
    nestabilní“ a ticho do uklidnění.
35. **Pravidelný průzkum portů** (S–M). Týdně běžné porty, změny do deníku.
36. **Wake-on-LAN** (S). Tlačítko v detailu zařízení se známou MAC.
37. **Wi-Fi klienti z UniFi** (M). Signál, pásmo, přechody mezi AP.
38. **Události místo dotazování** (M). Server-sent events pro stav a deník:
    mapa se změní hned, méně zátěže od otevřených karet.
39. **Výkon při stovkách zařízení** (M). Historie ukládá řádek na zařízení
    a cyklus (při 5 s a 200 zařízeních desítky milionů řádků), rozbor nad ní
    počítá při každém otevření. Ukládat jen změny stavu nebo výsledek držet
    v paměti; ve frontendu `siteOf` a rozmístění mapy.
40. **Filtr stavu** (S). „Jen nedostupná a neznámá“ na mapě i v seznamu.
41. **Kiosk** (S). `#/?kiosk=1`: bez tlačítek a legendy, mapa na celou
    plochu, pro tablet na zdi.
42. **Světlý vzhled** (M). Podle systému.
43. **Odkaz na zařízení v adrese** (S). `#/?node=<id>` zůstane, Zpět zavře
    detail, jde uložit do záložek.
44. **Zpět a hromadné úpravy v Nastavení** (M). „Zařízení odebráno – vrátit“,
    výběr více řádků.
45. **Průvodce přežije reload** (S).
46. **Souběh dvou uložení** (M). Dvě karty nebo asistent a Nastavení se dnes
    tiše přepíšou.
47. **Tokeny jen pro čtení** (M). Pro senzory v HA, skripty a widgety.
48. **Export CSV/JSON** (S). Historie, deník, seznam zařízení.
49. **Týdenní shrnutí** (S–M). Den a hodina v Nastavení; Markdown převést
    pro Telegram/ntfy; při přechodné chybě AI zkusit později; měsíční
    shrnutí.
50. **Asistent** (S–M). Poslední odpověď i po vyčerpání kol nástrojů;
    rozhovory a návrhy přežijí restart; karta návrhu ukáže všechna pole
    přidaného zařízení (dnes nejsou vidět URL kontroly, SNMP, MAC).
51. **Odhlášení ruší relaci na serveru** (M). Zkopírovaná cookie dnes platí
    až 30 dní, dokud se nepoužije „odhlásit ostatní“.
52. **Mac** (S každé). Odložit restart po aktualizaci, dokud je okno
    v použití; návrat k předchozímu balíčku, když nový padá; zastavit stránku
    při zavřeném okně; poznámky k verzi; „Exportovat diagnostiku“; QR kód
    adresy v síti; varování při povolení místní sítě bez hesla.
53. **Vydávání** (S–M). Jeden skript, který zvedne verzi všude (dnes ručně
    na šesti místech, katalog TrueNAS je na 0.9.9); zkouška hotového image
    v CI (odpovídá, běží jako 568, ping); zamknuté verze závislostí; akce
    v CI připnuté na SHA; `.dmg` pro web sestavovat v CI.
54. **Aplikace pro HA** (S). `watchdog` na `/api/healthz`; „Přístup ze sítě“
    zavřít, když nejde přečíst nastavení (dnes se otevře).

## D. Nižší hodnota

55. Nativní ICMP bez spouštění `ping` (M).
56. Interval pro jednotlivé kontroly (M).
57. ~~Změna MAC na stejné IP~~: hotovo jinak, viz změna IP adresy (stav a detail zařízení, ne deník).
58. Zámek přihlášení a kód pro reset odolné proti souběžným pokusům (S).
59. Měření rychlosti: jeden běžící test na klienta, čas brát ze serveru (S).
60. Web: verze, datum a SHA-256 u tlačítka ke stažení, generované ze
    sestavení; „Co je nového“; prázdné karty podpory (S).
61. Mac: zkratky ⌘, a ⌘L, volba portu, sestavení pro Intel (S–M).
62. Notarizace Developer ID (L, potřebuje účet Apple): zmizí „Přesto
    otevřít“.
63. Původ image (SBOM, attestations), základní image podle digestu (S).
64. Zmenšení `history.sqlite` u stávajících instalací (S): nové soubory se
    už zmenšují samy, starým by pomohl jednorázový `VACUUM`.

## E. Chyby z prohlídky 28. 12. 2026 (neopravené)

Prohlídka verze 0.9.16: čtyři souběžná čtení kódu (hlídání, API a bezpečnost, mapa
a zapojování, Nastavení s průvodcem) a průchod průvodce, mapy a Nastavení na zkušební
kopii. „Potvrzeno“ = chyba se podařila vyvolat spuštěním kódu; „čteno“ = plyne z kódu,
nespuštěno. Seřazeno podle závažnosti.

### Hlídání může mlčet

65. **Záloha přes Tailscale schová mrtvou službu** (S, potvrzeno). Když HTTP kontrola
    nebo ping na TCP port selže na spojení a zařízení má adresu v Tailscale, která
    odpovídá na ping, stav se přepíše na „online přes Tailscale“. Služba neběží, stroj
    ano: žádné upozornění, dostupnost 100 %. `presence.py` (`FALLBACK_REASONS`).
    Oprava: zálohu použít jen pro ping bez portu a UniFi.
66. **Jedna HTTP kontrola na nekonečnou odpověď zastaví celé hlídání** (S, potvrzeno).
    `poll_http` čte celé tělo a časový limit httpx platí na jedno čtení, ne celkem.
    URL kamery (MJPEG), SSE nebo velký soubor: cyklus nikdy neskončí, stavy zamrznou,
    upozornění nechodí. Oprava: číst jen hlavičku (`stream`) a každou kontrolu obalit
    `asyncio.wait_for`.
67. **Nečitelný `secrets.yaml` shodí každý cyklus** (S, potvrzeno). `OSError` (špatný
    vlastník, adresář místo souboru po špatném bind mountu) se nechytá, takže se
    nehlídá ani obyčejný ping. Oprava: chytit jako chybu YAML.
68. **„TrueNAS zase odpovídá“ přijde ve chvíli, kdy přestane odpovídat** (S, potvrzeno).
    `alerts.py` bere stav „down“ jako odpověď integrace, i když důvod je
    `integration_unreachable`.
69. **Návrat Home Assistantu se neohlásí, dokud jsou telefony pryč** (S, potvrzeno).
    Když HA hlídá jen telefony a ty nejsou doma, jejich stav se dřív přepíše na
    „není v síti“ a hlídač integrace nevidí, že HA odpověděl.
70. **Telefon ze seznamu klientů bliká** (S–M, potvrzeno). Zařízení, které od startu
    neodpovědělo na ping, ale je v seznamu klientů (UniFi, HA, switch), střídá
    „online“, „neodpovídá“ a „není v síti“ s každým obnovením seznamu. `absence.py`
    porovnává čas seznamu s časem, který si z téhož seznamu právě zapsal.
71. **„Zase běží“ bez „spadlo“** (S, potvrzeno). Výpadek začne bez nastaveného kanálu,
    kanál se přidá během výpadku, přijde jen návrat. Při vypnutí serveru se navíc
    nečeká na rozeslání rozpracovaných zpráv.
72. **Sledování adresy přeskakuje mezi dvěma adresami jedné MAC** (S, potvrzeno).
    Zařízení se dvěma IPv4 adresami a nefunkční službou: log změn se plní záznamy
    „adresa se změnila“ a každý vyvolá mimořádnou kontrolu. Novou adresu přijmout,
    jen když na ní projde vlastní kontrola zařízení.
73. **Přeložená MAC vypadá jako cizí zařízení** (M, podezření). Levný opakovač Wi-Fi,
    bond nebo VRRP: zařízení běží, mapa hlásí „odpovídá jiné zařízení“.

### Bezpečnost a konfigurace

74. **Uložený token jde poslat na adresu z požadavku** (S–M, čteno; nutné přihlášení
    správce). „Otestovat“ u integrace vezme adresu z formuláře a token z uložených
    údajů nezávisle na sobě; stejně UniFi a test ntfy. Kdo má relaci správce LuNetky,
    dostane tak klíč k TrueNASu nebo token HA, které jinak rozhraní nikdy neukáže.
    V aplikaci pro HA bez vlastního tokenu jde takhle ven token Supervisoru.
    Oprava: uložený údaj použít jen pro uloženou adresu (stejný původ), při změně
    adresy chtít údaj znovu.
75. **Soubor se špatnou hlavičkou `version: 1` přijde při importu o topologii** (S,
    potvrzeno). Převod ze starého formátu se řídí jen klíčem `version`; novější soubor
    s jedničkou se „převede“ a ztratí rodiče, adresy, porty i spoje. Oprava: starý
    formát jen s klíčem `groups`, jinak chyba.
76. **Název jako datum v ručně psaném YAML dá trvalou chybu 500** (S, potvrzeno).
    Parametr chybové hlášky se bere z YAML bez převodu na text; `/api/config` pak
    neodpoví a rozhraní neukáže ani to, co je špatně.
77. **Bez limitu velikosti požadavku** (S, potvrzeno přijetí 30 MB). `/api/login`
    a další veřejné adresy načtou libovolně velké tělo do paměti.
78. **Reset hesla jde komukoli v síti mařit** (S, čteno). Pět špatných pokusů je
    společných pro kód, ne pro klienta, a nová žádost nahradí čekající kód.
79. **Návrh asistenta může změnit konfiguraci, aniž to karta ukáže** (S, potvrzeno).
    Druhý spoj mezi stejnou dvojicí nebo jen změna popisku: seznam změn je prázdný,
    Uložit přidá duplicitu. Přesun a odebrání zařízení nechají starý `link.port`,
    který se pak hledá na novém rodiči (špatná rychlost linky).
80. **Asistent posílá modelu URL kontrol a vlastní pole** (S, čteno). URL s heslem
    nebo tokenem v adrese odejde do API; veřejná mapa je přitom skrývá. Oprava:
    z URL odříznout přihlašovací část a dotaz.
81. **Kontrola konfigurace pouští nesmysly** (S, potvrzeno přijetí): spoj navíc sám
    na sebe a duplicitní spoje, prázdný název, `socket` u zařízení bez rodiče,
    `socket: true`, stejné id u lokality a zařízení.
82. ~~**Chybí kontrola hlavičky Host**~~ **Hotovo 29. 12. 2026** (podezření potvrzeno
    čtením kódu: stránka pod cizím jménem četla mapu a u instance bez hesla si heslo
    nastavila). `backend/hosts.py`: bez omezení odpovídá jen na IP adresy, místní jména
    (`localhost`, jméno bez tečky, `*.local`, `*.lan`, `*.ts.net` a podobná), boční panel
    Home Assistantu, jména z `LUNETKA_ALLOWED_HOSTS` a jména, pod kterými se už přihlásil
    správce (`data/hosts.json`); jinde jen přihlášení a `/api/healthz`, zbytek 403
    `unknown_host`.
83. **Chyby 500 místo kódu** (S, potvrzeno): špatná URL u testu UniFi, model jako
    objekt v `PUT secrets`, hluboce vnořený YAML při importu.
84. **Jeden vadný mDNS paket zahodí všechna jména z hledání** (S, potvrzeno).
    `names.py`, záznam A s prázdným jménem; hledání pak tiše spadne na názvy výrobců.

### Zapojování v mapě (nové 28. 12. 2026)

85. **Přepojení kabelu skončí chybou uložení** (S, potvrzeno náhodným testem proti
    kontrole konfigurace). `keepOthers` v `wiring.js` připíše číslo portu i zařízení
    připojenému linkou typu „internet“ (druhý router za ONT), což kontrola odmítne;
    lišta ukáže jen „nepodařilo se“. Test proti schématu přidat natrvalo.
86. **Kabel, na který nikdo nesáhl, změní port** (S, potvrzeno). U switche s RJ45
    i SFP stačí přidat jedno zařízení a optika se posune o port; připnutí běží jen
    v jednom průchodu.
87. **Zařízení s číselným id je v mapě v jiném portu než v konfiguraci** (S, potvrzeno).
    `App.svelte` skládá zařízení do objektu a JavaScript řadí číselné klíče dopředu;
    pořadí portů se pak liší od backendu. Předávat pole z konfigurace.
88. **Kabely po přiblížení tlačítkem visí mimo zásuvky** (S, čteno). Animace mapy trvá
    180 ms, kreslení kabelů se zastaví dřív.
89. **Escape** (S, čteno): zavře najednou detail zařízení i režim zapojování;
    po zavření režimu zůstane v liště staré „Vrátit“, které po novém otevření vrátí
    dávnou změnu.
90. **Druh spoje se při zapojování nemění tam, kde má** (S–M, čteno). Notebook na
    Wi-Fi přetažený na switch zůstane „Wi-Fi ke switchi“; anténa jako cíl je vidět
    jen někdy; kabel vytažený z SFP se kreslí jako optika, ale uloží se jako měď;
    port obsazený spojem navíc se při automatickém umístění přehlédne.
91. **Zapojování z klávesnice a se čtečkou** (M, čteno). Nejde vybrat port, tahat
    z volného portu ani přepnout na Wi-Fi; zásuvky jsou pro čtečku skryté.

### Nastavení, průvodce a hledání

92. **Texty průvodce popisují rozhraní, které už není** (S, viděno na obrazovce).
    „Odškrtněte, co na mapě nechcete, zaškrtněte, co chybí“ (zaškrtávátka nejsou,
    nic není potvrzené a tlačítko „Použít na mapě (0)“ je zašedlé), „Nic se neuloží,
    dokud v Nastavení nestisknete Uložit“ (v průvodci žádné Nastavení není). Počítadlo
    kroků skočí ze „z 7“ na „z 8“.
93. **Zařízení za nalezeným switchem se přidá pod router** (S, potvrzeno). Když se
    switch a zařízení za ním přidají ve dvou dávkách, druhé dostane rodiče router
    a zůstane mu port switche.
94. **Prázdná lokalita: druhá dávka vytvoří druhý Internet a Router** (S, potvrzeno).
95. **Průvodce tiše zahodí druhé zařízení typu router** (S, potvrzeno). Mesh uzel nebo
    krabička poskytovatele: hlášení řekne „Přidáno 1 zařízení“, ale v lokalitě není.
96. **Výsledky hledání se ztrácejí** (M, čteno). Zpět a Další v průvodci spustí hledání
    znovu (a když první ještě běží, přijde jen „Hledání už běží“); změna „Připojit k“
    i „Skrýt hledání“ zahodí výsledky i potvrzení.
97. **Kontrola bez adresy se tiše odebere** (S, potvrzeno). Nové zařízení má předvolený
    Ping; bez IP se uloží jako „nesleduje se“ a nikdo to neřekne.
98. **„Ověřovat HTTPS certifikát“ u TrueNASu v Integracích se neukládá** (S, čteno).
    Platí jen pro tlačítko Otestovat; test projde a zařízení je pak „nedostupné“.
99. **Rozepsané údaje mizí** (S–M, čteno; rozšiřuje bod 7). Přepnutí karty zahodí
    napsanou adresu ntfy, vygenerovaný token metrik i klíč AI; klik na název lokality
    zahodí rozepsané nové zařízení; hledání v seznamu schová otevřený formulář
    a všechna tlačítka zůstanou zamčená.
100. **Drobnosti** (S každá): adresu ntfy a ID chatu Telegramu nejde smazat (prázdné
     pole znamená „nechat“); smazání uloženého tokenu je na jeden klik bez potvrzení;
     chyba uložení ukazuje cestu `nodes.12.monitor.url` místo názvu zařízení; průvodce
     zahodí řádek s IP bez názvu; pole hesla v průvodci nemají popisek pro čtečku
     a tlačítka „Upravit“ neříkají, kterého zařízení se týkají; Enter v průvodci
     ani ve formuláři zařízení nic neudělá.

## F. Nastavení, průvodce a hledání: příjemnější a přehlednější

Dva pohledy: nováček, který neví, co je podsíť, switch nebo SNMP, a správce sítě
se třemi VLAN a šedesáti zařízeními. Seřazeno podle hodnoty.

Co bylo vidět při průchodu na zkušební kopii (8 nalezených zařízení):
- Krok lokality v průvodci je po přidání zařízení vysoký 3 000 px: nahoře hledání,
  pod ním internet, router, switch a AP, pak každé zařízení jako rámeček s pěti poli
  a návrh mapy až úplně dole.
- Každé nalezené zařízení má tři až čtyři řádky textu pro odborníka: „Otevřené
  služby: 5000, 7000, 62078“, „zdroj názvu: mDNS“, „slabý odhad za … bránou
  prohledané sítě“. Nováček z toho potřebuje název a typ.
- Formulář zařízení v Nastavení ukazuje naráz 28 polí bez jediného sbaleného oddílu,
  sedm zaškrtávátek má každé vlastní odstavec.
- V Nastavení je pět různých tlačítek Uložit; zapnutí kanálu upozornění potřebuje dvě.
- Průvodce skončí mapou, ale upozornění zůstanou vypnutá a nic na to neupozorní.

101. **Jedno ukládání s pruhem dole** (oba, M; schváleno uživatelem 28. 12. 2026).
     Jediný pruh „Neuložené změny (3) · Zahodit · Uložit“, přilepený (sticky) ke spodní
     hraně okna aplikace nebo prohlížeče, takže je vidět vždy, ať je stránka jakkoli
     dlouhá. Uloží konfiguraci i napsané tokeny naráz; dílčí
     tlačítka Uložit zmizí, Otestovat zůstanou. Odstraní nejčastější „změnil jsem to
     a neprojevilo se“, bod 99 a většinu bodu 7.
102. **Průvodce: seznam předem potvrzený, jedno tlačítko** (nováček, S–M). Řádky jsou
     zaškrtnuté kromě telefonů a notebooků; hlavní tlačítko „Použít na mapě (18)“
     je hned aktivní a drží se nad seznamem. Opraví i bod 92.
103. **Formulář zařízení ve třech vrstvách** (oba, M). Vždy vidět: název, typ,
     lokalita, připojeno k, připojení, IP, kontrola. Sbalené s jednořádkovým souhrnem:
     „Porty a kabely“, „Chování“ (běží pořád, odchází, adresa se mění, DHCP),
     „Pokročilé“ (MAC, Tailscale, SNMP, iperf3, podrobnosti). Oddíl s jinou než
     výchozí hodnotou se otevře sám. Ze dvou obrazovek půl, správce o nic nepřijde.
104. **Výsledky hledání přežijí** (oba, M). Číslo úlohy drží rodič (Nastavení,
     průvodce) a při návratu se připojí k běžící nebo poslední hotové; server jich
     už pět drží. Řeší bod 96 a s bodem 45 nejhorší chvíli nováčka.
105. **Kratší průvodce** (nováček, M). Krok „Kde máte zařízení?“ zrušit: jedna lokalita
     předvyplněná „Domov“, další lokalita jako odkaz v souhrnu. Tailscale a integrace
     jako jeden nepovinný krok, a jen když je co nabídnout (Tailscale odpovídá, běží
     pod HA, našel se NAS). Z osmi kroků čtyři až pět.
106. **Krok lokality ukazuje mapu, ne formuláře** (nováček, M). Po „Použít na mapě“
     se hledání sbalí do řádku „Nalezeno 23, použito 18 · Hledat znovu“ a pod ním je
     rovnou strom s přejmenováním a volbou typu v řádku; rámeček s pěti poli až po
     kliknutí. Internet, poskytovatel a rychlost do sbaleného „nepovinné“.
107. **Průvodce končí upozorněním** (nováček, S). V souhrnu řádek „Chcete zprávu
     do telefonu, když něco spadne?“ s odkazem rovnou na kanál ntfy; na mapě po prvním
     spuštění jednorázová výzva. Cíl LuNetky je hlásit výpadky a dnes se o tom
     nováček z průvodce nedozví.
108. **Řádek nalezeného zařízení stručněji, podrobnosti na kliknutí** (oba, M).
     Zaškrtnutí, název, typ, „připojeno k“ a tečka jistoty, pod tím IP a porty
     s popisem i číslem (viz bod 112, vždy viditelné); MAC, zdroje názvu a důvod
     odhadu za „podrobnosti“. Bez vnitřního posuvníku. Filtry „Jisté ·
     K ověření · Telefony a notebooky · Neodpovídá“.
109. ~~**Tabulka pro správce**~~ **Hotovo 29. 12. 2026** (správce, M). V seznamu nalezených
     zařízení v Nastavení je přepínač Seznam / Tabulka (výchozí je seznam, volba se pamatuje
     v prohlížeči): řaditelné sloupce název, typ, IP, MAC, výrobce, připojeno k, jistota;
     otevřené služby s čísly portů jsou vidět vždy. Typ nebo rodič jde nastavit všem
     zaškrtnutým najednou, Shift + kliknutí zaškrtne řádky mezi. V průvodci tabulka není.
110. **Po přidání říct, co se stalo, a nabídnout další krok** (oba, S). Místo
     „Přidáno N zařízení“: „12 zařízení přidáno do lokality Domov (zatím neuloženo) ·
     Uložit a zobrazit na mapě“; nové řádky mají do uložení značku „nové“.
111. **Hledání začíná tlačítkem, ne podsítí** (nováček, S). „Prohledat síť, kde běží
     LuNetka (192.168.1.x)“ a pojmenované volby; pole s rozsahem za „jiná síť…“.
     „Připojit k“ až pod výsledky jako „Zařízení bez známého místa zařadit pod…“.
112. ~~**Obyčejná slova a malá nápověda**~~ **Hotovo 29. 12. 2026** (slova 28. 12., nápověda
     29. 12.: otazník u switche, přístupového bodu, SNMP a Tailscale, otevírá se kliknutím,
     ne najetím myší; tip o SNMP a UniFi Controlleru v průvodci není). Původní zadání:
     (nováček, S). „rodič“ → „připojeno k“,
     „Nahoře (bez rodiče)“ → „Nahoře na mapě“, „vrchol stromu“ → „nic nad ním“,
     „Rozsah sítě“ → „Která síť“. Otevřené porty slovy **a s číslem vedle**:
     „sdílí soubory (445) · webové rozhraní (80, 443)“ místo „Otevřené služby: 445, 80,
     443“. Číslo portu zůstává vždy viditelné, ne v bublině po najetí myší ani za
     kliknutím (rozhodnutí uživatele 28. 12. 2026: pokročilí ho potřebují). Značky
     portů už jsou v `PROBE_PORTS` (`backend/discovery.py`); popisek podle kombinace
     portů (5000 je na Synology web, na Macu AirPlay). Otazník
     se dvěma větami u switche, přístupového bodu, SNMP a Tailscale. V průvodci
     vynechat tip o SNMP a UniFi Controlleru.
113. **Lepší výchozí připojení** (nováček, S). Telefon, notebook, televize a reproduktor
     z hledání rovnou jako Wi-Fi; dnes je vše „kabel (metalika)“, dokud to uživatel
     nezmění, a router pak ukazuje obsazené porty, které obsazené nejsou.
114. **Chyby, které ukážou na věc** (oba, S–M). Pod výběrem kontroly „Bez IP adresy
     se zařízení jen nakreslí“ (bod 97); chyba uložení jmenuje zařízení a pole
     a otevře jeho formulář.
115. ~~**Karty Nastavení podle záměru**~~ **Hotovo 29. 12. 2026** (oba, S). Zařízení (spoje
     navíc jako sbalený oddíl dole), Upozornění, Integrace (HA, TrueNAS, UniFi, SNMP,
     Prometheus), AI asistent, Obecné, Přístup. Název „Propojení“ se zkusil a vrátil zpět
     (29. 12. 2026, rozhodnutí uživatele): AI asistent pod ním nedával smysl, proto má
     asistent vlastní kartu a karta integrací zůstává „Integrace“.
116. **Víc sítí v jednom hledání, zapamatované pro lokalitu** (správce, S–M). Seznam
     rozsahů oddělený čárkou, předvyplněný tím, co se v lokalitě hledalo naposledy.
117. ~~**Návrhy rodičů proti rozpracovanému stavu**~~ **Hotovo 29. 12. 2026** (správce, S).
     Hledání v síti i seznamy klientů v Nastavení posílají neuložený návrh (`nodes`
     v `POST /api/admin/discover/lan` a `/discover/clients`), takže switch přidaný před
     minutou už platí jako rodič a jako „už na mapě“; nic se tím neukládá. Průvodce
     návrh neposílá (mapu teprve skládá).
118. **Klávesnice** (oba, S). Kroky průvodce a formulář zařízení jako skutečné
     formuláře: Enter je Další / Hotovo, Escape Zrušit; v seznamu nalezených Enter
     v názvu potvrdí řádek a skočí na další.

## G. Další nápady z prohlídky 28. 12. 2026

### Hlídání (pohled správce)

119. **Hlídač hlídače** (S). Po každém úspěšném cyklu zavolat vnější adresu
     (healthchecks.io a podobné); když LuNetka nebo její stroj umře, někdo si všimne.
     Dnes mlčící LuNetka vypadá stejně jako síť bez výpadků.
120. **Víc kontrol na zařízení** (M). Ping a zároveň HTTP nebo port: rozliší „stroj
     neběží“ od „služba neběží“ a odstraní dvojznačnost za bodem 65.
121. **HTTP kontrola: očekávaný text a práh odezvy** (S). Stránka s chybou a kódem 200
     je častá porucha.
122. **Konflikt IP adres jako upozornění** (S). Dvě MAC na jedné adrese už LuNetka
     vidí; zapsat do logu a volitelně poslat.
123. **Druhý DHCP server v síti** (M). Role DHCP už existuje; občasný DHCPDISCOVER
     ukáže, kdo všechno odpovídá.
124. **Události WAN** (S). Změna veřejné IP adresy do logu změn a volitelně do kanálů.
125. **Změna rychlosti linky jako událost** (S). Port, který spadne z 1000 na 100 Mbit,
     do logu a volitelně do kanálů, ne jen jako nález v rozboru.
126. **Historie odeslaných upozornění** (S). Posledních N zpráv s výsledkem po kanálech
     v Nastavení; dnes je vidět jen poslední.

### Hledání a konfigurace

127. **Odhad typu** (S). Cokoli s „unifi“ v názvu je dnes AP (i Cloud Key a kamera);
     tiskárna jen s portem 9100 nebo 631 zůstane „Jiné“; Windows s porty 445 a 80
     je „NAS“.
128. **Zařízení zadané jménem se v hledání ukáže jako nové** (S). Porovnává se jen
     IP a MAC; jména zařízení z mapy jednou přeložit.
129. **Reverzní DNS při hledání** (S–M). Až 254 dotazů přes společný fond vláken
     s limitem, který počítá i čekání ve frontě; s pomalým resolverem většina jmen
     chybí. Ptát se brány přímo přes UDP.
130. **Klienti za jedním portem UniFi switche** (S). Víc MAC na portu znamená další
     switch nebo AP, ne silný návrh se stejnou zásuvkou; pravidlo ze SNMP použít i tady.
131. **Neznámý klíč nesmí znečitelnit celý soubor** (M). Návrat ke starší verzi nebo
     obnova zálohy po 0.9.14 dnes dá prázdnou mapu. Při načtení neznámé klíče vypustit
     s varováním, při ukládání a importu je dál odmítat.
132. **Výslovně nastavené hodnoty zapisovat vždy** (S). Hodnota shodná s výchozí se
     do souboru nezapíše a změní se, když se v další verzi změní výchozí.
133. **Jednotná pravidla pro rozsahy** (S). Hledání odmítá 100.64.0.0/10, průzkum
     portů ho pouští; hledání bere jako soukromé i 0.0.0.0/8 nebo 240.0.0.0/4.

### Mapa

134. **Říct cíl před puštěním kabelu** (S). Při míření lišta ukáže „PC → Switch,
     port 5 (SFP)“ a na kartě pod kurzorem se objeví čísla portů.
135. **Zpět o víc kroků při zapojování** (S–M). Ctrl+Z a Ctrl+Shift+Z místo jen
     poslední změny.
136. **Trasa mezi dvěma zařízeními** (M). Klik na A, Shift+klik na B: mapa rozsvítí
     cestu a řekne nejpomalejší úsek.
137. **Tabulka portů switche a export mapy** (M). Port → zařízení, měď nebo SFP, volné
     porty; k tisku nebo zkopírování. Mapa jako SVG nebo PNG.
138. **Skok na lokalitu** (S). Dvojklik na název lokality ji přizpůsobí oknu; na široké
     mapě štítky lokalit.
139. **První otevření zapojování** (S). Tři kroky nápovědy (vzít, zapojit, vrátit),
     výslovné místo „vytáhnout sem“ a anténa „připojit přes Wi-Fi“ na každém routeru a AP.
140. **Prázdná lokalita** (S). Velká tlačítka „Přidat první zařízení“ a „Najít
     zařízení“ místo šedého řádku; klik na druh čáry v legendě ji na mapě zvýrazní.
141. **Ruční adresa UPnP u routeru ve vzdálené lokalitě** (M, nejistý výsledek).
     Zjištěno 29. 12. 2026 na skutečném LTE routeru (Portable SDK for UPnP, libupnp
     1.6.19): na hledání vysílané do místní sítě odpoví, na dotaz poslaný přímo na
     jeho adresu ne, ani ze stejné sítě. LuNetka v jiné lokalitě (přes Tailscale) ho
     proto nenajde a u lokality zůstane „přes UPnP neodpověděl žádný router“, přestože
     čítače router dává. Adresu popisu uhodnout nejde: obsahuje náhodně vypadající část
     a obvyklé cesty vrací 404. Řešení: pole „adresa popisu UPnP“ u routeru v Nastavení;
     LuNetka běžící v síti routeru ji umí ukázat ke zkopírování. Před prací ověřit dvě
     věci: jestli se náhodná část po restartu routeru nemění, a jestli se z druhé
     lokality dostane samotné čtení (TCP port 1900 přes subnet router).
