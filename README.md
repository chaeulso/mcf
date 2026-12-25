# MCF — Mineflayer AFK Bot Framework

Bot AFK Minecraft berbasis Node.js + [mineflayer](https://github.com/PrismarineJS/mineflayer), lengkap dengan TUI terminal, auto-login, auto pindah server, chat capture universal, autosell, dan hot-reload tanpa restart.

## Fitur

- **TUI interaktif** ([blessed](https://github.com/chjj/blessed)): header status (health, food, posisi, dimensi, ping), panel LOG, panel CHAT, sidebar ONLINE, dan bar input.
  - Teks biasa → kirim chat
  - `/command` → command bot internal
  - `!/command` → kirim command mentah ke server (mis. `!/login pass`)
  - `↑/↓` history, `PgUp/PgDn` scroll, `Ctrl+L` clear, `Ctrl+Q` keluar & matikan proses
- **Auto-login** ke plugin auth (`/login <password>`) dengan retry.
- **Auto switch server** setelah login sukses (default: jeda 8 detik lalu `/server survivalsf`).
- **Auto reconnect** saat putus, kick, atau koneksi timeout.
- **Chat capture universal** — menangkap chat pemain (format plugin apa pun, termasuk chat modern 1.19+ berbasis UUID) dan semua pesan server; tersimpan di `logs/chat.log`.
- **Auto-update / hot reload** — ubah file di `src/`, modul dimuat ulang otomatis tanpa disconnect.

## Command in-game

Prefix default `/` (bisa diubah lewat `COMMAND_PREFIX`).

| Command | Fungsi |
| --- | --- |
| `/help` | Daftar command |
| `/status [player]` | Status bot / posisi player |
| `/hotbar` | Lihat isi hotbar bernomor 1–9 |
| `/inventory [slot]` | Lihat semua item + slot |
| `/inv` | Alias `/inventory` |
| `/held` | Item di tangan |
| `/drop` | Buang item di tangan |
| `/whatisee` | Lihat block yang sedang diarahkan di depan |
| `/interact` (`/ibteract`) | Klik kanan block yang diarahkan / pakai item |
| `/container [semua\|tutup]` | Lihat isi container yang sedang terbuka |
| `/autosell` | Ambil diamond dari container terbuka → `/sellgui` → deposit diamond → catat uang |
| `/totalsold [reset]` | Total uang hasil penjualan (tersimpan di `data/sold.json`) |
| `/maju` (`/fwd`) | Maju 1 block dengan auto-jump |
| `/come <player>` | Jalan ke player |
| `/goto x y z` | Jalan ke koordinat |
| `/follow <player> [jarak]` | Ikuti player |
| `/stop` | Stop movement |
| `/guard` | Serang mob hostile terdekat |
| `/attack <player>` | Serang player (owner only) |
| `/peace` | Stop menyerang |
| `/quit` | Matikan proses bot (owner only) |

## Instalasi

```bash
git clone https://github.com/chaeulso/mcf.git
cd mcf
npm install
cp .env.example .env
# isi MC_USERNAME, MC_LOGIN_PASSWORD, dst di .env
npm start
```

Butuh Node.js 18+ (disarankan 20+). Mode tanpa TUI: `node src/index.js --no-tui`.

## Konfigurasi `.env`

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `MC_HOST` | `alwination.id` | Host server |
| `MC_PORT` | `25565` | Port server |
| `MC_VERSION` | (auto) | Versi MC; kosongkan untuk auto-detect |
| `MC_AUTH` | `offline` | `offline` / `microsoft` |
| `MC_USERNAME` | `BotFramework` | Nama bot |
| `MC_PASSWORD` | — | Hanya untuk auth microsoft |
| `MC_LOGIN_COMMAND` | `login` | Command auth plugin |
| `MC_LOGIN_PASSWORD` | — | Password untuk `/login` |
| `COMMAND_PREFIX` | `/` | Prefix command bot |
| `OWNER_NAMES` | `Steve` | Owner (pisahkan koma) |
| `RECONNECT_DELAY_MS` | `5000` | Jeda reconnect |
| `MC_SWITCH_SERVER` | `survivalsf` | Target `/server` setelah login |
| `MC_SWITCH_DELAY_MS` | `8000` | Jeda sebelum pindah server |
| `LOG_LEVEL` | `info` | `debug` / `info` / `warn` / `error` |

> **Jangan commit `.env`** — file itu ada di `.gitignore` karena berisi kredensial.

## Struktur

```
src/
  index.js              entry point + hot reload watcher
  config.js             loader .env
  core/
    app.js              koneksi, reconnect, event bot, command dispatcher
    tui.js              antarmuka terminal
    logger.js           logger + filter noise dependency
    bus.js              event bus internal
    commands.js         registry command
    modules.js          loader modul
    hotreload.js        auto reload modul tanpa restart
  modules/
    autologin.js        auto /login
    serverSwitch.js     auto /server setelah login
    chat.js             capture chat universal (native + parser + UUID)
    movement.js         pathfinder + /maju
    actions.js          /whatisee /interact /container
    autosell.js         /autosell /totalsold
    inventory.js        /hotbar /inventory /inv /held /drop
    combat.js           /guard /attack /peace
scripts/check.js        syntax check semua file src
logs/                   chat.log (gitignored)
data/                   sold.json (gitignored)
```

## Menambah Modul

Buat file di `src/modules/nama.js`:

```js
export default {
  name: 'contoh',
  init(ctx) {
    const { bot, commands, logger } = ctx;
    commands.register('ping', {
      description: 'Balas pong',
      handler: (src) => src.reply('pong'),
    });
  },
  dispose() {},
};
```

Modul otomatis di-load dan di-reload saat file berubah.

## Lisensi

MIT
