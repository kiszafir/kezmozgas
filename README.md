# Hand-Motion Input Analyzer

Egy **React Native (Expo + TypeScript)** kutatási prototípus, amely egy kézben
tartott okostelefon hátulról rögzített videójának kéz- és ujjmozgásából
**valószínűségi alapon** becsüli meg a végrehajtott érintéses bevitelt:
4 vagy 6 jegyű PIN-szekvenciát, illetve Android-stílusú 3×3 mintázatot.

> ⚠️ **Felhasználási kör / etika.** Ez egy **engedélyezett** kutatási és
> tesztelési eszköz számítógépes látás, kézkinematika és ember–számítógép
> interakció (HCI) vizsgálatához – például annak méréséhez, hogy a
> PIN/minta-alapú hitelesítés mennyire ellenálló a „váll fölötti"
> (shoulder-surfing) megfigyeléssel szemben, és hogyan tervezhető ellenállóbb
> beviteli felület. A prototípus **szintetikus kulcspont-adatokon** dolgozik,
> és **nem tartalmaz betanított videó→hitelesítőadat támadómodellt**; csak
> adapter-felületet kínál nyílt forráskódú kézkövetőkhöz. Kizárólag saját,
> illetve kifejezett hozzájárulással végzett vizsgálathoz használd. Soha ne
> alkalmazd olyan személy ellen, aki ehhez nem járult hozzá.

---

## 1. Online kutatás: ingyenes / nyílt forráskódú eszközök és módszerek

A feladat két, jól elkülönülő részre bomlik: **(A)** videóból kéz/ujj
kulcspontok kinyerése, **(B)** a kulcspont-pályából az érintések és a bevitel
valószínűségi becslése. Az alábbi összehasonlítás a nyilvánosan elérhető,
ingyenes/OSS megoldásokra fókuszál (fizetős felhő-API nélkül).

### A) Videó → kéz/ujj kulcspontok

| Eszköz | Hogyan működik | Erősségek | Gyengeségek ebben a feladatban (hátsó nézet, részleges takarás) |
|---|---|---|---|
| **MediaPipe Hand Landmarker (Tasks Vision)** | Kétlépcsős: tenyérdetektor + 21 pontos kéz-landmark modell; videómódban képkockák közt követ, csak detektálás-vesztéskor fut újra a tenyérdetektor. Kimenet: 21 landmark normalizált `x,y` + relatív `z`, kézoldaliság. NPM: `@mediapipe/tasks-vision`, Android: `com.google.mediapipe:tasks-vision`. | Ingyenes, Apache-2.0, on-device, valós idejű, 21 pont `z`-proxyval; web/Android/Python/natív; kész RN integrációk léteznek. | A modell frontális kézre van tanítva; erősen hátulról/takarásból csökken a megbízhatósága → ezt a `occlusionScore`/`zDepthProxy` proxykkal és a valószínűségi zónázással kell kompenzálni. |
| **OpenCV (klasszikus CV)** | Szín-/kontúr-/optikai-áramlás alapú ujjhegy-követés, Kalman/Lucas–Kanade pályakövetés. | Teljesen ingyenes, rendkívül rugalmas, jó mozgáspálya-simításra és képkocka-előfeldolgozásra. | Nincs beépített kéz-szemantika (melyik az ujjhegy); kézi hangolás, érzékeny a fényre/háttérre. Jó **kiegészítő**, önmagában gyenge kulcspont-forrás. |
| **ONNX Runtime / TensorFlow Lite (saját modell)** | Tetszőleges betanított kéz-pose modell futtatása on-device (`onnxruntime-react-native`, `react-native-fast-tflite`). | Modellfüggetlen; ONNX szélesebb operátor-lefedettség és Windows, a TFLite érettebb mobilon. Teljesítményük nagyjából összemérhető. | Kell **hozzá modell + adathalmaz** (nincs ingyen kész, hátsó-nézeti kéz-pose modell); betanítás és adatgyűjtés a feladat nehéze. Túlzás egy prototípushoz. |
| **FFmpeg / expo frame extraction** | Videó → képkockák kinyerése adott FPS-sel offline előfeldolgozáshoz. | Ingyenes, szabványos, bármely trackerhez illeszthető. | Csak előfeldolgozó lépés; nem ad kulcspontot. |
| **RN futásidejű integráció** | `react-native-vision-camera` v4 + MediaPipe frame processor plugin (pl. `expo-vision-camera-v4-mediapipe`, `expo-mediapipe`). | Valós idejű, on-device kézkövetés közvetlenül a kamera-képkockákon; Expo config plugin. | Közösségi csomagok, platform-/verzió-érzékenyek (pl. egyes pluginok csak Androidot támogatnak); éles használat előtt verziót kell ellenőrizni. |

