/*
 * Podcast — widget do app para o KDE Plasma 6.
 *
 * O widget não toca nada: é uma tela do app Podcast.
 *  - Lê o que o app está tocando em ~/.cache/app.rafael.podcast/agora.json (o app grava a cada ~1 s).
 *  - Manda comandos escrevendo em ~/.cache/app.rafael.podcast/comando (o app lê e obedece).
 *  - Com o app fechado, mostra o último episódio; o play abre o app e continua dali.
 * O layout se adapta ao tamanho: capa cheia (pequeno), cartão (médio), capa ao lado + fila (largo/alto).
 */
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as QQC2
import QtQuick.Effects
import org.kde.plasma.plasmoid
import org.kde.plasma.core as PlasmaCore
import org.kde.kirigami as Kirigami
import org.kde.plasma.plasma5support as P5Support

PlasmoidItem {
    id: root

    // ------------------------------------------------------------ visual do app
    readonly property color acc: "#F5B544"
    readonly property color tx: "#FFFFFF"
    readonly property color tx2: Qt.rgba(235/255, 235/255, 245/255, 0.62)
    readonly property color tx3: Qt.rgba(235/255, 235/255, 245/255, 0.38)
    readonly property color grp: "#141416"
    readonly property color sep: Qt.rgba(1, 1, 1, 0.09)
    readonly property string fam: "Inter"

    Plasmoid.backgroundHints: PlasmaCore.Types.NoBackground
    preferredRepresentation: Plasmoid.formFactor === PlasmaCore.Types.Planar ? fullRepresentation : compactRepresentation
    switchWidth: Kirigami.Units.gridUnit * 6
    switchHeight: Kirigami.Units.gridUnit * 5
    toolTipMainText: hasNow ? nowTitle : "Podcast"
    toolTipSubText: hasNow ? nowShow : "Abra o app Podcast"

    // ------------------------------------------------------------ estado vindo do app
    readonly property string dir: "$HOME/.cache/app.rafael.podcast"
    property var st: null            // conteúdo de agora.json
    property bool running: false     // o app deu sinal de vida há pouco
    property double readAt: 0
    property double nowMs: 0
    property bool sending: false     // comando enviado, esperando o app responder

    readonly property var cur: st && st.cur ? st.cur : null
    readonly property bool hasNow: cur !== null
    readonly property string nowTitle: cur ? (cur.title || "") : ""
    readonly property string nowShow: cur ? (cur.show || "") : ""
    readonly property string nowArt: cur ? (cur.art || "") : ""
    readonly property bool playing: running && st !== null && st.playing === true
    readonly property bool buffering: sending
    readonly property real nowDur: st ? (st.dur || (cur ? cur.dur : 0) || 0) : 0
    readonly property real nowPos: {
        if (!st) return 0;
        var p = st.pos || 0;
        if (playing) p += Math.max(0, nowMs - readAt) / 1000 * (st.speed || 1);
        return nowDur > 0 ? Math.min(nowDur, p) : p;
    }
    readonly property var queue: st && st.queue ? st.queue.filter(function(x) { return x && (!cur || x.id !== cur.id); }) : []
    readonly property int back: st && st.back ? st.back : 15
    readonly property int fwd: st && st.fwd ? st.fwd : 30

    P5Support.DataSource {
        id: shell
        engine: "executable"
        connectedSources: []
        onNewData: function(source, data) {
            disconnectSource(source);
            if (source.indexOf("#ler") > 0) root.readState(data["exit code"], data["stdout"] || "");
        }
    }
    property int shSeq: 0
    function sh(cmd, tag) { shell.connectSource(cmd + " #" + tag + (++shSeq)); }

    function readState(code, out) {
        var s = out || "";
        var sep = "\n@@POD_VIVO@@\n";
        var idx = s.lastIndexOf(sep);
        var jsonPart = idx >= 0 ? s.slice(0, idx) : s;
        var alivePart = idx >= 0 ? s.slice(idx + sep.length) : "";
        var alive = parseFloat(alivePart.trim()) || 0;
        if (!jsonPart || jsonPart.indexOf("{") < 0) { running = Date.now() - alive < 6000; return; }
        try {
            var o = JSON.parse(jsonPart);
            // sinal de vida gravado pelo app a cada 2 s (arquivo "vivo"); mais de 6 s parado = app fechado
            running = Date.now() - Math.max(alive, o.t || 0) < 6000;
            if (!running) o.playing = false;
            if (sending && (running || Date.now() - sentAt > 8000)) sending = false;
            st = o; readAt = Date.now(); nowMs = readAt;
        } catch (e) { }
    }

    Timer {
        id: poll
        interval: root.playing || root.sending ? 1000 : 2500
        repeat: true; running: true; triggeredOnStart: true
        onTriggered: root.sh("sh -c 'cat \"" + root.dir + "/agora.json\" 2>/dev/null; printf \"\\n@@POD_VIVO@@\\n\"; cat \"" + root.dir + "/vivo\" 2>/dev/null'", "ler")
    }
    Timer { interval: 500; repeat: true; running: root.playing; onTriggered: root.nowMs = Date.now() }

    property double sentAt: 0
    // Manda um comando ao app aberto; com o app fechado, abre o app (que continua o último episódio)
    function cmd(args) {
        if (!running) { openApp(cur && /^[A-Za-z0-9_-]+$/.test(cur.id) ? "--tocar " + cur.id : ""); return; }
        sh("sh -c 'mkdir -p \"" + dir + "\"; printf \"%s\\n\" \"" + args + "\" >> \"" + dir + "/comando\"'", "cmd");
        sentAt = Date.now();
        poll.restart();
    }
    function openApp(args) {
        var a = args ? " " + args : "";
        sh("sh -c 'for P in podcast \"$HOME/.local/bin/podcast\" /usr/bin/podcast /usr/bin/Podcast; do "
            + "if command -v \"$P\" >/dev/null 2>&1; then setsid -f \"$P\"" + a + " >/dev/null 2>&1; exit 0; fi; done; "
            + "A=$(ls -t \"$HOME\"/Applications/*odcast*.AppImage \"$HOME\"/Downloads/*odcast*.AppImage 2>/dev/null | head -1); "
            + "if [ -n \"$A\" ]; then setsid -f \"$A\"" + a + " >/dev/null 2>&1; exit 0; fi; "
            + "setsid -f gtk-launch app.rafael.podcast >/dev/null 2>&1'", "abrir");
        sending = args !== "";
        sentAt = Date.now();
        root.expanded = false;
        poll.restart();
    }
    function toggle() { if (hasNow) cmd("--alternar"); else openApp(""); }
    function skip(sec) { if (running) cmd("--pular " + Math.round(sec)); }
    function seekFrac(f) { if (running && nowDur > 0) cmd("--posicao " + Math.round(Math.max(0, Math.min(1, f)) * nowDur)); }
    function playId(id) { if (!/^[A-Za-z0-9_-]+$/.test(id)) return; if (running) cmd("--tocar " + id); else openApp("--tocar " + id); }

    Plasmoid.contextualActions: [
        PlasmaCore.Action { text: "Abrir o app Podcast"; icon.name: "audio-headphones"; onTriggered: root.openApp("") }
    ]

    function fmt(s) {
        s = Math.max(0, Math.floor(s || 0));
        var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
        return (h ? h + ":" + (m < 10 ? "0" : "") + m : m) + ":" + (x < 10 ? "0" : "") + x;
    }
    function durTxt(d) {
        var m = Math.round((d || 0) / 60); if (!m) return "";
        return m >= 60 ? Math.floor(m / 60) + " h " + (m % 60 < 10 ? "0" : "") + (m % 60) : m + " min";
    }

    // ------------------------------------------------------------ painel (ícone)
    compactRepresentation: MouseArea {
        acceptedButtons: Qt.LeftButton | Qt.MiddleButton
        hoverEnabled: true
        onClicked: function(ev) { if (ev.button === Qt.MiddleButton) root.toggle(); else root.expanded = !root.expanded; }
        Kirigami.Icon {
            anchors.fill: parent
            source: root.playing ? "media-playback-pause" : "audio-headphones"
            active: parent.containsMouse
        }
    }

    // ------------------------------------------------------------ widget
    fullRepresentation: Item {
        id: full
        Layout.minimumWidth: Kirigami.Units.gridUnit * 8
        Layout.minimumHeight: Kirigami.Units.gridUnit * 6
        Layout.preferredWidth: Kirigami.Units.gridUnit * 22
        Layout.preferredHeight: Kirigami.Units.gridUnit * 12

        readonly property bool mini: width < 260 || height < 150
        readonly property bool wide: !mini && width >= 480
        readonly property bool listOn: !mini && height >= (wide ? 250 : 330)
        readonly property int pad: mini ? 0 : (width < 340 ? 12 : 16)
        readonly property real coverSize: wide ? Math.min(height - pad * 2, width * 0.36, 300)
                                               : Math.min(64 + Math.max(0, width - 300) * 0.2, 96)

        Rectangle { id: cardMask; anchors.fill: parent; radius: 24; visible: false; layer.enabled: true }

        Item {
            id: card
            anchors.fill: parent
            layer.enabled: true
            layer.effect: MultiEffect { maskEnabled: true; maskSource: cardMask; maskThresholdMin: 0.5; maskSpreadAtMin: 1.0 }

            Rectangle { anchors.fill: parent; color: "#000000" }
            Image { id: glowSrc; anchors.fill: parent; source: root.nowArt; sourceSize: Qt.size(96, 96); fillMode: Image.PreserveAspectCrop; asynchronous: true; visible: false }
            MultiEffect {
                anchors.fill: parent; source: glowSrc
                visible: Plasmoid.configuration.showCoverGlow && root.nowArt !== "" && !full.mini
                blurEnabled: true; blurMax: 64; blur: 1.0; saturation: 0.25; opacity: 0.5
            }
            Rectangle {
                anchors.fill: parent; visible: !full.mini
                gradient: Gradient {
                    GradientStop { position: 0.0; color: Qt.rgba(0, 0, 0, 0.15) }
                    GradientStop { position: 0.75; color: Qt.rgba(0, 0, 0, 0.82) }
                    GradientStop { position: 1.0; color: "#000000" }
                }
            }

            // ---------------- pequeno: capa cheia
            Item {
                anchors.fill: parent
                visible: full.mini && root.hasNow
                Image { anchors.fill: parent; source: root.nowArt; sourceSize: Qt.size(256, 256); fillMode: Image.PreserveAspectCrop; asynchronous: true }
                MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: root.openApp("") }
                Rectangle {
                    anchors.fill: parent
                    gradient: Gradient {
                        GradientStop { position: 0.35; color: "transparent" }
                        GradientStop { position: 1.0; color: Qt.rgba(0, 0, 0, 0.85) }
                    }
                }
                Text {
                    anchors { left: parent.left; right: miniPlay.left; bottom: parent.bottom; margins: 12; rightMargin: 8 }
                    text: root.nowTitle
                    color: root.tx; font.family: root.fam; font.pixelSize: 13; font.weight: Font.DemiBold
                    wrapMode: Text.WordWrap; maximumLineCount: 2; elide: Text.ElideRight
                }
                PlayButton { id: miniPlay; app: root; size: 40; anchors { right: parent.right; bottom: parent.bottom; margins: 10 } }
                Rectangle {
                    anchors { left: parent.left; right: parent.right; bottom: parent.bottom }
                    height: 3; color: Qt.rgba(1, 1, 1, 0.2)
                    Rectangle { height: parent.height; color: root.acc; width: root.nowDur > 0 ? parent.width * Math.min(1, root.nowPos / root.nowDur) : 0 }
                }
            }

            // ---------------- médio e largo
            ColumnLayout {
                id: mainCol
                anchors.fill: parent
                anchors.margins: full.pad
                spacing: 10
                visible: !full.mini && root.hasNow

                RowLayout {
                    Layout.fillWidth: true
                    Layout.fillHeight: full.wide
                    spacing: full.wide ? 18 : 14

                    Item {
                        Layout.preferredWidth: full.coverSize
                        Layout.preferredHeight: full.coverSize
                        Layout.alignment: Qt.AlignTop
                        Rectangle {
                            anchors.fill: parent; radius: full.wide ? 18 : 12; color: root.grp
                            Kirigami.Icon { anchors.centerIn: parent; width: parent.width * 0.35; height: width; source: "audio-headphones"; color: root.tx3; isMask: true }
                        }
                        Kirigami.ShadowedImage {
                            anchors.fill: parent
                            source: root.nowArt
                            sourceSize: Qt.size(256, 256)
                            asynchronous: true
                            radius: full.wide ? 18 : 12
                            shadow.size: full.wide ? 18 : 8
                            shadow.color: Qt.rgba(0, 0, 0, 0.5)
                            shadow.yOffset: 4
                            visible: root.nowArt !== ""
                        }
                        MouseArea {
                            anchors.fill: parent; cursorShape: Qt.PointingHandCursor; hoverEnabled: true
                            onClicked: root.openApp("")
                            QQC2.ToolTip.visible: containsMouse
                            QQC2.ToolTip.delay: 600
                            QQC2.ToolTip.text: "Abrir o app"
                        }
                    }

                    ColumnLayout {
                        id: rightCol
                        Layout.fillWidth: true
                        Layout.fillHeight: full.wide
                        Layout.alignment: Qt.AlignTop
                        spacing: 3

                        Text {
                            text: root.playing ? "TOCANDO AGORA" : (root.running ? "PAUSADO" : "CONTINUAR")
                            color: root.acc; font.family: root.fam; font.pixelSize: 11; font.weight: Font.Bold; font.letterSpacing: 0.6
                        }
                        Text {
                            Layout.fillWidth: true
                            text: root.nowTitle
                            color: root.tx; font.family: root.fam; font.pixelSize: full.wide ? 19 : 16; font.weight: Font.Bold
                            wrapMode: Text.WordWrap; maximumLineCount: 2; elide: Text.ElideRight
                            MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: root.openApp("") }
                        }
                        Text {
                            Layout.fillWidth: true
                            text: root.nowShow
                            color: root.tx2; font.family: root.fam; font.pixelSize: 13
                            elide: Text.ElideRight
                        }
                        Item { Layout.fillHeight: true; visible: full.wide && !full.listOn }
                    }
                }
            }

            // Progresso + controles + fila: sob a capa (médio) ou ao lado (largo)
            ColumnLayout {
                id: ctl
                parent: full.wide ? rightCol : mainCol
                visible: !full.mini && root.hasNow
                Layout.fillWidth: true
                Layout.fillHeight: full.listOn
                Layout.topMargin: full.wide ? 8 : 0
                spacing: 8

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 4
                    Item {
                        Layout.fillWidth: true
                        Layout.preferredHeight: 14
                        Rectangle {
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width; height: seekArea.containsMouse ? 6 : 4; radius: height / 2
                            color: Qt.rgba(1, 1, 1, 0.16)
                            Behavior on height { NumberAnimation { duration: 120 } }
                            Rectangle {
                                height: parent.height; radius: parent.radius; color: root.tx
                                width: root.nowDur > 0 ? parent.width * Math.min(1, root.nowPos / root.nowDur) : 0
                            }
                        }
                        MouseArea {
                            id: seekArea
                            anchors.fill: parent; hoverEnabled: true
                            cursorShape: root.running ? Qt.PointingHandCursor : Qt.ArrowCursor
                            onClicked: function(ev) { if (width > 0) root.seekFrac(ev.x / width); }
                        }
                    }
                    RowLayout {
                        Layout.fillWidth: true
                        Text { text: root.fmt(root.nowPos); color: root.tx2; font.family: root.fam; font.pixelSize: 11 }
                        Item { Layout.fillWidth: true }
                        Text { text: root.nowDur > 0 ? "−" + root.fmt(root.nowDur - root.nowPos) : ""; color: root.tx2; font.family: root.fam; font.pixelSize: 11 }
                    }
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    PillButton { app: root; text: "Abrir"; onClicked: root.openApp("") }
                    Item { Layout.fillWidth: true }
                    IconButton { app: root; icon: "media-seek-backward"; label: String(root.back); onClicked: root.skip(-root.back); enabled: root.running }
                    Item { Layout.preferredWidth: full.width < 340 ? 6 : 14 }
                    PlayButton { app: root; size: full.wide ? 52 : 46 }
                    Item { Layout.preferredWidth: full.width < 340 ? 6 : 14 }
                    IconButton { app: root; icon: "media-seek-forward"; label: String(root.fwd); onClicked: root.skip(root.fwd); enabled: root.running }
                    Item { Layout.fillWidth: true }
                    PillButton { app: root; text: root.queue.length ? "Fila " + root.queue.length : "Fila"; enabled: root.queue.length > 0; onClicked: { if (root.queue.length) root.playId(root.queue[0].id); } }
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    visible: full.listOn
                    spacing: 6
                    RowLayout {
                        Layout.fillWidth: true
                        Layout.topMargin: 4
                        Text { text: "A seguir"; color: root.tx; font.family: root.fam; font.pixelSize: 15; font.weight: Font.Bold }
                        Item { Layout.fillWidth: true }
                        Text { text: root.queue.length ? root.queue.length + (root.queue.length === 1 ? " episódio" : " episódios") : ""; color: root.tx3; font.family: root.fam; font.pixelSize: 12 }
                    }
                    Rectangle {
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        radius: 14
                        color: Qt.rgba(1, 1, 1, 0.05)
                        border.color: root.sep
                        clip: true
                        Text {
                            anchors.centerIn: parent
                            visible: root.queue.length === 0
                            text: "A fila está vazia"
                            color: root.tx3; font.family: root.fam; font.pixelSize: 13
                        }
                        ListView {
                            anchors.fill: parent
                            anchors.margins: 4
                            model: root.queue
                            boundsBehavior: Flickable.StopAtBounds
                            QQC2.ScrollBar.vertical: QQC2.ScrollBar { policy: QQC2.ScrollBar.AsNeeded }
                            delegate: Rectangle {
                                required property var modelData
                                width: ListView.view.width
                                height: 52
                                radius: 10
                                color: rowArea.containsMouse ? Qt.rgba(1, 1, 1, 0.06) : "transparent"
                                RowLayout {
                                    anchors.fill: parent
                                    anchors.leftMargin: 8; anchors.rightMargin: 8
                                    spacing: 10
                                    Kirigami.ShadowedImage {
                                        Layout.preferredWidth: 38; Layout.preferredHeight: 38
                                        source: modelData.art || ""; sourceSize: Qt.size(96, 96); asynchronous: true; radius: 8; color: root.grp
                                    }
                                    ColumnLayout {
                                        Layout.fillWidth: true
                                        spacing: 1
                                        Text { Layout.fillWidth: true; text: modelData.title || ""; color: root.tx; font.family: root.fam; font.pixelSize: 13; font.weight: Font.DemiBold; elide: Text.ElideRight }
                                        Text { Layout.fillWidth: true; text: (modelData.show || "") + (root.durTxt(modelData.dur) ? " · " + root.durTxt(modelData.dur) : ""); color: root.tx2; font.family: root.fam; font.pixelSize: 11; elide: Text.ElideRight }
                                    }
                                    Kirigami.Icon { Layout.preferredWidth: 18; Layout.preferredHeight: 18; source: "media-playback-start"; color: root.acc; isMask: true; opacity: rowArea.containsMouse ? 1 : 0.6 }
                                }
                                MouseArea { id: rowArea; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: root.playId(modelData.id) }
                            }
                        }
                    }
                }
            }

            // ---------------- app nunca aberto / sem episódio
            ColumnLayout {
                anchors.left: parent.left; anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                anchors.leftMargin: 20; anchors.rightMargin: 20
                visible: !root.hasNow
                spacing: 10
                Kirigami.Icon { Layout.alignment: Qt.AlignHCenter; Layout.preferredWidth: 32; Layout.preferredHeight: 32; source: "audio-headphones"; color: root.acc; isMask: true }
                Text {
                    Layout.fillWidth: true
                    horizontalAlignment: Text.AlignHCenter
                    text: root.running ? "Escolha um episódio no app" : "Abra o app Podcast e toque um episódio"
                    color: root.tx2; font.family: root.fam; font.pixelSize: 13; wrapMode: Text.WordWrap
                }
                PillButton { app: root; Layout.alignment: Qt.AlignHCenter; text: "Abrir o app"; onClicked: root.openApp("") }
            }
        }

        Rectangle { anchors.fill: parent; radius: 24; color: "transparent"; border.color: root.sep; border.width: 1 }
    }
}
