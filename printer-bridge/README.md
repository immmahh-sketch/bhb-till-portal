# Kitchen printer bridge

Prints real room-service/outside-table orders to the physical Bixolon
SRP-275IIIC kitchen printer (192.168.100.134:9100 on the pub's LAN).

Browsers can't open raw TCP sockets, so the guest app and portal can't print
directly — this small script fills that gap by running on any PC on the same
network as the printer, polling Supabase for new kitchen `print_jobs`, and
sending each one to the printer as ESC/POS bytes.

## Run it

```
node kitchen-printer.js
```

Needs Node 18+ (uses the built-in `fetch`). Leave it running in a terminal
window on a PC that's always on the pub's WiFi/LAN — closing the window stops
printing. Ctrl+C to stop.

## What it does

It waits to be told. `wake.js` keeps a live connection to Supabase Realtime, and the moment a print job (or a
receipt request) is added or changed, the bridge checks and prints. It also checks once a minute as a safety net.
If the live connection isn't available (Node older than 22, or the network drops) it goes back to checking every
4 seconds, exactly as before, and switches back by itself when the connection returns. Its log says which:
`[wake] live updates ON` or `live updates OFF (polling)`.

Why: polling every 4 seconds from both bridges was about 410,000 requests a month, 80% of all the project's
traffic, and put the Supabase Free plan over its log allowance (September 2026).

**Needs Node 22 or later** for the live connection (`node -v` to check; install the LTS from nodejs.org). On an older
Node it still works, it just polls. The Realtime side is switched on by
`Till App/supabase/migrations/20260929140000_printer_bridge_realtime.sql` (already applied).

When it does check, it looks for `print_jobs` rows where
`destination = 'kitchen'` and `status = 'pending'`, prints each one, then
marks it `printed` — the same status the portal's virtual-printer "Mark
printed" button sets, so the two stay in sync and a job never prints twice.

The bar destination still only shows on the portal's virtual printer screen —
this script only touches `destination = 'kitchen'` jobs. Point a second copy
at the bar printer's IP (and filter on `destination=eq.bar`) once there's a
physical bar printer to wire up.

## Bar tickets: logo + guest sign-off

Only bar tickets get the Black Horse Beamish logo at the top and a
Room Number / Name / Signed sign-off section at the bottom (kitchen tickets
stay plain) — see `ticket.js`'s `buildTicket(job, opts)`. Until there's a
dedicated bar printer, `print-bar-test.js` sends a sample bar-formatted
ticket straight to the one printer we have, without touching the live
`print_jobs` queue.

The logo itself is pre-rendered to raw ESC/POS bytes at
`assets/bar-logo-escstar.bin` — regenerate it with
`python3 generate-logo-assets.py` if `app/logo-dark.png` ever changes. It
uses the older `ESC *` bit-image command rather than the more common
`GS v 0` (unsupported on this printer) or Bixolon's own NV bit image
commands `FS q`/`FS p` (supported, but produced corrupted output on this
unit for reasons that didn't match the documented byte layout) — see
`generate-logo-assets.py`'s docstring and `manual_extract.txt` for the full
story. Keep the logo narrow (180 dots here) — wider was confirmed working
data-wise but visibly overflowed the receipt.

## If a printer is not working: fail-over (9 Dec 2026)

If the pass printer (Kitchen Printer 1) cannot print a ticket, the ticket prints on the bar printer instead, and the other way
round (`printWithFallback` in `ticket.js`). The ticket starts with a banner: `PASS PRINTER NOT WORKING` / the reason /
`PRINTED HERE INSTEAD`. It covers everything the bridges print: room service, outside tables, staff lunch, Christmas
pre-order tickets and requested guest receipts. Carvery orders are not touched (they print on the tills).

"Cannot print" means: not answering, or answering but offline, cover open, out of paper or in error. The bridge asks the printer
first with the standard status request (it prints nothing). A printer that does not reply to the status request is trusted, as
before. A printer found not working is not tried again for 60 seconds, so a dead printer does not slow every ticket. If both
printers are down the job stays pending and is retried, as before (and the stale-job alert still fires).

Kitchen Printers 2, 3 and 4 only carry extra copies of the food check, so they do not fail over; if one is down it is skipped and
the order still counts as printed because the pass printer has the full check. A retried job never prints the same ticket twice.

The log says what happened: `printed order #12 (food check pass [PASS PRINTER NOT WORKING: printed on the bar printer, ...] + ...)`.

**A printer with a new address:** the printers are on DHCP, so their address can change. Put the new IP on the first line of
`pass-printer-ip.txt` (or `bar-printer-ip.txt`) in this folder and restart the bridge. The lasting fix is a DHCP reservation on the router.

**Printers switched off on purpose (10 Dec 2026):** while the pass printer and Kitchen 2, 3 and 4 are being replaced, list their IPs in
`printers-off.txt` in this folder (one per line, `#` starts a comment) and restart the bridge. Nothing is sent to them and nothing waits
for them: what was for the pass printer prints on the bar printer with no "not working" banner, and the extra Kitchen 2/3/4 copies are
not printed. Remove the line (or the file) when the new printer is in. The bar printer moved to 192.168.100.167 (DHCP), so
`bar-printer-ip.txt` holds that address until the router gives it a reserved one (MAC 00:15:94:CA:2B:63).

## If the printer's IP changes

Bixolon SRP-275III: hold the Feed button while powering on to print a
self-test page with the current IP/MAC. Update `PRINTER_IP` at the top of
`kitchen-printer.js` if it changes (e.g. after a DHCP lease renewal — ask
whoever manages the network to give it a static/reserved IP to avoid this).

## Updating the bridge PC

Copy the new files over the old ones in the bridge folder, then end the two `node.exe` processes in Task Manager
(Details tab). The supervisor (`start-bridge.ps1`) starts them again within about 15 seconds, running the new code.
Check `logskitchen.out.log` for `[wake] live updates ON`.

## Printer Settings portal tile (15 Dec 2026)

Kitchen Printers 2, 3 and 4 now have their own IP override files too, same idea as pass/bar: `kitchen2-printer-ip.txt`,
`kitchen3-printer-ip.txt`, `kitchen4-printer-ip.txt`. And which printer(s) get a copy of each ticket kind (food check,
desserts, staff-copy, guest receipt, Christmas pre-order, staff lunch, bar check) is now read from `routing.json` in this
folder, if it's there — missing or unreadable, or silent on a given ticket kind, falls back to exactly what that ticket
kind always printed to before this file existed. A ticket kind can now go to more than one printer: the first one in its
list keeps the full must-print/fail-over treatment it always had (pass still falls over to bar, bar to pass); any extra
printer is a best-effort bonus copy — skipped if it's switched off or recently found down, and a failure there is only
logged, never fails or retries the job.

All of this — the 5 printers' IPs, which are switched off, and the routing — is set in the **Printer Settings** portal
tile (Tools), which has a "Get the current files" button producing exactly these files to drop in here. No need to hand-edit
them unless the portal or the internet is unreachable.
