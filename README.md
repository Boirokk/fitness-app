# Fitness

A private fitness app that runs in one Docker container on your NAS. Plan workouts, train one exercise at a time with big buttons, time walks and rides, and see your progress. There is no cloud service, subscription or account, and it works without internet access.

**What you get on first start**

- A 20-week dumbbell program with 12 editable routines, already on the calendar. Week 1 starts on the next Monday. Change that in **Program > Adjust**.
- 113 exercises with steps, form tips, common mistakes and original drawings. You can edit them, delete them, or add your own.
- Optional sample history, so you can see the charts working. It is always labelled "Sample", never affects weight suggestions, and can be removed in one tap in **Settings**.

## Install on a NAS

You need Docker with Compose, which is called Container Manager on Synology and Container Station on QNAP. Any 64-bit Intel, AMD or ARM NAS works. The first build needs internet access. Running the app does not.

### With SSH (any NAS)

```sh
cd /volume1/docker          # any folder on a local NAS volume
git clone https://github.com/Boirokk/fitness-app.git fitness
cd fitness
cp .env.example .env
id                          # note your uid and gid, then set PUID and PGID in .env
nano .env                   # also set TZ to your time zone
sudo docker compose up -d --build
```

Open `http://<nas-address>:8080`. The first build takes a few minutes.

If your NAS has no `git`, download the repository as a ZIP from GitHub and unpack it into the folder instead.

### Synology without SSH

1. In File Station, create `docker/fitness` and unpack the project ZIP into it.
2. Make a copy of `.env.example`, name it `.env`, and edit the time zone, `PUID` and `PGID`. The first user you create on a Synology is usually `1026`, group `100`.
3. In Container Manager, open **Project > Create**, choose that folder, and select **Use the existing docker-compose.yml**.
4. Finish the wizard. It builds and starts the container.

### QNAP

Use the SSH steps, with a folder such as `/share/Container/fitness`. In Container Station the running app then appears under **Applications**.

### Check that it is running

```sh
docker compose ps           # should say "healthy" after about 30 seconds
docker compose logs -f      # if it does not
```

The container restarts by itself after a crash or a NAS reboot, unless you stopped it.

### If it does not start

**"Port is already allocated" or "address already in use".** Another program on the NAS uses port 8080. Set `WEB_PORT=8090`, or any free port, in `.env`, run `sudo docker compose up -d`, and open that port in the browser instead.

**The container keeps restarting.** Run `docker compose logs --tail 20` and look for one of these:

- `Cannot read package config /app/package.json: permission denied`: the image was built from an older copy of this project. Get the new version with `git pull`, then run `sudo docker compose up -d --build`.
- `cannot write to /data` or `/backups`: `PUID` and `PGID` in `.env` do not match a user who can write to that folder. Run `id` over SSH to see yours, correct them, then run `sudo docker compose up -d`.

## Settings in `.env`

| Name | Default | What it does |
| --- | --- | --- |
| `WEB_PORT` | `8080` | Port you open in the browser. Change it if 8080 is taken. |
| `TZ` | `America/New_York` | Your time zone. Decides what "today" is. |
| `PUID`, `PGID` | `1000` | NAS user and group that own the data folders. |
| `APP_PASSWORD` | empty | Turns on sign-in. Changing it signs every device out. |
| `TRUST_PROXY` | `false` | Set to `true` only behind a reverse proxy. |
| `BACKUP_KEEP` | `14` | Daily automatic backups to keep. `0` turns them off. |
| `DATA_PATH` | `./data` | Database and exercise images. |
| `BACKUP_PATH` | `./backups` | Backups. |

Run `docker compose up -d` after a change.

Keep `DATA_PATH` on a disk inside the NAS. The database is SQLite, and SQLite files can be damaged on SMB or NFS mounts. `BACKUP_PATH` can be anywhere, and a second disk is a good choice.

## Use it on your phone

1. Connect the phone to your home Wi-Fi.
2. Find the NAS address in its control panel, for example `192.168.1.20`. Reserve that address in your router so it does not change.
3. Open `http://192.168.1.20:8080`.
4. Add it to the home screen. On iPhone use Safari, **Share > Add to Home Screen**. On Android use Chrome, **menu > Add to Home screen**.

If it does not load, check that the NAS firewall allows the port and that the phone is not on a guest network.

### What needs HTTPS

Browsers switch some features off for plain `http://` addresses. Everything in the app works over `http://` while your phone can reach the NAS, apart from these:

| | `http://` address | `https://` address |
| --- | --- | --- |
| Workouts, timers, history, backups | Yes | Yes |
| A workout that is already open keeps working if Wi-Fi drops, then syncs | Yes, do not reload the page | Yes |
| Opening or reloading the app with no connection to the NAS | No | Yes |
| Keeping the screen on during a workout | No | Yes |
| Full install prompt on Android | No | Yes |