### B) Kulcspont-pálya → érintés- és bevitel-becslés

A tudományos irodalom megerősíti, hogy a **kézmozgás-pálya** (a képernyő
látványa nélkül is) elegendő a bevitel valószínűségi visszafejtéséhez:

- **Ye et al., „A Video-based Attack for Android Pattern Lock" (NDSS 2017 / ACM
  TOPS 2018):** ujjhegy-mozgásból követi a 3×3 mintát; a szerzők szerint az
  összetett minták döntő többségét (kb. 97,5%), az egyszerűek ~60%-át fejtették
  vissza első próbára, és a módszer PIN-ekre is adaptálható.
- **PILOT (arXiv:1904.00188):** időzítési információból a véletlen tippeléshez
  képest ~26-szoros javulás a PIN-becslésben.
- **„Hand Me Your PIN!" (arXiv:2110.08113):** eltakart kézzel bevitt 5 jegyű
  ATM-PIN-ek ~30%-a visszafejthető 3 próbán belül deep learninggel.
- **Shukla & Phoha:** telefonos gépelés kézmozgásából a képernyő látványa nélkül
  a karakterek átlagosan >70%-a visszafejthető.

Ezek a módszerek **heurisztikus + valószínűségi/statisztikai rangsorolást**
használnak (sebesség-minimumok, irányváltások, zóna-valószínűségek), nem pedig
drága, zárt felhőszolgáltatást.

### Választott megközelítés és indoklás

**Legjobb ingyenes/OSS kombináció ehhez a feladathoz:**
**MediaPipe Hand Landmarker (Tasks Vision)** a kulcspont-kinyerésre +
**saját, heurisztikus-valószínűségi kinematikai pipeline** (ez a repó) a
rangsorolásra.

Miért ez:

1. **Ingyenes és on-device.** A MediaPipe Apache-2.0, kulcs/felhő nélkül fut
   mobilon; a rangsoroló pipeline tiszta TypeScript, nulla futásidejű függőség.
2. **Robusztus a hiányos adatra.** Hátsó nézetben/takarásban a nyers kulcspont
   zajos. A pipeline ezért nem egyetlen becslést ad, hanem **valószínűségi
   Top-K rangsort** készít zóna-, időzítés- és mozgáskonzisztencia-pontszámokkal,
   és az `occlusionWeight`/`tiltAngleDeg` kalibrációval lágyítja az eloszlást –
   pontosan azt teszi, amit az irodalom (Ye et al., PILOT) hatékonynak talált.
3. **Modell-függetlenség.** A `HandTrackerAdapter` réteg miatt a MediaPipe
   kimenet, egy saját ONNX/TFLite modell vagy előfeldolgozott képkocka-export is
   betáplálható – a pipeline csak `HandFrameSample[]`-et vár.
4. **Alacsony komplexitás, teljes működőképesség.** Nincs szükség saját
   adathalmazra vagy modell-betanításra (ez buktatná meg az ONNX/TFLite utat egy
   prototípusnál), mégis teljes, tesztelt, determinisztikus becslő készül.

---

## 2. Architektúra

```
HandFrameSample[]  ──►  kinematics  ──►  touchDetector  ──►  zoneMapper
   (adapter/szintetikus)                                         │
                                                                 ▼
                              sequenceRanker (PIN) / patternAnalyzer (3×3)
                                                                 │
                                                                 ▼
                                                          AnalysisReport
```

