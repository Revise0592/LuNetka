# LuNetka for Unraid (Community Applications)

The source of LuNetka's Unraid template. Unraid's Community Applications (CA)
reads a public repository that has `ca_profile.xml` in its root and one XML
file per app under `templates/`; this folder is that repository's content.

| File | What it is |
|---|---|
| `templates/lunetka.xml` | the Docker template (`<Container version="2">`) |
| `ca_profile.xml` | the maintainer's profile, required by CA |
| `REPO_README.md` | the README of the public template repository |

Rules and field reference: <https://ca.unraid.net/submit/help> (the portal is
the source of truth; forum guides from 2021 and older are outdated).

## What the template sets

- **Host network.** The LAN scan, UPnP and the NIC speed need it. There is no
  port mapping: LuNetka listens on `LUNETKA_PORT` (8467) of the server.
- **No extra capability and not privileged.** Docker's default set already has
  `NET_RAW` (ping) and `SETUID`/`SETGID` (the entrypoint drops from root).
- **`PUID` 99 / `PGID` 100** (Unraid's `nobody:users`), so the data in
  `/mnt/user/appdata/lunetka` belongs to the usual appdata owner.
- **`:latest`**, so Unraid's own "update available" check works.
- **Tailscale** (optional, advanced): the folder of `tailscaled.sock`.

## Try it on an Unraid server before submitting

1. Copy `templates/lunetka.xml` to the flash drive:
   `/boot/config/plugins/dockerMan/templates-user/my-LuNetka.xml`.
2. Docker → **Add Container** → pick **LuNetka** under *Template*.
3. Check: the form shows Data and Port (User ID, Group ID and the Tailscale
   folder under *Advanced*); the container starts; the **WebUI** entry of its
   icon opens `http://<server>:8467/`; the wizard finds devices; ping works;
   `/mnt/user/appdata/lunetka` is owned by `nobody:users`.

## Publish

Community Applications reads the public repository
<https://github.com/oskar-stierand/unraid-templates> (CA recommends one
repository used only for templates). It is generated from this folder:

    tools/unraid_repo_sync.sh            # after a commit that changes deploy/unraid/
    tools/unraid_repo_sync.sh --dry-run

The script copies `ca_profile.xml`, `templates/`, `REPO_README.md` (as
`README.md`) and the `LICENSE`. New releases of the image need nothing: the
template uses `:latest`.

The portal reads the default branch of a whole repository: an address with a
branch (`.../LuNetka/tree/unraid`, tried on 2026-12-29) is cut down to the
repository, so an `unraid` branch here, like `home-assistant`, does not work.
It also asks for its GitHub App on the repository (Contents read, Issues
write); with a dedicated repository that access stays off LuNetka itself.

Submitted on 2026-12-29 as "oskar-stierand's Repository" and auto-approved
(a Docker-only submission without duplicates). For another repository, the
steps were: <https://ca.unraid.net/submit/new>,
install the GitHub App on
`unraid-templates` only, enter the repository, run **Validate** and **Scan**, fix what they report
here, sync, then submit for review.

## Verified

The `docker run` command Unraid builds from the template (host network, the
data path, `LUNETKA_PORT`, `PUID` 99, `PGID` 100, Unraid's own variables and
labels) was run on Ubuntu with the image 0.9.20 (2026-12-29): the server runs
as 99:100 with only `NET_RAW`, the data files belong to 99:100, the first
password and a LAN scan work, the healthcheck is healthy and a stop ends with
exit code 0.

## Not verified yet

- Nothing here ran on a real Unraid server. (The portal's Validate and Scan
  passed on 2026-12-29 with no error or warning.)
- That an empty optional path (the Tailscale folder) is left out of the
  `docker run` command.
