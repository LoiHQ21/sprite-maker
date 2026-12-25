# Sprite Studio — Guida utente

Sprite Studio è un'app desktop per creare, provare ed esportare grafica 2D per videogiochi. Puoi provare il personaggio di esempio offline oppure collegare un provider di IA come Codex, Cursor o Antigravity in **Settings**. In questa guida i nomi dei comandi corrispondono alle etichette inglesi dell'app.

## La prima camminata

1. In **Home** scegli **New project** o **Open folder**. Usa il pulsante del progetto sopra gli strumenti della barra laterale per cambiare cartella o creare una raccolta. Una raccolta riunisce chat e immagini correlate, ad esempio per personaggi, creature, ambienti o effetti. Nei progetti precedenti e in MCP si chiama *worktree*.
2. Apri **Turntable**. In una nuova raccolta trovi Pip, il robot di esempio. Scegli **Motion → Walk** e trascina l'anteprima per osservare i piedi da diverse angolazioni.
3. Scegli **Render → 8 directions**. Mantieni **Color**, assegna un nome al gruppo, ad esempio `Pip Walk`, e premi **Save 8 animations**. La prima clip si apre in **Animate**.
4. Avvia la riproduzione, trascina il cursore o usa `←` e `→` per passare da un fotogramma all'altro. Regola **fps** per tutta la clip oppure **Duration** per un singolo fotogramma. Premi **Save** prima di cambiare strumento.
5. In **Playground** scegli il gruppo con le otto direzioni. Muoviti con `WASD`, con le frecce o facendo clic. Attiva **Grid**, **Pivot** o **Bounds** per individuare scivolamenti dei piedi o spostamenti della sagoma.
6. Per esportare una clip salvata, apri **Sprite sheets**, scegli il layout e il formato dei metadati, confronta **Layout** con **Playback** e premi **Build sheet**. Seleziona la versione completata e premi **Reveal files**.

**Vuoi le otto direzioni in un solo foglio?** Usa **Turntable → Render → 8 directions → Export sheet**. Troverai un PNG trasparente e un file JSON nella cartella `exports/` del progetto. Il foglio usa la configurazione di Turntable. Per ottenere anche le clip modificabili, premi separatamente **Save 8 animations**.

## Navigazione e scorciatoie

Usa la barra laterale o premi `Ctrl+K` (`⌘K` su Mac) per cercare uno strumento. Selezionalo con `↑` e `↓`, aprilo con `Invio` o chiudi con `Esc`. In **More tools** trovi anche **Art styles**, **Generation history** e **Skills**.

| Strumento | Ctrl o ⌘ più | Funzione |
| --- | --- | --- |
| Home | `0` | Aprire progetti, importare immagini e riprendere lavori recenti |
| Create | `1` | Descrivere in chat uno sprite o un movimento e allegare riferimenti |
| Sprites | `2` | Ispezionare file, vedere anteprime e scegliere una sorgente per Rig o Turntable |
| Turntable | `T` | Ruotare un personaggio e generare più viste |
| Rig | `5` | Posizionare articolazioni e ossa su un singolo sprite e provare le pose |
| Animate | `4` | Modificare le clip, verificarne la qualità ed esportare un foglio o una GIF |
| Playground | — | Provare le animazioni salvate in una scena |
| Sprite sheets | `8` | Impostare layout, celle, spaziatura, perno, scala e metadati |
| References | `3` | Gestire le immagini di riferimento della raccolta attiva |
| Terrain | `6` | Preparare set di tessere per Godot |
| Effects | `7` | Creare animazioni di particelle |
| Packs | `9` | Sfogliare gruppi di immagini coordinate |

Premi `Ctrl+N` o `⌘N` per iniziare una chat. **Chat history** riapre quelle precedenti. Per partire da un'immagine sul disco scegli **Home → Import artwork**.

## Anima un solo disegno frontale

