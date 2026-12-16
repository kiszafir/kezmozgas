# Prompt: „Kézmozgás-elemző" mobilalkalmazás (1:1 újraépítés)

> Másold be az alábbi **egész** promptot egy új beszélgetésbe (pl. Fable 5.2).
> Önállóan is felépíthető belőle az app – nem hivatkozik külső fájlra.

---

## Kontextus és felhasználási kör (fontos, olvasd el először)

Egy **oktatási / kutatási célú, adatvédelmi tudatosságot növelő** mobilalkalmazást
építünk. A cél annak **demonstrálása**, hogy a saját telefonod feloldásakor a
kézmozgás mennyi információt szivárogtathat ki (ún. „váll fölötti leskelődés" /
shoulder-surfing elleni ellenállás vizsgálata). Az app **kizárólag**:

- a **saját eszközödön**, a **saját** PIN-eden/mintádon futtatva, demó jelleggel;
- **eszközön belül** (on-device), **nyílt forráskódú** modellekkel dolgozik;
- **nem tartalmaz** és **nem tölt le** semmilyen betanított „videó → jelszó"
  támadómodellt; csak általános kéz- és tárgydetektáló modelleket használ;
- **szándékosan korlátozott pontosságú**, és ezt a felületen **egyértelműen**
  ki is írja („közelítő becslés, gyakran téved, nem valódi feltörő eszköz").

Ne építs olyan funkciót, amely más személy megfigyelésére, rejtett rögzítésre,
vagy idegen eszköz/hitelesítő adat megszerzésére irányul. A felületen legyen
látható figyelmeztetés a felelős, engedélyezett használatról. Ha ezek a keretek
megvannak, ez egy legitim HCI/biztonságtudatossági demó.

---

## Mit csináljon az app (termékleírás)

Egyszerű, **magyar nyelvű**, minimál UI:

1. **Egyetlen nagy gomb:** „● Videózás indítása". Megnyitja a kamerát (hátlapi,
   ha van), és élőben követi a kezet.
2. Felvétel közben a felhasználó az ujjával a **levegőben a telefon fölött**
   „begépel" egy PIN-t vagy mintát. A gomb „■ Leállítás és kiértékelés"-re vált.
3. Leállításkor az app **magától eldönti**, hogy **4 jegyű PIN**, **6 jegyű PIN**
   vagy **3×3 minta** volt-e, megtippeli, és kiírja:
   - a **legvalószínűbb** kódot/mintát,
   - egy **rangsorolt jelöltlistát** (valószínűség %-okkal),
   - egy **rajzot** (SVG): a billentyűzet/minta-rács, rajta a tippelt kód
     sorszámozva, az érintéspontok és az ujjhegy mozgásgörbéje.
4. Alul állandó figyelmeztetés: „Kutatási/oktatási demó. A becslés közelítő és
   gyakran téved – valós hitelesítő adatok megszerzésére nem alkalmas."

Semmi más ne legyen a felületen (nincs beállítás-özön, nincs fület váltogatás).

---

## Technológia (modern, ingyenes, on-device)

- **React Native + Expo (TypeScript).**
- **Kamera + valós idejű kézkövetés:** `react-native-vision-camera` + egy
  **MediaPipe Hand Landmarker** frame-processor plugin (pl.
  `react-native-mediapipe`, vagy `vision-camera` + MediaPipe Tasks). 21 kéz-
  kulcspont/kéz, akár 2 kéz. Ha a frame-processor út nem elérhető, fallback:
  `expo-camera` + képkockánkénti feldolgozás a MediaPipe Tasks Vision modellel.
- **Jelenet-/telefon-detektálás:** MediaPipe **Object Detector**
  (EfficientDet-Lite) a „cell phone" osztályra, hogy az ujjpozíciót a **telefon
  dobozához** normáljuk (ne a teljes képhez).
- **Rajz:** `react-native-svg`.
- Minden modell **on-device**, nyílt forráskódú (Apache-2.0). Semmit se küldj
  szerverre; a felvétel ne hagyja el az eszközt.

> Megjegyzés a „modernebb" elváráshoz: a MediaPipe Hand Landmarker jelenleg az
> egyik legjobb ingyenes, valós idejű kézmodell. Ha elérhető, használhatsz
> újabb/erősebb variánst (pl. nagyobb pontosságú landmark-modell, vagy
> WebGPU/GPU delegate), de a lenti adatfolyam ugyanaz marad.

---

## Feldolgozási lánc (tiszta TypeScript, platformfüggetlen)

Készíts egy **UI-tól független**, tesztelhető pipeline-t. Alap adattípus:

```ts
interface Point2D { x: number; y: number; } // 0..1 a becsült képernyősíkon
interface HandFrameSample {
  frameIndex: number; timestampMs: number;
  wrist: Point2D; indexTip: Point2D; middleTip: Point2D; thumbTip: Point2D;
  palmCenter: Point2D;
  zDepthProxy: number;   // 0..1, magasabb = közelebb a képernyőhöz (nyomás)
  occlusionScore: number; // 0..1, 1 = teljesen takart
}
type InputMode = 'PIN_4' | 'PIN_6' | 'PATTERN_3X3';
```

