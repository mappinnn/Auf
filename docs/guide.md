# User guide

- [Connecting](#connecting)
- [Cube commands](#cube-commands)
- [Timer](#timer)
- [Training](#training)
- [Guest mode](#guest-mode)
- [Backups](#backups)

## Connecting

1. Close the GAN app on your phone. The cube only accepts one connection.
2. Turn any side to wake up the cube.
3. Click **Connect cube** and select it from the list.

The header shows the battery level of the cube. It turns red at 20% or less.

If the colours on the screen don't match your cube, solve the cube and click **Mark as solved** in the settings.

### Bluetooth address

GAN cubes encrypt their data with their Bluetooth address, and Chrome doesn't show this address to web pages. On macOS
the app reads it from the system. If that doesn't work, or on another system, there are two ways:

- Enter the address yourself. The app asks for it and saves it for the next time.
- Enable `chrome://flags/#enable-experimental-web-platform-features` and restart Chrome. The app can then read the
  address from the cube.

## Cube commands

In training, you can use the cube instead of the buttons. L4 means four quarter turns of the left side, U2 means two
quarter turns of the top. The direction doesn't matter.

### During a case

| Turn | Key | Action |
| --- | --- | --- |
| L4 | Space | Show the algorithm |
| D4 | Space, if the algorithm is visible | Start again |
| R4 | N | Skip the case |

### After a case

| Turn | Key | Action |
| --- | --- | --- |
| U2 | Space or N | Next case |
| D2 | R | Repeat the case (training) |
| D2, L2, F2, R2 | 1, 2, 3, 4 | Rate it Again, Hard, Good or Easy (review) |
| B4 | | End the training or review |

After a cross or a puzzle, L2 plays the shortest solution.

If you train on your cube and the top layer still has to be lined up, the app doesn't take this turn for a command. It
isn't part of the time either.

### How you hold the cube

The cube only tells the app which colour was turned. The app always counts yellow as the top and green as the front if
your cross is white. Hold the cube like this when you start a case and when you use a command. If an algorithm ends with
the cube turned, turn it back first. In a guided solve and in the games, hold the cube as shown.

If your algorithm needs another angle, turn the top first or turn the whole cube, just like in a solve. If you forget it,
the app tells you.

If you turn the cube around a lot, switch this off in the settings. The app then uses the motion sensor and your turns to
work out how you hold it, which can go wrong now and then. Before your first turns it can't know, so until then, a full
turn of any side shows the algorithm.

## Timer

The app shows a random scramble and follows your turns. If you make a wrong turn, it shows the turns to get back. After
the scramble, you see how long it took and what your best is. To solve a cube that you have mixed yourself, click **Use
my own scramble**.

You then have 15 seconds to look at the cube. If you take longer, 2 seconds are added to your time (+2), and after 17
seconds the solve doesn't count (DNF, did not finish). You can switch this off with **15 seconds of inspection** in the
settings. The time starts with your first turn and stops when the cube is solved. Press Esc to cancel a solve.

Click on a solve to see its steps, a replay and an analysis. In the statistics, you can also click on your best
time.

The analysis has two lists:

- **What took time** lists your stops and detours, the longest first. A detour is a wrong turn in the cross, or a part
  where you needed a lot more turns than necessary. Click on one to go there. The app can then show you a shorter way.
- **Every turn** lists the whole solve. In the cross, a green line means that the turn brought you closer. A red turn
  with a question mark led away from it.

For the cross and the first two layers, the app looks for the shortest way. For the last layer, it compares your turns
with the algorithm of the case.

If you delete a solve by mistake, click **Undo** or press Cmd+Z (Ctrl+Z on Windows and Linux) as long as the note is
visible. This works everywhere in the app.

On the **Goal** page you choose a time you want to reach. Your best solve counts, not your average.

## Training

### Algorithms

Select single cases or a whole set. There are two ways to train:

- **On my cube:** the app shows turns that set up the case on your cube.
- **On screen only:** the case is only shown on the screen. You turn your cube as if it looked the same, so you don't
  have to set anything up.

The time runs from your first to your last turn. With **Show algorithms** you see the algorithm right away, and these
tries don't count as solved from memory. With **Any angle** the top layer is turned at random, like in a solve.

**Train last layers** gives you an OLL and then the PLL on the same cube, and also shows the time for both together.

Click on the time below a case to open its window. There you can choose another algorithm or add your own.

### Learning an algorithm in parts

Long algorithms are easier to learn in parts. Select cases and click **Learn in parts**, or use the same button in the
window of a case.

1. The app shows the first few turns. Turn along.
2. Then the turns are hidden, and you do them from memory. Every correct turn shows up. If you hesitate after a wrong
   turn, the app helps.
3. After two correct tries in a row, U2 adds the next part. You always start from the beginning, so the parts grow
   together.
4. The whole algorithm needs three correct tries. Then U2 goes to the next case. After the last one, the training of
   these cases starts.

L4 shows the turns again, D4 starts the try again and R4 goes to the next part right away. Nothing of this counts in
your statistics.

### Reviews

Cases you know come back after longer and longer breaks. On the **Review** page, tick a whole set, or click on the
number next to it to choose single cases. You can also select cases on the **Train** page and click **Add to reviews**.

**New cases per day** decides how many cases you see for the first time each day. If you remove a case and add it again
later, it continues where it was.

Your solves count too. If a case takes you at least 5 seconds longer in a solve than usual in training, it comes back
the next day.

### Cross

There are five levels, from crosses with 2 or 3 turns up to 8 turns. After each cross, the app compares your solution
with the shortest one. You can also train with closed eyes. If you get lost, L4 ends the try. Before your first turn, L4
shows the solution.

### Guided solve

You solve the whole cube without a timer, and the app helps with every step. L4 or Space shows the next hint. D4 or R
goes back to the start of the step.

### Tactics

Tactics are short puzzles. You have to reach a goal in a given number of turns, for example make a pair in 3 turns.
There are five puzzles a day. Your rating decides how hard they are, and only the first try changes it. D4 or R starts a
puzzle again.

### Games

There are three games. **Scramble Tunnel** and **Case Rush** take 60 seconds, and good streaks give you more time. The
better you get, the further you fly through the tunnel, and it changes on the way: it becomes a checkerboard, a Pyraminx, a
Megaminx and more. **Turn Tide** has no time limit: it gets faster and faster, and you stay in for as long as you can.

**Scramble Tunnel** is a game for faster scrambles. The app shows one turn after the other, and you do as many as you
can. Hold the cube with white on top and green in front. Your first turn starts the clock.

- The next four turns are always visible, so you can read ahead.
- Every 9 correct turns in a row give you one more second. The longer your streak, the faster you fly.
- If you make a wrong turn, you have to turn it back first, and your streak starts again.
- Turns that take you long come up more often in the next round.

**Case Rush** is a game for the last layer. The app shows one case after the other, and you solve as many as you can.
Choose 2-look or full, and OLL, PLL or both. Your cube doesn't have to match the screen: hold it with yellow on top and
green in front for every case and turn as if it looked the same. U2 starts the countdown.

- Every 3 cases in a row without help give you 3 more seconds.
- Cases come up from any angle, like in a solve. You don't have to line up the top at the end.
- If your algorithm didn't solve the case, stop for a moment. The app shows the case again, and your streak starts
  again.
- L4 shows the algorithm, but then the case doesn't count. R4 skips it and D4 starts it again.
- Cases that take you long or that you skipped come up more often.
- If you are in the middle of a case when the time is up, you have 5 more seconds to finish it, unless you have looked at
  the algorithm.
- After a round, F2 opens its details: how long you took to find and to turn each case, what wrong tries and skipped
  cases cost you, and which cases were the slowest. For earlier rounds, click your best round or a point in the chart.

**Turn Tide** is a game with music. Your cube hops along a path, one hop per beat, and every coloured tile is a turn.
Hold the cube with white on top and green in front. U2 starts the run.

- Turn at the moment the cube lands on the tile. A white frame closes around the tile, and it is closed exactly then. The
  arrows on the cube show the layer and the direction.
- Dark tiles and islands have no colour, so there is nothing to turn. The rows of an island count down to the next turn.
- A half turn lies on a double tile. Do it in one go, either way: it counts as long as the beat falls into the movement
  or close to it. After it, the cube jumps over a beat, so your hand has time to get back.
- As long as you have lost stickers, a spare one floats above the last tile of every part. Turn it on the beat, and the
  sticker is yours again.
- The path leads through a real solve, with an island after each part: the cross, the four pairs and the last layer. Then
  the path mixes the cube, and the next solve starts on another sea with another song.
- Every island makes the music and the path a little faster, and the beat has to be hit a little better.
- You have nine stickers. A turn that is wrong, missing or far off the beat costs one. The run is over when none is left.
- There are six songs, and a run never begins with the same one as the run before. The button with the name of the song
  plays another one.
- After a wrong turn, the path starts with the turn that puts it right.
- The bar in the corner shows whether your turns are early or late. The app learns how long your cube and your
  loudspeakers take, so there is nothing to set up.
- The space bar pauses, and so does leaving the window. U2 goes on.

After a round, U2 starts the next one and B4 ends the game. In Scramble Tunnel and Turn Tide, F2 opens the timer so that
you can solve the mixed cube. Commands work as soon as your hands were still for a moment, so your last turns can't start
anything. If you leave the page or the cube disconnects during a round, the round isn't saved.

## Guest mode

If someone else wants to use your cube, click the person icon in the header first. Their solves are not added to your
statistics. Click **Back to me** when they are done.

## Backups

The browser stores your data for `http://localhost:5210`. If you use another port, the app starts empty.

On every day you use the app, it writes a backup to the `backups` folder and keeps the last 30 days. In the settings you
can choose a second folder, for example on an external drive.

**Restore backup** in the settings adds everything that is missing, also solves that you have deleted since then. If a
review card is in both, the one with more reviews is kept. Nothing gets deleted.
