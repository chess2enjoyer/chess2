# Chess2

10x10 chess with two new pieces (Thane, Wyvern) and five game modes.

## Run
Double-click **START.bat** (or run `node server.js`), then open http://localhost:3000.
Requires Node.js 18+; no npm install needed.
Friends on the same network can join using the "Network" address the server prints.
To play over the internet, forward port 3000 or host the folder on any Node server (`PORT` env var supported).

## Modes
| Mode | Bots | Online |
|---|---|---|
| Classic Chess2 | 5 bots (400–2000) | quick match with clocks, private rooms |
| Puzzle Chess2 | rated puzzles + Puzzle Rush (generated, engine-verified) | – |
| Open World | 3 rival kingdoms + bandits on a 40x40 map | – |
| 1v1v1 | 2 bots | quick match / private room; empty seats become bots |
| Battle Royale | practice vs 3–7 bots | up to 8 players; empty seats become bots |

## New pieces
- **Thane** – slides diagonally any distance (cannot capture that way); captures only the 4 orthogonally adjacent squares.
- **Wyvern** – leaps (3,1) like a long knight, or steps 1 square orthogonally; moves and captures the same way.

Back rank: R N B T Q K W B N R.
