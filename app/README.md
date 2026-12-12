# Same Table local pilot

Run from the repository root with Node 26.13.1. No package install or credentials required.

```sh
node app/server.mjs
```

Open [Same Table](http://127.0.0.1:4173/) in a normal window and
[Same Place](http://127.0.0.1:4173/same-place) in a private window.
Both use the same plate artwork, Vienna cafés and database. The second URL
previews alternate branding only. Use different browser profiles for different people.

1. Make a sample profile and design an avatar in each window.
2. Open a seat in one window and join from the other. Send a quick message.
   Leave both pages visible for refreshes every three seconds.
3. Cancel and try overlapping windows with at least 30 minutes in common.
   Choose a time more than 15 minutes away. Have one person pick a café
   and the other confirm. Both can also delegate the choice to the app.

Run the tests from the root with `node --test app/app.test.mjs`.
The client smoke test uses a small DOM stub. The SQLite test uses an in-memory
database and invokes the HTTP handler without opening a network socket.

## Scope

Loopback only. Keep the server private and use sample data. A browser cookie
identifies a profile for 30 days. Clearing it loses access. The server stores
the local pilot state in meals.sqlite in the app directory. Set DB to a
separate file or :memory: to change this. The whole state is one transactional
record for small local trials. It has no automated retention or backup.

The venue list is fixed. Automatic selection defaults to the first café.
There is no location tracking, distance calculation or opening-hours validation.
The map link opens Google Maps only when clicked. Feedback stays local.
No operator review, attendance penalties, account recovery, verified login,
background notifications or production hosting are connected yet.