1. Apri **Turntable → One image** e importa un PNG o WebP frontale oppure seleziona uno sprite del progetto. Usa un personaggio in piedi con gli arti separati e uno sfondo trasparente o uniforme.
2. In **True pixel grid** controlla la griglia prima di modificare la maschera. Se **Auto** sbaglia, scegli in **Source pixels** il fattore di ingrandimento dell'immagine o 1× per i pixel originali. Per mantenere i colori scegli **Palette → Original**. Un fotogramma più piccolo riduce il dettaglio. Uno più grande aggiunge margini.
3. Confronta **Original**, **Mask** e **Suit**. Il programma stima copricapo, maglia, pantaloni e stivali. Scegli una categoria e correggi la maschera con **Brush** o **Fill**. Usa il tasto destro per cancellare. Sotto gli abiti appare una tuta neutra che conserva la sagoma.
4. **Save 8 walks** crea otto clip modificabili con 12 pose a 12 fps. Provale in **Playground** con WASD. Se vuoi prima scegliere il movimento e regolare lo scheletro, usa **Preview walk**.
5. In **Gear** puoi nascondere e ricolorare ogni capo o tornare a **Edit clothing mask**. **Render → 8 directions → Export layers** salva PNG trasparenti e JSON separati per corpo, capi e accessori visibili. Sovrapponili in questo ordine. **Export sheet** salva solo il risultato selezionato.

Le sette viste mancanti partono da stime locali. In **Set views** mantieni il disegno frontale in **S**, aggiungi eventuali altre viste e scegli **Generate views**. Seleziona una direzione per correggere la sua maschera. Usa una nuova raccolta per il prossimo personaggio.

## Ricostruzione con IA

1. In **Settings → Image generation → OpenAI Images** salva la tua chiave API. Il modello predefinito è `gpt-image-1.5`. Puoi anche usare un servizio HTTPS compatibile con `/images/edits` che restituisca un PNG in `data[0].b64_json`.
2. In **Turntable → One image** verifica la griglia, poi scegli **AI refinement → Views + clothing**. Descrivi i dettagli nascosti, per esempio una borsa sul retro della cintura. Controlla il servizio e il numero di richieste prima di premere **Generate**. Ogni richiesta invia una tavola di otto viste e il testo al servizio scelto e può comportare costi. **Stop waiting** ignora la risposta e blocca le richieste successive. Il servizio potrebbe addebitare quelle già inviate.
3. La prima richiesta ricostruisce le viste mancanti. La seconda identifica gli abiti sulle viste corrette. Il programma conserva i disegni forniti e riporta le viste generate alla griglia e alla tavolozza frontale. Verifica i dettagli inventati con **Original** e i bordi con **Mask** e **Suit**. Per riprovare una sola direzione selezionala e attiva **Only**. Le correzioni manuali sono protette fino a **Reset mask**.
4. Per conservare il risultato scegli **Preview walk**, **Apply changes** o **Save 8 walks**. Le animazioni e l'esportazione funzionano in locale.

Senza chiave API scegli **Use PNG files**. Usa **Export guide** per ottenere un PNG e un file di testo nella cartella `exports/`. Lavora in un editor di immagini mantenendo quattro colonne e due righe. Usa **Import views** per le viste, poi esporta la nuova guida **Clothing masks** e carica la maschera con **Import masks**. Ogni PNG può avere al massimo 2048 pixel per lato e 8 MiB.

## Turntable con più disegni

1. Apri **Set views**. Scegli **Sprites** per disegni singoli con sfondo trasparente, **Sheet** per una griglia regolare o **Animation** per i fotogrammi salvati. **Prompt** prepara una richiesta da rivedere in **Create**.
2. Assegna la stessa posa vista da almeno due assi diversi, ad esempio **Front (S)** e **Right (E)**. Davanti e dietro condividono lo stesso asse. Per otto viste verifica l'ordine `S, SE, E, NE, N, NW, W, SW`. Se necessario usa **Swap**, **Flip** o **Mirror missing**, poi **Use views**.
3. In **Design** controlla lo scheletro e regola **Drawing tilt** per i disegni visti dall'alto. In **Gear** collega un accessorio trasparente a un'articolazione o prova lo scudo di esempio. Scegli **Dressed**, **Body** o **Gear** per esportare il personaggio completo, il corpo oppure gli accessori.
4. In **Motion** scegli una posa o un ciclo. **Compare** affianca al risultato il disegno originale più vicino. In **Field** puoi camminare con `WASD` o con le frecce. **Smooth** interpola le pose nell'anteprima. **Poses per loop** determina quanti fotogrammi salva il ciclo.
5. In **Render** scegli **360° turn** per mostrare una posa fissa da 8, 16, 32 o 64 angolazioni, **Current view** per una sola vista o **8 directions** per una riga per direzione. Controlla **Pass** e **Part** prima di salvare. **Color** produce la grafica a colori. **Sources**, **Depth**, **Normals** e **Parts** aiutano a ispezionare il risultato.