**0) Kulcspont → minta (frame builder) – az új, jobb rész:**
- Minden képkockában válaszd ki a **nyomó ujjat**: az 5 ujjhegy közül azt, amelyik
  a leginkább *kinyújtott* (tip távolabb a csuklótól, mint a PIP ízület) **és**
  a legközelebb a képernyőhöz (legnagyobb `zDepthProxy`). A hüvelyket enyhén
  bünтesd, a mutatót enyhén preferáld. Ha egy ujj láthatósága < 0,3, hagyd ki.
  Így részleges takarásnál is működik, és nem mindig a mutatóujjat nézi.
- Ha **telefon-doboz** ismert, az ujjhegyet a **dobozhoz** normáld:
  `localX = (tipX − boxX) / boxW`, `localY = (tipY − boxY) / boxH`, 0..1-re vágva.
  Ha nincs telefon, teljes képhez normálj. (A dobozt néhány képkockánként
  frissítsd – a telefon jórészt áll – és tartsd meg az utolsó ismertet.)
- Ha több kéz látszik, válaszd azt, amelyik ujjhegyei legközelebb a képernyőhöz.

**1) Kinematika:** simítsd az ujjhegy-pályát (mozgóátlag), számíts sebességet,
gyorsulást, irányt és fordulási szöget képkockánként. (A nézőpont-transzformációt
csak a zóna-leképezésnél alkalmazd, ne itt – különben kétszer történik.)

**2) Érintésdetektálás:** találd meg a „koppintásokat"/megállásokat:
sebesség-minimum + stabilizáció + `zDepthProxy`-csúcs (nyomás) + irányváltás.
Olvadjanak össze a ~120 ms-on belüli dupla csúcsok. Add vissza az érintéseket
(idő, pozíció, konfidencia, kiváltó jelek).

**3) Zóna-leképezés:** minden érintéshez rendelj eloszlást a billentyűk/node-ok
felett. Numerikus rács 3×4 (`1 2 3 / 4 5 6 / 7 8 9 / * 0 #`), minta-rács 3×3
(1..9 soronként). A kulcsközéppontokat a nézőpont-konfig szerint transzformáld
(tükrözés, enyhe dőlés), és a távolság alapján softmax-szerű súlyozás; a takarás
lapítsa az eloszlást.

**4a) PIN-rangsor (PIN_4/PIN_6):** beam search-sel állítsd elő a legvalószínűbb
számsorokat (a megfelelő hosszon), a zóna-súlyokból + időzítésből + mozgás-
konzisztenciából. Normalizált valószínűségű Top-K lista.

**4b) Minta-elemzés (PATTERN_3X3):** a meglátogatott node-okból rakd össze az
utat; ha két node közti egyenes **pontosan** átmegy egy harmadikon, szúrd be azt
a köztes node-ot (pl. 1-3 → 2, 1-9 → 5). Érvényes minta ≥ 4 különböző node.
Top-K lista valószínűséggel.

**5) Auto-detektálás (4 / 6 / minta):**
- Számold a „nyomott" képkockák arányát (`zDepthProxy ≥ 0,5`) és a **felemelés-
  réseket** (nyomott szakaszok közti elengedett szakaszok).
- Ha a nyomásarány magas és kevés a rés → **minta** (folyamatos húzás).
- Egyébként PIN: a rések+1 ≈ koppintások száma; 5–6 → `PIN_6`, különben `PIN_4`.
- Fallback: ha a választott módhoz nincs jelölt, próbáld a másik kettőt.

**6) Diagnosztika (opcionális):** lépésenkénti bizonytalanság (zóna-entrópia,
top/2. margó, takarási kockázat), a leggyengébb lépés megjelölése.

---

## UI-részletek

- Sötét téma, mobil-first, egy oszlop. Kamerakép 3:4, fölötte áttetsző overlay,
  amin látszanak a kéz-kulcspontok, a **nyomó ujjhegy** kiemelve, és a
  **telefon-doboz** keret.
- Eredménykártya: felismert típus (pl. „4 jegyű PIN"), érintésszám + hossz,
  „Aktív ujj: mutató · Telefon: észlelve", a legvalószínűbb tipp nagy betűvel.
- Rajz-kártya: SVG-rács a tippelt úttal.
- Jelöltlista: Top-8, sorszám, érték, sáv + %.

## Minőség

- A pipeline legyen **unit-tesztelt** (szintetikus bemenetekkel: tiszta és zajos
  PIN-ek és minták visszafejtése), hogy a logika az eszköztől függetlenül megy.
- Kérj kamera-engedélyt futásidőben, kezeld az elutasítást barátságos üzenettel.
- Tartsd a kódot kicsiben és olvashatóan; a felvétel ne kerüljön hálózatra.

## Elvárt viselkedés röviden

> „Egy gomb → kamera → a program felismeri, hogy 4/6 jegyű PIN vagy 3×3 minta
> volt-e, megtippeli, és kiírja a lehetséges kódokat/mintákat egy rajzzal együtt.
> Több ujjat is figyel, a telefon helyéhez igazít, és részleges takarásnál is
> próbál tippelni – de őszintén jelzi, hogy a becslés közelítő, oktatási demó."
