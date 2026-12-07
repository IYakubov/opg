ОПГ — Огонь по готовности
Combined-arms 3D browser war: tanks, jeeps, motorcycles, the Apache, F-35s, the B-2, warships and FPV drones.

What is new in this version
- Accounts (username + password). Money, machines, buildings and base layouts are stored in Postgres.
- Every new account gets $7.44 billion (the price of the standard army) and the standard base, placed on every map.
- Shop with real-world prices; anything sells back for 80%. Loan up to the price of two tanks, no interest.
- Base builder: place your runway, aircraft stands, helipads, B-2 hangars, repair hangars, air defence and machine-gun
  posts on your half of each map. Aircraft need a spot (jets and the B-2 also a runway).
- Battles: destroyed machines are lost for good; destroying an enemy machine pays 50% of its price (10% when the
  other side is only bots); destroying a teammate's machine costs its full price, paid to him. Team earnings are split
  equally between the team's players at the end. Leaving a battle leaves your machines on the field; a battle nobody
  is in any more ends as a draw after 3 hours.
- Teams vote for a commander, who picks the team's army from his machines and the ones teammates share.
- Friends, invitations to your team or to a battle, and a leaderboard on the home screen.

Run locally
  DATABASE_URL=postgres://user:pass@host:5432/db npm start
Deploy: Railway, with a Postgres service; the game service gets DATABASE_URL=${{Postgres.DATABASE_URL}}.

Update (Dec 7): battles against bots only are practice — nothing is lost for good. In the lobby the commander picks how many
of each machine go to the battle; the game places them itself. Aircraft without a spot show in red with a one-click
«Поставить / Купить» for the stand, helipad or B-2 hangar (placed automatically from spots.json, the checked places near
the runway on every map and side). The shop has quantity steppers; buying aircraft buys and places a missing spot too.
The result screen lists what you destroyed, lost, and what got hit but comes back.
