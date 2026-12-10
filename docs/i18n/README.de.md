# Folder Nodes

[English](../../README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Tiếng Việt](README.vi.md) · [العربية](README.ar.md)

Folder Nodes verbindet einen Obsidian-Ordner mit seiner gleichnamigen Markdown-Notiz. Der Ordner A und die Datei A/A.md ergeben einen vollständigen Knoten. Wenn ein Teil fehlt, zeigt das Plugin „Unvollständig“ an, statt Dateien eigenmächtig anzulegen oder zu verschieben.

Diese Kurzfassung behandelt die wichtigsten Abläufe und Risiken. Ausführliche Anleitungen stehen auf [Englisch](../../README.md) und [vereinfachtem Chinesisch](README.zh-CN.md) bereit.

## Installation

Öffnen Sie „Einstellungen → Externe Erweiterungen → Durchsuchen“, suchen Sie nach Folder Nodes und installieren und aktivieren Sie das Plugin. Falls es dort nicht verfügbar ist, laden Sie `folder-nodes-<version>.zip` unter [Releases](https://github.com/ZHYX91/obsidian-folder-nodes/releases) herunter und entpacken den enthaltenen Ordner `folder-nodes` nach `Vault/.obsidian/plugins/`. Das ZIP enthält den Plugin-Ordner bereits; entpacken Sie es nicht in `plugins/folder-nodes/`.

Alternativ legen Sie `main.js`, `manifest.json` und `styles.css` aus derselben Version direkt in `Vault/.obsidian/plugins/folder-nodes/` ab. Laden Sie Obsidian neu und aktivieren Sie das Plugin. Mischen Sie keine Dateien verschiedener Versionen. Bewahren Sie bei Updates `data.json` auf, damit Einstellungen und Ausnahmeregeln erhalten bleiben.

## Verwendung

1. Mit „Neuer Knoten“ erstellen Sie Ordner und Notiz zusammen. Ein Klick auf den Ordnernamen öffnet seine Knotennotiz. Unter „Knoteninhalt“ finden Sie Unterknoten, Bilder, Videos und weitere Dateien.
2. Prüfen Sie, ob im Ordner A die gleichnamige Notiz A/A.md liegt. Fehlende Bestandteile erstellen Sie bei Bedarf selbst oder markieren den Eintrag als „Nicht verwaltet“.
3. Öffnen Sie den Knotengrafen: „Gesamt“ zeigt alle verwalteten Knoten, „Unterbaum“ den gewählten Knoten mit Nachkommen und „Umgebung“ sein Umfeld. Sie können 2D/3D und die Link-Überlagerung ein- oder ausschalten.

Am Desktop können Sie in **Knoteninhalt** die Karten unter demselben Elternknoten durch Ziehen umsortieren. Soll ein Knoten einen anderen Elternknoten erhalten, ziehen Sie ihn im Datei-Explorer auf den Zielordner. Für eine genaue Position vor oder nach einem Nachbarknoten muss der Elternknoten die manuelle Sortierung verwenden. Unter Android können Sie Knoten über das Menü verschieben oder umsortieren.

Im 2D-Graphen am Desktop können Sie mit **Knoten neu ordnen** die Kinder eines manuell sortierten Knotens umordnen. Zum Verschieben in einen anderen Ordner aktivieren Sie **Knotengraf → Ziehen zum Ändern der Knotenebene erlauben** (standardmäßig aus), ziehen den Knoten auf die Mitte des neuen Elternknotens und bestätigen das Ziel. Wählen Sie in jedem Graphen einen verschiebbaren Knoten und **Knoten verschieben**, um ihn zu verschieben oder manuell neu zu ordnen.

**Album sortieren** legt die Reihenfolge im Album fest. **Alle Bildlinks kopieren** kopiert die Links aller Bilder in dieser Reihenfolge, auch von späteren Seiten. Unter **Allgemein → Inhaltsansicht** wählen Sie Einbettungen oder normale Links sowie optionale Leerzeilen dazwischen. Standardmäßig wird jedes Bild als Einbettung in eine eigene Zeile kopiert, ohne Leerzeilen dazwischen. Bilder aus Unterordnern werden ausgelassen.

Beim Erstellen eines Knotens aus markiertem Text können Sie Namen, Zielort und Aliase prüfen. Noch nicht angelegte interne Links können im verwalteten Bereich ebenfalls Knoten erzeugen. Eine Auswahl über mehrere Markdown-Tabellenzellen wird zum Schutz der Tabelle abgelehnt. Bestätigen Sie etwa den Namen `Trip`, wird der markierte Text zum Inhalt von `Trip/Trip.md` im gewählten Ordner. In der ursprünglichen Notiz steht an seiner Stelle ein Link zur neuen Notiz.

Der Knoteninhalt zeigt den aktuellen Pfad und erklärt leere, ausgeblendete, nicht verwaltete oder unvollständige Zustände. Die angebotenen Schaltflächen öffnen einen gültigen Elternknoten, die Verwaltungsregeln, die schreibgeschützte Zustandsprüfung oder blenden versteckte Knoten für diese Sitzung ein. Im Canvas-Graphen führen Pfeiltasten zum nächstgelegenen Knoten in der jeweiligen Bildschirmrichtung; Pos1 und Ende wählen den ersten bzw. letzten sichtbaren Knoten.

Scheitert das Erstellen nach dem Anlegen einer Notiz, werden nur nachweislich unveränderte Dateien dieser Aktion aufgeräumt. Geöffnete oder bearbeitete Notizen bleiben erhalten. Die Fehlermeldung nennt die verbliebenen Pfade und den Grund. Speichern und prüfen Sie diese Dateien, bevor Sie sie gegebenenfalls manuell löschen.

**Beim Öffnen fehlender Links Ordnerknoten erstellen** — Standardmäßig ausgeschaltet. Beim Öffnen eines fehlenden Links im verwalteten Bereich entstehen ein Ordner und eine gleichnamige Notiz. Beim Bearbeiten des Linktexts wird keine Datei erstellt. Ist die Erstellung über Links in Chrono Notes aktiviert, haben passende periodische Notizen Vorrang.

## Screenshots

Die Bilder zeigen Knoteninhalte, den Datei-Explorer, den Knotengrafen sowie die Einstellungen für Symbole, Auswahl und Namen.

![Knoteninhalte mit Kindern, Medien und Dateien](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-contents-en.png)

![Obsidian-Dateiexplorer mit Knotenstatus](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-explorer-en.png)

![Knotengraf mit Ordnerhierarchie](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-graph-en.png)

![Einstellungen für Knotensymbole und Darstellung](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-settings-icons-en.png)

**Beispiel für Auswahl- und Namenseinstellungen**

Dieses Beispiel zeigt die Einstellungen für Namen und Aliase. Die aktuelle Seite enthält außerdem **Vor dem Erstellen bestätigen**, das standardmäßig aktiviert ist. Beim Erstellen aus markiertem Text öffnet sich eine separate Vorschau von Knotenname, Ziel und Aliasen. Der markierte Text wird zum Inhalt der neuen Notiz.

![Beispiel für Auswahl- und Namenseinstellungen](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-creation-en.png)

## Funktionen

Der gewohnte Dateiexplorer bleibt erhalten. Hinzu kommen die Seitenleiste mit Knoteninhalten, der Knotengraf, Symbole und eine manuelle Sortierung von Knoten derselben Ebene.

Vollständige Knoten lassen sich anlegen, umbenennen, verschieben, zusammenführen, sortieren und löschen. Der normale Obsidian-Dateiexplorer bleibt erhalten. Knoteninhalte werden nach Unterknoten, statischem Medienalbum und anderen Dateien aufgeteilt. GIFs erscheinen als Standbild; Videos und Tonaufnahmen haben keine eingebettete Wiedergabe. Der Knotengraf zeigt immer die Ordnerhierarchie und kann zusätzlich Links zwischen Knotennotizen einblenden.

## Voraussetzungen und Kompatibilität

Obsidian 1.12.7 oder neuer ist erforderlich.

Das Plugin unterstützt Desktop und Android. Auf Android werden Ordner über Menüs verschoben. Die Kompatibilität mit iOS ist noch nicht geprüft.

## Einstellungen

**Allgemein:** Sprache, ausgeblendete Knoten und Startseite. **Verwaltung:** Ausnahmen, Sammelorganisation, Eigenschaftsmigration und schreibgeschützte Zustandsprüfung. **Symbole und Darstellung:** vererbte Symbole, Position und Emoji-Schrift. **Auswahl und Benennung:** Bestätigung, Aliase und Benennungsregeln. **Knotengraf:** Dimension, Richtung und Darstellung großer Graphen. Ein Sprachwechsel verändert keine Notizen.

Standardmäßig bleiben `AGENTS.md` und `CLAUDE.md` im Hauptverzeichnis des Vaults unverwaltet, ebenso Markdown-Dateien und Ordner, deren Namen mit `.` oder `_` beginnen. Diese Regeln lassen sich in den Verwaltungseinstellungen ändern.

## Eigenschaft folder-nodes

```yaml
folder-nodes:
  - order=manual
  - rank=1024
  - hidden=true
```

Die Textliste `folder-nodes` in einer Knotennotiz enthält nur abweichende Einstellungen: `order=manual` schaltet die manuelle Sortierung der Kinder ein, `rank=N` speichert die Position dieses Knotens unter seinen Geschwisterknoten und `hidden=true` blendet den Knoten samt verwalteten Nachkommen aus. Standardwerte werden nicht geschrieben; ohne Einträge wird die Eigenschaft entfernt. Die alten Felder `folderNodeChildrenSort`, `folderNodeSiblingRank` und `folderNodeHidden` bleiben lesbar. Es gibt keine automatische Migration beim Start. Aktualisieren Sie alle Geräte und prüfen Sie die Vorschau unter „Verwaltung“, bevor Sie bestätigen.

## Eigenschaft icon

Die Eigenschaft icon einer Knotennotiz akzeptiert Bilder aus dem Vault, Lucide-Symbole, einzelne Zeichen und Emojis in bevorzugter Reihenfolge. Mit color: färben Sie Zeichen oder Lucide-Symbole oder legen eine Ersatzfarbe fest. Eine Vorschau ist in den Einstellungen sichtbar.

```yaml
icon:
  - "[[Assets/project.svg]]"
  - "lucide:folder-tree"
  - 文
  - "color:#7c3aed"
```

## Einschränkungen

Beim Zusammenführen werden die untergeordneten Elemente des Quellordners in den Zielordner verschoben und der Text der Quell-Knotennotiz an die Zielnotiz angehängt. Anschließend wird der Quellordner gemäß der in Obsidian gewählten Dateilöschmethode entfernt.

**Vor dem Zusammenführen:** Speichern und schließen Sie Quell- und Ziel-Knotennotizen sowie alle verschobenen Markdown-Notizen. Die Prüfung lehnt unterstützte relative Links wie `../Reference.md` ab, wenn sich ihr Ziel ändern würde oder die Schreibweise nicht sicher geprüft werden kann; dazu gehören relative Referenzdefinitionen mit dem Ziel in der nächsten Zeile. Links werden nicht automatisch umgeschrieben. Korrigieren Sie gemeldete Links vor einem neuen Versuch, bewahren Sie wichtige Notizen wiederherstellbar auf und prüfen Sie Links und Anhänge nach erfolgreichem Zusammenführen.

Folder Nodes lädt keine Vault-Inhalte hoch und stellt keine Netzwerkanfragen. Die Spracheinstellung verändert weder Notizen noch Dateinamen oder Knoteneigenschaften.

Die Knotenidentität ist der aktuelle Vault-Pfad, keine permanente ID. Andere Namen wie README.md, index.md oder _A.md können A/A.md nicht ersetzen. Bei Pfad- oder frontmatter-Konflikten wird das Zusammenführen abgebrochen. Keine entfernten Bilder, PDF-/Video-Vorschaubilder, HEIC/HEIF-Vorschau oder eingebaute Medienwiedergabe. Android bietet keine Desktop-Drag-and-drop-Ziele. Große Graphen wechseln zu Canvas; die Hierarchie bleibt vollständig.

## Datenschutz und Sicherheit

**Ausblenden**: hidden=true in der Eigenschaft folder-nodes verbirgt einen Knoten samt Nachkommen nur in den Folder-Nodes-Ansichten Dateiexplorer, Knoteninhalte und Knotengraf. Die Obsidian-Suche und direkte Dateizugriffe bleiben möglich. **Nicht verwaltet**: Für diese Dateien und Ordner werden keine strukturellen Knotenaktionen ausgeführt. Das bedeutet weder Löschen noch Ausblenden.

Normales Verschieben und Löschen betrifft das ausgewählte Element. Wird jedoch der Ordner oder die gleichnamige Notiz eines vollständigen Knotens umbenannt, synchronisiert das Plugin bei eindeutiger Zuordnung auch den anderen Namen. Aktionen für den „enthaltenden Knoten“ betreffen ausdrücklich den ganzen Knoten. Sammelorganisation und Eigenschaftsmigration bieten vor Änderungen eine Vorschau; die Zustandsprüfung ist schreibgeschützt. Bei Konflikten wird die Aktion gestoppt statt geraten. Für vollständige Knoten gilt die in Obsidian gewählte Einstellung zum Löschen von Dateien.

Der Vault wird lokal verarbeitet; das Plugin lädt keine Inhalte hoch und führt keine Netzwerkanfragen aus. Sammelorganisation und Eigenschaftsmigration zeigen Änderungen zuerst an und stoppen bei Konflikten. Für vollständige Knoten gilt die in Obsidian gewählte Einstellung zum Löschen von Dateien. Nur nach ausdrücklichem Kopieren werden Links in die Zwischenablage geschrieben; das Plugin liest sie niemals aus. Einstellungen und Ausnahmeregeln liegen in data.json.

## Entwicklung

Zur Entwicklung werden Node.js 24.19.0 und npm 11.17.0 verwendet. Führen Sie `npm ci`, `npm run check` und `npm run release:check` aus. Ausführliche technische Dokumente stehen auf Englisch und vereinfachtem Chinesisch bereit.

```bash
npm ci
npm run check
npm run release:check
```

## Hilfe

Fragen gehören in [Q&A](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/q-a), Ideen in [Ideas](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/ideas) und Fehler in [GitHub Issues](https://github.com/ZHYX91/obsidian-folder-nodes/issues/new/choose). Nennen Sie Version, Betriebssystem und reproduzierbare Schritte, aber keine persönlichen Vault-Pfade oder Notizen.

## Lizenz

[MIT](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/LICENSE) © ZhengYX
