# dl: Lab download and licence hub

Runs at https://dl.stratnavmarketing.com. Lists the plugins, apps and asset packs from `manifest.json` and serves each file only after a valid key is entered:

- **Member code** (`DL_MEMBER_CODES`, comma-separated): unlocks every item marked `"members": true`. This is for Discord members until the Gumroad products exist.
- **Gumroad licence key**: unlocks the items whose `"gumroad"` list holds that licence's product id. Checked live with Gumroad's licence verify API, without counting a use. Refunded, charged-back and disputed licences are refused.
- Items with `"free": true` download without a key.

An unlock gives signed links that last `DL_LINK_MINUTES` (default 15). Files sit in `./files` on the server, outside git and outside the image. There are 10 unlock tries a minute per IP. Container: Node 22, no dependencies, 64 MB cap.

## Build the files (cloud container or Mac)
`OUT=/mnt/project-files/ventures-server/dl-files/ bash stage-files.sh`. It pulls the Lab 3.0 release (REST), OBS 1.3.0 and the zipped asset packs, then writes SHA256SUMS. Lab Studio and Pixel Scape Mac zips get copied in from the Mac (`files/apps/`). Until a file is there, its row shows "Coming soon".

## Install (Frank's Mac, after DNS resolves and the Traefik check in ../README.md)
```sh
rsync -a infra/ventures/dl/ sn-main:/opt/stratnav/ventures/dl/ --exclude test
rsync -a <staged files>/ sn-main:/opt/stratnav/ventures/dl/files/
ssh sn-main 'cd /opt/stratnav/ventures/dl && cp -n env.example .env && chmod 600 .env && \
  sed -i "s/^DL_LINK_SECRET=.*/DL_LINK_SECRET=$(openssl rand -hex 32)/" .env'
# Fill TRAEFIK_* in .env. Frank adds DL_MEMBER_CODES himself.
ssh sn-main 'cd /opt/stratnav/ventures/dl && docker compose up -d --build && \
  echo "$(date -u +%FT%TZ) ventures-dl up (dl.stratnavmarketing.com)" >> /opt/stratnav/CUTOVER.md'
```

## Check
`curl -s https://dl.stratnavmarketing.com/healthz` returns `{"ok":true,...}`, and the page lists every item.
A locked file gives 403 without a link: `curl -sI https://dl.stratnavmarketing.com/get/lab-ps-3`.

## Update
- After a manifest change: rsync again, then `docker compose restart dl`.
- New release files: rsync `files/` again. No restart is needed.

## Rollback
`docker compose down`. Nothing else depends on it.

## Tests
`node --test infra/ventures/dl/test/dl.test.mjs`