| Modul | Felelősség |
|---|---|
| `src/types/analysis.ts` | Központi típusok (`InputMode`, `ViewpointConfig`, `HandFrameSample`, `KinematicsSample`, `ZoneWeight`, `TouchCandidateEvent`, `SequenceCandidate`, `PatternCandidate`, `AnalysisReport`). |
| `src/constants/keypadGrid.ts` | Normalizált 3×4 numerikus és 3×3 minta-rács, középpontok, `ViewpointConfig` koordináta-transzformáció, köztes csomópont-következtetés (`1-3→2`, `1-9→5`, …). |
| `src/pipeline/kinematics.ts` | Pont-simítás, sebesség/gyorsulás/irány/fordulatszög számítása. |
| `src/pipeline/touchDetector.ts` | Érintésjelöltek sebesség-minimum / irányváltás / `z`-közelítés / stabilizáció alapján; `<120 ms` duplikátumok egyesítése; figyelmeztetés eltérő lépésszámra. |
| `src/pipeline/zoneMapper.ts` | Többpontos zóna-eloszlás (softmax, távolság + takarás + dőlés). |
| `src/pipeline/sequenceRanker.ts` | PIN-4 / PIN-6 Top-K rangsor nyalábkereséssel, pontszám-bontással; kevés/sok érintés kezelése. |
| `src/pipeline/patternAnalyzer.ts` | 3×3 minta: csomópont-átmenetek, köztes csomópontok, ≥4 egyedi csomópont, ismétlés tiltása. |
| `src/pipeline/analyzerEngine.ts` | A teljes pipeline összefogása → `AnalysisReport`. |
| `src/pipeline/diagnostics.ts` | Lépésenkénti bizonytalanság (zóna-entrópia, top/2. margó) és takarási kockázat; a leggyengébb lépés megjelölése. |
| `src/adapters/handTrackerAdapter.ts` | Bővíthető adapter-réteg (MediaPipe-JSON és nyers `HandFrameSample` adapterrel) + közös `mediaPipeFramesToSamples()`. |
| `src/adapters/keypointImport.ts` | Robusztus külső JSON/CSV importáló: validálás, pixel→`0..1` normalizálás, hiányzó-képkocka kitöltés, tájolás-korrekció. |
| `src/simulation/syntheticCases.ts` | 4 reprodukálható eset (PIN-4, PIN-6, 3×3 minta, zajos/takart). |
| `src/components/*`, `src/screens/*` | UI: rács/pálya/zóna-overlay, Top-K lista pontszám-bontással, kalibráció, JSON-export. |
| `src/simulation/bundledSamples.ts` | A becsomagolt minták egy-kattintásos betöltése (mód + ajánlott kalibráció). |
| `scripts/generate-sample-keypoints.mjs` | Reprodukálható MediaPipe-formátumú minta-export generátora (`npm run generate:sample`). |
| `scripts/extract_keypoints.py` | Opcionális MP4→kulcspont-JSON kinyerő (MediaPipe Hands + OpenCV). |
| `assets/sample-keypoints/` | Betölthető minta kulcspont-adatok (PIN + pattern + zajos pattern). |

---

## 3. Futtatás

Előfeltétel: Node.js 18+.

```bash
# Függőségek telepítése
npm install

# A natív Expo függőségek verzióinak igazítása az Expo SDK-hoz (eszközön futtatáshoz)
npx expo install

# Fejlesztői szerver (eszköz / emulátor / web)
npm run start
```

### Minta kulcspont-adat (a „Load keypoints…" funkcióhoz)

A repó két valódi, betölthető MediaPipe Hand Landmarker-formátumú mintát
tartalmaz:

```
assets/sample-keypoints/mediapipe-hand-pin-1593.json            # PIN_4, 42 képkocka
assets/sample-keypoints/mediapipe-hand-pin-148290.json          # PIN_6, 66 képkocka
assets/sample-keypoints/mediapipe-hand-pin-148290-noisy.json    # PIN_6, zajos/takart
assets/sample-keypoints/mediapipe-hand-pattern-1397.json        # PATTERN_3X3, 37 képkocka
assets/sample-keypoints/mediapipe-hand-pattern-1397-noisy.json  # PATTERN_3X3, zajos/takart
```