Il motore locale stima il volume dalle sagome. Dettagli nascosti e pose incoerenti possono lasciare lacune. Aggiungi viste laterali o diagonali coerenti per migliorare il risultato. I movimenti predefiniti usano uno scheletro bipede. Per oggetti e altre forme prova **Still**. Le dimensioni quadrate disponibili sono 32, 48, 64, 96 e 128 px. L'app ricorda una configurazione per raccolta e rilegge le immagini originali alla riapertura.

## Modifica e prova

- **Animate → New → Add frame** apre la libreria. Fai clic su uno sprite per aggiungerlo in fondo o trascinalo sulla sequenza per inserirlo. Trascina i fotogrammi per riordinarli. **Onion skin** mostra le pose adiacenti. Il pulsante accanto a **Duration** ripristina la durata predefinita in base agli fps.
- In Animate salva con `Ctrl+S` o `⌘S`. **Frame tools** apre **Align**, **Repair**, **Directions** e **Production**. **Quality** mostra la diagnostica. Nel menu **…** trovi **Save template** e **Accept animation**.
- In **Playground** lascia **Facing** su **Auto** o blocca una direzione. Per la rotazione automatica servono otto clip nella stessa raccolta con un nome comune e suffissi come `-S` e `-SE`. I gruppi incompleti si riproducono come clip singole. Se esistono clip con nomi corrispondenti, `Spazio` attiva Attack o Strike e `Maiusc` attiva Dodge. Le impostazioni della scena valgono solo per l'anteprima.
- Per un'esportazione rapida scegli **Animate → Export**, poi **Animated GIF** o **PNG sheet + metadata**. **Sprite sheets** offre layout orizzontale, verticale o a griglia e conserva le versioni precedenti. Entrambi gli strumenti supportano i metadati Sprite Studio JSON, Aseprite JSON, TexturePacker e Godot SpriteFrames per i fogli.

---

## Best practice per i prompt

### Specifica ciò che manca

L'app usa le impostazioni predefinite per stile e dimensioni se non le specifichi. Includi i dettagli importanti per il tuo gioco.

- **Soggetto** — chi o cosa (ranger, slime, pozione salute)
- **Azione** — idle, camminata, attacco, lancio incantesimo
- **Canvas** — es. `32×32`, `64×64`, `128×128`
- **Sfondo** — di solito `trasparente`
- **Stile** — pixel art, palette limitata, top-down, isometrico, NES 8-bit, ecc.
- **Numero di frame** — lascia **Auto** salvo quando serve un conteggio esatto

**Buono**

> Genera un ranger della foresta idle 64×64 in pixel art, sfondo trasparente, palette verde/marrone limitata, silhouette leggibile a 1×.

**Debole**

> Fammi un personaggio.

### Un compito per richiesta

Per un nuovo personaggio segui questi passaggi.

1. Master sprite (`/sprite` o `/character`)
2. Verifica dell'immagine in **Actual size** nel visualizzatore
3. Animazione con `/animate` o **Animate sprite** dal viewer

Evita “personaggio completo con 12 animazioni” in un solo messaggio, salvo template già collaudati.

### Usa i riferimenti con intenzione

- **Un riferimento identità** per personaggi e creature.
- **Riferimenti di stile** per palette, luce e tratto.
- In chat puoi focalizzare/sostituire/rimuovere i riferimenti per messaggio.

### Preferisci strip orizzontali per animazioni AI

Per locomozione (walk, run, idle→walk) chiedi **una strip orizzontale** con silhouette coerente, poi **Animate → Import → Import strip** (o MCP `split_strip`). Frame generati separatamente divergono in dimensioni e baseline.

### Descrivi lo stile che desideri

Chiedi un disegno originale usando tratti generali come “eroe roguelike compatto” o “action RPG stile SNES”. Usa i riferimenti per orientare lo stile ed evita di copiare personaggi protetti.

---

## Comandi slash