Two good ways to get HTTPS are below.

## Remote access

Do not forward the app's port from your router to the internet. Use one of these instead.

**A private network such as Tailscale or WireGuard (recommended).** Install it on the NAS and the phone. Only your devices can reach the app, and nothing is open to the internet. With Tailscale, `tailscale serve --bg 8080` on the NAS also gives you an `https://` address, which turns on the features above. This is optional and uses a Tailscale account.

**A reverse proxy.** Use this if you have a domain name and want an ordinary web address.

1. Set a long, unique `APP_PASSWORD`, set `TRUST_PROXY=true`, and run `docker compose up -d`.
2. Point the proxy at `http://<nas-address>:8080` with a valid certificate, and redirect HTTP to HTTPS. On Synology this is **Control Panel > Login Portal > Advanced > Reverse Proxy**, with the certificate under **Security > Certificate**.
3. The proxy must send `X-Forwarded-For` and `X-Forwarded-Proto`. Caddy does this by default. For nginx:

```nginx
location / {
    proxy_pass http://192.168.1.20:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 2g;   # so you can upload a backup to restore
}
```

4. Forward only port 443 to the proxy, and keep the NAS updated.

Sign-in is limited to 10 wrong passwords per address every 15 minutes. With `TRUST_PROXY=true` the app trusts one proxy directly in front of it, so do not turn it on without a proxy.

## Backup and restore

The app writes a backup every day to `BACKUP_PATH`. You can also make one, download one, or restore one in **Settings > Backup and restore**. Each file holds everything: routines, history, settings and images.

Backups on the same NAS do not protect you if the NAS fails. Copy the `backups` folder somewhere else with Hyper Backup, Hybrid Backup Sync or `rsync`.

**Restore from the app:** in **Settings > Backup and restore**, choose a backup in the list or upload a file. The file is checked before anything changes, and your current data is saved first as a `-prerestore` backup.

**Move to a new NAS:** install the app there, then upload a backup file in Settings.

**Restore by hand if the app will not start:**

```sh
docker compose down
mv data data-broken && mkdir data
tar -xzf backups/fitness-backup-YYYYMMDD-HHMMSS.tar.gz -C data
docker compose up -d
```

**CSV export** in Settings gives you sets, activities and body weight for a spreadsheet.

## Update

Make a backup in Settings first, then:

```sh
git pull
docker compose up -d --build
```

Database changes are applied when the new version starts.

## How timers behave in a browser

Phones pause web pages when the screen locks or you switch apps, so a page cannot count seconds reliably. This app does not try to. It saves the time you pressed start, pause and resume, and works out the elapsed time from the clock. Locking the phone, switching tabs, reloading, or closing the browser does not lose time.

What a browser cannot do:

- **The rest timer may be silent when the phone is locked.** The page is asleep, so the sound can wait until you come back. The remaining time is right as soon as you look. On HTTPS the screen stays on during a workout, which avoids this.
- **Clearing the browser's site data** removes anything that had not reached the NAS yet. The app shows a message when it has unsent changes.
- **Changing the phone's clock** during a session changes the measured time. You can correct it when you finish.
- If you edit the same workout on two devices, the app asks which version to keep.

## Import a routine

In **Workouts**, tap the import button and paste JSON. Exercises that are not in the library are created.

```json
{
  "routines": [
    {
      "name": "Upper body",
      "days": ["mon", "thu"],
      "exercises": [
        { "exercise": "Push-Up", "sets": 3, "reps": "8-12", "rest": 60 },
        { "exercise": "Goblet Squat", "sets": 3, "reps": 10, "weight": 30 },
        { "exercise": "Plank", "sets": 3, "seconds": "30-45" }
      ]
    }
  ]
}
```

`weight` uses the unit chosen in Settings. `days` is optional and repeats the routine every week.

## How it is built

One Node.js process serves both the API and the web app, and stores everything in one SQLite file.

```
web/       React app. An active workout or timer is saved on the phone first, then synced.
server/    Fastify API, database migrations, starting data, backups
shared/    Types and date rules used by both
tests/     API tests and phone browser tests
```

- Routines are templates. Starting a workout copies the template, so editing a routine never changes history.
- A workout is saved as a whole document that can be sent again safely, so a lost connection cannot duplicate sets.
- Weights are stored in kilograms and shown in your unit.
- The weight suggestion goes up one step after two sessions in a row at the top of the rep range on every set. Easy weeks suggest about 60%.

### Development

Needs Node.js 22.18 or newer.

```sh
npm ci
npm run dev          # API on port 8080
npm run dev:web      # web app with live reload, in a second terminal
npm run typecheck
npm test             # API tests
npm run build && npx playwright install chromium && npm run test:e2e
```

The drawings in the exercise library are original and made for this app. Training information is general guidance, not medical advice.