**Egy-kattintásos betöltés:** az Analyzer képernyőn a „Bundled MediaPipe
samples (one-tap)" sorban mindhárom minta közvetlenül, fájlválasztó nélkül
betölthető – a Metro becsomagolja a JSON-okat, és a gomb a mintához tartozó
módot és ajánlott kalibrációt is automatikusan beállítja (lásd
`src/simulation/bundledSamples.ts`).

Alternatívaként a „Load keypoints / video export…" gombbal a fájlrendszerből is
kiválaszthatók; ekkor a `MediaPipeKeypointAdapter` dolgozza fel őket (a módot a
kalibrációs panelen állítsd be):

- **PIN minta** – `PIN_4` módban **`1593`-at ad vissza első helyen**, 4 tiszta
  érintéssel.
- **6 jegyű PIN minta** – `PIN_6` módban **`148290`-et ad vissza**, 6 tiszta
  érintéssel; zajos/takart változata (ajánlott `occlusionWeight 0.6`) is
  ugyanezt adja vissza, demonstrálva a robusztusságot.
- **Pattern minta** – `PATTERN_3X3` módban a sarkokat (1-3-9-7) folytonos
  érintésként követi, és az **`1-2-3-6-9-8-7`** teljes útvonalat adja vissza; a
  2, 6, 8 köztes csomópontok következtetve (`inferredIntermediates`).
- **Zajos / takart pattern minta** – ugyanaz a minta determinisztikus
  követési zajjal és csökkentett landmark-láthatósággal (magasabb
  `occlusionScore`). Ajánlott konfig: `occlusionWeight 0.6`,
  `minTouchConfidence 0.25`; ezzel is helyesen visszaáll az **`1-2-3-6-9-8-7`**,
  demonstrálva a pipeline robusztusságát.

A minták újragenerálhatók:

```bash
npm run generate:sample
```

A generátor (`scripts/generate-sample-keypoints.mjs`) az ujjhegyet (8-as
landmark) a számbillentyűzet kulcsközéppontjain vezeti végig, érintésenkénti
mélység- (`z`) közelítéssel; a 21 landmarkból az adapter a 0, 4, 5, 8, 9, 12,
13, 17 indexeket használja. A nyers `HandFrameSample[]` JSON-t a
`RawSampleAdapter` ugyanígy fogadja.

### Demo (lépésről lépésre)

Indítás után (`npm run start`) a demó egy kattintással végigvihető a három
nézeten. Minden bundled gomb automatikusan beállítja a módot és az ajánlott
kalibrációt.

1. **4 jegyű PIN** — `Analyzer` fül → *Bundled MediaPipe samples* →
   **„PIN 1593 (MediaPipe) → 1593”**.
   - `Analyzer`: a *Summary* kártyán „Detected touches: 4”, „Top PIN: 1593”,
     nincs figyelmeztetés; az overlay-en 4 piros érintéspont a `1 5 9 3`
     billentyűkön, a zöld mozgáspályával.
   - `Trajectory`: 4 érintés listázva (idő, konfidencia, trigger-ek, top zóna).
   - `Results`: a Top-K lista élén `1593`, a valószínűségi sávval és a
     pontszám-bontással; a *Copy JSON* gombbal exportálható.

2. **6 jegyű PIN** — *Bundled* → **„PIN 148290 (MediaPipe) → 148290”**.
   - `Analyzer`: „Detected touches: 6”, „Top PIN: 148290”, nincs figyelmeztetés.
   - `Results`: az élen `148290`.

3. **6 jegyű PIN, zajos/takart** — *Bundled* →
   **„PIN 148290 · noisy (MediaPipe) → 148290”** (a gomb automatikusan
   `occlusionWeight 0.6`, `minTouchConfidence 0.25` kalibrációt állít).
   - `Trajectory`: jól látható a jitteres mozgáspálya, mégis 6 stabil érintés.
   - `Results`: az élen továbbra is `148290` (a valószínűségek laposabbak).

4. **3×3 minta** — *Bundled* → **„Pattern 1-3-9-7 (MediaPipe) → 1-2-3-6-9-8-7”**.
   - `Analyzer`: a mód `PATTERN_3X3`, 4 sarok-érintés, „Top pattern:
     1-2-3-6-9-8-7”.
   - `Trajectory`: a kék útvonal végigköveti a sarkokat; a 2, 6, 8 köztes
     csomópontok következtetve jelennek meg.
   - `Results`: az élen `1-2-3-6-9-8-7`, a kártyán az `inferred [2, 6, 8]`.