| Comando | Quando usarlo |
| --- | --- |
| `/sprite` | Uno sprite statico rifinito |
| `/character` | Master personaggio (harness ImageGen) |
| `/animate` | Loop senza soluzione di continuità dal contesto chat |
| `/effect` | VFX animato (magia, colpo, esplosione) |
| `/pack` | Set coordinato di asset statici |
| `/rig` | Suggerisce articolazioni e pose per un'immagine di base da controllare in Rig |

Puoi anche descrivere l'attività in linguaggio naturale e lasciare che l'app scelga il flusso di lavoro.

---

## Profilo di generazione (per chat)

In **Create** usa il pulsante **Settings** accanto al messaggio. La scheda **Output** regola tela e riproduzione. Il pulsante di aiuto spiega la sezione corrente.

| Impostazione | Suggerimento |
| --- | --- |
| **Quality** | Low/Mid/High impostano canvas e FPS |
| **Custom** | Per dimensioni di produzione (8–512 px) |
| **Frames** | **Auto** usa il ciclo chiaro più breve nell’intervallo. **Fixed** usa un numero esatto. |
| **FPS** | Allinea al gioco (6–12 retro, 12–24 più fluido) |
| **Allow extra frames** | In Auto consente pose aggiuntive quando servono a chiarire il movimento |

Ogni chat conserva le proprie impostazioni. Controlla **Image API** se il provider risponde con un testo quando ti aspetti un'immagine.

---

## Percorsi per animare personaggi

### A. Animare un singolo sprite con Rig

1. In **Sprites** apri un'immagine di base trasparente e scegli **Rig this sprite**. Gli arti ben separati facilitano il posizionamento delle articolazioni.
2. Scegli **Body shape**, poi **Auto place**. Trascina le articolazioni proposte per correggerle e premi **Apply**. Puoi anche posizionarle manualmente e collegarle con ossa.
3. Premi **Create idle loop** per creare otto pose modificabili o crea almeno due pose diverse in **Poses**. Controlla il movimento con **Preview**. Premi **Edit** per tornare allo scheletro.
4. **Save** salva lo scheletro e le pose. **Render animation** produce una clip per **Animate** e **Playground**.

In **Poses** usa i contatti per tenere fermo un piede con la cinematica inversa a due ossa. Per rendere più fluide le transizioni interpola due pose. Evita l'interpolazione se vuoi mantenere un movimento a scatti.

Il rig nativo è adatto a camminate, pose di riposo e oggetti in movimento. Il posizionamento e il rendering locali funzionano senza un account IA. Per suggerimenti sulle pose collega un provider e usa **Ask AI** o `/rig` in Create. Con la modalità rig, `/animate` può pianificare il movimento da una descrizione e affidare a Rust il rendering locale dei fotogrammi.

### B. Rifinitura o ridisegno con IA

Scegli **Create → Settings → Animation** oppure **Polish with AI** in Rig. L'agente può rifinire i fotogrammi grezzi o ridisegnarli. Il ridisegno completo è sperimentale. Per un personaggio ricco di dettagli considera i costi aggiuntivi del provider.

### C. Importare una striscia o un video

1. In **Sprites** apri l'inspector dell'immagine di base approvata e premi **Set as character anchor**. L'app registra le dimensioni della tela e la linea di appoggio dei piedi.
2. In **Animate → Import** scegli **Import strip** o **Import video**. Per una striscia orizzontale controlla il numero di fotogrammi e la suddivisione. Per un video scegli la frequenza di estrazione. Le versioni installabili includono FFmpeg.
3. Salva la clip. In **Frame tools → Production** scegli **Normalize to anchor**, poi usa **Align** per correggere eventuali scatti di un pixel alla volta.

## Strumenti di produzione

| Passaggio | Dove | Risultato |
| --- | --- | --- |
| Impostare il riferimento | Sprites → Asset inspector | Salva `.sprite-studio/anchors/<slug>.json` |
| Dividere una striscia | Animate → Import → Import strip o MCP `split_strip` | Il layout `profile` usa spazi trasparenti. Verifica la sagoma recuperata e gli avvisi sulle linee della griglia. |
| Estrarre da video | Animate → Import → Import video o MCP `extract_video_frames` | FFmpeg scrive i PNG in `assets/imports/` |
| Normalizzare | Frame tools → Production → Normalize to anchor o MCP `normalize_animation` | Allinea i piedi e uniforma la scala. MCP supporta `lockFirstFrame` e `sharedScale`. |
| Allineare i fotogrammi | Frame tools → Align | Registra `offsetX` e `offsetY` per ogni fotogramma senza modificare il PNG originale |
| Verificare le dimensioni | Frame tools → Align | Segnala differenze di dimensioni o nella linea di appoggio |
| Correggere automaticamente | Frame tools → Production → Auto-fix contract o MCP `queue_contract_retry` | Corregge localmente e, se serve, rigenera la striscia con IA, la importa e ripete la verifica. Usa `get_job` con il `jobId` e controlla `stage` e `metadataJson.attempts`. |
| Approvare | Animate → … → Accept animation | Autorizza l'esportazione della clip controllata |

Se la verifica delle dimensioni fallisce, correggi i problemi segnalati prima di esportare o creare il foglio. **Accept animation** autorizza un'eccezione e lascia invariati i fotogrammi. I gruppi di direzioni e i pacchetti di personaggi possono richiedere una verifica separata di tutte le viste.

## Pannello Quality

Analisi su dimensioni, duplicati, trasparenza, allineamento, chiusura loop e plausibilità del movimento. Usa i punteggi per individuare possibili problemi e valuta il risultato in movimento.

- Seleziona il numero del fotogramma sotto un avviso per ispezionarlo.
- Usa **Repair** per correggere problemi segnalati come trasparenza o allineamento.
- Scegli **Ignore** per i falsi positivi senza modificare l'immagine.
- Il giudizio finale è la **riproduzione** in Animate e Playground.

---

## Istruzioni e stili

- **More tools → Skills** gestisce le istruzioni riutilizzabili per l'agente del progetto.
- **More tools → Art styles** imposta lo stile del progetto con preset o un riferimento e una descrizione personalizzati.
- In **Create → Settings → Style** scegli **Use project art** oppure imposta uno stile diverso per la chat corrente.

---

## MCP (Cursor / Codex)

`sprite-studio-mcp` headless condivide il database dell'app desktop.

Una sessione tipica segue questi passaggi.

1. `studio_status`
2. `open_workspace`
3. `ensure_conversation`
4. `generate`
5. `promote_anchor` → `split_strip` o `extract_video_frames` → salva animazione → `normalize_animation` → `align_frames` → `check_size_contract` → `set_animation_review_status` accepted
6. `export` o `queue_sprite_sheet`

Vedi il [Riferimento MCP](riferimento-mcp.md) per tutti i tool e i parametri. [README — MCP](../../README.md#mcp-server-headless) per `mcp.json`.

---

## Errori comuni

| Errore | Approccio migliore |
| --- | --- |
| Animare prima di approvare il master | Un master solido + anchor |
| Chiedere 8 frame walk separati | Una strip, poi split + normalize |
| Ignorare il size contract | Normalize to anchor o Align |
| Canvas enorme “per il dettaglio” | Usa 32/64/128 e ingrandisci nel visualizzatore |
| Stili misti in una chat | Nuova chat o raccolta per direzione artistica |
| Export senza Playground | Controlla piedi, scala, leggibilità |

---

## Lavoro locale e backup

- Nell'app desktop puoi usare Turntable, rendering locale del rig, modifica manuale, Playground ed esportazione dei fogli senza un provider. Chat con IA, generazione di immagini e riparazioni con IA richiedono un provider configurato. Quando invii una richiesta, il provider può ricevere il testo e le immagini di riferimento.
- Conserva gli originali. Riparazione e normalizzazione possono creare nuovi file e versioni con hash del contenuto. Rimuovere uno sprite dal progetto può cancellare il file dal disco. Eliminare un foglio esportato lascia intatti i fotogrammi sorgente.
- Esegui il backup della cartella del progetto e della cartella dati dell'app. La prima contiene immagini ed esportazioni. Il database locale `sprite-studio.sqlite3` contiene anche clip, progetti, chat e impostazioni. Chiudi l'app prima di copiarlo.

---

## Ulteriori letture

- [Riferimento MCP](riferimento-mcp.md) — tool headless incluso `extract_video_frames`
- [README](../../README.md) — funzionalità, build, MCP, layout workspace
- [Confronto pipeline competitiva](pipeline-competitiva.md) — PerfectPixel, Spriterrific, Picasso e altri
- [English guide](../en/user-guide.md) — User guide in English