5. **3×3 minta, zajos/takart** — *Bundled* →
   **„Pattern 1-3-9-7 · noisy (MediaPipe) → 1-2-3-6-9-8-7”**
   (`occlusionWeight 0.6`). A zaj ellenére a `Results` élén változatlanul a
   teljes `1-2-3-6-9-8-7` útvonal áll.

> A `Calibration` panelen bármely mintánál élőben állítható a mód, a tükrözés,
> a dőlés, az occlusion-súly, a min. érintés-konfidencia és a Top-K; a nézetek
> azonnal újraszámolnak. A `Load keypoints…` gombbal saját MediaPipe/nyers JSON
> is betölthető a fájlrendszerből.

### Saját tesztvideó kiértékelése (valós bemenet)

Teljes munkafolyamat a felvételtől az appban történő kiértékelésig, ingyenes
nyílt forráskódú eszközökkel (csak saját, illetve kifejezett hozzájárulással
rögzített felvételen használd):

1. **Felvétel.** Rögzíts egy rövid MP4-et a saját eszközöddel (a kéz hátulról,
   a billentyűzet/minta bevitele közben). 30 fps és jó megvilágítás ajánlott.
2. **Környezet (egyszeri).**
   ```bash
   pip install mediapipe opencv-python
   ```
3. **Kulcspont-kinyerés** a mellékelt szkripttel – a kimenet pontosan az a JSON,
   amit az app betölt:
   ```bash
   python scripts/extract_keypoints.py -i my_test.mp4 -o my_keypoints.json
   # opciók: --hand Right|Left|any   --max-frames 300
   ```
4. **Betöltés az appban.** `Analyzer` fül → „Load keypoints / video export…” →
   válaszd a `my_keypoints.json`-t (vagy egy CSV-t, lásd lent). A kalibrációs
   panelen állítsd be a módot (`PIN_4` / `PIN_6` / `PATTERN_3X3`), és ha a
   felvétel tükrözött/takart, a tükrözést és az occlusion-súlyt.
5. **Kiértékelés.** A `Results` fülön megjelenik a Top-K rangsor és a JSON
   export; a `Trajectory` fülön a mozgáspálya és az érintések.

**Robusztus importálás.** A betöltést a `src/adapters/keypointImport.ts`
validátor/normalizáló végzi, amely kezeli:

- a **hiányzó képkockákat / eltérő FPS-t** (lineáris interpolációval tölti a
  nagy időréseket, a mediánból becsült kadenciával);
- a **nem normalizált pixel-koordinátákat** (`0..1`-re normalizál explicit
  képméretből, vagy az adatokból becsült kiterjedésből);
- a **bal/jobb kéz és a kamera-tájolás** eltérését (`mirrorHorizontal`,
  `flipVertical`, `handedness`);
- az **érvénytelen képkockákat** (hibás landmark-szám vagy nem-véges érték) –
  figyelmeztetéssel eldobja őket.

A betöltéskor a forrás címkéjében megjelenik a felismert koordináta-tér, a
kitöltött képkockák száma és a tükrözés állapota; az esetleges figyelmeztetések
felugró ablakban láthatók.

**CSV formátum** (hosszú elrendezés, landmarkonként egy sor):

```csv
timestampMs,landmark,x,y,z,visibility
0,0,0.21,0.74,0.0,1
0,1,0.19,0.70,0.0,1
...
0,20,0.44,0.55,0.0,1
33,0,0.22,0.73,0.0,1
...
```

Kötelező oszlopok: `timestampMs`, `landmark` (0..20), `x`, `y`. Opcionális:
`frame`/`frameIndex`, `z`, `visibility`. A MediaPipe `landmark` indexek közül a
0, 4, 5, 8, 9, 12, 13, 17 használatos.

> A core logika és a tesztek **nem igényelnek natív eszközláncot** – a
> `src/types/shims.d.ts` ambient deklarációi miatt a projekt natív modulok
> telepítése nélkül is lefordul és tesztelhető. Eszközön a `package.json`-ban
> deklarált valódi csomagok (Expo, React Native, `react-native-svg`) adják a
> pontos típusokat.

### Tesztek és ellenőrzés

```bash
npm test        # Jest unit tesztek
npm run typecheck   # tsc --noEmit (teljes típusellenőrzés)
```

Aktuális állapot: **`tsc --noEmit` hibamentes**, **17/17 Jest teszt zöld**
(`touchDetector`, `sequenceRanker`, `patternAnalyzer`).

---

## 3b. Robusztusság-benchmark és diagnosztika

A `__tests__/benchmarkRobustness.test.ts` 14 szintetikusan torzított esetet
futtat (dőlés, tükrözés, követési zaj, részleges kulcspont-kiesés, azonos gombra
mért gyors dupla koppintás, elhúzott 3×3 ívek), és méri a **Top-1 / Top-5**
találati arányt (jelenleg **100% / 100%**), minimum-küszöbökre asszertálva.

A benchmark tárta fel, hogy a nézőpont-transzformáció kétszer futott (a
kinematikában és a zóna-leképezésben is), ami tükrözött/dőlt felvételeknél
elcsúsztatta a becslést. A javítás: a kinematika a megfigyelt kameraképen
dolgozik, a nézőpont-leképezést **kizárólag** a `zoneMapper` végzi; emellett a
szintetikus/minta-generátorok egységesen „első gombon pihenő” indítást
használnak, megszüntetve a nyitó-képkocka műterméket.

Az `AnalysisReport.diagnostics` (és a `Results` nézet „Diagnostics” kártyája,
valamint a JSON export) lépésenként mutatja a zóna-entrópiát, a top/2. zóna
margót és a takarási kockázatot, és megjelöli a **leggyengébb lépést** – így
látható, hol a legnagyobb a bizonytalanság.

## 4. Korlátok

- A prototípus **szintetikus / előfeldolgozott kulcspontokon** dolgozik; valós
  videó→kulcspont kinyeréshez a `HandTrackerAdapter`-en keresztül kell MediaPipe
  (vagy más OSS tracker) kimenetet betáplálni.
- Hátsó nézet és takarás mellett a becslés **eredendően bizonytalan**: a kimenet
  szándékosan **valószínűségi Top-K**, nem egyetlen „megfejtés". Rövid/kevéssé
  változatos PIN-ekre és egyszerű mintákra a bizonytalanság nagy.
- A `ViewpointConfig` dőlés/tükrözés modellje egyszerűsített (korlátos
  perspektíva-proxy), nem teljes kamerakalibráció.
- A valós pontosság erősen függ a tracker minőségétől, a képkockasebességtől és
  a felvételi szögtől; az eszköz célja a **módszertan és a mérés**, nem az éles
  visszafejtés.

---

## 5. Hivatkozások / források

- MediaPipe Hand Landmarker (Tasks Vision): <https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker>
- Ye et al., *A Video-based Attack for Android Pattern Lock*, NDSS 2017 / ACM TOPS 2018: <https://www.ndss-symposium.org/wp-content/uploads/2017/09/ndss2017_03A-5_Ye_paper.pdf>
- *PILOT: Password and PIN Information Leakage from Obfuscated Typing Videos*, arXiv:1904.00188: <https://arxiv.org/pdf/1904.00188>
- *Hand Me Your PIN!*, arXiv:2110.08113: <https://www.arxiv.org/pdf/2110.08113>
- Shukla & Phoha, video-based typing inference: <https://par.nsf.gov/servlets/purl/10122394>
- `react-native-vision-camera` + MediaPipe frame processor (`expo-vision-camera-v4-mediapipe`): <https://www.jsdelivr.com/package/npm/expo-vision-camera-v4-mediapipe>
- ONNX Runtime vs TensorFlow Lite on-device összehasonlítás: <https://opensource.microsoft.com/blog/2023/02/08/performant-on-device-inferencing-with-onnx-runtime/>

---

## Licenc / felelősség

A repó kutatási/oktatási célú. A felhasználó felel azért, hogy a használat
jogszerű legyen és minden érintett hozzájárulásával történjen.
